-- Enforce that a transaction item can only reference a transaction owned by the same user.
-- The composite foreign key provides ownership integrity without cross-table RLS subqueries.
CREATE UNIQUE INDEX IF NOT EXISTS transactions_id_user_id_uidx
    ON public.transactions (id, user_id);

ALTER TABLE public.transaction_items
    DROP CONSTRAINT IF EXISTS transaction_items_transaction_id_fkey;

ALTER TABLE public.transaction_items
    ADD CONSTRAINT transaction_items_transaction_user_fkey
    FOREIGN KEY (transaction_id, user_id)
    REFERENCES public.transactions (id, user_id)
    ON DELETE CASCADE;

DROP POLICY IF EXISTS "Users can insert own transaction items" ON public.transaction_items;
CREATE POLICY "Users can insert own transaction items"
    ON public.transaction_items FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own transaction items" ON public.transaction_items;
CREATE POLICY "Users can update own transaction items"
    ON public.transaction_items FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);
