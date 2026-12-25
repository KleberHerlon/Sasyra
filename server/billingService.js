/**
 * Serviço de Cobrança & Assinaturas do SASYRA (Checkout Transparente Asaas + Stripe).
 * Suporta criação de assinatura transparente (`/api/billing/checkout` via PIX ou Cartão),
 * consulta de status em tempo real (`/api/billing/status`) e webhook idempotente (`/api/billing/webhook`).
 * Segurança: NUNCA registra número de cartão, CVV ou chaves secretas em logs.
 */

import {
  onlyDigits,
  isValidCpfCnpj,
  getBrazilTodayIso,
} from "../src/utils/documentValidation.js";
import { resetCycleSwapWindowForRenewal } from "./moduleEntitlementService.js";

export const BILLING_PLANS = Object.freeze({
  especialidade_1: {
    key: "especialidade_1",
    name: "SASYRA 1 Especialidade",
    monthly: 69.90,
    quarterly: 188.73,
    quarterlyMonth: 62.91,
    yearly: 671.04,
    yearlyMonth: 55.92,
  },
  combo_2: {
    key: "combo_2",
    name: "SASYRA Combo 2 Especialidades",
    monthly: 119.90,
    quarterly: 323.73,
    quarterlyMonth: 107.91,
    yearly: 1151.04,
    yearlyMonth: 95.92,
  },
  all_access: {
    key: "all_access",
    name: "SASYRA All Access",
    monthly: 149.90,
    quarterly: 404.73,
    quarterlyMonth: 134.91,
    yearly: 1439.04,
    yearlyMonth: 119.92,
  },
});

export function normalizeBillingCycle(billing) {
  const val = String(billing || "monthly").trim().toLowerCase();
  if (val === "yearly" || val === "annual") return "yearly";
  if (val === "quarterly") return "quarterly";
  return "monthly";
}

const ASAAS_CYCLES = Object.freeze({
  monthly: { apiCycle: "MONTHLY", label: "Mensal" },
  quarterly: { apiCycle: "QUARTERLY", label: "Trimestral" },
  yearly: { apiCycle: "YEARLY", label: "Anual" },
});

const ASAAS_USER_AGENT = "Sasyra-SaaS/1.0";

function getAsaasBaseUrl(mode) {
  return mode === "production"
    ? "https://api.asaas.com/v3"
    : "https://sandbox.asaas.com/api/v3";
}

function buildAsaasHeaders(apiKey) {
  return {
    "Content-Type": "application/json",
    "User-Agent": ASAAS_USER_AGENT,
    access_token: apiKey,
  };
}

function parseAsaasError(data, status) {
  const firstDesc = data?.errors?.[0]?.description;
  if (firstDesc) return `Asaas: ${firstDesc}`;
  if (data?.message) return `Asaas erro ${status}: ${data.message}`;
  return `Asaas erro ${status}`;
}

export function getBillingConfig(env = process.env) {
  const provider = String(env.BILLING_PROVIDER || "asaas").toLowerCase();
  const mode = String(env.BILLING_MODE || "sandbox").toLowerCase();
  return {
    provider: provider === "stripe" ? "stripe" : "asaas",
    mode: mode === "production" ? "production" : "sandbox",
    asaasApiKey: env.ASAAS_API_KEY?.trim() || "",
    asaasWebhookToken: env.ASAAS_WEBHOOK_TOKEN?.trim() || "",
    stripeSecretKey: env.STRIPE_SECRET_KEY?.trim() || "",
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET?.trim() || "",
  };
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function activateSubscriptionInSupabase({
  supabaseClient,
  userId,
  planKey,
  billing,
  provider = "asaas",
  customerId = null,
  subscriptionId = null,
  amount = 0,
  externalEventId = null,
} = {}) {
  if (!supabaseClient || !userId || !BILLING_PLANS[planKey]) return;

  const cycle = normalizeBillingCycle(billing);
  const cycleDays = cycle === "yearly" ? 365 : (cycle === "quarterly" ? 90 : 30);
  const nextDate = new Date(Date.now() + cycleDays * 86400000).toISOString();

  // Verifica se trata de renovação de ciclo no mesmo plano antes de atualizar next_billing
  let isSamePlanRenewal = false;
  try {
    const subTable = supabaseClient.from("subscriptions");
    if (subTable && typeof subTable.select === "function") {
      const prevRes = await subTable
        .select("plan, billing_status")
        .eq("user_id", userId)
        .limit(1);
      const prevRow = Array.isArray(prevRes?.data) ? prevRes.data[0] : prevRes?.data;
      isSamePlanRenewal = Boolean(
        !prevRes?.error &&
        prevRow?.billing_status === "active" &&
        prevRow?.plan === planKey
      );
    }
  } catch {
    isSamePlanRenewal = false;
  }

  await supabaseClient
    .from("subscriptions")
    .upsert({
      user_id: userId,
      plan: planKey,
      billing: cycle,
      billing_provider: provider,
      billing_customer_id: customerId,
      billing_subscription_id: subscriptionId,
      billing_status: "active",
      next_billing: nextDate,
      ai_analyses_used: 0,
      ai_period_start: new Date().toISOString().slice(0, 7),
    }, { onConflict: "user_id" });

  if (isSamePlanRenewal) {
    await resetCycleSwapWindowForRenewal({
      supabaseClient,
      userId,
      planKey,
    });
  }

  if (amount > 0) {
    let invoiceExists = false;
    if (externalEventId) {
      try {
        const invCheck = await supabaseClient
          .from("invoices")
          .select("id")
          .eq("user_id", userId)
          .eq("external_id", externalEventId)
          .limit(1);
        invoiceExists = Array.isArray(invCheck?.data) && invCheck.data.length > 0;
      } catch { invoiceExists = false; }
    }
    if (!invoiceExists) {
      await supabaseClient.from("invoices").insert({
        user_id: userId,
        amount,
        status: "Pago",
        description: `${BILLING_PLANS[planKey].name} (${cycle})`,
        external_id: externalEventId,
        provider,
      });
    }
  }
}

async function findOrCreateAsaasCustomer({ baseUrl, headers, customer, user, fetchImpl }) {
  const cpfCnpj = onlyDigits(customer?.cpfCnpj);
  if (!isValidCpfCnpj(cpfCnpj)) {
    const err = new Error("Informe um CPF ou CNPJ válido para continuar.");
    err.status = 400;
    throw err;
  }

  const name = String(customer?.name || user?.name || user?.email?.split("@")[0] || "Assinante SASYRA").trim();
  const email = String(customer?.email || user?.email || "").trim();
  if (!email || !email.includes("@")) {
    const err = new Error("Informe um e-mail válido para a assinatura.");
    err.status = 400;
    throw err;
  }

  const searchRes = await fetchImpl(`${baseUrl}/customers?cpfCnpj=${cpfCnpj}`, {
    method: "GET",
    headers,
  });
  const searchData = await searchRes.json().catch(() => ({}));
  if (searchRes.ok && Array.isArray(searchData.data) && searchData.data.length > 0) {
    return { id: searchData.data[0].id, cpfCnpj, name, email };
  }

  const mobilePhone = onlyDigits(customer?.phone);
  const createPayload = {
    name,
    email,
    cpfCnpj,
    notificationDisabled: true,
    ...(mobilePhone.length >= 10 ? { mobilePhone } : {}),
    ...(user?.id ? { externalReference: String(user.id).slice(0, 100) } : {}),
  };

  const createRes = await fetchImpl(`${baseUrl}/customers`, {
    method: "POST",
    headers,
    body: JSON.stringify(createPayload),
  });
  const createData = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !createData.id) {
    const err = new Error(parseAsaasError(createData, createRes.status));
    err.status = createRes.status >= 400 && createRes.status < 500 ? 400 : 502;
    throw err;
  }

  return { id: createData.id, cpfCnpj, name, email };
}

function validateCardPayload({ creditCard, creditCardHolderInfo, resolvedCustomer }) {
  const number = onlyDigits(creditCard?.number);
  const holderName = String(creditCard?.holderName || "").trim();
  const expiryMonth = onlyDigits(creditCard?.expiryMonth).padStart(2, "0");
  let expiryYear = onlyDigits(creditCard?.expiryYear);
  if (expiryYear.length === 2) expiryYear = `20${expiryYear}`;
  const ccv = onlyDigits(creditCard?.ccv);

  if (!holderName || holderName.length < 3) {
    const err = new Error("Informe o nome impresso no cartão.");
    err.status = 400;
    throw err;
  }
  if (number.length < 13 || number.length > 19) {
    const err = new Error("Número do cartão de crédito inválido.");
    err.status = 400;
    throw err;
  }
  const monthNum = Number(expiryMonth);
  if (!monthNum || monthNum < 1 || monthNum > 12 || expiryYear.length !== 4) {
    const err = new Error("Validade do cartão inválida (use MM/AA).");
    err.status = 400;
    throw err;
  }
  if (ccv.length < 3 || ccv.length > 4) {
    const err = new Error("Código de segurança (CVV) inválido.");
    err.status = 400;
    throw err;
  }

  const holderCpfCnpj = onlyDigits(creditCardHolderInfo?.cpfCnpj || resolvedCustomer.cpfCnpj);
  const postalCode = onlyDigits(creditCardHolderInfo?.postalCode);
  const addressNumber = String(creditCardHolderInfo?.addressNumber || "").trim();
  const phone = onlyDigits(creditCardHolderInfo?.phone);
  const holderNameClean = String(creditCardHolderInfo?.name || resolvedCustomer.name).trim();
  const holderEmail = String(creditCardHolderInfo?.email || resolvedCustomer.email).trim();

  if (!isValidCpfCnpj(holderCpfCnpj)) {
    const err = new Error("CPF/CNPJ do titular do cartão inválido.");
    err.status = 400;
    throw err;
  }
  if (postalCode.length !== 8) {
    const err = new Error("Informe um CEP válido com 8 dígitos.");
    err.status = 400;
    throw err;
  }
  if (!addressNumber) {
    const err = new Error("Informe o número do endereço do titular.");
    err.status = 400;
    throw err;
  }
  if (phone.length < 10 || phone.length > 11) {
    const err = new Error("Informe o telefone/WhatsApp do titular com DDD.");
    err.status = 400;
    throw err;
  }

  return {
    creditCard: {
      holderName,
      number,
      expiryMonth,
      expiryYear,
      ccv,
    },
    creditCardHolderInfo: {
      name: holderNameClean,
      email: holderEmail,
      cpfCnpj: holderCpfCnpj,
      postalCode,
      addressNumber,
      phone,
      mobilePhone: phone,
    },
  };
}

export async function createCheckoutSession({
  planKey,
  billing = "monthly",
  paymentMethod = "PIX",
  customer = {},
  creditCard = null,
  creditCardHolderInfo = null,
  remoteIp = "127.0.0.1",
  user = {},
  origin = "https://sasyra.com.br",
  config = getBillingConfig(),
  supabaseClient = null,
  fetchImpl = fetch,
} = {}) {
  const plan = BILLING_PLANS[planKey];
  if (!plan) {
    const err = new Error(`Plano inválido ou gratuito para checkout: "${planKey}".`);
    err.status = 400;
    throw err;
  }

  const cycle = normalizeBillingCycle(billing);
  const amount = plan[cycle];
  const cycleMeta = ASAAS_CYCLES[cycle];
  const method = String(paymentMethod || "PIX").toUpperCase() === "CREDIT_CARD" ? "CREDIT_CARD" : "PIX";

  const externalReference = JSON.stringify(
    user.id
      ? { userId: user.id, planKey, billing: cycle }
      : { email: user.email || customer?.email || null, planKey, billing: cycle }
  );

  if (config.provider === "asaas" && config.asaasApiKey) {
    const baseUrl = getAsaasBaseUrl(config.mode);
    const headers = buildAsaasHeaders(config.asaasApiKey);

    const resolvedCustomer = await findOrCreateAsaasCustomer({
      baseUrl,
      headers,
      customer,
      user,
      fetchImpl,
    });

    const subscriptionPayload = {
      customer: resolvedCustomer.id,
      billingType: method,
      value: amount,
      nextDueDate: getBrazilTodayIso(),
      cycle: cycleMeta.apiCycle,
      description: `Assinatura SASYRA — ${plan.name} (${cycleMeta.label})`,
      externalReference,
    };

    if (method === "CREDIT_CARD") {
      const cardData = validateCardPayload({
        creditCard,
        creditCardHolderInfo,
        resolvedCustomer,
      });
      subscriptionPayload.creditCard = cardData.creditCard;
      subscriptionPayload.creditCardHolderInfo = cardData.creditCardHolderInfo;
      subscriptionPayload.remoteIp = remoteIp || "127.0.0.1";
    }

    const subRes = await fetchImpl(`${baseUrl}/subscriptions`, {
      method: "POST",
      headers,
      body: JSON.stringify(subscriptionPayload),
    });
    const subData = await subRes.json().catch(() => ({}));
    if (!subRes.ok || !subData.id) {
      const err = new Error(parseAsaasError(subData, subRes.status));
      err.status = subRes.status >= 400 && subRes.status < 500 ? 400 : 502;
      throw err;
    }

    // Buscar primeira cobrança gerada para a assinatura
    let paymentsData = {};
    for (let attempt = 0; attempt < 2; attempt++) {
      const payRes = await fetchImpl(`${baseUrl}/subscriptions/${subData.id}/payments`, {
        method: "GET",
        headers,
      });
      paymentsData = await payRes.json().catch(() => ({}));
      if (payRes.ok && Array.isArray(paymentsData.data) && paymentsData.data.length > 0) {
        break;
      }
      if (attempt === 0) await waitMs(450);
    }

    const firstPayment = Array.isArray(paymentsData.data) ? paymentsData.data[0] : null;

    if (supabaseClient && user.id) {
      try {
        await supabaseClient
          .from("subscriptions")
          .update({
            billing_provider: "asaas",
            billing_customer_id: resolvedCustomer.id,
            billing_subscription_id: subData.id,
          })
          .eq("user_id", user.id);
      } catch {
        // Atualização auxiliar de tracking no Supabase não deve bloquear geração do Pix/Cartão.
      }
    }

    if (method === "PIX") {
      if (!firstPayment?.id) {
        const err = new Error("Cobrança Pix gerada, mas ainda indisponível. Tente novamente em instantes.");
        err.status = 502;
        throw err;
      }

      const qrRes = await fetchImpl(`${baseUrl}/payments/${firstPayment.id}/pixQrCode`, {
        method: "GET",
        headers,
      });
      const qrData = await qrRes.json().catch(() => ({}));
      if (!qrRes.ok || !qrData.payload) {
        const err = new Error(parseAsaasError(qrData, qrRes.status));
        err.status = 502;
        throw err;
      }

      return {
        ok: true,
        mode: config.mode,
        provider: "asaas",
        paymentMethod: "PIX",
        planKey,
        billing: cycle,
        amount,
        subscriptionId: subData.id,
        paymentId: firstPayment.id,
        status: firstPayment.status || "PENDING",
        encodedImage: qrData.encodedImage || "",
        payload: qrData.payload || "",
        expirationDate: qrData.expirationDate || null,
      };
    }

    const paymentStatus = String(firstPayment?.status || subData.status || "").toUpperCase();
    const isPaidNow = ["CONFIRMED", "RECEIVED"].includes(paymentStatus) || paymentStatus === "ACTIVE";
    if (isPaidNow && supabaseClient && user.id) {
      await activateSubscriptionInSupabase({
        supabaseClient,
        userId: user.id,
        planKey,
        billing: cycle,
        provider: "asaas",
        customerId: resolvedCustomer.id,
        subscriptionId: subData.id,
        amount,
        externalEventId: firstPayment?.id || subData.id,
      });
    }

    return {
      ok: true,
      mode: config.mode,
      provider: "asaas",
      paymentMethod: "CREDIT_CARD",
      planKey,
      billing: cycle,
      amount,
      subscriptionId: subData.id,
      paymentId: firstPayment?.id || null,
      status: paymentStatus || "CONFIRMED",
      activated: isPaidNow,
    };
  }

  if (config.provider === "stripe" && config.stripeSecretKey) {
    const params = new URLSearchParams({
      mode: "subscription",
      success_url: `${origin}/dashboard?billing=success&plan=${planKey}`,
      cancel_url: `${origin}/dashboard?billing=cancelled`,
      "line_items[0][price_data][currency]": "brl",
      "line_items[0][price_data][unit_amount]": String(Math.round(amount * 100)),
      "line_items[0][price_data][recurring][interval]": cycle === "yearly" ? "year" : "month",
      ...(cycle === "quarterly" ? { "line_items[0][price_data][recurring][interval_count]": "3" } : {}),
      "line_items[0][price_data][product_data][name]": `${plan.name} (${cycleMeta.label})`,
      "line_items[0][quantity]": "1",
      client_reference_id: user.id || user.email || "sasyra_user",
      "metadata[planKey]": planKey,
      "metadata[billing]": cycle,
    });
    if (user.email) params.set("customer_email", user.email);

    const res = await fetchImpl("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Bearer ${config.stripeSecretKey}`,
      },
      body: params.toString(),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(`Stripe erro ${res.status}: ${JSON.stringify(data)}`);
      err.status = 502;
      throw err;
    }

    return {
      ok: true,
      mode: config.mode,
      provider: "stripe",
      paymentMethod: "STRIPE_HOSTED",
      planKey,
      billing: cycle,
      amount,
      checkoutId: data.id || null,
      checkoutUrl: data.url || null,
    };
  }

  // Modo Sandbox local sem chave externa configurada
  return {
    ok: true,
    mode: "sandbox_simulated",
    provider: config.provider,
    billingMode: config.mode,
    paymentMethod: method,
    planKey,
    billing: cycle,
    amount,
    checkoutId: `sbx_${planKey}_${Date.now()}`,
    checkoutUrl: null,
    message: `Checkout ${config.provider.toUpperCase()} (${config.mode}) preparado. Adicione ${config.provider === "stripe" ? "STRIPE_SECRET_KEY" : "ASAAS_API_KEY"} no server/.env para cobrança real.`,
  };
}

export async function checkBillingPaymentStatus({
  paymentId = null,
  subscriptionId = null,
  planKey = null,
  billing = "monthly",
  userId = null,
  supabaseClient = null,
  config = getBillingConfig(),
  fetchImpl = fetch,
} = {}) {
  if (supabaseClient && userId) {
    const { data: subRow } = await supabaseClient
      .from("subscriptions")
      .select("plan, billing, billing_status, billing_subscription_id")
      .eq("user_id", userId)
      .single();

    if (
      subRow?.billing_status === "active" &&
      subRow.plan &&
      subRow.plan !== "trial" &&
      (!planKey || subRow.plan === planKey)
    ) {
      return {
        ok: true,
        confirmed: true,
        status: "CONFIRMED",
        plan: subRow.plan,
        billing: subRow.billing || normalizeBillingCycle(billing),
      };
    }
  }

  if (config.provider === "asaas" && config.asaasApiKey && paymentId) {
    const baseUrl = getAsaasBaseUrl(config.mode);
    const headers = buildAsaasHeaders(config.asaasApiKey);
    const stRes = await fetchImpl(`${baseUrl}/payments/${paymentId}/status`, {
      method: "GET",
      headers,
    });
    const stData = await stRes.json().catch(() => ({}));
    const currentStatus = String(stData?.status || "PENDING").toUpperCase();
    const isConfirmed = ["RECEIVED", "CONFIRMED"].includes(currentStatus);

    if (isConfirmed) {
      const cycle = normalizeBillingCycle(billing);
      const amount = BILLING_PLANS[planKey]?.[cycle] || 0;
      if (supabaseClient && userId && planKey) {
        await activateSubscriptionInSupabase({
          supabaseClient,
          userId,
          planKey,
          billing: cycle,
          provider: "asaas",
          subscriptionId,
          amount,
          externalEventId: paymentId,
        });
      }
      return {
        ok: true,
        confirmed: true,
        status: currentStatus,
        plan: planKey,
        billing: cycle,
      };
    }

    return {
      ok: true,
      confirmed: false,
      status: currentStatus,
    };
  }

  return {
    ok: true,
    confirmed: false,
    status: "PENDING",
  };
}

function parseExternalReference(ref) {
  if (!ref) return {};
  if (typeof ref === "object") return ref;
  try {
    return JSON.parse(ref);
  } catch {
    return {};
  }
}

export async function processBillingWebhook({
  provider,
  headers = {},
  body = {},
  supabaseClient = null,
  config = getBillingConfig(),
} = {}) {
  const detectedProvider =
    provider ||
    (headers["stripe-signature"] || body?.type?.startsWith("checkout.") || body?.type?.startsWith("invoice.")
      ? "stripe"
      : config.provider);

  if (detectedProvider === "asaas" && config.asaasWebhookToken) {
    const rawHeader = headers["asaas-access-token"] || headers["Asaas-Access-Token"] || "";
    const incomingToken = String(rawHeader).trim();
    if (!incomingToken) {
      return {
        ok: false,
        status: 401,
        authReason: "missing_header",
        incomingTokenLen: 0,
        configuredTokenLen: config.asaasWebhookToken.length,
        error: "Token de webhook Asaas ausente no header asaas-access-token.",
      };
    }
    if (incomingToken !== config.asaasWebhookToken) {
      return {
        ok: false,
        status: 401,
        authReason: "token_mismatch",
        incomingTokenLen: incomingToken.length,
        configuredTokenLen: config.asaasWebhookToken.length,
        error: "Token de webhook Asaas inválido.",
      };
    }
  }

  if (detectedProvider === "stripe" && config.stripeWebhookSecret) {
    const sig = headers["stripe-signature"];
    if (!sig) {
      return { ok: false, status: 401, authReason: "missing_header", error: "Assinatura Stripe ausente no webhook." };
    }
  }

  let eventType = "";
  let externalEventId = "";
  let eventTimestamp = null;
  let userId = null;
  let planKey = null;
  let billing = "monthly";
  let amount = 0;
  let customerId = null;
  let subscriptionId = null;
  let action = "ignored";
  let cancelStatus = "past_due_or_canceled";

  if (detectedProvider === "asaas") {
    eventType = body.event || "UNKNOWN";
    const payment = body.payment || {};
    const subObj = body.subscription || {};
    externalEventId = body.id || (payment.id ? `${eventType}:${payment.id}` : null) || (subObj.id ? `${eventType}:${subObj.id}` : null);
    eventTimestamp = body.dateCreated || payment.confirmedDate || payment.paymentDate || payment.dateCreated || null;
    const ref = parseExternalReference(payment.externalReference || subObj.externalReference || body.externalReference);
    userId = ref.userId || body.userId || null;
    planKey = ref.planKey || body.planKey || "all_access";
    billing = normalizeBillingCycle(ref.billing || body.billing || "monthly");
    amount = Number(payment.value || subObj.value || BILLING_PLANS[planKey]?.[billing] || 0);
    customerId = payment.customer || subObj.customer || null;
    subscriptionId = payment.subscription || subObj.id || null;

    if (["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_RESTORED"].includes(eventType)) {
      action = "activate";
    } else if (["PAYMENT_OVERDUE"].includes(eventType)) {
      action = "cancel";
      cancelStatus = "past_due";
    } else if (["PAYMENT_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED"].includes(eventType)) {
      action = "cancel";
      cancelStatus = "refunded";
    } else if (["SUBSCRIPTION_DELETED", "SUBSCRIPTION_INACTIVATED"].includes(eventType)) {
      action = "cancel";
      cancelStatus = "canceled";
    } else {
      action = "recorded";
    }
  } else {
    eventType = body.type || "unknown";
    externalEventId = body.id || null;
    eventTimestamp = body.created ? new Date(Number(body.created) * 1000).toISOString() : null;
    const obj = body.data?.object || {};
    userId = obj.client_reference_id || obj.metadata?.userId || null;
    planKey = obj.metadata?.planKey || "all_access";
    billing = normalizeBillingCycle(obj.metadata?.billing || "monthly");
    amount = obj.amount_total ? Number(obj.amount_total) / 100 : Number(BILLING_PLANS[planKey]?.[billing] || 0);
    customerId = obj.customer || null;
    subscriptionId = obj.subscription || obj.id || null;

    if (["checkout.session.completed", "invoice.paid", "invoice.payment_succeeded"].includes(eventType)) {
      action = "activate";
    } else if (["charge.refunded"].includes(eventType)) {
      action = "cancel";
      cancelStatus = "refunded";
    } else if (["customer.subscription.deleted"].includes(eventType)) {
      action = "cancel";
      cancelStatus = "canceled";
    } else if (["invoice.payment_failed"].includes(eventType)) {
      action = "cancel";
      cancelStatus = "past_due";
    } else {
      action = "recorded";
    }
  }

  let duplicate = false;
  let processingWarning = null;

  if (supabaseClient) {
    // 1) Idempotência por (provider, external_event_id) antes de qualquer mutação
    if (externalEventId) {
      try {
        const dupRes = await supabaseClient
          .from("billing_events")
          .select("id")
          .eq("provider", detectedProvider)
          .eq("external_event_id", externalEventId)
          .limit(1);
        if (Array.isArray(dupRes?.data) && dupRes.data.length > 0) {
          duplicate = true;
          return {
            ok: true,
            status: 200,
            duplicate: true,
            provider: detectedProvider,
            eventType,
            externalEventId,
            action: "duplicate_ignored",
            userId,
            planKey,
            billing,
            amount,
          };
        }
      } catch { /* segue se índice ainda não existir */ }
    }

    if (!userId && subscriptionId) {
      try {
        const subRes = await supabaseClient
          .from("subscriptions")
          .select("user_id, plan, billing")
          .eq("billing_subscription_id", subscriptionId)
          .limit(1);
        const subRow = Array.isArray(subRes?.data) ? subRes.data[0] : subRes?.data;
        if (subRow?.user_id) {
          userId = subRow.user_id;
          if (!refHasPlan(body) && subRow.plan) planKey = subRow.plan;
          if (!refHasBilling(body) && subRow.billing) billing = normalizeBillingCycle(subRow.billing);
        }
      } catch { /* segue com userId null se não encontrado */ }
    }

    // 2) Proteção contra eventos fora de ordem (ex.: PAYMENT_OVERDUE antigo após PAYMENT_CONFIRMED mais novo)
    let outOfOrder = false;
    if (userId && eventTimestamp && action === "cancel") {
      try {
        const latestActiveRes = await supabaseClient
          .from("billing_events")
          .select("event_type, processed_at, payload")
          .eq("user_id", userId)
          .in("event_type", ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_RESTORED", "invoice.paid", "checkout.session.completed"])
          .order("processed_at", { ascending: false })
          .limit(1);
        const latestActive = Array.isArray(latestActiveRes?.data) ? latestActiveRes.data[0] : null;
        const latestTs = latestActive?.payload?.dateCreated || latestActive?.payload?.payment?.confirmedDate || latestActive?.processed_at;
        if (latestTs && new Date(eventTimestamp).getTime() < new Date(latestTs).getTime()) {
          outOfOrder = true;
          action = "ignored_out_of_order";
        }
      } catch { /* segue normalmente */ }
    }

    // 3) Persiste evento antes de processar efeitos colaterais (garante auditoria e não perde fila)
    try {
      await supabaseClient.from("billing_events").insert({
        provider: detectedProvider,
        event_type: eventType,
        external_event_id: externalEventId,
        user_id: userId,
        payload: body,
      });
    } catch (insertErr) {
      processingWarning = insertErr?.message || "Falha ao registrar billing_events";
    }

    // 4) Atualiza assinatura conforme ação (com proteção para retornar 2xx após persistir)
    try {
      if (!outOfOrder && userId && action === "activate" && BILLING_PLANS[planKey]) {
        await activateSubscriptionInSupabase({
          supabaseClient,
          userId,
          planKey,
          billing,
          provider: detectedProvider,
          customerId,
          subscriptionId,
          amount,
          externalEventId,
        });
      } else if (!outOfOrder && userId && action === "cancel") {
        await supabaseClient
          .from("subscriptions")
          .update({
            billing_status: cancelStatus,
            ...(cancelStatus === "canceled" || cancelStatus === "refunded" ? { next_billing: null } : {}),
          })
          .eq("user_id", userId);
      }
    } catch (applyErr) {
      processingWarning = applyErr?.message || "Erro ao aplicar atualização de assinatura";
    }
  }

  return {
    ok: true,
    status: 200,
    duplicate,
    provider: detectedProvider,
    eventType,
    externalEventId,
    action,
    userId,
    planKey,
    billing,
    amount,
    ...(processingWarning ? { warning: processingWarning } : {}),
  };
}

function refHasPlan(body) {
  const ref = parseExternalReference(body?.payment?.externalReference || body?.externalReference);
  return Boolean(ref.planKey || body?.planKey);
}

function refHasBilling(body) {
  const ref = parseExternalReference(body?.payment?.externalReference || body?.externalReference);
  return Boolean(ref.billing || body?.billing);
}

/**
 * Cancela a assinatura recorrente do usuário de forma transparente e sem burocracia
 * no gateway configurado (Asaas/Stripe) e no Supabase, preservando 100% dos prontuários
 * para exportação/download (LGPD + guarda COFFITO 5 anos).
 */
export async function cancelSubscriptionInGateway({
  supabaseClient = null,
  userId,
  reason = "Solicitado pelo usuário na plataforma",
  config = getBillingConfig(),
  fetchImpl = fetch,
} = {}) {
  if (!userId) {
    const err = new Error("Usuário não autenticado para cancelamento.");
    err.status = 401;
    throw err;
  }

  let currentSub = null;
  if (supabaseClient) {
    const { data } = await supabaseClient
      .from("subscriptions")
      .select("plan, billing, billing_provider, billing_subscription_id, billing_status")
      .eq("user_id", userId)
      .single();
    currentSub = data || null;
  }

  const provider = currentSub?.billing_provider || config.provider;
  const subId = currentSub?.billing_subscription_id || null;
  let gatewayCanceled = false;

  if (subId && provider === "asaas" && config.asaasApiKey) {
    const baseUrl = getAsaasBaseUrl(config.mode);
    const res = await fetchImpl(`${baseUrl}/subscriptions/${encodeURIComponent(subId)}`, {
      method: "DELETE",
      headers: buildAsaasHeaders(config.asaasApiKey),
    });
    if (!res.ok && res.status !== 404) {
      const errData = await res.json().catch(() => ({}));
      const err = new Error(parseAsaasError(errData, res.status));
      err.status = res.status;
      throw err;
    }
    gatewayCanceled = true;
  } else if (subId && provider === "stripe" && config.stripeSecretKey) {
    const res = await fetchImpl(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subId)}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${config.stripeSecretKey}`,
      },
    });
    if (!res.ok && res.status !== 404) {
      const errData = await res.json().catch(() => ({}));
      const err = new Error(errData?.error?.message || `Stripe erro ${res.status}`);
      err.status = res.status;
      throw err;
    }
    gatewayCanceled = true;
  }

  const canceledAt = new Date().toISOString();

  if (supabaseClient) {
    await supabaseClient
      .from("subscriptions")
      .update({
        billing_status: "canceled",
        next_billing: null,
      })
      .eq("user_id", userId);

    await supabaseClient.from("billing_events").insert({
      provider: provider || "internal",
      event_type: "SUBSCRIPTION_CANCELED_BY_USER",
      external_event_id: subId || `cancel_${userId}_${Date.now()}`,
      user_id: userId,
      payload: {
        reason: String(reason || "Solicitado pelo usuário"),
        canceledAt,
        gatewayCanceled,
        previousPlan: currentSub?.plan || null,
      },
    });
  }

  return {
    ok: true,
    status: "canceled",
    canceledAt,
    gatewayCanceled,
    portabilityGuaranteed: true,
    message:
      "Assinatura cancelada sem multa ou burocracia. Todos os seus prontuários permanecem disponíveis para download integral em Configurações da Assinatura.",
  };
}
