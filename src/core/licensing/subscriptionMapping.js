import { AI_LIMITS } from "../../data/plans";

/**
 * Funções puras de mapeamento/derivação da assinatura.
 *
 * Mantidas fora do hook `useSubscription` para serem testáveis em node (vitest)
 * sem depender de React, window ou supabase. O mapeamento `all_access` e o
 * cálculo da cota de IA vivem aqui — a regressão "usuário pago exibido como
 * Trial" é coberta por testes em `src/core/__tests__/subscriptionMapping.test.js`.
 */

export function monthKey(date) {
  const d = date || new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function isNoSubscriptionRow(error) {
  return Boolean(error && error.code === "PGRST116");
}

/**
 * Converte uma linha da tabela `subscriptions` (snake_case) para o shape
 * usado pelo frontend (camelCase), preservando o que já existe no `prev`.
 */
export function mapSubscriptionFromServer(row, prev = {}, serverStatus = null) {
  const prevSafe = prev || {};
  const moduleMeta =
    row?.ai_expansion && typeof row.ai_expansion === "object"
      ? (row.ai_expansion._moduleMeta || {})
      : {};

  return {
    ...prevSafe,
    plan: row?.plan || prevSafe.plan || "trial",
    billing: row?.billing || prevSafe.billing || "monthly",
    startDate: row?.start_date || prevSafe.startDate,
    nextBilling: serverStatus?.nextBilling ?? row?.next_billing ?? prevSafe.nextBilling ?? null,
    aiAnalysesUsed: row?.ai_analyses_used ?? prevSafe.aiAnalysesUsed ?? 0,
    trialEvaluationsUsed: row?.trial_evaluations_used ?? prevSafe.trialEvaluationsUsed ?? 0,
    aiPeriodStart: row?.ai_period_start || prevSafe.aiPeriodStart,
    aiExpansion: row?.ai_expansion || null,
    extraUsers: Array.isArray(row?.extra_users) ? row.extra_users : [],
    unlockedModules: Array.isArray(serverStatus?.unlockedModules)
      ? serverStatus.unlockedModules
      : (Array.isArray(row?.unlocked_modules) ? row.unlocked_modules : []),
    moduleActivations:
      serverStatus?.moduleActivations || moduleMeta.activations || prevSafe.moduleActivations || {},
    moduleActivatedAt:
      serverStatus?.moduleActivatedAt ?? moduleMeta.activatedAt ?? prevSafe.moduleActivatedAt ?? null,
    moduleSwapAnchors: Array.isArray(serverStatus?.pendingAnchors)
      ? serverStatus.pendingAnchors
      : (Array.isArray(moduleMeta.pendingAnchors)
        ? moduleMeta.pendingAnchors
        : (prevSafe.moduleSwapAnchors || [])),
    billingStatus: row?.billing_status || "trialing",
  };
}

/**
 * Deriva a cota de análises de IA a partir da assinatura (plano + expansão),
 * aplicando o reset mensal quando `aiPeriodStart` não corresponde ao mês atual.
 */
export function computeAiQuota(sub = {}, now = new Date()) {
  const plan = sub?.plan || "trial";
  const baseLimit = AI_LIMITS[plan] || 0;
  const expansionLimit = sub?.aiExpansion?.analyses || 0;
  const aiLimit = baseLimit + expansionLimit;
  const currentMonth = monthKey(now);
  const aiPeriodStart = sub?.aiPeriodStart || currentMonth;
  const needsReset = aiPeriodStart !== currentMonth;
  const aiAnalysesUsed = needsReset ? 0 : (sub?.aiAnalysesUsed || 0);
  const aiRemaining = Math.max(0, aiLimit - aiAnalysesUsed);
  const hasQuota = aiLimit > 0;

  return {
    aiLimit,
    baseLimit,
    expansionLimit,
    aiAnalysesUsed,
    aiRemaining,
    hasQuota,
    needsReset,
    aiPeriodStart,
    currentMonth,
  };
}
