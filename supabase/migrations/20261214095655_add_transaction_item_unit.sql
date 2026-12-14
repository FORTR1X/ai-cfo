-- Keep measurement units with item quantities so unit-price trends are comparable.
ALTER TABLE public.transaction_items
    ADD COLUMN IF NOT EXISTS unit text
    CHECK (unit IS NULL OR length(trim(unit)) BETWEEN 1 AND 20);
