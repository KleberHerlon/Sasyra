/**
 * Serviço server-side de Entitlements e Janela de Troca de 24h de Módulos (SASYRA).
 * Mantém a lista canônica ACTIVE_LAUNCH_MODULE_IDS sem importar React/Vite,
 * permitindo execução tanto no Express (Node) quanto no Cloudflare Worker.
 */

import {
  evaluateModuleAccess,
  evaluateModuleSwapEligibility,
  evaluateAllModulesSwapStatus,
  getMaxModulesForPlan,
  isAllAccessPlan,
} from "../src/core/licensing/moduleEntitlements.js";

export const ACTIVE_LAUNCH_MODULE_IDS = Object.freeze([
  "ortopedica",
  "neurologica",
  "cardioRespiratoria",
]);

const MISSING_COLUMN_RE = /does not exist|schema cache|42703|PGRST204/i;

function isMissingColumnError(error) {
  if (!error) return false;
  const text = `${error.code || ""} ${error.message || ""} ${error.details || ""}`;
  return MISSING_COLUMN_RE.test(text);
}

function normalizeIso(val) {
  if (!val) return null;
  const ms = new Date(val).getTime();
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function extractMetaFromRow(row, hasDedicatedColumns) {
  const aiExp = row?.ai_expansion && typeof row.ai_expansion === "object" ? row.ai_expansion : {};
  const meta = aiExp._moduleMeta && typeof aiExp._moduleMeta === "object" ? aiExp._moduleMeta : {};

  const rawActivations = hasDedicatedColumns && row?.module_activations && typeof row.module_activations === "object"
    ? row.module_activations
    : (meta.activations && typeof meta.activations === "object" ? meta.activations : {});

  const moduleActivations = {};
  for (const [k, v] of Object.entries(rawActivations)) {
    const iso = normalizeIso(v);
    if (iso) moduleActivations[k] = iso;
  }

  const rawAnchors = hasDedicatedColumns && Array.isArray(row?.module_swap_anchors)
    ? row.module_swap_anchors
    : (Array.isArray(meta.pendingAnchors) ? meta.pendingAnchors : []);
  const pendingAnchors = rawAnchors.map(normalizeIso).filter(Boolean);

  const moduleActivatedAt = normalizeIso(
    hasDedicatedColumns ? (row?.module_activated_at ?? meta.activatedAt) : meta.activatedAt
  );
  const cycleResetAt = normalizeIso(
    hasDedicatedColumns ? (row?.module_cycle_reset_at ?? meta.cycleResetAt) : meta.cycleResetAt
  );

  return {
    plan: row?.plan || "trial",
    billing: row?.billing || "monthly",
    startDate: row?.start_date || null,
    nextBilling: row?.next_billing || null,
    billingStatus: row?.billing_status || (row?.plan === "trial" ? "trialing" : "active"),
    unlockedModules: Array.from(
      new Set(Array.isArray(row?.unlocked_modules) ? row.unlocked_modules.filter(Boolean) : [])
    ),
    aiExpansion: aiExp,
    moduleActivations,
    moduleActivatedAt,
    pendingAnchors,
    cycleResetAt,
    hasDedicatedColumns,
  };
}

export async function readSubscriptionModuleState(supabaseClient, userId) {
  if (!supabaseClient || !userId) {
    return null;
  }

  const extendedSelect =
    "plan, billing, start_date, next_billing, billing_status, unlocked_modules, ai_expansion, module_activations, module_activated_at, module_swap_anchors, module_cycle_reset_at";
  const baseSelect =
    "plan, billing, start_date, next_billing, billing_status, unlocked_modules, ai_expansion";

  let res = await supabaseClient
    .from("subscriptions")
    .select(extendedSelect)
    .eq("user_id", userId)
    .single();

  if (!res.error && res.data) {
    return extractMetaFromRow(res.data, true);
  }

  if (res.error && isMissingColumnError(res.error)) {
    res = await supabaseClient
      .from("subscriptions")
      .select(baseSelect)
      .eq("user_id", userId)
      .single();
    if (!res.error && res.data) {
      return extractMetaFromRow(res.data, false);
    }
  }

  return null;
}

export async function persistSubscriptionModuleState(supabaseClient, userId, nextState) {
  if (!supabaseClient || !userId) return;

  const latestActivatedAt = Object.values(nextState.moduleActivations || {})
    .sort()
    .slice(-1)[0] || nextState.moduleActivatedAt || null;

  const updatedAiExpansion = {
    ...(nextState.aiExpansion || {}),
    _moduleMeta: {
      activations: nextState.moduleActivations || {},
      activatedAt: latestActivatedAt,
      pendingAnchors: nextState.pendingAnchors || [],
      cycleResetAt: nextState.cycleResetAt || null,
    },
  };

  if (nextState.hasDedicatedColumns) {
    const { error } = await supabaseClient
      .from("subscriptions")
      .update({
        unlocked_modules: nextState.unlockedModules,
        module_activations: nextState.moduleActivations,
        module_activated_at: latestActivatedAt,
        module_swap_anchors: nextState.pendingAnchors,
        module_cycle_reset_at: nextState.cycleResetAt,
        ai_expansion: updatedAiExpansion,
      })
      .eq("user_id", userId);

    if (!error) return;
    if (!isMissingColumnError(error)) {
      throw new Error(error.message || "Falha ao atualizar assinatura no Supabase.");
    }
  }

  const { error: fallbackErr } = await supabaseClient
    .from("subscriptions")
    .update({
      unlocked_modules: nextState.unlockedModules,
      ai_expansion: updatedAiExpansion,
    })
    .eq("user_id", userId);

  if (fallbackErr) {
    throw new Error(fallbackErr.message || "Falha ao atualizar módulos no Supabase.");
  }
}

function buildSwapSummary(state, now) {
  return evaluateAllModulesSwapStatus({
    plan: state.plan,
    unlockedModules: state.unlockedModules,
    moduleActivations: state.moduleActivations,
    nextBilling: state.nextBilling,
    fallbackActivatedAt: state.moduleActivatedAt || state.cycleResetAt || state.startDate,
    now,
  });
}

export async function getModuleEntitlementStatus({ supabaseClient, userId, now = new Date() } = {}) {
  const state = await readSubscriptionModuleState(supabaseClient, userId);
  if (!state) {
    return {
      ok: false,
      status: 404,
      error: "Assinatura não encontrada para este usuário.",
    };
  }

  const maxModules = getMaxModulesForPlan(state.plan);
  const swapStatus = buildSwapSummary(state, now);

  return {
    ok: true,
    status: 200,
    plan: state.plan,
    maxModules: maxModules === Infinity ? null : maxModules,
    isAllAccess: isAllAccessPlan(state.plan),
    unlockedModules: state.unlockedModules,
    moduleActivations: state.moduleActivations,
    moduleActivatedAt: state.moduleActivatedAt,
    pendingAnchors: state.pendingAnchors,
    nextBilling: state.nextBilling,
    cycleResetAt: state.cycleResetAt,
    swapStatus,
  };
}

export async function activateModuleServer({
  supabaseClient,
  userId,
  moduleId,
  now = new Date(),
} = {}) {
  if (!moduleId || !ACTIVE_LAUNCH_MODULE_IDS.includes(moduleId)) {
    return {
      ok: false,
      status: 400,
      allowed: false,
      reason: "MODULE_COMING_SOON",
      error: "Esta especialidade não está disponível para ativação imediata.",
    };
  }

  const state = await readSubscriptionModuleState(supabaseClient, userId);
  if (!state) {
    return {
      ok: false,
      status: 404,
      allowed: false,
      error: "Assinatura não encontrada.",
    };
  }

  const decision = evaluateModuleAccess({
    plan: state.plan,
    unlockedModules: state.unlockedModules,
    targetModuleId: moduleId,
    moduleStatus: "active",
  });

  if (!decision.allowed) {
    return {
      ok: false,
      status: 403,
      allowed: false,
      reason: decision.reason,
      requiredPlan: decision.requiredPlan,
      maxModules: decision.maxModules,
      unlockedModules: state.unlockedModules,
      error: decision.message,
    };
  }

  if (decision.isAlreadyUnlocked) {
    const swapStatus = buildSwapSummary(state, now);
    return {
      ok: true,
      status: 200,
      allowed: true,
      reason: decision.reason,
      unlockedModules: state.unlockedModules,
      moduleActivations: state.moduleActivations,
      activatedAt: state.moduleActivations[moduleId] || state.moduleActivatedAt || null,
      pendingAnchors: state.pendingAnchors,
      nextBilling: state.nextBilling,
      swapStatus,
    };
  }

  const nowDate = now instanceof Date ? now : new Date(now);
  const pendingAnchors = [...state.pendingAnchors];
  // Regra anti-abuso: se o slot veio de uma desativação recente no mesmo ciclo,
  // preserva a âncora original para que o fim da janela de 24h continue em T0 + 24h.
  const anchorTimestamp = pendingAnchors.length > 0
    ? pendingAnchors.shift()
    : nowDate.toISOString();

  const nextState = {
    ...state,
    unlockedModules: decision.nextUnlockedModules,
    moduleActivations: {
      ...state.moduleActivations,
      [moduleId]: anchorTimestamp,
    },
    moduleActivatedAt: anchorTimestamp,
    pendingAnchors,
  };

  await persistSubscriptionModuleState(supabaseClient, userId, nextState);
  const swapStatus = buildSwapSummary(nextState, nowDate);

  return {
    ok: true,
    status: 200,
    allowed: true,
    reason: "SLOT_AVAILABLE",
    unlockedModules: nextState.unlockedModules,
    moduleActivations: nextState.moduleActivations,
    activatedAt: anchorTimestamp,
    pendingAnchors: nextState.pendingAnchors,
    nextBilling: nextState.nextBilling,
    swapStatus,
  };
}

export async function deactivateModuleServer({
  supabaseClient,
  userId,
  moduleId,
  now = new Date(),
} = {}) {
  const state = await readSubscriptionModuleState(supabaseClient, userId);
  if (!state) {
    return {
      ok: false,
      status: 404,
      allowed: false,
      error: "Assinatura não encontrada.",
    };
  }

  if (!moduleId || !state.unlockedModules.includes(moduleId)) {
    return {
      ok: false,
      status: 400,
      allowed: false,
      reason: "MODULE_NOT_ACTIVE",
      unlockedModules: state.unlockedModules,
      error: "Especialidade não está ativa na assinatura atual.",
    };
  }

  const nowDate = now instanceof Date ? now : new Date(now);
  const eligibility = evaluateModuleSwapEligibility({
    plan: state.plan,
    unlockedModules: state.unlockedModules,
    moduleActivations: state.moduleActivations,
    moduleId,
    nextBilling: state.nextBilling,
    fallbackActivatedAt: state.moduleActivatedAt || state.cycleResetAt || state.startDate,
    now: nowDate,
  });

  if (!eligibility.canSwap) {
    return {
      ok: false,
      status: 403,
      allowed: false,
      reason: eligibility.reason,
      activatedAt: eligibility.activatedAt,
      windowEndsAt: eligibility.windowEndsAt,
      remainingMs: 0,
      nextBilling: state.nextBilling,
      requiredPlan: eligibility.requiredPlan,
      unlockedModules: state.unlockedModules,
      error:
        "A janela de ajuste de 24h para esta especialidade encerrou neste ciclo. Nova troca será liberada na próxima renovação ou faça upgrade do plano.",
    };
  }

  const nextUnlockedModules = state.unlockedModules.filter((id) => id !== moduleId);
  const nextActivations = { ...state.moduleActivations };
  delete nextActivations[moduleId];

  const nextAnchors = [...state.pendingAnchors];
  if (eligibility.activatedAt) {
    nextAnchors.push(eligibility.activatedAt);
  }

  const nextState = {
    ...state,
    unlockedModules: nextUnlockedModules,
    moduleActivations: nextActivations,
    pendingAnchors: nextAnchors,
  };

  await persistSubscriptionModuleState(supabaseClient, userId, nextState);
  const swapStatus = buildSwapSummary(nextState, nowDate);

  return {
    ok: true,
    status: 200,
    allowed: true,
    reason: "DEACTIVATED_WITHIN_WINDOW",
    deactivatedModuleId: moduleId,
    unlockedModules: nextUnlockedModules,
    moduleActivations: nextActivations,
    pendingAnchors: nextAnchors,
    remainingMs: eligibility.remainingMs,
    windowEndsAt: eligibility.windowEndsAt,
    nextBilling: state.nextBilling,
    swapStatus,
  };
}

export async function resetCycleSwapWindowForRenewal({
  supabaseClient,
  userId,
  planKey,
  now = new Date(),
} = {}) {
  if (!supabaseClient || !userId) return;
  try {
    const state = await readSubscriptionModuleState(supabaseClient, userId);
    if (!state) return;

    const isRenewalSamePlan =
      state.billingStatus === "active" &&
      (!planKey || state.plan === planKey);
    if (!isRenewalSamePlan) return;

    const nowIso = (now instanceof Date ? now : new Date(now)).toISOString();
    const renewedActivations = {};
    for (const modId of state.unlockedModules) {
      renewedActivations[modId] = nowIso;
    }

    await persistSubscriptionModuleState(supabaseClient, userId, {
      ...state,
      moduleActivations: renewedActivations,
      moduleActivatedAt: state.unlockedModules.length > 0 ? nowIso : null,
      pendingAnchors: [],
      cycleResetAt: nowIso,
    });
  } catch {
    // Falha auxiliar de renovação de janela não deve bloquear ativação da cobrança.
  }
}
