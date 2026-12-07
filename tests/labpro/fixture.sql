-- Synthetic fixture only. No production identifiers, credentials or patient data.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA auth,storage TO authenticated,anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}');
CREATE TYPE public.app_role AS ENUM('admin');
CREATE TABLE public.cities(id uuid PRIMARY KEY);
CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id),full_name text,city_id uuid REFERENCES public.cities(id),active boolean NOT NULL DEFAULT true,access_expires_at timestamptz,username text,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.user_roles(user_id uuid REFERENCES auth.users(id),role app_role,PRIMARY KEY(user_id,role));
CREATE TABLE public.login_events(user_id uuid);
CREATE TABLE public.service_orders(id uuid PRIMARY KEY,city_id uuid REFERENCES cities(id),patient_name text,status text,price numeric);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY old_storage ON storage.objects FOR ALL TO authenticated USING(true) WITH CHECK(true);
DO $$ DECLARE n text; BEGIN
 FOREACH n IN ARRAY ARRAY['city_service_prices','clients','dentists','finance_categories','finance_entries','os_expenses','patients','prosthesis_types','service_order_history','service_order_patients','service_order_photos','suppliers','technicians','ubs_bulletin_patients','ubs_bulletins'] LOOP
 EXECUTE format('CREATE TABLE public.%I(id uuid PRIMARY KEY DEFAULT gen_random_uuid())',n);
 END LOOP;
 FOR n IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('CREATE POLICY fixture_old_access ON public.%I FOR ALL TO authenticated USING(true) WITH CHECK(true)',n);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO authenticated,anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated;
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.get_user_city_id() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
CREATE FUNCTION public.can_access_city(_city_id uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.is_ciciane_admin_user(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.profile_has_active_access(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION public.bootstrap_city(text,text) RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
CREATE FUNCTION public.set_my_city(uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
CREATE FUNCTION public.get_city_values_summary() RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$;
CREATE FUNCTION public.replace_os_expenses(uuid,uuid,jsonb) RETURNS void LANGUAGE plpgsql AS $$ BEGIN RETURN; END $$;
CREATE FUNCTION public.apply_ciciane_admin_profile_defaults() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
CREATE FUNCTION public.ensure_ciciane_admin_role() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
CREATE TRIGGER apply_ciciane_admin_profile_defaults_trigger BEFORE INSERT OR UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION public.apply_ciciane_admin_profile_defaults();
CREATE TRIGGER ensure_ciciane_admin_role_trigger AFTER INSERT OR UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION public.ensure_ciciane_admin_role();
CREATE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO public.profiles(id,full_name) VALUES(NEW.id,NEW.email); RETURN NEW; END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
INSERT INTO cities VALUES('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002');
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('20000000-0000-0000-0000-000000000001','admin@example.invalid',now()),
 ('20000000-0000-0000-0000-000000000002','employee@example.invalid',now()),
 ('20000000-0000-0000-0000-000000000003','other@example.invalid',now()),
 ('20000000-0000-0000-0000-000000000004','dev@example.invalid',now());
UPDATE profiles SET city_id='10000000-0000-0000-0000-000000000001';
INSERT INTO user_roles VALUES('20000000-0000-0000-0000-000000000001','admin');
INSERT INTO service_orders VALUES('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Fictitious Patient','pending',350);
INSERT INTO finance_entries DEFAULT VALUES;
