/**
 * Eventos estruturados para Google Tag Manager (GTM-P57RHXRT) / Google Ads.
 * Nunca envia dados pessoais ou clínicos (somente método, moeda, valor e ID de transação).
 */

export function pushDataLayer(payload) {
  if (typeof window === "undefined") return false;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(payload);
  return true;
}

/** Cadastro gratuito (lead/trial) concluído. */
export function trackSignUp(method = "email") {
  return pushDataLayer({ event: "sign_up_sasyra", method });
}

/** Pagamento de plano pago concluído (deduplicado por transaction_id na sessão). */
export function trackPurchase({ value, transactionId, currency = "BRL" } = {}) {
  const numericValue = Number(value);
  const txId = String(transactionId || `sasyra_${Date.now()}`);
  try {
    const key = `sasyra_gtm_purchase_${txId}`;
    if (typeof sessionStorage !== "undefined") {
      if (sessionStorage.getItem(key)) return false;
      sessionStorage.setItem(key, "1");
    }
  } catch {
    // sessionStorage indisponível: segue sem deduplicação
  }
  return pushDataLayer({
    event: "purchase_sasyra",
    currency,
    value: Number.isFinite(numericValue) ? numericValue : 0,
    transaction_id: txId,
  });
}
