-- Do not leave the default public-schema grants on this user-owned table.
REVOKE ALL ON TABLE public.transaction_items FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.transaction_items TO authenticated;
