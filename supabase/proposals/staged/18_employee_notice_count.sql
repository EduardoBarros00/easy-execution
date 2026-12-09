BEGIN;
CREATE OR REPLACE FUNCTION labpro_security.employee_notice_count() RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR labpro_security.employee_city() IS NULL OR NOT labpro_security.approved_role('employee') OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 RETURN (SELECT count(*) FROM labpro_security.employee_notice_events() e WHERE NOT EXISTS(SELECT 1 FROM labpro_security.employee_notice_reads r WHERE r.user_id=actor AND r.event_id=e.event_id));
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_employee_notice_count() RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_notice_count() $fn$;
REVOKE ALL ON FUNCTION labpro_security.employee_notice_count(),public.labpro_employee_notice_count() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_notice_count(),public.labpro_employee_notice_count() TO authenticated;
COMMIT;