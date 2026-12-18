-- ============================================================
-- SASYRA — module_data.module: enum -> TEXT (flexível)
-- Motivação: o frontend persiste chaves de módulo variadas
-- ("cardio", "neuro", "ortopedica", "ehr_cardioRespiratoria", ...)
-- que não cabem no enum module_type original. Sem isso, o upsert
-- de gasometria/ventilação mecânica (Cardio) e do EHR é descartado
-- silenciosamente com "invalid input value for enum module_type".
-- Reversível. Não altera dados clínicos nem afrouxa RLS.
-- ============================================================

-- 1. Garante valores adicionais no enum (idempotente; não afeta o uso abaixo).
ALTER TYPE public.module_type ADD VALUE IF NOT EXISTS 'ortopedica';
ALTER TYPE public.module_type ADD VALUE IF NOT EXISTS 'neurologica';
ALTER TYPE public.module_type ADD VALUE IF NOT EXISTS 'cardioRespiratoria';
ALTER TYPE public.module_type ADD VALUE IF NOT EXISTS 'cardio';

-- 2. Converte a coluna para TEXT (aceita "cardio", "ehr_*", etc.).
ALTER TABLE public.module_data
  ALTER COLUMN module TYPE TEXT;

-- 3. Reforça o índice de unicidade após a mudança de tipo.
DROP INDEX IF EXISTS idx_module_data_user_patient;
CREATE UNIQUE INDEX IF NOT EXISTS idx_module_data_user_patient_module
  ON public.module_data(user_id, patient_id, module);

-- Reversão (executar manualmente se necessário):
--   ALTER TABLE public.module_data
--     ALTER COLUMN module TYPE public.module_type USING (module::public.module_type);
