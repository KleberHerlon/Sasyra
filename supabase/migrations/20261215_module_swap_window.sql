-- ============================================================
-- SASYRA — Janela de Ajuste de 24h & Registro de Ativação de Módulos
-- Seguro para executar múltiplas vezes no Supabase SQL Editor.
-- ============================================================

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS module_activations JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS module_activated_at TIMESTAMPTZ;
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS module_swap_anchors JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS module_cycle_reset_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.sasyra_activate_module(p_user_id UUID, p_module_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan TEXT;
  v_unlocked TEXT[];
  v_activations JSONB;
  v_anchors JSONB;
  v_active BOOLEAN;
  v_max INTEGER := 2;
  v_required TEXT := 'all_access';
  v_anchor_text TEXT;
  v_activated_at TIMESTAMPTZ;
BEGIN
  IF (SELECT auth.uid()) IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT active INTO v_active
    FROM specialty_modules
   WHERE id = p_module_id;

  IF NOT FOUND OR v_active IS DISTINCT FROM TRUE THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'reason', 'MODULE_COMING_SOON',
      'module_id', p_module_id
    );
  END IF;

  SELECT plan::TEXT,
         COALESCE(unlocked_modules, '{}'::TEXT[]),
         COALESCE(module_activations, '{}'::jsonb),
         COALESCE(module_swap_anchors, '[]'::jsonb)
    INTO v_plan, v_unlocked, v_activations, v_anchors
    FROM subscriptions
   WHERE user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    v_plan := 'trial';
    v_unlocked := '{}';
    v_activations := '{}'::jsonb;
    v_anchors := '[]'::jsonb;
  END IF;

  IF v_plan IN ('all_access', 'clinicas') THEN
    RETURN jsonb_build_object(
      'allowed', TRUE,
      'reason', 'ALL_ACCESS',
      'unlocked_modules', v_unlocked,
      'module_activations', v_activations
    );
  END IF;

  IF v_plan = 'especialidade_1' THEN
    v_max := 1;
    v_required := 'combo_2';
  ELSE
    v_max := 2;
    v_required := 'all_access';
  END IF;

  IF p_module_id = ANY(v_unlocked) THEN
    RETURN jsonb_build_object(
      'allowed', TRUE,
      'reason', 'ALREADY_UNLOCKED',
      'unlocked_modules', v_unlocked,
      'module_activations', v_activations,
      'activated_at', v_activations->>p_module_id
    );
  END IF;

  IF COALESCE(array_length(v_unlocked, 1), 0) < v_max THEN
    IF jsonb_typeof(v_anchors) = 'array' AND jsonb_array_length(v_anchors) > 0 THEN
      v_anchor_text := v_anchors->>0;
      v_anchors := v_anchors - 0;
      v_activated_at := v_anchor_text::timestamptz;
    ELSE
      v_activated_at := NOW();
    END IF;

    v_unlocked := array_append(v_unlocked, p_module_id);
    v_activations := jsonb_set(v_activations, ARRAY[p_module_id], to_jsonb(v_activated_at), TRUE);

    UPDATE subscriptions
       SET unlocked_modules = v_unlocked,
           module_activations = v_activations,
           module_activated_at = v_activated_at,
           module_swap_anchors = v_anchors,
           updated_at = NOW()
     WHERE user_id = p_user_id;

    RETURN jsonb_build_object(
      'allowed', TRUE,
      'reason', 'SLOT_AVAILABLE',
      'unlocked_modules', v_unlocked,
      'module_activations', v_activations,
      'activated_at', v_activated_at
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', FALSE,
    'reason', 'MODULE_LIMIT_REACHED',
    'required_plan', v_required,
    'max_modules', v_max,
    'unlocked_modules', v_unlocked,
    'module_activations', v_activations
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.sasyra_deactivate_module(p_user_id UUID, p_module_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan TEXT;
  v_unlocked TEXT[];
  v_activations JSONB;
  v_anchors JSONB;
  v_fallback_at TIMESTAMPTZ;
  v_next_billing TIMESTAMPTZ;
  v_activated_at TIMESTAMPTZ;
  v_required TEXT := 'all_access';
  v_remaining_seconds INTEGER := 0;
BEGIN
  IF (SELECT auth.uid()) IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT plan::TEXT,
         COALESCE(unlocked_modules, '{}'::TEXT[]),
         COALESCE(module_activations, '{}'::jsonb),
         COALESCE(module_swap_anchors, '[]'::jsonb),
         COALESCE(module_activated_at, module_cycle_reset_at, start_date),
         next_billing
    INTO v_plan, v_unlocked, v_activations, v_anchors, v_fallback_at, v_next_billing
    FROM subscriptions
   WHERE user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', FALSE, 'reason', 'SUBSCRIPTION_NOT_FOUND');
  END IF;

  IF v_plan = 'especialidade_1' THEN
    v_required := 'combo_2';
  END IF;

  IF NOT (p_module_id = ANY(v_unlocked)) THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'reason', 'MODULE_NOT_ACTIVE',
      'unlocked_modules', v_unlocked
    );
  END IF;

  v_activated_at := COALESCE((v_activations->>p_module_id)::timestamptz, v_fallback_at);
  IF v_activated_at IS NULL OR (NOW() - v_activated_at) >= INTERVAL '24 hours' THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'reason', 'WINDOW_EXPIRED',
      'activated_at', v_activated_at,
      'next_billing', v_next_billing,
      'required_plan', v_required,
      'remaining_seconds', 0,
      'unlocked_modules', v_unlocked
    );
  END IF;

  v_remaining_seconds := GREATEST(0, EXTRACT(EPOCH FROM ((v_activated_at + INTERVAL '24 hours') - NOW()))::INTEGER);
  v_unlocked := array_remove(v_unlocked, p_module_id);
  v_activations := v_activations - p_module_id;
  v_anchors := v_anchors || jsonb_build_array(v_activated_at);

  UPDATE subscriptions
     SET unlocked_modules = v_unlocked,
         module_activations = v_activations,
         module_swap_anchors = v_anchors,
         updated_at = NOW()
   WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'allowed', TRUE,
    'reason', 'DEACTIVATED_WITHIN_WINDOW',
    'deactivated_module_id', p_module_id,
    'unlocked_modules', v_unlocked,
    'module_activations', v_activations,
    'remaining_seconds', v_remaining_seconds,
    'next_billing', v_next_billing
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.sasyra_activate_module(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sasyra_deactivate_module(UUID, TEXT) TO authenticated;
