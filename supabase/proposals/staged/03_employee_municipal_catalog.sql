-- City-scoped employee directory: no patient, financial, contact or owner columns.
-- Apply after staged 01b and 02b. Preserve all historical intake rows.
BEGIN;
SET LOCAL lock_timeout='3s';
CREATE FUNCTION labpro_security.employee_options() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE municipality uuid; result jsonb;
BEGIN
 municipality:=labpro_security.employee_city();
 IF municipality IS NULL OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Employee city not authorized'; END IF;
 SELECT jsonb_build_object(
 'city_id',c.id,'city_name',c.name,'uf',c.uf,
 'dentists',coalesce((SELECT jsonb_agg(v ORDER BY v) FROM (SELECT DISTINCT btrim(d.full_name) AS v FROM public.dentists d WHERE d.city_id=municipality AND d.active AND length(btrim(d.full_name)) BETWEEN 1 AND 150) x),'[]'::jsonb),
 'units',coalesce((SELECT jsonb_agg(v ORDER BY v) FROM (
 SELECT btrim(o.health_unit) AS v FROM public.service_orders o WHERE o.city_id=municipality AND length(btrim(o.health_unit)) BETWEEN 1 AND 150
 UNION SELECT btrim(d.clinic_name) FROM public.dentists d WHERE d.city_id=municipality AND d.active AND length(btrim(d.clinic_name)) BETWEEN 1 AND 150
 UNION SELECT btrim(cl.clinic_name) FROM public.clients cl WHERE cl.city_id=municipality AND length(btrim(cl.clinic_name)) BETWEEN 1 AND 150
 ) x),'[]'::jsonb),
 'procedures',coalesce((SELECT jsonb_agg(v ORDER BY v) FROM (
 SELECT btrim(t.name) AS v FROM public.prosthesis_types t WHERE t.city_id=municipality AND length(btrim(t.name)) BETWEEN 1 AND 200 AND btrim(t.name) NOT ILIKE 'Custo/%'
 UNION SELECT m.label FROM public.city_service_prices p JOIN (VALUES ('PT','PT superior'),('PT','PT inferior'),('PPR','PPR superior'),('PPR','PPR inferior')) m(code,label) ON p.service_code=m.code WHERE p.city_id=municipality AND p.active
 ) x),'[]'::jsonb)
 ) INTO result FROM public.cities c WHERE c.id=municipality;
 IF result IS NULL THEN RAISE EXCEPTION 'Employee city not found'; END IF;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION labpro_security.employee_options() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_options() TO authenticated;
CREATE FUNCTION public.labpro_employee_options() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $fn$ SELECT labpro_security.employee_options() $fn$;
REVOKE ALL ON FUNCTION public.labpro_employee_options() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_employee_options() TO authenticated;

CREATE FUNCTION labpro_security.employee_options_valid(expected_city uuid,unit_name text,professional_name text,procedure_label text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE options jsonb;
BEGIN
 IF expected_city IS NULL OR expected_city IS DISTINCT FROM labpro_security.employee_city() THEN RETURN false; END IF;
 options:=labpro_security.employee_options();
 RETURN coalesce((options->'procedures') ? procedure_label,false)
 AND (jsonb_array_length(options->'units')=0 OR (options->'units') ? unit_name)
 AND (jsonb_array_length(options->'dentists')=0 OR (options->'dentists') ? professional_name);
END $fn$;
REVOKE ALL ON FUNCTION labpro_security.employee_options_valid(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_options_valid(uuid,text,text,text) TO authenticated;

-- Permit named municipal catalog entries, while preserving old values.
-- The restrictive policy additionally validates every new insert against the
-- authenticated employee's current municipality (never a client-provided city).
ALTER TABLE public.labpro_intakes DROP CONSTRAINT labpro_intakes_procedure_name_check;
ALTER TABLE public.labpro_intakes ADD CONSTRAINT labpro_intakes_procedure_name_check CHECK(length(btrim(procedure_name)) BETWEEN 1 AND 200);
GRANT INSERT(city_id) ON public.labpro_intakes TO authenticated;
CREATE POLICY labpro_intakes_municipal_options ON public.labpro_intakes AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (labpro_security.employee_options_valid(city_id,health_unit,dentist_name,procedure_name));
COMMIT;
