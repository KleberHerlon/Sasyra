-- ============================================================
-- SASYRA — Correção RLS de `activation_events` (403 no POST)
-- Motivação: o console reportava 403 (Forbidden) ao inserir
-- eventos de ativação porque a política FOR INSERT não estava
-- aplicada ou os privilégios do role `authenticated` faltavam.
-- Idempotente: seguro para executar quantas vezes forem necessárias.
-- ============================================================

-- Garante que o RLS está ativo na tabela.
ALTER TABLE public.activation_events ENABLE ROW LEVEL SECURITY;

-- INSERT: usuário autenticado grava apenas os PRÓPRIOS eventos de uso
-- (nunca dado clínico). `auth.uid() = user_id` é o contrato usado pelo
-- frontend, que resolve o UUID real via `supabase.auth.getUser()`.
DROP POLICY IF EXISTS "Users can insert own activation events" ON public.activation_events;
CREATE POLICY "Users can insert own activation events" ON public.activation_events
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- SELECT: somente administrador lê o agregado (painel interno).
DROP POLICY IF EXISTS "Only admins can read activation events" ON public.activation_events;
CREATE POLICY "Only admins can read activation events" ON public.activation_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = TRUE)
  );

-- Privilégios mínimos (cobre casos em que as default privileges não foram
-- aplicadas após a criação manual da tabela).
GRANT INSERT ON public.activation_events TO authenticated;
GRANT SELECT ON public.activation_events TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
