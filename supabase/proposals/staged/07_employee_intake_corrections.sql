BEGIN;
SET LOCAL lock_timeout='3s';
ALTER TABLE public.labpro_intakes
 DROP CONSTRAINT labpro_intakes_status_check,
 ADD CONSTRAINT labpro_intakes_status_check CHECK(status IN ('submitted','converted','rejected','cancelled','superseded')),
 ADD COLUMN archived_at timestamptz,
 ADD COLUMN archived_from text CHECK(archived_from IN ('submitted','rejected')),
 ADD COLUMN replacement_batch_id uuid,
 ADD COLUMN correction_requested_at timestamptz,
 ADD COLUMN correction_reason text CHECK(correction_reason IS NULL OR length(btrim(correction_reason)) BETWEEN 1 AND 1000),
 ADD COLUMN correction_resolved_at timestamptz,
 ADD COLUMN correction_resolved_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
 ADD CONSTRAINT labpro_intakes_archive_state CHECK((status IN ('cancelled','superseded'))=(archived_at IS NOT NULL AND archived_from IS NOT NULL)),
 ADD CONSTRAINT labpro_intakes_replacement_state CHECK((status='superseded')=(replacement_batch_id IS NOT NULL)),
 ADD CONSTRAINT labpro_intakes_request_state CHECK((correction_requested_at IS NULL AND correction_reason IS NULL AND correction_resolved_at IS NULL AND correction_resolved_by IS NULL) OR (status='converted' AND correction_requested_at IS NOT NULL AND correction_reason IS NOT NULL AND ((correction_resolved_at IS NULL)=(correction_resolved_by IS NULL))));

-- No direct write privileges. Every operation checks the active employee,
-- the authorized city, the complete batch and its current state.
CREATE FUNCTION labpro_security.manage_employee_intake(target_batch uuid, expected_ids uuid[], action_name text, replacement jsonb, reason_text text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); municipality uuid:=labpro_security.employee_city(); actual_ids uuid[]; supplied_ids uuid[]; new_batch uuid; item record;
BEGIN
 IF actor IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF target_batch IS NULL OR coalesce(cardinality(expected_ids),0) NOT BETWEEN 1 AND 200 OR action_name IS NULL OR action_name NOT IN ('cancel','replace','request') THEN RAISE EXCEPTION 'Solicitação inválida'; END IF;
 PERFORM 1 FROM public.labpro_intakes WHERE submitted_by=actor AND city_id=municipality AND batch_id=target_batch ORDER BY id FOR UPDATE;
 SELECT array_agg(id ORDER BY id) INTO actual_ids FROM public.labpro_intakes WHERE submitted_by=actor AND city_id=municipality AND batch_id=target_batch;
 SELECT array_agg(x ORDER BY x) INTO supplied_ids FROM unnest(expected_ids) x;
 IF actual_ids IS NULL OR actual_ids IS DISTINCT FROM supplied_ids THEN RAISE EXCEPTION 'O atendimento mudou ou está incompleto. Atualize o histórico.'; END IF;
 IF action_name='request' THEN
  IF length(btrim(coalesce(reason_text,''))) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Informe o motivo da correção'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.labpro_intakes WHERE id=ANY(actual_ids) AND status='converted') THEN RAISE EXCEPTION 'Nenhum procedimento encaminhado à produção'; END IF;
  IF EXISTS(SELECT 1 FROM public.labpro_intakes WHERE id=ANY(actual_ids) AND correction_requested_at IS NOT NULL AND correction_resolved_at IS NULL) THEN RAISE EXCEPTION 'Já existe uma solicitação pendente'; END IF;
  UPDATE public.labpro_intakes SET correction_requested_at=now(),correction_reason=btrim(reason_text),correction_resolved_at=NULL,correction_resolved_by=NULL WHERE id=ANY(actual_ids) AND status='converted';
  RETURN;
 END IF;
 IF EXISTS(SELECT 1 FROM public.labpro_intakes WHERE id=ANY(actual_ids) AND (status NOT IN ('submitted','rejected') OR service_order_id IS NOT NULL)) THEN RAISE EXCEPTION 'Atendimento já revisado ou arquivado. Atualize o histórico.'; END IF;
 IF action_name='cancel' THEN
  UPDATE public.labpro_intakes SET archived_from=status,status='cancelled',archived_at=now() WHERE id=ANY(actual_ids);
  RETURN;
 END IF;
 IF jsonb_typeof(replacement) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Dados de correção inválidos'; END IF;
 IF jsonb_array_length(replacement) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Selecione os procedimentos'; END IF;
 new_batch:=(replacement->0->>'batch_id')::uuid;
 IF new_batch IS NULL OR new_batch=target_batch OR EXISTS(SELECT 1 FROM public.labpro_intakes WHERE submitted_by=actor AND batch_id=new_batch) THEN RAISE EXCEPTION 'Identificador de correção inválido'; END IF;
 FOR item IN SELECT * FROM jsonb_to_recordset(replacement) AS x(batch_id uuid,patient_name text,health_unit text,dentist_name text,attendance_date date,procedure_name text,notes text,patient_birth_date date,patient_document text,patient_cns text,patient_sex text) LOOP
  IF item.batch_id IS DISTINCT FROM new_batch OR NOT labpro_security.employee_options_valid(municipality,item.health_unit,item.dentist_name,item.procedure_name) OR item.patient_birth_date>current_date OR (item.procedure_name='Outro' AND length(btrim(coalesce(item.notes,'')))=0) THEN RAISE EXCEPTION 'Dados ou catálogo municipal inválidos'; END IF;
  INSERT INTO public.labpro_intakes(batch_id,submitted_by,city_id,patient_name,health_unit,dentist_name,attendance_date,procedure_name,notes,patient_birth_date,patient_document,patient_cns,patient_sex)
  VALUES(new_batch,actor,municipality,btrim(item.patient_name),btrim(item.health_unit),btrim(item.dentist_name),item.attendance_date,item.procedure_name,coalesce(item.notes,''),item.patient_birth_date,item.patient_document,item.patient_cns,item.patient_sex);
 END LOOP;
 UPDATE public.labpro_intakes SET archived_from=status,status='superseded',archived_at=now(),replacement_batch_id=new_batch WHERE id=ANY(actual_ids);
END $fn$;
REVOKE ALL ON FUNCTION labpro_security.manage_employee_intake(uuid,uuid[],text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.manage_employee_intake(uuid,uuid[],text,jsonb,text) TO authenticated;
CREATE FUNCTION public.labpro_manage_employee_intake(target_batch uuid,expected_ids uuid[],action_name text,replacement jsonb DEFAULT NULL,reason_text text DEFAULT NULL) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.manage_employee_intake(target_batch,expected_ids,action_name,replacement,reason_text) $fn$;
REVOKE ALL ON FUNCTION public.labpro_manage_employee_intake(uuid,uuid[],text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_manage_employee_intake(uuid,uuid[],text,jsonb,text) TO authenticated;

CREATE FUNCTION labpro_security.resolve_intake_request(target uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT labpro_security.approved_role('admin') THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 UPDATE public.labpro_intakes SET correction_resolved_at=now(),correction_resolved_by=auth.uid() WHERE id=target AND status='converted' AND correction_requested_at IS NOT NULL AND correction_resolved_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Solicitação já tratada ou indisponível'; END IF;
END $fn$;
REVOKE ALL ON FUNCTION labpro_security.resolve_intake_request(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.resolve_intake_request(uuid) TO authenticated;
CREATE FUNCTION public.labpro_resolve_intake_request(target uuid) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.resolve_intake_request(target) $fn$;
REVOKE ALL ON FUNCTION public.labpro_resolve_intake_request(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_resolve_intake_request(uuid) TO authenticated;
COMMIT;
