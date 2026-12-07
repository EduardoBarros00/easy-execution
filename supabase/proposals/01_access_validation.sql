-- Read-only preflight, run before activating any proposed migration.
SELECT count(*) AS auth_accounts FROM auth.users;
SELECT count(*) AS profiles FROM public.profiles;
SELECT count(*) AS existing_admin_assignments FROM public.user_roles WHERE role='admin';
SELECT table_name,row_count,content_md5 FROM labpro_backup_20261207.snapshot_manifest ORDER BY table_name;
SELECT count(*) AS backup_tables,sum(row_count) AS backup_records FROM labpro_backup_20261207.snapshot_manifest;
-- Post-migration checks in test DB only:
-- Existing IDs, passwords, orders, finance, patients and city assignments match baseline.
-- New user -> pending; no seeds, no admin role, no city.
-- Pending, rejected, suspended, expired and employee sessions: deny all legacy financial/clinical tables, PDF, summary RPC, storage.
-- Employee A cannot assign city, change approval, change role or see employee B.
-- Admin can approve confirmed employee with unique internal ID; repeated employee ID is rejected.
-- DEV role cannot be requested or granted by admin. Verify direct API and legacy server endpoints.
-- All three existing admins remain functional. Test restore before deployment.
