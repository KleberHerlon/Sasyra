import { PLAN_LIMITS, MAX_FREE_MODULES, TRIAL_LIMITS } from "../../data/plans";

/**
 * Motor puro de entitlements multiespecialidade + Demo/Trial.
 * Regras de negócio:
 * - Somente módulos com status === "active" podem ser ativados; módulos "coming_soon" ficam bloqueados.
 * - Planos com limite 1 (`especialidade_1`) permitem 1 módulo e direcionam o 2º para `combo_2`.
 * - Planos com limite 2 (`trial`, `combo_2`, e legados) permitem 2 módulos e travam o **3º módulo**,
 *   exigindo upgrade obrigatório para o plano `all_access` (R$ 149,90/mês).
 * - Trial Gratuito: válido por 7 dias ou 5 avaliações completas; exportação de relatório completo bloqueada até upgrade.
 */

export const MAX_MODULES_WITHOUT_ALL_ACCESS = MAX_FREE_MODULES;
export const ALL_ACCESS_PLANS = new Set(["all_access", "clinicas"]);

export function isAllAccessPlan(plan) {
  return ALL_ACCESS_PLANS.has(plan);
}

export function getMaxModulesForPlan(plan) {
  if (isAllAccessPlan(plan)) return Infinity;
  return PLAN_LIMITS[plan]?.maxModules ?? MAX_MODULES_WITHOUT_ALL_ACCESS;
}

export function evaluateTrialStatus(sub = {}, now = new Date()) {
  const plan = sub?.plan || "trial";
  const isTrial = plan === "trial";
  const trialDays = TRIAL_LIMITS.days;
  const maxEvaluations = TRIAL_LIMITS.maxEvaluations;

  if (!isTrial) {
    return {
      isTrial: false,
      daysElapsed: 0,
      daysRemaining: Infinity,
      evaluationsUsed: sub?.trialEvaluationsUsed || sub?.aiAnalysesUsed || 0,
      evaluationsRemaining: Infinity,
      maxEvaluations: Infinity,
      trialDays: null,
      isExpired: false,
      isLimitReached: false,
      canRunEvaluation: true,
      canExportFullReport: PLAN_LIMITS[plan]?.canExportFullReport ?? true,
    };
  }

  const startMs = sub?.startDate ? new Date(sub.startDate).getTime() : now.getTime();
  const safeStartMs = Number.isNaN(startMs) ? now.getTime() : startMs;
  const daysElapsed = Math.max(0, Math.floor((now.getTime() - safeStartMs) / 86400000));
  const daysRemaining = Math.max(0, trialDays - daysElapsed);
  const evaluationsUsed = Math.max(
    sub?.trialEvaluationsUsed ?? 0,
    sub?.aiAnalysesUsed ?? 0
  );
  const evaluationsRemaining = Math.max(0, maxEvaluations - evaluationsUsed);
  const isExpired = daysElapsed >= trialDays;
  const isLimitReached = evaluationsUsed >= maxEvaluations;

  return {
    isTrial: true,
    daysElapsed,
    daysRemaining,
    evaluationsUsed,
    evaluationsRemaining,
    maxEvaluations,
    trialDays,
    isExpired,
    isLimitReached,
    canRunEvaluation: !isExpired && !isLimitReached,
    canExportFullReport: false,
  };
}

export function evaluateModuleAccess({
  plan = "trial",
  unlockedModules = [],
  targetModuleId,
  moduleStatus = "active",
} = {}) {
  if (!targetModuleId || typeof targetModuleId !== "string") {
    return {
      allowed: false,
      reason: "INVALID_MODULE",
      requiredPlan: null,
      maxModules: getMaxModulesForPlan(plan),
      unlockedModules: [...(unlockedModules || [])],
      attemptedModuleId: targetModuleId || null,
      isAlreadyUnlocked: false,
      nextUnlockedModules: [...(unlockedModules || [])],
      remainingSlots: 0,
    };
  }

  const normalizedUnlocked = Array.from(
    new Set(Array.isArray(unlockedModules) ? unlockedModules.filter(Boolean) : [])
  );
  const maxModules = getMaxModulesForPlan(plan);

  if (moduleStatus === "coming_soon") {
    return {
      allowed: false,
      reason: "MODULE_COMING_SOON",
      requiredPlan: null,
      maxModules,
      unlockedModules: normalizedUnlocked,
      attemptedModuleId: targetModuleId,
      isAlreadyUnlocked: false,
      nextUnlockedModules: normalizedUnlocked,
      remainingSlots: maxModules === Infinity ? Infinity : Math.max(0, maxModules - normalizedUnlocked.length),
      message: "Esta especialidade está em fase de expansão e estará disponível em breve nas futuras atualizações.",
    };
  }

  if (isAllAccessPlan(plan) || maxModules === Infinity) {
    return {
      allowed: true,
      reason: "ALL_ACCESS",
      requiredPlan: null,
      maxModules: Infinity,
      unlockedModules: normalizedUnlocked,
      attemptedModuleId: targetModuleId,
      isAlreadyUnlocked: true,
      nextUnlockedModules: normalizedUnlocked,
      remainingSlots: Infinity,
    };
  }

  if (normalizedUnlocked.includes(targetModuleId)) {
    return {
      allowed: true,
      reason: "ALREADY_UNLOCKED",
      requiredPlan: null,
      maxModules,
      unlockedModules: normalizedUnlocked,
      attemptedModuleId: targetModuleId,
      isAlreadyUnlocked: true,
      nextUnlockedModules: normalizedUnlocked,
      remainingSlots: Math.max(0, maxModules - normalizedUnlocked.length),
    };
  }

  if (normalizedUnlocked.length < maxModules) {
    const nextUnlocked = [...normalizedUnlocked, targetModuleId];
    return {
      allowed: true,
      reason: "SLOT_AVAILABLE",
      requiredPlan: null,
      maxModules,
      unlockedModules: normalizedUnlocked,
      attemptedModuleId: targetModuleId,
      isAlreadyUnlocked: false,
      nextUnlockedModules: nextUnlocked,
      remainingSlots: Math.max(0, maxModules - nextUnlocked.length),
    };
  }

  const requiredPlan = maxModules === 1 ? "combo_2" : "all_access";
  const message = requiredPlan === "combo_2"
    ? "Seu plano 1 Especialidade permite 1 módulo ativo. Faça upgrade para o Combo 2 Especialidades ou All Access para liberar mais áreas."
    : `Você atingiu o limite de ${maxModules} módulos do seu plano. Faça upgrade para o plano All Access (R$ 149,90/mês) para liberar o 3º módulo e futuras atualizações.`;

  return {
    allowed: false,
    reason: "MODULE_LIMIT_REACHED",
    requiredPlan,
    maxModules,
    unlockedModules: normalizedUnlocked,
    attemptedModuleId: targetModuleId,
    isAlreadyUnlocked: false,
    nextUnlockedModules: normalizedUnlocked,
    remainingSlots: 0,
    message,
  };
}
