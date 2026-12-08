BEGIN;
SET LOCAL lock_timeout='3s';
-- Exact identity lookup, never a public patient directory.
CREATE FUNCTION labpro_security.employee_patient_lookup(term text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE municipality uuid:=labpro_security.employee_city(); needle text:=btrim(coalesce(term,'')); doc text; result jsonb; hits bigint;
BEGIN
 IF auth.uid() IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF length(needle) NOT BETWEEN 5 AND 150 THEN RETURN jsonb_build_object('result','invalid'); END IF;
 doc:=lower(regexp_replace(needle,'[^[:alnum:]]','','g'));
 SELECT count(*),min(id::text) INTO hits,doc FROM public.patients p WHERE p.city_id=municipality
 AND (lower(btrim(p.full_name))=lower(needle) OR (length(regexp_replace(needle,'[^[:alnum:]]','','g'))>=5 AND lower(regexp_replace(coalesce(p.document,''),'[^[:alnum:]]','','g'))=lower(regexp_replace(needle,'[^[:alnum:]]','','g'))));
 IF hits=0 THEN RETURN jsonb_build_object('result','not_found'); END IF;
 IF hits<>1 THEN RETURN jsonb_build_object('result','ambiguous'); END IF;
 SELECT jsonb_build_object('result','found','full_name',p.full_name,'birth_date',p.birth_date,'document',CASE WHEN lower(regexp_replace(coalesce(p.document,''),'[^[:alnum:]]','','g'))=lower(regexp_replace(needle,'[^[:alnum:]]','','g')) THEN p.document ELSE NULL END)
 INTO result FROM public.patients p WHERE p.id=doc::uuid AND p.city_id=municipality;
 RETURN result;
END $fn$;
CREATE FUNCTION public.labpro_employee_patient_lookup(term text) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_patient_lookup(term) $fn$;

-- Only stages and dates of OS linked to the employee's own submitted procedures.
CREATE FUNCTION labpro_security.employee_overview(intake_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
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
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'code',o.code,'status',o.status,'sent_at',o.sent_at,'expected_at',o.expected_at,'delivered_at',o.delivered_at,'molding_date',o.molding_date,'wax_plan_date',o.wax_plan_date,'teeth_setup_date',o.teeth_setup_date,'acrylization_date',o.acrylization_date)), '[]'::jsonb)
 INTO result FROM public.labpro_intakes i JOIN public.service_orders o ON o.id=i.service_order_id AND o.city_id=i.city_id WHERE i.submitted_by=actor AND i.city_id=municipality AND i.status='converted' AND i.id=ANY(intake_ids);
 RETURN jsonb_build_object('summary',stats,'production',result);
END $fn$;
CREATE FUNCTION public.labpro_employee_overview(intake_ids uuid[]) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_overview(intake_ids) $fn$;

-- Warn about possible duplicate procedures before submission, without
-- exposing other employees' work or blocking legitimate repeated treatments.
CREATE FUNCTION labpro_security.employee_duplicate_count(items jsonb, excluded_batch uuid) RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE municipality uuid:=labpro_security.employee_city(); actor uuid:=auth.uid(); n integer;
BEGIN
 IF actor IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(items) IS DISTINCT FROM 'array' OR jsonb_array_length(items)>200 THEN RAISE EXCEPTION 'Consulta inválida'; END IF;
 SELECT count(*)::integer INTO n FROM public.labpro_intakes i WHERE i.submitted_by=actor AND i.city_id=municipality AND i.status IN ('submitted','converted') AND i.batch_id IS DISTINCT FROM excluded_batch
 AND EXISTS(SELECT 1 FROM jsonb_to_recordset(items) AS x(patient_name text,attendance_date date,procedure_name text) WHERE lower(btrim(i.patient_name))=lower(btrim(x.patient_name)) AND i.attendance_date=x.attendance_date AND i.procedure_name=x.procedure_name);
 RETURN n;
END $fn$;
CREATE FUNCTION public.labpro_employee_duplicate_count(items jsonb,excluded_batch uuid DEFAULT NULL) RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_duplicate_count(items,excluded_batch) $fn$;

-- Persist only incoming-message acknowledgments, not clinical information.
CREATE TABLE labpro_security.support_message_seen(message_id uuid PRIMARY KEY REFERENCES public.labpro_support_messages(id) ON DELETE CASCADE,seen_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE labpro_security.support_message_seen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE labpro_security.support_message_seen FROM PUBLIC,anon,authenticated;
CREATE FUNCTION labpro_security.support_unread_count() RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); n bigint;
BEGIN
 IF actor IS NULL OR NOT labpro_security.can_request_support() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO n FROM public.labpro_support_messages m JOIN public.labpro_support_tickets t ON t.id=m.ticket_id WHERE t.requester_id=actor AND m.sender_id<>actor AND NOT EXISTS(SELECT 1 FROM labpro_security.support_message_seen s WHERE s.message_id=m.id);
 RETURN n;
END $fn$;
CREATE FUNCTION public.labpro_support_unread_count() RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.support_unread_count() $fn$;
CREATE FUNCTION labpro_security.support_mark_seen(target_ticket uuid,message_ids uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR NOT labpro_security.can_request_support() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF coalesce(cardinality(message_ids),0)>1000 THEN RAISE EXCEPTION 'Limite de mensagens'; END IF;
 INSERT INTO labpro_security.support_message_seen(message_id)
 SELECT m.id FROM public.labpro_support_messages m JOIN public.labpro_support_tickets t ON t.id=m.ticket_id WHERE t.requester_id=actor AND t.id=target_ticket AND m.sender_id<>actor AND m.id=ANY(message_ids) ON CONFLICT DO NOTHING;
END $fn$;
CREATE FUNCTION public.labpro_support_mark_seen(target_ticket uuid,message_ids uuid[]) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.support_mark_seen(target_ticket,message_ids) $fn$;
REVOKE ALL ON FUNCTION labpro_security.employee_patient_lookup(text),public.labpro_employee_patient_lookup(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_patient_lookup(text),public.labpro_employee_patient_lookup(text) TO authenticated;
REVOKE ALL ON FUNCTION labpro_security.employee_overview(uuid[]),public.labpro_employee_overview(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_overview(uuid[]),public.labpro_employee_overview(uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION labpro_security.employee_duplicate_count(jsonb,uuid),public.labpro_employee_duplicate_count(jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_duplicate_count(jsonb,uuid),public.labpro_employee_duplicate_count(jsonb,uuid) TO authenticated;
REVOKE ALL ON FUNCTION labpro_security.support_unread_count(),public.labpro_support_unread_count() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.support_unread_count(),public.labpro_support_unread_count() TO authenticated;
REVOKE ALL ON FUNCTION labpro_security.support_mark_seen(uuid,uuid[]),public.labpro_support_mark_seen(uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.support_mark_seen(uuid,uuid[]),public.labpro_support_mark_seen(uuid,uuid[]) TO authenticated;
COMMIT;
