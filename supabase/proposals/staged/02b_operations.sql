-- Candidate 02: apply ONLY after candidate 01 in isolated test database.
BEGIN;
SET LOCAL lock_timeout='3s';
CREATE FUNCTION labpro_security.approved_role(expected text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT (expected='admin' AND labpro_security.is_owner()) OR EXISTS(
 SELECT 1 FROM public.labpro_access a JOIN public.profiles p ON p.id=a.user_id
 JOIN auth.users u ON u.id=a.user_id
 WHERE a.user_id=auth.uid() AND a.access_role=expected AND a.approval_status='approved'
 AND p.active AND (p.access_expires_at IS NULL OR p.access_expires_at>now())
 AND u.email_confirmed_at IS NOT NULL
 AND (expected<>'dev' OR coalesce(auth.jwt()->>'aal','')='aal2')
) $$;
REVOKE ALL ON FUNCTION labpro_security.approved_role(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.approved_role(text) TO authenticated;

-- The DEV identity is provisioned privately by a database operator after
-- confirmation, never via a public signup or admin endpoint.
CREATE UNIQUE INDEX IF NOT EXISTS labpro_single_dev ON public.labpro_access ((access_role)) WHERE access_role='dev';

CREATE FUNCTION labpro_security.employee_city() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT a.city_id FROM public.labpro_access a
 WHERE a.user_id=auth.uid() AND labpro_security.approved_role('employee') $$;
REVOKE ALL ON FUNCTION labpro_security.employee_city() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_city() TO authenticated;

-- New submissions are separate from the legacy OS and financial tables.
-- One row per procedure; same batch groups several procedures for one visit.
CREATE TABLE public.labpro_intakes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 batch_id uuid NOT NULL,
 submitted_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
 city_id uuid NOT NULL DEFAULT labpro_security.employee_city() REFERENCES public.cities(id) ON DELETE RESTRICT,
 patient_name text NOT NULL CHECK(length(btrim(patient_name)) BETWEEN 1 AND 150),
 health_unit text NOT NULL CHECK(length(btrim(health_unit)) BETWEEN 1 AND 150),
 dentist_name text NOT NULL CHECK(length(btrim(dentist_name)) BETWEEN 1 AND 150),
 attendance_date date NOT NULL,
 procedure_name text NOT NULL CHECK(procedure_name IN ('PT superior','PT inferior','PPR superior','PPR inferior','Reembasamento','Conserto de prótese','Acrilização','Outro')),
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=2000),
 status text NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','converted','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz,
 reviewed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
 service_order_id uuid UNIQUE REFERENCES public.service_orders(id) ON DELETE RESTRICT,
 UNIQUE(submitted_by,batch_id,procedure_name),
 CHECK((status='converted')=(service_order_id IS NOT NULL))
);
CREATE INDEX labpro_intakes_owner_date ON public.labpro_intakes(submitted_by,created_at DESC);
CREATE INDEX labpro_intakes_status_date ON public.labpro_intakes(status,created_at DESC);
ALTER TABLE public.labpro_intakes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.labpro_intakes FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.labpro_intakes TO authenticated;
GRANT INSERT(batch_id,patient_name,health_unit,dentist_name,attendance_date,procedure_name,notes) ON public.labpro_intakes TO authenticated;
CREATE POLICY labpro_intakes_read ON public.labpro_intakes FOR SELECT TO authenticated
USING (labpro_security.approved_role('admin') OR (labpro_security.approved_role('employee') AND submitted_by=auth.uid() AND city_id=labpro_security.employee_city()));
CREATE POLICY labpro_intakes_insert ON public.labpro_intakes FOR INSERT TO authenticated
WITH CHECK (labpro_security.approved_role('employee') AND submitted_by=auth.uid() AND city_id=labpro_security.employee_city() AND status='submitted' AND service_order_id IS NULL AND reviewed_by IS NULL AND reviewed_at IS NULL);

-- Admin creates the real OS through the existing workflow, then links it.
-- Lock the intake row, enforce same city and patient, one OS per intake.
-- Never recalculate historical financial values or create OS automatically.
CREATE FUNCTION labpro_security.review_intake(target uuid, decision text, order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE a public.labpro_intakes%ROWTYPE;
BEGIN
 IF NOT labpro_security.approved_role('admin') THEN RAISE EXCEPTION 'Forbidden'; END IF;
 SELECT * INTO a FROM public.labpro_intakes WHERE id=target FOR UPDATE;
 IF NOT FOUND OR a.status<>'submitted' THEN RAISE EXCEPTION 'Atendimento não está pendente'; END IF;
 IF decision='converted' THEN
  IF order_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.service_orders o WHERE o.id=order_id AND o.city_id=a.city_id AND lower(btrim(o.patient_name))=lower(btrim(a.patient_name)) AND o.status<>'cancelled') THEN
   RAISE EXCEPTION 'OS deve corresponder ao paciente e município'; END IF;
 ELSIF decision='rejected' THEN
  IF order_id IS NOT NULL THEN RAISE EXCEPTION 'Vínculo inválido'; END IF;
 ELSE RAISE EXCEPTION 'Decisão inválida'; END IF;
 UPDATE public.labpro_intakes SET status=decision,service_order_id=order_id,reviewed_by=auth.uid(),reviewed_at=now() WHERE id=target;
END $$;
REVOKE ALL ON FUNCTION labpro_security.review_intake(uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.review_intake(uuid,text,uuid) TO authenticated;
CREATE FUNCTION public.labpro_review_intake(target uuid,decision text,order_id uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT labpro_security.review_intake(target,decision,order_id) $$;
REVOKE ALL ON FUNCTION public.labpro_review_intake(uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_review_intake(uuid,text,uuid) TO authenticated;

-- Support chats: only requester and privately provisioned DEV with aal2.
CREATE TABLE public.labpro_support_tickets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 requester_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
 subject text NOT NULL CHECK(length(btrim(subject)) BETWEEN 1 AND 150),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.labpro_support_messages(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL REFERENCES public.labpro_support_tickets(id) ON DELETE RESTRICT,
 sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
 body text NOT NULL CHECK(length(btrim(body)) BETWEEN 1 AND 4000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX labpro_support_message_ticket ON public.labpro_support_messages(ticket_id,created_at,id);
CREATE INDEX labpro_support_requester ON public.labpro_support_tickets(requester_id,created_at DESC);
ALTER TABLE public.labpro_support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labpro_support_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.labpro_support_tickets,public.labpro_support_messages FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.labpro_support_tickets,public.labpro_support_messages TO authenticated;
GRANT INSERT(subject) ON public.labpro_support_tickets TO authenticated;
GRANT UPDATE(status) ON public.labpro_support_tickets TO authenticated;
GRANT INSERT(ticket_id,body) ON public.labpro_support_messages TO authenticated;
CREATE FUNCTION labpro_security.can_request_support() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT labpro_security.approved_role('admin') OR labpro_security.approved_role('employee') $$;
REVOKE ALL ON FUNCTION labpro_security.can_request_support() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.can_request_support() TO authenticated;
CREATE POLICY labpro_ticket_read ON public.labpro_support_tickets FOR SELECT TO authenticated
USING (labpro_security.approved_role('dev') OR (labpro_security.can_request_support() AND requester_id=auth.uid()));
CREATE POLICY labpro_ticket_insert ON public.labpro_support_tickets FOR INSERT TO authenticated
WITH CHECK (labpro_security.can_request_support() AND requester_id=auth.uid() AND status='open');
CREATE POLICY labpro_ticket_close ON public.labpro_support_tickets FOR UPDATE TO authenticated
USING (labpro_security.approved_role('dev') AND status='open')
WITH CHECK (labpro_security.approved_role('dev') AND status='closed');
CREATE POLICY labpro_message_read ON public.labpro_support_messages FOR SELECT TO authenticated
USING (EXISTS(SELECT 1 FROM public.labpro_support_tickets t WHERE t.id=ticket_id));
CREATE POLICY labpro_message_insert ON public.labpro_support_messages FOR INSERT TO authenticated
WITH CHECK (sender_id=auth.uid() AND EXISTS(SELECT 1 FROM public.labpro_support_tickets t WHERE t.id=ticket_id AND t.status='open'));
-- Realtime events only for these RLS-protected tables, not finance.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
  IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='labpro_support_tickets') THEN
   ALTER PUBLICATION supabase_realtime ADD TABLE public.labpro_support_tickets;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='labpro_support_messages') THEN
   ALTER PUBLICATION supabase_realtime ADD TABLE public.labpro_support_messages;
  END IF;
 END IF;
END $$;

-- Restrict legacy invoker RPC: its existing RLS still applies.
REVOKE EXECUTE ON FUNCTION public.replace_os_expenses(uuid,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.replace_os_expenses(uuid,uuid,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.labpro_portal_ready() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT true $$;
COMMIT;
