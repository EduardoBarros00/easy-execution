BEGIN;
SET LOCAL lock_timeout='3s';
-- Private implementation; public RPC wrapper is SECURITY INVOKER.
-- Scope is always derived from the authenticated session, never a supplied city/user.
CREATE OR REPLACE FUNCTION labpro_security.employee_search_page(view_mode text, search_text text, intake_status text, production_status text, date_from date, date_to date, page_number integer, exact_batch uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); municipality uuid:=labpro_security.employee_city(); needle text; result jsonb; stats jsonb;
BEGIN
 IF actor IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF view_mode IS NULL OR view_mode NOT IN ('history','production','agenda') OR intake_status IS NULL OR intake_status NOT IN ('all','submitted','converted','rejected','cancelled','superseded') OR production_status IS NULL OR production_status NOT IN ('all','pending','in_progress','delivered','cancelled') OR page_number IS NULL OR page_number NOT BETWEEN 0 AND 1000000 OR length(coalesce(search_text,''))>150 OR (date_from IS NOT NULL AND date_to IS NOT NULL AND date_from>date_to) THEN RAISE EXCEPTION 'Filtros inválidos'; END IF;
 needle:=translate(lower(btrim(coalesce(search_text,''))),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc');
 WITH matching AS (
 SELECT i.id,i.batch_id,i.created_at,o.expected_at
 FROM public.labpro_intakes i LEFT JOIN public.service_orders o ON o.id=i.service_order_id AND o.city_id=i.city_id AND i.status='converted'
 WHERE i.submitted_by=actor AND i.city_id=municipality AND (exact_batch IS NULL OR i.batch_id=exact_batch)
 AND (intake_status='all' OR i.status=intake_status)
 AND (date_from IS NULL OR i.attendance_date>=date_from) AND (date_to IS NULL OR i.attendance_date<=date_to)
 AND (view_mode='history' OR (o.id IS NOT NULL AND (production_status='all' OR o.status::text=production_status) AND (view_mode<>'agenda' OR (o.expected_at IS NOT NULL AND o.status IN ('pending','in_progress')))))
 AND (needle='' OR strpos(translate(lower(concat_ws(' ',i.patient_name,i.health_unit,i.dentist_name,i.procedure_name,to_char(i.attendance_date,'DD/MM/YYYY'),i.batch_id::text,o.code)),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),needle)>0)
 ), batches AS (
 SELECT batch_id,max(created_at) newest,min(expected_at) due FROM matching GROUP BY batch_id
 ), selected AS (
 SELECT * FROM batches ORDER BY CASE WHEN view_mode='agenda' THEN due END ASC NULLS LAST,newest DESC,batch_id DESC LIMIT 10 OFFSET page_number*10
 ), scoped AS (
 SELECT i.* FROM public.labpro_intakes i JOIN selected s ON s.batch_id=i.batch_id WHERE i.submitted_by=actor AND i.city_id=municipality
 ), safe_orders AS (
 SELECT i.id,o.code,o.status,o.updated_at,o.sent_at,o.expected_at,o.delivered_at,o.molding_date,o.wax_plan_date,o.teeth_setup_date,o.acrylization_date
 FROM scoped i JOIN public.service_orders o ON o.id=i.service_order_id AND o.city_id=i.city_id
 WHERE i.status='converted' AND (view_mode='history' OR EXISTS(SELECT 1 FROM matching m WHERE m.id=i.id))
 )
 SELECT jsonb_build_object('total',(SELECT count(*) FROM batches),
 'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'batch_id',i.batch_id,'patient_name',i.patient_name,'health_unit',i.health_unit,'dentist_name',i.dentist_name,'procedure_name',i.procedure_name,'attendance_date',i.attendance_date,'notes',i.notes,'status',i.status,'created_at',i.created_at,'patient_birth_date',i.patient_birth_date,'patient_document',i.patient_document,'patient_cns',i.patient_cns,'patient_sex',i.patient_sex,'correction_requested_at',i.correction_requested_at,'correction_resolved_at',i.correction_resolved_at,'reviewed_at',i.reviewed_at,'archived_at',i.archived_at,'replacement_batch_id',i.replacement_batch_id) ORDER BY s.newest DESC,s.batch_id DESC,i.id) FROM scoped i JOIN selected s ON s.batch_id=i.batch_id),'[]'::jsonb),
 'production',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.expected_at NULLS LAST,o.id) FROM safe_orders o),'[]'::jsonb)) INTO result;
 SELECT labpro_security.employee_overview(ARRAY[]::uuid[])->'summary' INTO stats;
 RETURN result||jsonb_build_object('summary',stats);
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_employee_search_page(view_mode text, search_text text, intake_status text, production_status text, date_from date, date_to date, page_number integer, exact_batch uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT labpro_security.employee_search_page(view_mode,search_text,intake_status,production_status,date_from,date_to,page_number,exact_batch)
$fn$;
REVOKE ALL ON FUNCTION labpro_security.employee_search_page(text,text,text,text,date,date,integer,uuid),public.labpro_employee_search_page(text,text,text,text,date,date,integer,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_search_page(text,text,text,text,date,date,integer,uuid),public.labpro_employee_search_page(text,text,text,text,date,date,integer,uuid) TO authenticated;
COMMIT;