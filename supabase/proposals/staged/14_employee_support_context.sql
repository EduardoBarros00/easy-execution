BEGIN;
SET LOCAL lock_timeout='3s';
ALTER TABLE public.labpro_support_tickets ADD COLUMN IF NOT EXISTS intake_batch_id uuid;
-- At most one open linked conversation per employee and protocol.
CREATE UNIQUE INDEX IF NOT EXISTS labpro_support_open_batch ON public.labpro_support_tickets(requester_id,intake_batch_id) WHERE status='open' AND intake_batch_id IS NOT NULL;
CREATE OR REPLACE FUNCTION labpro_security.guard_support_context() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.intake_batch_id IS DISTINCT FROM OLD.intake_batch_id OR NEW.requester_id IS DISTINCT FROM OLD.requester_id OR NEW.subject IS DISTINCT FROM OLD.subject THEN RAISE EXCEPTION 'Identificação do chamado não pode ser alterada' USING ERRCODE='42501'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.intake_batch_id IS NOT NULL THEN
  IF auth.uid() IS NULL OR NEW.requester_id IS DISTINCT FROM auth.uid() OR NOT labpro_security.approved_role('employee') OR NOT public.labpro_portal_ready() OR NOT EXISTS(SELECT 1 FROM public.labpro_intakes i WHERE i.batch_id=NEW.intake_batch_id AND i.submitted_by=auth.uid() AND i.city_id=labpro_security.employee_city()) THEN RAISE EXCEPTION 'Atendimento não autorizado' USING ERRCODE='42501'; END IF;
  NEW.subject:='Atendimento '||NEW.intake_batch_id::text;
 END IF;
 RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS labpro_support_context_guard ON public.labpro_support_tickets;
CREATE TRIGGER labpro_support_context_guard BEFORE INSERT OR UPDATE ON public.labpro_support_tickets FOR EACH ROW EXECUTE FUNCTION labpro_security.guard_support_context();
REVOKE ALL ON FUNCTION labpro_security.guard_support_context() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION labpro_security.employee_support_ticket(target_batch uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); municipality uuid:=labpro_security.employee_city(); ticket uuid;
BEGIN
 IF actor IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') OR NOT public.labpro_portal_ready() OR target_batch IS NULL OR NOT EXISTS(SELECT 1 FROM public.labpro_intakes i WHERE i.batch_id=target_batch AND i.submitted_by=actor AND i.city_id=municipality) THEN RAISE EXCEPTION 'Atendimento não autorizado' USING ERRCODE='42501'; END IF;
 INSERT INTO public.labpro_support_tickets(requester_id,subject,intake_batch_id) VALUES(actor,'Atendimento '||target_batch::text,target_batch)
 ON CONFLICT(requester_id,intake_batch_id) WHERE status='open' AND intake_batch_id IS NOT NULL DO NOTHING RETURNING id INTO ticket;
 IF ticket IS NULL THEN SELECT t.id INTO ticket FROM public.labpro_support_tickets t WHERE t.requester_id=actor AND t.intake_batch_id=target_batch AND t.status='open'; END IF;
 IF ticket IS NULL THEN RAISE EXCEPTION 'Conversa indisponível. Tente novamente'; END IF;
 RETURN ticket;
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_employee_support_ticket(target_batch uuid) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_support_ticket(target_batch) $fn$;
REVOKE ALL ON FUNCTION public.labpro_employee_support_ticket(uuid),labpro_security.employee_support_ticket(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_employee_support_ticket(uuid),labpro_security.employee_support_ticket(uuid) TO authenticated;
COMMIT;