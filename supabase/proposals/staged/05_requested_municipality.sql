-- Informational signup request; never used to assign city or grant access.
BEGIN;
SET LOCAL lock_timeout='3s';
ALTER TABLE public.labpro_access ADD COLUMN requested_municipality text CHECK(requested_municipality IS NULL OR length(btrim(requested_municipality)) BETWEEN 2 AND 120),
 ADD COLUMN requested_uf text CHECK(requested_uf IS NULL OR requested_uf IN ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'));
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE municipality text; uf text;
BEGIN
 municipality:=left(btrim(coalesce(NEW.raw_user_meta_data->>'requested_municipality','')),120);
 uf:=upper(btrim(coalesce(NEW.raw_user_meta_data->>'requested_uf','')));
 IF length(municipality)<2 OR uf NOT IN ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO') THEN municipality:=NULL;uf:=NULL; END IF;
 INSERT INTO public.profiles(id,full_name,active)
 VALUES (NEW.id,left(coalesce(nullif(btrim(NEW.raw_user_meta_data->>'full_name'),''),NEW.email),150),false);
 INSERT INTO public.labpro_access(user_id,requested_municipality,requested_uf) VALUES (NEW.id,municipality,uf);
 RETURN NEW;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC,anon,authenticated;
COMMIT;
