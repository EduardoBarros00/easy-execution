BEGIN;
SET LOCAL lock_timeout='3s';
-- Intentional public directory: only municipality label and UF, no IDs or tenant metadata.
-- The selected name/UF is a request, never an authorization.
CREATE OR REPLACE FUNCTION public.labpro_signup_municipalities() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT coalesce(jsonb_agg(jsonb_build_object('name',c.name,'uf',c.uf) ORDER BY c.name,c.uf),'[]'::jsonb)
 FROM (SELECT DISTINCT btrim(name) name,upper(btrim(uf)) uf FROM public.cities WHERE length(btrim(name)) BETWEEN 2 AND 120 AND upper(btrim(uf)) IN ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PE','PI','PR','RJ','RN','RS','RO','RR','SC','SP','SE','TO')) c
 WHERE public.labpro_portal_ready()
$fn$;
REVOKE ALL ON FUNCTION public.labpro_signup_municipalities() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_signup_municipalities() TO anon,authenticated;
-- All administrative reads run with caller's privileges and retain existing RLS.
CREATE OR REPLACE FUNCTION public.labpro_admin_dashboard(start_at timestamptz,day_key date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF start_at IS NULL OR day_key IS NULL OR abs(day_key-CURRENT_DATE)>2 OR start_at<now()-interval '32 days' OR start_at>now()-interval '28 days' THEN RAISE EXCEPTION 'Período inválido'; END IF;
 WITH f AS (SELECT kind,status,amount,coalesce(paid_at,(created_at AT TIME ZONE 'UTC')::date) AS entry_day FROM public.finance_entries WHERE created_at>=start_at),
 totals AS (SELECT coalesce(sum(amount) FILTER(WHERE kind='income' AND status='paid'),0) total_in,coalesce(sum(amount) FILTER(WHERE kind='expense' AND status='paid'),0) total_out,count(*) FILTER(WHERE kind='income' AND status='pending') pending_count,coalesce(sum(amount) FILTER(WHERE kind='income' AND status='pending'),0) pending_amount FROM f),
 orders AS (SELECT count(*) FILTER(WHERE status='pending') pending,count(*) FILTER(WHERE status='in_progress') producing,count(*) FILTER(WHERE status='delivered') delivered,count(*) FILTER(WHERE status NOT IN ('delivered','cancelled') AND expected_at<day_key) late FROM public.service_orders),
 recent AS (SELECT id,code,patient_name,expected_at,status,created_at FROM public.service_orders ORDER BY created_at DESC,id DESC LIMIT 6),
 daily AS (SELECT d::date AS chart_day,coalesce(sum(f.amount) FILTER(WHERE f.kind='income' AND f.status='paid'),0) income,coalesce(sum(f.amount) FILTER(WHERE f.kind='expense' AND f.status='paid'),0) expense FROM generate_series((day_key-13)::timestamp,day_key::timestamp,interval '1 day') d LEFT JOIN f ON f.entry_day=d::date GROUP BY d)
 SELECT jsonb_build_object('finance',to_jsonb(t),'orders',to_jsonb(o),'recent',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'code',r.code,'patient_name',r.patient_name,'expected_at',r.expected_at,'status',r.status) ORDER BY r.created_at DESC,r.id DESC) FROM recent r),'[]'::jsonb),'chart',coalesce((SELECT jsonb_agg(jsonb_build_object('date',to_char(d.chart_day,'DD/MM'),'in',d.income,'out',d.expense) ORDER BY d.chart_day) FROM daily d),'[]'::jsonb)) INTO result FROM totals t CROSS JOIN orders o;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.labpro_admin_dashboard(timestamptz,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_admin_dashboard(timestamptz,date) TO authenticated;
CREATE OR REPLACE FUNCTION public.labpro_admin_patients_page(search_text text,page_number integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE needle text:=lower(btrim(coalesce(search_text,''))); result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF length(needle)>150 OR page_number IS NULL OR page_number NOT BETWEEN 0 AND 1000000 THEN RAISE EXCEPTION 'Consulta inválida'; END IF;
 WITH matches AS (SELECT id,full_name,document,birth_date,phone,whatsapp,email,address,notes FROM public.patients p WHERE needle='' OR strpos(lower(coalesce(p.full_name,'')),needle)>0 OR strpos(lower(coalesce(p.phone,'')),needle)>0 OR strpos(lower(coalesce(p.email,'')),needle)>0 OR strpos(lower(coalesce(p.document,'')),needle)>0),
 page AS (SELECT * FROM matches ORDER BY full_name,id LIMIT 25 OFFSET page_number*25)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matches),'rows',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.full_name,p.id) FROM page p),'[]'::jsonb)) INTO result;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.labpro_admin_patients_page(text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_admin_patients_page(text,integer) TO authenticated;
COMMIT;