BEGIN;
SET LOCAL lock_timeout='3s';
CREATE TABLE labpro_security.dev_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), occurred_at timestamptz NOT NULL DEFAULT now(),
 actor uuid, entity text NOT NULL, target uuid NOT NULL, city_id uuid, action text NOT NULL,
 old_state jsonb, new_state jsonb
);
ALTER TABLE labpro_security.dev_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON labpro_security.dev_audit FROM PUBLIC,anon,authenticated;
CREATE INDEX dev_audit_time ON labpro_security.dev_audit(occurred_at DESC);
CREATE FUNCTION labpro_security.dev_record_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE oldj jsonb; newj jsonb; before_state jsonb; after_state jsonb; target_id uuid; municipality uuid; actor_id uuid:=auth.uid();
BEGIN
 IF TG_OP<>'INSERT' THEN oldj:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN newj:=to_jsonb(NEW); END IF;
 IF TG_TABLE_NAME='labpro_access' THEN
  target_id:=coalesce(newj->>'user_id',oldj->>'user_id')::uuid;
  before_state:=CASE WHEN oldj IS NOT NULL THEN jsonb_build_object('role',oldj->>'access_role','status',oldj->>'approval_status','city_id',oldj->>'city_id') END;
  after_state:=CASE WHEN newj IS NOT NULL THEN jsonb_build_object('role',newj->>'access_role','status',newj->>'approval_status','city_id',newj->>'city_id') END;
 ELSIF TG_TABLE_NAME='profiles' THEN
  target_id:=coalesce(newj->>'id',oldj->>'id')::uuid;
  before_state:=CASE WHEN oldj IS NOT NULL THEN jsonb_build_object('active',oldj->'active','expires',oldj->'access_expires_at','city_id',oldj->'city_id') END;
  after_state:=CASE WHEN newj IS NOT NULL THEN jsonb_build_object('active',newj->'active','expires',newj->'access_expires_at','city_id',newj->'city_id') END;
 ELSIF TG_TABLE_NAME IN ('labpro_intakes','service_orders','labpro_support_tickets') THEN
  target_id:=coalesce(newj->>'id',oldj->>'id')::uuid;
  before_state:=CASE WHEN oldj IS NOT NULL THEN jsonb_build_object('status',oldj->>'status','correction_requested_at',oldj->'correction_requested_at','correction_resolved_at',oldj->'correction_resolved_at') END;
  after_state:=CASE WHEN newj IS NOT NULL THEN jsonb_build_object('status',newj->>'status','correction_requested_at',newj->'correction_requested_at','correction_resolved_at',newj->'correction_resolved_at') END;
 ELSE RETURN NULL;
 END IF;
 IF TG_OP='UPDATE' AND before_state IS NOT DISTINCT FROM after_state THEN RETURN NULL; END IF;
 municipality:=coalesce(newj->>'city_id',oldj->>'city_id')::uuid;
 INSERT INTO labpro_security.dev_audit(actor,entity,target,city_id,action,old_state,new_state) VALUES(actor_id,TG_TABLE_NAME,target_id,municipality,TG_OP,before_state,after_state);
 RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION labpro_security.dev_record_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER labpro_dev_audit_labpro_access AFTER INSERT OR UPDATE OR DELETE ON public.labpro_access FOR EACH ROW EXECUTE FUNCTION labpro_security.dev_record_change();
CREATE TRIGGER labpro_dev_audit_profiles AFTER INSERT OR UPDATE OR DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION labpro_security.dev_record_change();
CREATE TRIGGER labpro_dev_audit_labpro_intakes AFTER INSERT OR UPDATE OR DELETE ON public.labpro_intakes FOR EACH ROW EXECUTE FUNCTION labpro_security.dev_record_change();
CREATE TRIGGER labpro_dev_audit_service_orders AFTER INSERT OR UPDATE OR DELETE ON public.service_orders FOR EACH ROW EXECUTE FUNCTION labpro_security.dev_record_change();
CREATE TRIGGER labpro_dev_audit_labpro_support_tickets AFTER INSERT OR UPDATE OR DELETE ON public.labpro_support_tickets FOR EACH ROW EXECUTE FUNCTION labpro_security.dev_record_change();
CREATE TABLE labpro_security.dev_ticket_meta(
 ticket_id uuid PRIMARY KEY REFERENCES public.labpro_support_tickets(id) ON DELETE CASCADE,
 priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
 category text NOT NULL DEFAULT 'general' CHECK(category IN ('general','access','registration','production','technical')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE labpro_security.dev_ticket_meta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON labpro_security.dev_ticket_meta FROM PUBLIC,anon,authenticated;
CREATE FUNCTION labpro_security.dev_set_ticket(target_ticket uuid,new_priority text,new_category text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NOT labpro_security.is_owner() THEN RAISE EXCEPTION 'Owner com MFA obrigatório' USING ERRCODE='42501'; END IF;
 INSERT INTO labpro_security.dev_ticket_meta(ticket_id,priority,category) VALUES(target_ticket,new_priority,new_category)
 ON CONFLICT(ticket_id) DO UPDATE SET priority=excluded.priority,category=excluded.category,updated_at=now();
END $fn$;
CREATE FUNCTION public.labpro_dev_set_ticket(target_ticket uuid,new_priority text,new_category text) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.dev_set_ticket(target_ticket,new_priority,new_category) $fn$;
CREATE FUNCTION labpro_security.dev_overview() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE summary jsonb; municipalities jsonb; queue jsonb; audit jsonb; logins jsonb; diagnostics jsonb; accounts jsonb;
BEGIN
 IF NOT labpro_security.is_owner() THEN RAISE EXCEPTION 'Owner com MFA obrigatório' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('cities',(SELECT count(*) FROM public.cities),'admins',(SELECT count(*) FROM public.labpro_access WHERE access_role='admin' AND approval_status='approved'),'employees',(SELECT count(*) FROM public.labpro_access WHERE access_role='employee' AND approval_status='approved'),'pending',(SELECT count(*) FROM public.labpro_access WHERE approval_status='pending'),'patients',(SELECT count(*) FROM public.patients),'orders',(SELECT count(*) FROM public.service_orders),'intakes',(SELECT count(*) FROM public.labpro_intakes WHERE status='submitted'),'open_tickets',(SELECT count(*) FROM public.labpro_support_tickets WHERE status='open'),'waiting_tickets',(SELECT count(*) FROM public.labpro_support_tickets t WHERE t.status='open' AND (SELECT m.sender_id FROM public.labpro_support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1)=t.requester_id),'logins_today',(SELECT count(*) FROM public.login_events WHERE created_at>=date_trunc('day',now() AT TIME ZONE 'America/Fortaleza') AT TIME ZONE 'America/Fortaleza')) INTO summary;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.name),'[]'::jsonb) INTO municipalities FROM (SELECT c.id,c.name,c.uf,(SELECT count(*) FROM public.labpro_access a WHERE a.city_id=c.id AND a.access_role='employee' AND a.approval_status='approved') AS employees,(SELECT count(*) FROM public.patients p WHERE p.city_id=c.id) AS patients,(SELECT count(*) FROM public.service_orders o WHERE o.city_id=c.id) AS orders,(SELECT count(*) FROM public.labpro_intakes i WHERE i.city_id=c.id AND i.status='submitted') AS pending FROM public.cities c) x;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.last_at DESC),'[]'::jsonb) INTO queue FROM (SELECT t.id,t.requester_id,t.status,coalesce(p.full_name,'Usuário') AS name,coalesce(meta.priority,'normal') AS priority,coalesce(meta.category,'general') AS category,coalesce(m.created_at,t.created_at) AS last_at,(m.sender_id=t.requester_id) IS TRUE AS waiting FROM public.labpro_support_tickets t LEFT JOIN public.profiles p ON p.id=t.requester_id LEFT JOIN labpro_security.dev_ticket_meta meta ON meta.ticket_id=t.id LEFT JOIN LATERAL (SELECT sender_id,created_at FROM public.labpro_support_messages WHERE ticket_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1) m ON true ORDER BY (t.status='open') DESC,coalesce(m.created_at,t.created_at) DESC LIMIT 200) x;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.occurred_at DESC),'[]'::jsonb) INTO audit FROM (SELECT a.id,a.occurred_at,a.actor,a.entity,a.target,a.city_id,a.action,a.old_state,a.new_state FROM labpro_security.dev_audit a ORDER BY a.occurred_at DESC LIMIT 200) x;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]'::jsonb) INTO logins FROM (SELECT l.id,l.user_id,l.city_id,l.event_type,l.created_at FROM public.login_events l ORDER BY l.created_at DESC LIMIT 100) x;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO accounts FROM (SELECT a.user_id,p.full_name,a.access_role,a.approval_status,p.active,p.access_expires_at,u.last_sign_in_at,a.city_id FROM public.labpro_access a JOIN public.profiles p ON p.id=a.user_id JOIN auth.users u ON u.id=a.user_id) x;
 SELECT jsonb_build_object('portal_ready',public.labpro_portal_ready(),'rls_missing',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity),'self_city_rpc',has_function_privilege('authenticated','public.set_my_city(uuid)','EXECUTE'),'self_city_update',has_column_privilege('authenticated','public.profiles','city_id','UPDATE'),'backup_objects',(SELECT count(*) FROM information_schema.tables WHERE table_schema='labpro_backup_20261207'),'checked_at',now()) INTO diagnostics;
 RETURN jsonb_build_object('summary',summary,'cities',municipalities,'tickets',queue,'audit',audit,'logins',logins,'accounts',accounts,'diagnostics',diagnostics);
END $fn$;
CREATE FUNCTION public.labpro_dev_overview() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.dev_overview() $fn$;
REVOKE ALL ON FUNCTION labpro_security.dev_overview(),public.labpro_dev_overview(),labpro_security.dev_set_ticket(uuid,text,text),public.labpro_dev_set_ticket(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.dev_overview(),public.labpro_dev_overview(),labpro_security.dev_set_ticket(uuid,text,text),public.labpro_dev_set_ticket(uuid,text,text) TO authenticated;
COMMIT;
