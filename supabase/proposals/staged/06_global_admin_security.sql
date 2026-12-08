-- Global business administration; employee authorization remains municipal.
BEGIN;
SET LOCAL lock_timeout='3s';
CREATE OR REPLACE FUNCTION public.can_access_city(_city_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $fn$ SELECT labpro_security.is_admin() $fn$;
REVOKE ALL ON FUNCTION public.can_access_city(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_city(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION labpro_security.review_employee(target uuid, decision text, assigned_city uuid, staff_code text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
END $function$;
-- Retain the old RPC signatures for compatibility, but make the unsafe paths inert.
CREATE OR REPLACE FUNCTION public.set_my_city(_city_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $fn$ BEGIN RAISE EXCEPTION 'Municipality assignment requires administrative approval' USING ERRCODE='42501'; END $fn$;
CREATE OR REPLACE FUNCTION public.attach_user_to_city(_user_id uuid,_city_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $fn$ BEGIN RAISE EXCEPTION 'Legacy municipality attachment disabled' USING ERRCODE='42501'; END $fn$;
CREATE OR REPLACE FUNCTION public.bootstrap_city(_name text,_uf text) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $fn$ BEGIN RAISE EXCEPTION 'Use the authorized city registry' USING ERRCODE='42501'; END $fn$;
REVOKE ALL ON FUNCTION public.set_my_city(uuid),public.attach_user_to_city(uuid,uuid),public.bootstrap_city(text,text) FROM PUBLIC,anon,authenticated;
-- Creating a city must not change a profile, a role, or historical business data.
DROP TRIGGER IF EXISTS bootstrap_city_owner_after_insert ON public.cities;
CREATE OR REPLACE FUNCTION public.tg_bootstrap_city_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $fn$ BEGIN RETURN NEW; END $fn$;
REVOKE ALL ON FUNCTION public.tg_bootstrap_city_owner() FROM PUBLIC,anon,authenticated;
DROP POLICY IF EXISTS "own profile update" ON public.profiles;
DROP POLICY IF EXISTS "own profile insert" ON public.profiles;
DROP POLICY IF EXISTS admin_update_profiles ON public.profiles;
REVOKE INSERT,UPDATE,DELETE ON public.profiles FROM PUBLIC,anon,authenticated;
REVOKE INSERT(id,full_name,created_at,city_id,active,access_expires_at,username), UPDATE(id,full_name,created_at,city_id,active,access_expires_at,username) ON public.profiles FROM PUBLIC,anon,authenticated;
DROP POLICY IF EXISTS admin_manage_roles ON public.user_roles;
CREATE POLICY labpro_admin_read_legacy_roles ON public.user_roles FOR SELECT TO authenticated USING (labpro_security.is_admin());
REVOKE INSERT,UPDATE,DELETE ON public.user_roles FROM PUBLIC,anon,authenticated;
-- Admins manage operational bulletins regardless of creator; the existing restrictive role gates remain.
CREATE POLICY labpro_admin_all_bulletins ON public.ubs_bulletins FOR ALL TO authenticated USING (labpro_security.is_admin()) WITH CHECK (labpro_security.is_admin());
CREATE POLICY labpro_admin_all_bulletin_patients ON public.ubs_bulletin_patients FOR ALL TO authenticated USING (labpro_security.is_admin()) WITH CHECK (labpro_security.is_admin());
-- Allow administrators to view OS attachments; retain existing ownership rules for writes.
CREATE POLICY labpro_admin_read_attachments ON storage.objects FOR SELECT TO authenticated USING (bucket_id='attachments' AND labpro_security.is_admin());
COMMIT;
