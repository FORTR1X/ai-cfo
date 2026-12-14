-- Optional line-item detail for a single financial transaction.
-- The parent transaction remains the only amount counted in account balances.
CREATE TABLE IF NOT EXISTS public.transaction_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id uuid NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
    normalized_name text NOT NULL CHECK (length(trim(normalized_name)) BETWEEN 1 AND 160),
    category text NOT NULL CHECK (length(trim(category)) BETWEEN 1 AND 100),
    quantity numeric(12,3) CHECK (quantity IS NULL OR quantity > 0),
    unit_price numeric(14,2) CHECK (unit_price IS NULL OR unit_price >= 0),
    amount numeric(14,2) NOT NULL CHECK (amount > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS transaction_items_user_product_idx
    ON public.transaction_items (user_id, normalized_name, category);

CREATE INDEX IF NOT EXISTS transaction_items_transaction_idx
    ON public.transaction_items (transaction_id, user_id);

ALTER TABLE public.transaction_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own transaction items" ON public.transaction_items;
CREATE POLICY "Users can view own transaction items"
    ON public.transaction_items FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own transaction items" ON public.transaction_items;
CREATE POLICY "Users can insert own transaction items"
    ON public.transaction_items FOR INSERT TO authenticated
    WITH CHECK (
        (select auth.uid()) = user_id
        AND EXISTS (
            SELECT 1 FROM public.transactions t
            WHERE t.id = transaction_id AND t.user_id = (select auth.uid())
        )
    );

DROP POLICY IF EXISTS "Users can update own transaction items" ON public.transaction_items;
CREATE POLICY "Users can update own transaction items"
    ON public.transaction_items FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK (
        (select auth.uid()) = user_id
        AND EXISTS (
            SELECT 1 FROM public.transactions t
            WHERE t.id = transaction_id AND t.user_id = (select auth.uid())
        )
    );

DROP POLICY IF EXISTS "Users can delete own transaction items" ON public.transaction_items;
CREATE POLICY "Users can delete own transaction items"
    ON public.transaction_items FOR DELETE TO authenticated
    USING ((select auth.uid()) = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.transaction_items TO authenticated;
