BEGIN;
SET LOCAL lock_timeout='3s';
CREATE OR REPLACE FUNCTION public.labpro_admin_report_data(report_mode text,target_city uuid DEFAULT NULL,date_from date DEFAULT NULL,date_to date DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE result jsonb; n bigint; expense_count bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF report_mode IS NULL OR report_mode NOT IN ('cities','global','pdf') OR (date_from IS NOT NULL AND date_to IS NOT NULL AND date_from>date_to) THEN RAISE EXCEPTION 'Filtros inválidos'; END IF;
 SELECT count(*) INTO n FROM public.service_orders o WHERE (report_mode='global' OR ((target_city IS NULL OR o.city_id=target_city) AND (date_from IS NULL OR coalesce(o.delivered_at,(o.created_at AT TIME ZONE 'UTC')::date)>=date_from) AND (date_to IS NULL OR coalesce(o.delivered_at,(o.created_at AT TIME ZONE 'UTC')::date)<=date_to))) AND (report_mode<>'pdf' OR (o.city_id IS NOT NULL AND o.status<>'cancelled'));
 IF n>(CASE WHEN report_mode='pdf' THEN 2000 ELSE 10000 END) THEN RAISE EXCEPTION 'Relatório muito amplo. Selecione um município e período menor.'; END IF;
 WITH selected AS MATERIALIZED (
 SELECT o.id,o.code,o.status,o.patient_name,o.contractor_name,o.dentist_name,o.technician_id,o.price,o.cost,o.created_at,o.delivered_at,o.expected_at,o.molding_date,o.wax_plan_date,o.teeth_setup_date,o.acrylization_date,o.sent_at,o.prosthesis_type_id,o.city_id,o.health_unit,o.service_type FROM public.service_orders o
 WHERE (report_mode='global' OR ((target_city IS NULL OR o.city_id=target_city) AND (date_from IS NULL OR coalesce(o.delivered_at,(o.created_at AT TIME ZONE 'UTC')::date)>=date_from) AND (date_to IS NULL OR coalesce(o.delivered_at,(o.created_at AT TIME ZONE 'UTC')::date)<=date_to))) AND (report_mode<>'pdf' OR (o.city_id IS NOT NULL AND o.status<>'cancelled'))
 ), costs AS MATERIALIZED (SELECT e.id,e.os_id,e.description,e.amount FROM public.os_expenses e JOIN selected s ON s.id=e.os_id WHERE report_mode<>'pdf' LIMIT 50001)
 SELECT count(*) INTO expense_count FROM costs;
 IF expense_count>50000 THEN RAISE EXCEPTION 'Relatório com muitas despesas. Reduza o período.'; END IF;
 WITH selected AS MATERIALIZED (
 SELECT o.id,o.code,o.status,o.patient_name,o.contractor_name,o.dentist_name,o.technician_id,o.price,o.cost,o.created_at,o.delivered_at,o.expected_at,o.molding_date,o.wax_plan_date,o.teeth_setup_date,o.acrylization_date,o.sent_at,o.prosthesis_type_id,o.city_id,o.health_unit,o.service_type FROM public.service_orders o
 WHERE (report_mode='global' OR ((target_city IS NULL OR o.city_id=target_city) AND (date_from IS NULL OR coalesce(o.delivered_at,(o.created_at AT TIME ZONE 'UTC')::date)>=date_from) AND (date_to IS NULL OR coalesce(o.delivered_at,(o.created_at AT TIME ZONE 'UTC')::date)<=date_to))) AND (report_mode<>'pdf' OR (o.city_id IS NOT NULL AND o.status<>'cancelled'))
 ), costs AS (SELECT e.id,e.os_id,e.description,e.amount FROM public.os_expenses e JOIN selected s ON s.id=e.os_id WHERE report_mode<>'pdf'),
 prot AS (SELECT t.id,t.full_name,t.specialty FROM public.technicians t WHERE EXISTS(SELECT 1 FROM selected s WHERE s.technician_id=t.id)),
 types AS (SELECT t.id,t.name FROM public.prosthesis_types t WHERE EXISTS(SELECT 1 FROM selected s WHERE s.prosthesis_type_id=t.id)),
 cities AS (SELECT c.id,c.name,c.uf FROM public.cities c),
 prices AS (SELECT p.city_id,p.service_code,p.unit_price FROM public.city_service_prices p WHERE report_mode='pdf' AND p.active AND (target_city IS NULL OR p.city_id=target_city)),
 global_stats AS (SELECT count(*) orders,count(DISTINCT coalesce(nullif(btrim(contractor_name),''),'— Sem contratante —')) contractors FROM public.service_orders),
 finance AS (SELECT coalesce(sum(amount) FILTER(WHERE kind='income' AND status='paid'),0) income,coalesce(sum(amount) FILTER(WHERE kind='expense' AND status='paid'),0) expense FROM public.finance_entries)
 SELECT jsonb_build_object('os',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at DESC,s.id DESC) FROM selected s),'[]'::jsonb),'expenses',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM costs e),'[]'::jsonb),'prot',coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM prot t),'[]'::jsonb),'types',coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM types t),'[]'::jsonb),'cities',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.name,c.id) FROM cities c),'[]'::jsonb),'prices',coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM prices p),'[]'::jsonb),'summary',jsonb_build_object('orders',g.orders,'contractors',g.contractors,'technicians',(SELECT count(*) FROM public.technicians),'income',f.income,'expense',f.expense)) INTO result FROM global_stats g CROSS JOIN finance f;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.labpro_admin_report_data(text,uuid,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_admin_report_data(text,uuid,date,date) TO authenticated;
-- B-tree indexes match the exact predicates and stable ordering of the new pages.
CREATE INDEX IF NOT EXISTS labpro_os_created_page_idx ON public.service_orders(created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS labpro_fin_created_page_idx ON public.finance_entries(created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS labpro_fin_kind_status_page_idx ON public.finance_entries(kind,status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS labpro_patients_name_page_idx ON public.patients(full_name,id);
CREATE INDEX IF NOT EXISTS labpro_intakes_city_actor_page_idx ON public.labpro_intakes(submitted_by,city_id,created_at DESC,batch_id);
CREATE INDEX IF NOT EXISTS labpro_os_city_report_date_idx ON public.service_orders(city_id,(coalesce(delivered_at,(created_at AT TIME ZONE 'UTC')::date)));
COMMIT;