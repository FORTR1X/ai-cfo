-- Evaluate auth.uid() once per statement rather than once per row.
DROP POLICY IF EXISTS "Users can read their own AI messages" ON public.ai_messages;
CREATE POLICY "Users can read their own AI messages"
    ON public.ai_messages FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert their own AI messages" ON public.ai_messages;
CREATE POLICY "Users can insert their own AI messages"
    ON public.ai_messages FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete their own AI messages" ON public.ai_messages;
CREATE POLICY "Users can delete their own AI messages"
    ON public.ai_messages FOR DELETE TO authenticated
    USING ((select auth.uid()) = user_id);
