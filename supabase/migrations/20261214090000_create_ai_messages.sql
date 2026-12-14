-- Persistent AI advisor messages, isolated by Supabase user and reporting month.
CREATE TABLE IF NOT EXISTS public.ai_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    conversation_month date NOT NULL,
    role text NOT NULL CHECK (role IN ('user', 'assistant')),
    content text NOT NULL CHECK (length(content) BETWEEN 1 AND 30000),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_messages_user_month_created_idx
    ON public.ai_messages (user_id, conversation_month, created_at, id);

ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own AI messages" ON public.ai_messages;
CREATE POLICY "Users can read their own AI messages"
    ON public.ai_messages FOR SELECT TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own AI messages" ON public.ai_messages;
CREATE POLICY "Users can insert their own AI messages"
    ON public.ai_messages FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own AI messages" ON public.ai_messages;
CREATE POLICY "Users can delete their own AI messages"
    ON public.ai_messages FOR DELETE TO authenticated
    USING (auth.uid() = user_id);

GRANT SELECT, INSERT, DELETE ON public.ai_messages TO authenticated;
