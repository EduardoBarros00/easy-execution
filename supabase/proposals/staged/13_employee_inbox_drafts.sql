BEGIN;
SET LOCAL lock_timeout='3s';
CREATE TABLE IF NOT EXISTS labpro_security.employee_notice_reads (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 event_id uuid NOT NULL REFERENCES labpro_security.dev_audit(id) ON DELETE CASCADE,
 PRIMARY KEY(user_id,event_id)
);
ALTER TABLE labpro_security.employee_notice_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON labpro_security.employee_notice_reads FROM PUBLIC,anon,authenticated;
CREATE INDEX IF NOT EXISTS labpro_employee_notice_target ON labpro_security.dev_audit(entity,target,occurred_at DESC);
CREATE OR REPLACE FUNCTION labpro_security.employee_notice_events() RETURNS TABLE(event_id uuid,batch_id uuid,occurred_at timestamptz,title text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT d.id,i.batch_id,d.occurred_at,
 CASE WHEN d.entity='service_orders' AND d.new_state->>'status'='delivered' THEN 'Entrega registrada'
 WHEN d.entity='service_orders' AND d.new_state->>'status'='cancelled' THEN 'Ordem cancelada'
 WHEN d.entity='service_orders' THEN 'Produção atualizada'
 WHEN d.new_state->>'status'='converted' THEN 'Ordem de serviço gerada'
 WHEN d.new_state->>'status'='rejected' THEN 'Atendimento recusado'
 WHEN d.new_state->>'status'='cancelled' THEN 'Atendimento cancelado'
 WHEN d.new_state->>'correction_resolved_at' IS NOT NULL AND (d.old_state->>'correction_resolved_at') IS DISTINCT FROM (d.new_state->>'correction_resolved_at') THEN 'Solicitação de correção atualizada'
 ELSE 'Atendimento atualizado' END
 FROM labpro_security.dev_audit d JOIN public.labpro_intakes i
 ON ((d.entity='labpro_intakes' AND d.target=i.id) OR (d.entity='service_orders' AND d.target=i.service_order_id))
 AND d.city_id=i.city_id
 WHERE i.submitted_by=auth.uid() AND i.city_id=labpro_security.employee_city()
 AND d.action='UPDATE' AND d.occurred_at>=now()-interval '90 days'
$fn$;
REVOKE ALL ON FUNCTION labpro_security.employee_notice_events() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION labpro_security.employee_inbox(page_number integer,mark_event uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); result jsonb;
BEGIN
 IF actor IS NULL OR labpro_security.employee_city() IS NULL OR NOT labpro_security.approved_role('employee') OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF page_number IS NULL OR page_number NOT BETWEEN 0 AND 1000000 THEN RAISE EXCEPTION 'Página inválida'; END IF;
 IF mark_event IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM labpro_security.employee_notice_events() e WHERE e.event_id=mark_event) THEN RAISE EXCEPTION 'Notificação indisponível' USING ERRCODE='42501'; END IF;
  INSERT INTO labpro_security.employee_notice_reads(user_id,event_id) VALUES(actor,mark_event) ON CONFLICT DO NOTHING;
 END IF;
 WITH events AS (SELECT e.*,r.event_id IS NOT NULL AS seen FROM labpro_security.employee_notice_events() e LEFT JOIN labpro_security.employee_notice_reads r ON r.event_id=e.event_id AND r.user_id=actor),
 selected AS (SELECT * FROM events ORDER BY occurred_at DESC,event_id DESC LIMIT 20 OFFSET page_number*20)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM events),'unread',(SELECT count(*) FROM events WHERE NOT seen),'rows',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.occurred_at DESC,s.event_id DESC) FROM selected s),'[]'::jsonb)) INTO result;
 RETURN result;
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_employee_inbox(page_number integer,mark_event uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_inbox(page_number,mark_event) $fn$;
CREATE TABLE IF NOT EXISTS labpro_security.employee_drafts (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 city_id uuid NOT NULL REFERENCES public.cities(id) ON DELETE CASCADE,
 batch_id uuid NOT NULL DEFAULT gen_random_uuid(),
 revision uuid NOT NULL DEFAULT gen_random_uuid(),
 payload jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,city_id)
);
ALTER TABLE labpro_security.employee_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON labpro_security.employee_drafts FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION labpro_security.employee_draft(operation text, expected_revision uuid DEFAULT NULL, data_payload jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); municipality uuid:=labpro_security.employee_city(); d labpro_security.employee_drafts%ROWTYPE; k text; v jsonb; saved jsonb;
BEGIN
 IF actor IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF operation IS NULL OR operation NOT IN ('read','save','delete') THEN RAISE EXCEPTION 'Operação inválida'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text||municipality::text,13));
 SELECT * INTO d FROM labpro_security.employee_drafts t WHERE t.user_id=actor AND t.city_id=municipality FOR UPDATE;
 IF d.batch_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.labpro_intakes i WHERE i.submitted_by=actor AND i.city_id=municipality AND i.batch_id=d.batch_id) THEN
 DELETE FROM labpro_security.employee_drafts t WHERE t.user_id=actor AND t.city_id=municipality; d:=NULL;
 END IF;
 IF operation='read' THEN
  IF d.batch_id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('batch_id',d.batch_id,'revision',d.revision,'payload',d.payload,'updated_at',d.updated_at);
 END IF;
 IF d.revision IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'Rascunho alterado em outra sessão. Atualize antes de continuar'; END IF;
 IF operation='delete' THEN DELETE FROM labpro_security.employee_drafts t WHERE t.user_id=actor AND t.city_id=municipality; RETURN NULL; END IF;
 IF jsonb_typeof(data_payload) IS DISTINCT FROM 'object' OR octet_length(data_payload::text)>24000 OR jsonb_typeof(data_payload->'draft') IS DISTINCT FROM 'object' OR jsonb_typeof(data_payload->'selected') IS DISTINCT FROM 'array' OR jsonb_array_length(data_payload->'selected')>200 OR coalesce(data_payload->>'step','') NOT IN ('1','2','3','4') THEN RAISE EXCEPTION 'Rascunho inválido'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(data_payload) x WHERE x NOT IN ('draft','selected','step')) THEN RAISE EXCEPTION 'Campos inválidos'; END IF;
 FOR k,v IN SELECT key,value FROM jsonb_each(data_payload->'draft') LOOP
  IF k NOT IN ('patient_birth_date','patient_document','patient_cns','patient_sex','patient_name','health_unit','dentist_name','attendance_date','notes') OR jsonb_typeof(v)<>'string' OR length(v#>>'{}')>(CASE WHEN k='notes' THEN 2000 ELSE 150 END) THEN RAISE EXCEPTION 'Campo inválido'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(data_payload->'selected') x WHERE jsonb_typeof(x)<>'string' OR length(x#>>'{}')>200) THEN RAISE EXCEPTION 'Procedimento inválido'; END IF;
 INSERT INTO labpro_security.employee_drafts(user_id,city_id,payload) VALUES(actor,municipality,data_payload)
 ON CONFLICT(user_id,city_id) DO UPDATE SET payload=excluded.payload,revision=gen_random_uuid(),updated_at=now()
 RETURNING jsonb_build_object('batch_id',batch_id,'revision',revision,'payload',payload,'updated_at',updated_at) INTO saved;
 RETURN saved;
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_employee_draft(operation text,expected_revision uuid DEFAULT NULL,data_payload jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_draft(operation,expected_revision,data_payload) $fn$;
REVOKE ALL ON FUNCTION labpro_security.employee_inbox(integer,uuid),public.labpro_employee_inbox(integer,uuid),labpro_security.employee_draft(text,uuid,jsonb),public.labpro_employee_draft(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_inbox(integer,uuid),public.labpro_employee_inbox(integer,uuid),labpro_security.employee_draft(text,uuid,jsonb),public.labpro_employee_draft(text,uuid,jsonb) TO authenticated;
COMMIT;