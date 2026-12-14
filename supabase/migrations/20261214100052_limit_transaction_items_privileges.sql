-- Remove all default privileges, then grant only the CRUD operations the app uses.
REVOKE ALL ON TABLE public.transaction_items FROM anon, authenticated, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.transaction_items TO authenticated;
