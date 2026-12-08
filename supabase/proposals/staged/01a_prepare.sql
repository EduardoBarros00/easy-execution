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

CREATE POLICY labpro_access_own_read ON public.labpro_access FOR SELECT TO authenticated
USING (user_id=(SELECT auth.uid()));
CREATE POLICY labpro_access_admin_read ON public.labpro_access FOR SELECT TO authenticated
USING ((SELECT labpro_security.is_admin()) AND access_role<>'dev');

CREATE FUNCTION public.labpro_portal_ready() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT false $$;
REVOKE ALL ON FUNCTION public.labpro_portal_ready() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_portal_ready() TO anon,authenticated;
COMMIT;
