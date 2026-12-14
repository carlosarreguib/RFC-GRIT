-- Phase 5 – the one-off Excel import has been done: remove the import function.
-- (To repeat the import, re-apply 20261214000005_import_function.sql first.)
drop function if exists public.import_excel_data(jsonb);
