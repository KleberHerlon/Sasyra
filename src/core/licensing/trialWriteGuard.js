import { evaluateTrialStatus, isSubscriptionCanceledOrExpired } from "./moduleEntitlements";

/**
 * Trava central de escrita do Trial Gratuito.
 *
 * O Trial é uma AMOSTRA GRÁTIS (7 dias OU 5 avaliações com IA — o que acabar
 * primeiro). Quando encerrado, o prontuário entra em modo SOMENTE LEITURA:
 * nenhuma tela pode criar/editar paciente, avaliação, evolução, agenda ou
 * financeiro. Continuam liberados: leitura, relatório na tela, copiar texto e
 * exportação em texto puro (.txt).
 *
 * Esta é a fronteira ÚNICA de decisão. Toda camada de salvamento
 * (supabaseService, useSupabaseData, useClinicalEnhancer, Financeiro, Agenda e
 * os callbacks centrais de ProductionApp) consulta `assertTrialWritable()`
 * antes de gravar qualquer registro clínico.
 */

export const TRIAL_READ_ONLY_CODE = "TRIAL_READ_ONLY";
export const TRIAL_READ_ONLY_EVENT = "sasyra-trial-readonly-blocked";

function readSubscription() {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem("sasyra_subscription");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Avalia (síncrono) se a escrita clínica está bloqueada para o usuário atual.
 * - `blocked: false` para plano pago, avulso legado e trial ainda ativo.
 * - `blocked: true` somente quando plan === "trial" e o trial terminou.
 */
export function getTrialWriteStatus() {
  const sub = readSubscription();
  if (!sub) {
    return { blocked: false, isTrial: false, isExpired: false, isLimitReached: false, isCanceled: false, reason: null };
  }
  if (isSubscriptionCanceledOrExpired(sub)) {
    return {
      blocked: true,
      isTrial: sub.plan === "trial",
      isExpired: true,
      isLimitReached: false,
      isCanceled: true,
      reason: "Sua assinatura está cancelada ou expirada.",
    };
  }
  if (sub.plan !== "trial") {
    return { blocked: false, isTrial: false, isExpired: false, isLimitReached: false, isCanceled: false, reason: null };
  }
  const status = evaluateTrialStatus(sub);
  return {
    blocked: Boolean(status.isOver),
    isTrial: true,
    isExpired: Boolean(status.isExpired),
    isLimitReached: Boolean(status.isLimitReached),
    isCanceled: false,
    reason: status.isExpired
      ? "O período de 7 dias da sua amostra grátis terminou."
      : "Você utilizou as 5 avaliações com IA da sua amostra grátis.",
  };
}

export function isTrialReadOnly() {
  return getTrialWriteStatus().blocked;
}

/**
 * Lança erro `TRIAL_READ_ONLY` se a escrita estiver bloqueada.
 * As camadas de salvamento devem propagar esse erro sem gravar nada.
 */
export function assertTrialWritable() {
  const status = getTrialWriteStatus();
  if (status.blocked) {
    const err = new Error(
      `${status.reason} Seus prontuários continuam em modo leitura. Assine um plano para criar ou editar registros.`
    );
    err.code = TRIAL_READ_ONLY_CODE;
    throw err;
  }
  return true;
}

/**
 * Emite um evento global para que a UI exiba o CTA "Escolher Plano" quando
 * uma tentativa de escrita for bloqueada.
 */
export function notifyTrialReadOnlyBlocked() {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(TRIAL_READ_ONLY_EVENT));
  } catch {
    /* ignore */
  }
}
