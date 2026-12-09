BEGIN;
SET LOCAL lock_timeout='3s';
-- Patient directory, deliberately limited to operational identification fields.
-- No direct table grants or relaxation of administrative RLS.
CREATE OR REPLACE FUNCTION labpro_security.employee_patients(search_text text,page_number integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); municipality uuid:=labpro_security.employee_city(); needle text:=btrim(coalesce(search_text,'')); result jsonb;
BEGIN
 IF actor IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF length(needle)>150 OR page_number IS NULL OR page_number NOT BETWEEN 0 AND 1000000 THEN RAISE EXCEPTION 'Consulta inválida'; END IF;
 IF length(needle)<3 THEN RETURN jsonb_build_object('total',0,'rows','[]'::jsonb); END IF;
 WITH matches AS (SELECT p.id,p.full_name,p.birth_date,p.document,p.updated_at FROM public.patients p WHERE p.city_id=municipality AND (strpos(translate(lower(p.full_name),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),translate(lower(needle),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'))>0 OR (length(regexp_replace(needle,'[^[:alnum:]]','','g'))>=5 AND lower(regexp_replace(coalesce(p.document,''),'[^[:alnum:]]','','g'))=lower(regexp_replace(needle,'[^[:alnum:]]','','g'))))),
 selected AS (SELECT * FROM matches ORDER BY full_name,id LIMIT 15 OFFSET page_number*15)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matches),'rows',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.full_name,s.id) FROM selected s),'[]'::jsonb)) INTO result;
 RETURN result;
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_employee_patients(search_text text,page_number integer) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_patients(search_text,page_number) $fn$;

CREATE OR REPLACE FUNCTION labpro_security.employee_save_patient(target uuid,expected_version timestamptz,patient_name text,patient_birth date,patient_document text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); municipality uuid:=labpro_security.employee_city(); owner uuid; p public.patients%ROWTYPE; result uuid; name_value text:=btrim(coalesce(patient_name,'')); document_value text:=nullif(btrim(coalesce(patient_document,'')),''); document_key text; local_day date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
 IF actor IS NULL OR municipality IS NULL OR NOT labpro_security.approved_role('employee') OR NOT public.labpro_portal_ready() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF length(name_value) NOT BETWEEN 2 AND 150 OR length(coalesce(document_value,''))>40 OR (patient_birth IS NOT NULL AND (patient_birth<DATE '1900-01-01' OR patient_birth>local_day)) THEN RAISE EXCEPTION 'Dados inválidos'; END IF;
 document_key:=nullif(lower(regexp_replace(coalesce(document_value,''),'[^[:alnum:]]','','g')),'');
 IF document_value IS NOT NULL AND document_key IS NULL THEN RAISE EXCEPTION 'Documento inválido'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(municipality::text,1));
 IF target IS NOT NULL THEN
  SELECT * INTO p FROM public.patients x WHERE x.id=target AND x.city_id=municipality FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Paciente não autorizado' USING ERRCODE='42501'; END IF;
  IF expected_version IS NULL OR p.updated_at IS DISTINCT FROM expected_version THEN RAISE EXCEPTION 'Cadastro atualizado por outra pessoa. Recarregue a pesquisa.'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.patients x WHERE x.city_id=municipality AND x.id IS DISTINCT FROM target AND (lower(btrim(x.full_name))=lower(name_value) OR (document_key IS NOT NULL AND lower(regexp_replace(coalesce(x.document,''),'[^[:alnum:]]','','g'))=document_key))) THEN RAISE EXCEPTION 'Possível cadastro duplicado. Confira a identidade e contate a administração se houver homônimo.'; END IF;
 IF target IS NULL THEN
  SELECT c.owner_id INTO owner FROM public.cities c WHERE c.id=municipality;
  IF owner IS NULL THEN RAISE EXCEPTION 'Município indisponível'; END IF;
  INSERT INTO public.patients(owner_id,city_id,full_name,birth_date,document) VALUES(owner,municipality,name_value,patient_birth,document_value) RETURNING id INTO result;
 ELSE
  UPDATE public.patients SET full_name=name_value,birth_date=patient_birth,document=document_value WHERE id=target AND city_id=municipality RETURNING id INTO result;
 END IF;
 INSERT INTO labpro_security.dev_audit(actor,entity,target,city_id,action,old_state,new_state) VALUES(actor,'patients',result,municipality,CASE WHEN target IS NULL THEN 'INSERT' ELSE 'UPDATE' END,NULL,jsonb_build_object('operation','employee_identity_edit'));
 RETURN result;
END $fn$;
CREATE OR REPLACE FUNCTION public.labpro_employee_save_patient(target uuid,expected_version timestamptz,patient_name text,patient_birth date,patient_document text) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT labpro_security.employee_save_patient(target,expected_version,patient_name,patient_birth,patient_document) $fn$;
REVOKE ALL ON FUNCTION labpro_security.employee_patients(text,integer),public.labpro_employee_patients(text,integer),labpro_security.employee_save_patient(uuid,timestamptz,text,date,text),public.labpro_employee_save_patient(uuid,timestamptz,text,date,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION labpro_security.employee_patients(text,integer),public.labpro_employee_patients(text,integer),labpro_security.employee_save_patient(uuid,timestamptz,text,date,text),public.labpro_employee_save_patient(uuid,timestamptz,text,date,text) TO authenticated;
COMMIT;