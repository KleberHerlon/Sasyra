-- ============================================================
-- SASYRA — module_data.module: garante coluna TEXT (não enum)
-- Motivação: o EHR persiste chaves como "ehr_neurologica" e
-- "ehr_cardioRespiratoria" em module_data.module. Se a coluna
-- ainda for o enum module_type (migration_003 não aplicada), o
-- upsert falha silenciosamente e as evoluções "somem" do
-- prontuário após recarregar. Idempotente e reversível.
-- ============================================================

-- Converte para TEXT apenas se ainda for USER-DEFINED (enum).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'module_data'
      AND column_name = 'module'
      AND data_type = 'USER-DEFINED'
  ) THEN
    ALTER TABLE public.module_data ALTER COLUMN module TYPE TEXT;
  END IF;
END
$$;

-- Índice único sobre (user_id, patient_id, module) como TEXT.
CREATE UNIQUE INDEX IF NOT EXISTS idx_module_data_user_patient_module
  ON public.module_data(user_id, patient_id, module);

-- Reversão (manual, se necessário):
--   ALTER TABLE public.module_data ALTER COLUMN module TYPE public.module_type
--     USING (module::public.module_type);
