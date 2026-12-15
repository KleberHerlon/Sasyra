-- ============================================================
-- SASYRA — Hardening RLS da tabela `subscriptions` & `sasyra_activate_module`
-- Impede alteração direta do plano/cota via API REST do cliente.
-- Escritas em `subscriptions` ocorrem apenas via service_role (webhook/IA proxy)
-- ou pela RPC `sasyra_activate_module` (SECURITY DEFINER).
-- ============================================================

DROP POLICY IF EXISTS "Users can CRUD own subscription" ON public.subscriptions;
DROP POLICY IF EXISTS "Users can read own subscription" ON public.subscriptions;
CREATE POLICY "Users can read own subscription" ON public.subscriptions
  FOR SELECT USING ((SELECT auth.uid()) = user_id);

REVOKE INSERT, UPDATE, DELETE ON public.subscriptions FROM authenticated;
GRANT SELECT ON public.subscriptions TO authenticated;

ALTER FUNCTION public.sasyra_activate_module(UUID, TEXT) SET search_path = public;
