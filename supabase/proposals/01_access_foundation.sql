-- LABPRO: proposta de migração 01 (NÃO executar automaticamente).
-- Requer banco isolado, revisão das dependências e backup restaurável.
-- Nenhum registro antigo é apagado ou reatribuído.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE SCHEMA labpro_security;
REVOKE ALL ON SCHEMA labpro_security FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA labpro_security TO authenticated;

CREATE TABLE public.labpro_access (
  id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  access_role text NOT NULL DEFAULT 'employee' CHECK (access_role IN ('admin','employee','dev')),
  approval_status text NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending','approved','rejected','suspended')),
  city_id uuid REFERENCES public.cities(id) ON DELETE RESTRICT,
  employee_code text UNIQUE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  CHECK (employee_code IS NULL OR (employee_code = lower(btrim(employee_code)) AND length(employee_code) BETWEEN 1 AND 80)),
  CHECK (approval_status <> 'approved' OR access_role <> 'employee' OR (city_id IS NOT NULL AND employee_code IS NOT NULL))
);
ALTER TABLE public.labpro_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.labpro_access FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.labpro_access TO authenticated;

-- Preserve identities and existing administrator assignments. Existing ordinary
-- accounts must be reviewed without removing their historical records.
INSERT INTO public.labpro_access(user_id,access_role,approval_status,city_id,requested_at)
SELECT p.id,
       CASE WHEN EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='admin') THEN 'admin' ELSE 'employee' END,
       CASE WHEN p.active AND (p.access_expires_at IS NULL OR p.access_expires_at > now()) AND u.email_confirmed_at IS NOT NULL
         AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='admin') THEN 'approved' ELSE 'pending' END,
       p.city_id,p.created_at
FROM public.profiles p JOIN auth.users u ON u.id=p.id;

DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.labpro_access WHERE access_role='admin' AND approval_status='approved')
 THEN RAISE EXCEPTION 'No confirmed active administrator; abort migration'; END IF;
 IF (SELECT count(*) FROM public.labpro_access) <> (SELECT count(*) FROM auth.users)
 THEN RAISE EXCEPTION 'Account/profile discrepancy; abort migration'; END IF;
END $$;

CREATE FUNCTION labpro_security.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS(
 SELECT 1 FROM public.labpro_access a JOIN public.profiles p ON p.id=a.user_id
 JOIN auth.users u ON u.id=a.user_id
 WHERE a.user_id=(SELECT auth.uid()) AND a.access_role='admin' AND a.approval_status='approved'
 AND p.active AND (p.access_expires_at IS NULL OR p.access_expires_at>now())
 AND u.email_confirmed_at IS NOT NULL
) $$;
REVOKE ALL ON FUNCTION labpro_security.is_admin() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.is_admin() TO authenticated;

-- Legacy profile and login-event reads must never reveal the DEV identity.
CREATE FUNCTION labpro_security.is_non_dev(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.labpro_access a WHERE a.user_id=target AND a.access_role<>'dev') $$;
REVOKE ALL ON FUNCTION labpro_security.is_non_dev(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.is_non_dev(uuid) TO authenticated;
CREATE POLICY labpro_profile_read_gate ON public.profiles AS RESTRICTIVE FOR SELECT TO authenticated
USING (id=auth.uid() OR (labpro_security.is_admin() AND labpro_security.is_non_dev(id)));
CREATE POLICY labpro_login_read_gate ON public.login_events AS RESTRICTIVE FOR SELECT TO authenticated
USING (user_id=auth.uid() OR (labpro_security.is_admin() AND labpro_security.is_non_dev(user_id)));
CREATE POLICY labpro_roles_read_gate ON public.user_roles AS RESTRICTIVE FOR SELECT TO authenticated
USING (user_id=auth.uid() OR (labpro_security.is_admin() AND labpro_security.is_non_dev(user_id)));

CREATE POLICY labpro_access_own_read ON public.labpro_access FOR SELECT TO authenticated
USING (user_id=(SELECT auth.uid()));
CREATE POLICY labpro_access_admin_read ON public.labpro_access FOR SELECT TO authenticated
USING ((SELECT labpro_security.is_admin()) AND access_role<>'dev');

-- Prevent old username-based privilege escalation. Keep original trigger
-- definitions in the catalog/backup, but disable their execution.
ALTER TABLE public.profiles DISABLE TRIGGER apply_ciciane_admin_profile_defaults_trigger;
ALTER TABLE public.profiles DISABLE TRIGGER ensure_ciciane_admin_role_trigger;
REVOKE EXECUTE ON FUNCTION public.apply_ciciane_admin_profile_defaults() FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.ensure_ciciane_admin_role() FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.is_ciciane_admin_user(uuid) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.bootstrap_city(text,text) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.set_my_city(uuid) FROM PUBLIC,anon,authenticated;

-- Signup only creates an identity and a pending access request; no city
-- assignment, automatic admin role, price catalog, or finance seed.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$ BEGIN
 INSERT INTO public.profiles(id,full_name,active)
 VALUES (NEW.id,left(coalesce(nullif(btrim(NEW.raw_user_meta_data->>'full_name'),''),NEW.email),150),false);
 INSERT INTO public.labpro_access(user_id) VALUES (NEW.id);
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT labpro_security.is_admin() $$;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- Existing RLS/RPCs must no longer infer financial access from employee city.
CREATE OR REPLACE FUNCTION public.get_user_city_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT p.city_id FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND labpro_security.is_admin() $$;
CREATE OR REPLACE FUNCTION public.can_access_city(_city_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT labpro_security.is_admin() AND _city_id IS NOT NULL AND _city_id=public.get_user_city_id() $$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT CASE
 WHEN auth.uid() IS NULL OR (_user_id<>auth.uid() AND NOT labpro_security.is_admin()) THEN false
 WHEN _role='admin'::public.app_role THEN EXISTS(
 SELECT 1 FROM public.labpro_access a JOIN public.profiles p ON p.id=a.user_id JOIN auth.users u ON u.id=a.user_id
 WHERE a.user_id=_user_id AND a.access_role='admin' AND a.approval_status='approved'
 AND p.active AND (p.access_expires_at IS NULL OR p.access_expires_at>now()) AND u.email_confirmed_at IS NOT NULL)
 ELSE false END $$;

-- Remove legacy anonymous city directory only at coordinated cutover.
-- The new login does not request a city before authentication.
DROP POLICY IF EXISTS "public read cities" ON public.cities;

-- Restrictive policies AND existing permissive policies. Preserve old
-- administrator visibility and financial behavior; do not expose these tables
-- to employees, developers, anonymous visitors or pending accounts.
DO $$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['cities','city_service_prices','clients','dentists','finance_categories','finance_entries','os_expenses','patients','prosthesis_types','service_order_history','service_order_patients','service_order_photos','service_orders','suppliers','technicians','ubs_bulletin_patients','ubs_bulletins'] LOOP
  EXECUTE format('CREATE POLICY labpro_admin_gate ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT labpro_security.is_admin())) WITH CHECK ((SELECT labpro_security.is_admin()))',tbl);
  EXECUTE format('CREATE POLICY labpro_anon_gate ON public.%I AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false)',tbl);
 END LOOP;
END $$;

-- Sensitive profile changes must come from trusted server functions.
REVOKE INSERT,UPDATE,DELETE ON public.profiles FROM anon,authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.user_roles FROM PUBLIC,anon,authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.profiles FROM PUBLIC;
-- Remove explicit column grants too, if present, not just table-level grants.
DO $$
DECLARE c record;
BEGIN
 FOR c IN SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('profiles','user_roles') LOOP
  EXECUTE format('REVOKE INSERT (%I), UPDATE (%I) ON public.%I FROM PUBLIC,anon,authenticated',c.column_name,c.column_name,c.table_name);
 END LOOP;
END $$;
-- This summary RPC is SECURITY DEFINER: restrict by admin gate in its
-- existing body (both is_admin and get_user_city_id now deny non-admins).
REVOKE EXECUTE ON FUNCTION public.get_city_values_summary() FROM PUBLIC,anon;
REVOKE EXECUTE ON FUNCTION public.profile_has_active_access(uuid) FROM PUBLIC,anon,authenticated;
CREATE POLICY labpro_attachment_gate ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
USING (bucket_id<>'attachments' OR (SELECT labpro_security.is_admin()))
WITH CHECK (bucket_id<>'attachments' OR (SELECT labpro_security.is_admin()));

-- Admin review performs all updates atomically, without changing ownership
-- or city of any existing order/financial record. DEV cannot be assigned,
-- changed or suspended via this function.
CREATE FUNCTION labpro_security.review_employee(target uuid, decision text, assigned_city uuid, staff_code text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE a public.labpro_access%ROWTYPE; normalized text;
BEGIN
 IF NOT labpro_security.is_admin() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Forbidden'; END IF;
 SELECT * INTO a FROM public.labpro_access WHERE user_id=target FOR UPDATE;
 IF NOT FOUND OR a.access_role<>'employee' OR target=auth.uid() THEN RAISE EXCEPTION 'Invalid employee'; END IF;
 IF decision NOT IN ('approved','rejected','suspended') OR decision IS NULL THEN RAISE EXCEPTION 'Invalid decision'; END IF;
 normalized:=lower(btrim(staff_code));
 IF decision='approved' THEN
  IF assigned_city IS NULL OR NOT EXISTS(SELECT 1 FROM public.cities WHERE id=assigned_city) THEN RAISE EXCEPTION 'Invalid city'; END IF;
  IF normalized IS NULL OR length(normalized) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'Employee identifier required'; END IF;
  IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=target AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Email not confirmed'; END IF;
  UPDATE public.labpro_access SET approval_status=decision,city_id=assigned_city,employee_code=normalized,reviewed_by=auth.uid(),reviewed_at=now() WHERE user_id=target;
  UPDATE public.profiles SET active=true,city_id=assigned_city WHERE id=target;
 ELSE
  UPDATE public.labpro_access SET approval_status=decision,reviewed_by=auth.uid(),reviewed_at=now() WHERE user_id=target;
  UPDATE public.profiles SET active=false WHERE id=target;
 END IF;
END $$;
REVOKE ALL ON FUNCTION labpro_security.review_employee(uuid,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.review_employee(uuid,text,uuid,text) TO authenticated;
CREATE FUNCTION public.labpro_review_employee(target uuid, decision text, assigned_city uuid DEFAULT NULL, staff_code text DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT labpro_security.review_employee(target,decision,assigned_city,staff_code) $$;
REVOKE ALL ON FUNCTION public.labpro_review_employee(uuid,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_review_employee(uuid,text,uuid,text) TO authenticated;

-- IMPORTANT: before activation, replace legacy server administration
-- endpoints (service_role bypasses RLS), secure PDF, implement portal
-- guards and test storage/API/RPC permissions in isolated environment.
COMMIT;
