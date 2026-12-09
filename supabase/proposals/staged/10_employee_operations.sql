BEGIN;
SET LOCAL lock_timeout='3s';
-- Employee operations: use the same orders, keep existing table policies intact.
CREATE OR REPLACE FUNCTION labpro_security.employee_start_orders(target_batch uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); municipality uuid:=labpro_security.employee_city(); owner uuid; a record; o uuid; kind uuid; kinds uuid[]; first_row public.labpro_intakes%ROWTYPE; n integer;
BEGIN
 IF actor IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF target_batch IS NULL THEN RAISE EXCEPTION 'Solicitação inválida'; END IF;
 PERFORM 1 FROM public.labpro_intakes i WHERE i.submitted_by=actor AND i.city_id=municipality AND i.batch_id=target_batch ORDER BY i.id FOR UPDATE;
 SELECT count(*) INTO n FROM public.labpro_intakes i WHERE i.submitted_by=actor AND i.city_id=municipality AND i.batch_id=target_batch;
 IF n NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Atendimento não encontrado'; END IF;
 IF EXISTS(SELECT 1 FROM public.labpro_intakes i WHERE i.submitted_by=actor AND i.city_id=municipality AND i.batch_id=target_batch AND i.status NOT IN ('submitted','converted')) THEN RAISE EXCEPTION 'Atendimento não disponível para produção'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.labpro_intakes i WHERE i.submitted_by=actor AND i.city_id=municipality AND i.batch_id=target_batch AND i.status='submitted') THEN RETURN; END IF;
 SELECT c.owner_id INTO owner FROM public.cities c WHERE c.id=municipality;
 IF owner IS NULL THEN RAISE EXCEPTION 'Município indisponível'; END IF;
 -- Serializes new OS numbers created by this RPC for the same owner.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text,0));
 SELECT * INTO first_row FROM public.labpro_intakes i WHERE i.submitted_by=actor AND i.city_id=municipality AND i.batch_id=target_batch ORDER BY i.id LIMIT 1;
 IF EXISTS(SELECT 1 FROM public.labpro_intakes i WHERE i.submitted_by=actor AND i.city_id=municipality AND i.batch_id=target_batch AND (i.patient_name,i.patient_birth_date,i.patient_document,i.attendance_date,i.health_unit,i.dentist_name) IS DISTINCT FROM (first_row.patient_name,first_row.patient_birth_date,first_row.patient_document,first_row.attendance_date,first_row.health_unit,first_row.dentist_name)) THEN RAISE EXCEPTION 'Dados divergentes no atendimento'; END IF;
 -- Patient master: never merge or overwrite an existing identity automatically.
 -- Serialize employee registrations in the city; do not guess if records conflict.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(municipality::text,1));
 IF NOT EXISTS(SELECT 1 FROM public.patients p WHERE p.city_id=municipality AND (lower(btrim(p.full_name))=lower(btrim(first_row.patient_name)) OR (nullif(regexp_replace(coalesce(first_row.patient_document,''),'[^[:alnum:]]','','g'),'') IS NOT NULL AND lower(regexp_replace(coalesce(p.document,''),'[^[:alnum:]]','','g'))=lower(regexp_replace(first_row.patient_document,'[^[:alnum:]]','','g'))))) THEN
  INSERT INTO public.patients(owner_id,city_id,full_name,document,birth_date) VALUES(owner,municipality,first_row.patient_name,first_row.patient_document,first_row.patient_birth_date);
 END IF;
 FOR a IN SELECT * FROM public.labpro_intakes i WHERE i.submitted_by=actor AND i.city_id=municipality AND i.batch_id=target_batch AND i.status='submitted' ORDER BY i.id LOOP
  IF NOT labpro_security.employee_options_valid(municipality,a.health_unit,a.dentist_name,a.procedure_name) THEN RAISE EXCEPTION 'Revise o catálogo municipal'; END IF;
  kind:=NULL;
  -- PT/PPR pricing comes from the municipality trigger; other services use exact local catalog matches.
  IF upper(btrim(a.procedure_name)) NOT IN ('PT SUPERIOR','PT INFERIOR','PPR SUPERIOR','PPR INFERIOR') THEN
   SELECT array_agg(t.id ORDER BY t.id) INTO kinds FROM public.prosthesis_types t WHERE t.city_id=municipality AND btrim(t.name)=a.procedure_name AND btrim(t.name) NOT ILIKE 'Custo/%';
   IF cardinality(kinds)=1 THEN kind:=kinds[1]; END IF;
  END IF;
  INSERT INTO public.service_orders(owner_id,city_id,code,patient_name,health_unit,dentist_name,service_type,prosthesis_type_id,sent_at,notes,status)
  VALUES(owner,municipality,'',a.patient_name,a.health_unit,a.dentist_name,a.procedure_name,kind,a.attendance_date,a.notes,'pending') RETURNING id INTO o;
  UPDATE public.labpro_intakes SET status='converted',service_order_id=o,reviewed_at=now(),reviewed_by=actor WHERE id=a.id;
 END LOOP;
EXCEPTION WHEN insufficient_privilege THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501';
 WHEN OTHERS THEN RAISE EXCEPTION 'Não foi possível iniciar a produção. Confira os registros e o catálogo ou contate o suporte.';
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_employee_start_orders(target_batch uuid) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_start_orders(target_batch) $fn$;

CREATE OR REPLACE FUNCTION labpro_security.employee_update_production(target_intake uuid, expected_version timestamptz, next_status text, next_expected date, next_molding date, next_wax date, next_teeth date, next_acryl date, next_delivered date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); municipality uuid:=labpro_security.employee_city(); a public.labpro_intakes%ROWTYPE; o public.service_orders%ROWTYPE; local_day date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
 IF actor IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.labpro_intakes i WHERE i.id=target_intake AND i.submitted_by=actor AND i.city_id=municipality AND i.status='converted' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Atendimento não autorizado' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM public.service_orders s WHERE s.id=a.service_order_id AND s.city_id=municipality FOR UPDATE;
 IF NOT FOUND OR o.status='cancelled' OR o.status='delivered' THEN RAISE EXCEPTION 'Ordem encerrada ou indisponível'; END IF;
 IF expected_version IS NULL OR o.updated_at IS DISTINCT FROM expected_version THEN RAISE EXCEPTION 'A ordem foi atualizada. Recarregue antes de salvar'; END IF;
 IF next_status IS NULL OR next_status NOT IN ('pending','in_progress','delivered') OR (next_status='delivered') IS DISTINCT FROM (next_delivered IS NOT NULL) THEN RAISE EXCEPTION 'Situação ou entrega inválida'; END IF;
 IF (next_expected IS NOT NULL AND next_expected<a.attendance_date) OR EXISTS(SELECT 1 FROM unnest(ARRAY[next_molding,next_wax,next_teeth,next_acryl,next_delivered]) AS d WHERE d IS NOT NULL AND (d<a.attendance_date OR d>local_day)) THEN RAISE EXCEPTION 'Datas operacionais inválidas'; END IF;
 UPDATE public.service_orders SET status=next_status::public.os_status,expected_at=next_expected,molding_date=next_molding,wax_plan_date=next_wax,teeth_setup_date=next_teeth,acrylization_date=next_acryl,delivered_at=next_delivered WHERE id=o.id AND city_id=municipality;
 -- Do not return the OS row, financial fields, or trigger error details.
EXCEPTION WHEN insufficient_privilege THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501';
 WHEN OTHERS THEN RAISE EXCEPTION 'Não foi possível atualizar a produção. Atualize a ordem e confira as datas ou contate o suporte.';
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_employee_update_production(target_intake uuid, expected_version timestamptz, next_status text, next_expected date, next_molding date, next_wax date, next_teeth date, next_acryl date, next_delivered date) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_update_production(target_intake,expected_version,next_status,next_expected,next_molding,next_wax,next_teeth,next_acryl,next_delivered) $fn$;

-- Keep delivery and accounting independent. Existing paid/pending statuses are not rewritten.
-- Preserve the existing legacy admin behavior for orders with no employee intake;
-- employee-created/linked orders are settled only via the finance interface.
CREATE OR REPLACE FUNCTION public.tg_os_sync_finance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_status public.fin_status; v_paid_at date; operational boolean;
BEGIN
 IF TG_OP='DELETE' THEN DELETE FROM public.finance_entries WHERE os_id=OLD.id; RETURN OLD; END IF;
 operational:=labpro_security.approved_role('employee') OR EXISTS(SELECT 1 FROM public.labpro_intakes i WHERE i.service_order_id=NEW.id AND i.city_id=NEW.city_id);
 IF NOT operational AND NEW.status='delivered' THEN v_status:='paid';v_paid_at:=coalesce(NEW.delivered_at,CURRENT_DATE); ELSE v_status:='pending';v_paid_at:=NULL; END IF;
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.finance_entries WHERE os_id=NEW.id) THEN
  IF coalesce(NEW.price,0)>0 THEN
   UPDATE public.finance_entries SET amount=NEW.price,status=CASE WHEN operational THEN status ELSE v_status END,paid_at=CASE WHEN operational THEN paid_at ELSE v_paid_at END,due_date=NEW.expected_at,client_id=NEW.client_id,description='OS '||NEW.code||coalesce(' - '||NEW.patient_name,''),updated_at=now() WHERE os_id=NEW.id;
  ELSE DELETE FROM public.finance_entries WHERE os_id=NEW.id; END IF;
 ELSIF coalesce(NEW.price,0)>0 THEN
  INSERT INTO public.finance_entries(owner_id,city_id,os_id,client_id,kind,status,amount,description,due_date,paid_at) VALUES(NEW.owner_id,NEW.city_id,NEW.id,NEW.client_id,'income',v_status,NEW.price,'OS '||NEW.code||coalesce(' - '||NEW.patient_name,''),NEW.expected_at,v_paid_at);
 END IF;
 RETURN NEW;
END $fn$;

-- Audit changes in actual production dates without storing patient details or amounts.
CREATE OR REPLACE FUNCTION labpro_security.employee_audit_production() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE before_state jsonb; after_state jsonb;
BEGIN
 before_state:=jsonb_build_object('expected_at',OLD.expected_at,'molding_date',OLD.molding_date,'wax_plan_date',OLD.wax_plan_date,'teeth_setup_date',OLD.teeth_setup_date,'acrylization_date',OLD.acrylization_date,'delivered_at',OLD.delivered_at);
 after_state:=jsonb_build_object('expected_at',NEW.expected_at,'molding_date',NEW.molding_date,'wax_plan_date',NEW.wax_plan_date,'teeth_setup_date',NEW.teeth_setup_date,'acrylization_date',NEW.acrylization_date,'delivered_at',NEW.delivered_at);
 IF before_state IS DISTINCT FROM after_state THEN INSERT INTO labpro_security.dev_audit(actor,entity,target,city_id,action,old_state,new_state) VALUES(auth.uid(),'service_orders',NEW.id,NEW.city_id,'UPDATE',before_state,after_state); END IF;
 RETURN NULL;
END $fn$;
DROP TRIGGER IF EXISTS labpro_audit_production_dates ON public.service_orders;
CREATE TRIGGER labpro_audit_production_dates AFTER UPDATE ON public.service_orders FOR EACH ROW EXECUTE FUNCTION labpro_security.employee_audit_production();
REVOKE ALL ON FUNCTION labpro_security.employee_audit_production() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION labpro_security.employee_start_orders(uuid),public.labpro_employee_start_orders(uuid),labpro_security.employee_update_production(uuid,timestamptz,text,date,date,date,date,date,date),public.labpro_employee_update_production(uuid,timestamptz,text,date,date,date,date,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_start_orders(uuid),public.labpro_employee_start_orders(uuid),labpro_security.employee_update_production(uuid,timestamptz,text,date,date,date,date,date,date),public.labpro_employee_update_production(uuid,timestamptz,text,date,date,date,date,date,date) TO authenticated;
CREATE OR REPLACE FUNCTION labpro_security.employee_overview(intake_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE municipality uuid:=labpro_security.employee_city(); actor uuid:=auth.uid(); result jsonb; stats jsonb; local_day date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
 IF actor IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF coalesce(cardinality(intake_ids),0)>1000 THEN RAISE EXCEPTION 'Limite de consulta'; END IF;
 SELECT jsonb_build_object('submitted',count(*) FILTER(WHERE status='submitted'),'converted',count(*) FILTER(WHERE status='converted'),'rejected',count(*) FILTER(WHERE status='rejected'),'cancelled',count(*) FILTER(WHERE status='cancelled'),'superseded',count(*) FILTER(WHERE status='superseded'),
 'today',count(DISTINCT batch_id) FILTER(WHERE attendance_date=local_day AND status IN ('submitted','converted','rejected')),
 'week',count(DISTINCT batch_id) FILTER(WHERE attendance_date BETWEEN local_day-6 AND local_day AND status IN ('submitted','converted','rejected')),
 'month',count(DISTINCT batch_id) FILTER(WHERE attendance_date BETWEEN date_trunc('month',local_day)::date AND local_day AND status IN ('submitted','converted','rejected')),
 'delivered',count(*) FILTER(WHERE status='converted' AND EXISTS(SELECT 1 FROM public.service_orders o WHERE o.id=i.service_order_id AND o.city_id=municipality AND o.status='delivered')))
 INTO stats FROM public.labpro_intakes i WHERE i.submitted_by=actor AND i.city_id=municipality;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'code',o.code,'updated_at',o.updated_at,'status',o.status,'sent_at',o.sent_at,'expected_at',o.expected_at,'delivered_at',o.delivered_at,'molding_date',o.molding_date,'wax_plan_date',o.wax_plan_date,'teeth_setup_date',o.teeth_setup_date,'acrylization_date',o.acrylization_date)), '[]'::jsonb)
 INTO result FROM public.labpro_intakes i JOIN public.service_orders o ON o.id=i.service_order_id AND o.city_id=i.city_id WHERE i.submitted_by=actor AND i.city_id=municipality AND i.status='converted' AND i.id=ANY(intake_ids);
 RETURN jsonb_build_object('summary',stats,'production',result);
END $function$;
COMMIT;