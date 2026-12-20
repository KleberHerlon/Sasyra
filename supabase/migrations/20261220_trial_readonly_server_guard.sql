-- ============================================================
-- SASYRA — Migration: Bloqueio Server-Side de Escrita no Trial Encerrado
-- Quando plan = 'trial' e (>= 5 avaliações/análises IA OU >= 7 dias),
-- qualquer INSERT/UPDATE em tabelas clínicas é rejeitado no Postgres
-- com ERRCODE = 'P0001' ('TRIAL_READ_ONLY').
-- Seguro para executar múltiplas vezes (100% idempotente).
-- ============================================================

CREATE OR REPLACE FUNCTION public.sasyra_enforce_trial_writable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan TEXT;
  v_ai_used INTEGER;
  v_trial_used INTEGER;
  v_start_date TIMESTAMPTZ;
BEGIN
  IF NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT
    plan::text,
    COALESCE(ai_analyses_used, 0),
    COALESCE(trial_evaluations_used, 0),
    start_date
  INTO v_plan, v_ai_used, v_trial_used, v_start_date
  FROM public.subscriptions
  WHERE user_id = NEW.user_id
  LIMIT 1;

  IF v_plan = 'trial' THEN
    IF GREATEST(v_ai_used, v_trial_used) >= 5
       OR (v_start_date IS NOT NULL AND v_start_date <= NOW() - INTERVAL '7 days') THEN
      RAISE EXCEPTION 'TRIAL_READ_ONLY: Sua amostra grátis encerrou. Assine um plano para criar ou editar registros.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
  clinical_tables TEXT[] := ARRAY[
    'patients',
    'assessments',
    'logs',
    'appointments',
    'transacoes',
    'module_data',
    'patient_access',
    'patient_plans',
    'pe_assessments',
    'pe_treinos',
    'pe_pse_sessions',
    'patient_clinical_events',
    'clinical_addenda'
  ];
BEGIN
  FOREACH tbl IN ARRAY clinical_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_trial_readonly_%I ON public.%I', tbl, tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_trial_readonly_%I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sasyra_enforce_trial_writable()',
        tbl, tbl
      );
    END IF;
  END LOOP;
END;
$$;
