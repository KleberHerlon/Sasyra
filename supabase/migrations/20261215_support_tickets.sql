-- ============================================================
-- SASYRA — Migration: Tickets de Suporte (Suporte & Atendimento)
-- Permite o envio do formulário de suporte diretamente via
-- Supabase (anon e authenticated), sem serviço externo de e-mail.
-- Seguro para executar múltiplas vezes (100% idempotente).
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  page_url TEXT,
  status TEXT NOT NULL DEFAULT 'open'
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_created_at
  ON public.support_tickets(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user_id
  ON public.support_tickets(user_id);

-- RLS: apenas INSERT público (anon + authenticated).
-- Sem SELECT/UPDATE/DELETE público, protegendo os dados dos usuários.
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can submit support tickets" ON public.support_tickets;
CREATE POLICY "Anyone can submit support tickets" ON public.support_tickets
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (user_id IS NULL OR user_id = (SELECT auth.uid()));

-- Privilégios mínimos: anon/authenticated só podem INSERIR.
REVOKE ALL ON public.support_tickets FROM anon, authenticated;
GRANT INSERT ON public.support_tickets TO anon, authenticated;
