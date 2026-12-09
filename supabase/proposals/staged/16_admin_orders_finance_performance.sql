BEGIN;
SET LOCAL lock_timeout='3s';
CREATE OR REPLACE FUNCTION public.labpro_admin_orders_page(search_text text,page_number integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE needle text:=lower(btrim(coalesce(search_text,''))); result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF length(needle)>150 OR page_number IS NULL OR page_number NOT BETWEEN 0 AND 1000000 THEN RAISE EXCEPTION 'Consulta inválida'; END IF;
 WITH matches AS (SELECT o.* FROM public.service_orders o WHERE needle='' OR strpos(lower(coalesce(o.code,'')),needle)>0 OR strpos(lower(coalesce(o.patient_name,'')),needle)>0),
 selected AS (SELECT * FROM matches ORDER BY created_at DESC,id DESC LIMIT 25 OFFSET page_number*25),
 costs AS (SELECT e.os_id,sum(e.amount) amount FROM public.os_expenses e JOIN selected s ON s.id=e.os_id GROUP BY e.os_id)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matches),'rows',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at DESC,s.id DESC) FROM selected s),'[]'::jsonb),'expenses',coalesce((SELECT jsonb_object_agg(os_id,amount) FROM costs),'{}'::jsonb)) INTO result;
 RETURN result;
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_admin_order_units(target_city uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(u ORDER BY u) FROM (SELECT DISTINCT btrim(health_unit) u FROM public.service_orders WHERE city_id=target_city AND btrim(health_unit)<>'') x),'[]'::jsonb);
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_admin_finance_summary() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 WITH orders AS (SELECT o.id,o.created_at,o.status,o.client_id,o.technician_id,coalesce(o.price,0) revenue,coalesce(o.cost,0) cost,coalesce(nullif(o.contractor_name,''),nullif(c.contractor_name,''),nullif(c.dentist_name,''),'Sem contratante') contractor,coalesce(nullif(o.dentist_name,''),nullif(c.dentist_name,''),'—') dentist,coalesce(t.full_name,'Sem protético') tech_name FROM public.service_orders o LEFT JOIN public.clients c ON c.id=o.client_id LEFT JOIN public.technicians t ON t.id=o.technician_id),
 totals AS (SELECT coalesce(sum(revenue),0) revenue,coalesce(sum(cost),0) cost FROM orders),
 tech AS (SELECT technician_id id,tech_name name,count(*) count,sum(cost) cost,sum(revenue) revenue FROM orders GROUP BY technician_id,tech_name),
 contractor AS (SELECT client_id id,contractor,(array_agg(dentist ORDER BY created_at DESC,orders.id DESC))[1] dentist,count(*) count,sum(revenue) revenue,sum(cost) cost FROM orders GROUP BY client_id,contractor),
 supplier AS (SELECT coalesce(nullif(description,''),'Despesa') name,count(*) count,sum(amount) total,avg(amount) avg FROM public.finance_entries WHERE kind='expense' GROUP BY 1),
 situations AS (SELECT status,count(*) count,sum(cost) cost,sum(revenue) revenue FROM orders GROUP BY status)
 SELECT jsonb_build_object('revenue',t.revenue,'cost',t.cost,'supplierExpense',coalesce((SELECT sum(total) FROM supplier),0),'byTech',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.cost DESC) FROM tech x),'[]'::jsonb),'byContractor',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.revenue DESC) FROM contractor x),'[]'::jsonb),'bySupplier',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.total DESC) FROM supplier x),'[]'::jsonb),'byStatus',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.status) FROM situations x),'[]'::jsonb)) INTO result FROM totals t;
 RETURN result;
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_admin_finance_page(page_number integer,entry_kind text DEFAULT 'all',entry_status text DEFAULT 'all') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF page_number IS NULL OR page_number NOT BETWEEN 0 AND 1000000 OR entry_kind IS NULL OR entry_kind NOT IN ('all','income','expense') OR entry_status IS NULL OR entry_status NOT IN ('all','paid','pending') THEN RAISE EXCEPTION 'Consulta inválida'; END IF;
 WITH matches AS (SELECT id,created_at,description,kind,status,amount FROM public.finance_entries WHERE (entry_kind='all' OR kind::text=entry_kind) AND (entry_status='all' OR status::text=entry_status)),
 selected AS (SELECT * FROM matches ORDER BY created_at DESC,id DESC LIMIT 20 OFFSET page_number*20)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matches),'rows',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at DESC,s.id DESC) FROM selected s),'[]'::jsonb)) INTO result;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.labpro_admin_orders_page(text,integer),public.labpro_admin_order_units(uuid),public.labpro_admin_finance_summary(),public.labpro_admin_finance_page(integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.labpro_admin_orders_page(text,integer),public.labpro_admin_order_units(uuid),public.labpro_admin_finance_summary(),public.labpro_admin_finance_page(integer,text,text) TO authenticated;
COMMIT;