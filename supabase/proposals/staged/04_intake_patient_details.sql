-- Add optional patient identification to intake records, without changing
-- patient master records or existing intake data. Old clients remain compatible.
BEGIN;
SET LOCAL lock_timeout='3s';
ALTER TABLE public.labpro_intakes
 ADD COLUMN patient_birth_date date CHECK(patient_birth_date IS NULL OR (patient_birth_date >= DATE '1900-01-01' AND patient_birth_date <= attendance_date)),
 ADD COLUMN patient_document text CHECK(patient_document IS NULL OR length(btrim(patient_document)) BETWEEN 1 AND 40),
 ADD COLUMN patient_cns text CHECK(patient_cns IS NULL OR patient_cns ~ '^[0-9]{15}$'),
 ADD COLUMN patient_sex text CHECK(patient_sex IS NULL OR patient_sex IN ('M','F','I'));
GRANT INSERT(patient_birth_date,patient_document,patient_cns,patient_sex) ON public.labpro_intakes TO authenticated;
COMMIT;
