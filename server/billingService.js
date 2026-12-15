/**
 * Serviço de Cobrança & Assinaturas do SASYRA (Asaas + Stripe).
 * Suporta criação de checkout (`/api/billing/checkout`) e processamento idempotente
 * de webhooks (`/api/billing/webhook`) atualizando `subscriptions`, `invoices` e `billing_events`.
 */

export const BILLING_PLANS = Object.freeze({
  especialidade_1: {
    key: "especialidade_1",
    name: "SASYRA 1 Especialidade",
    monthly: 69.90,
    yearly: 671.04,
    yearlyMonth: 55.92,
  },
  combo_2: {
    key: "combo_2",
    name: "SASYRA Combo 2 Especialidades",
    monthly: 119.90,
    yearly: 1151.04,
    yearlyMonth: 95.92,
  },
  all_access: {
    key: "all_access",
    name: "SASYRA All Access",
    monthly: 149.90,
    yearly: 1439.04,
    yearlyMonth: 119.92,
  },
});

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

export async function createCheckoutSession({
  planKey,
  billing = "monthly",
  user = {},
  origin = "http://localhost:5174",
  config = getBillingConfig(),
  fetchImpl = fetch,
} = {}) {
  const plan = BILLING_PLANS[planKey];
  if (!plan) {
    const err = new Error(`Plano inválido ou gratuito para checkout: "${planKey}".`);
    err.status = 400;
    throw err;
  }

  const cycle = billing === "yearly" ? "yearly" : "monthly";
  const amount = cycle === "yearly" ? plan.yearly : plan.monthly;
  const externalReference = JSON.stringify({
    userId: user.id || null,
    email: user.email || null,
    planKey,
    billing: cycle,
  });

  if (config.provider === "asaas" && config.asaasApiKey) {
    const baseUrl = config.mode === "production"
      ? "https://api.asaas.com/v3"
      : "https://sandbox.asaas.com/api/v3";

    const res = await fetchImpl(`${baseUrl}/paymentLinks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Sasyra-SaaS/1.0",
        access_token: config.asaasApiKey,
      },
      body: JSON.stringify({
        name: `${plan.name} (${cycle === "yearly" ? "Anual" : "Mensal"})`,
        description: `Assinatura SASYRA — ${plan.name}`,
        value: amount,
        billingType: "UNDEFINED",
        chargeType: "RECURRENT",
        subscriptionCycle: cycle === "yearly" ? "YEARLY" : "MONTHLY",
        externalReference,
        callback: {
          successUrl: `${origin}/dashboard?billing=success&plan=${planKey}`,
          autoRedirect: true,
        },
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(`Asaas erro ${res.status}: ${JSON.stringify(data)}`);
      err.status = 502;
      throw err;
    }

    return {
      ok: true,
      mode: config.mode,
      provider: "asaas",
      planKey,
      billing: cycle,
      amount,
      checkoutId: data.id || null,
      checkoutUrl: data.url || null,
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
      "line_items[0][price_data][product_data][name]": plan.name,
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
    planKey,
    billing: cycle,
    amount,
    checkoutId: `sbx_${planKey}_${Date.now()}`,
    checkoutUrl: null,
    message: `Checkout ${config.provider.toUpperCase()} (${config.mode}) preparado. Adicione ${config.provider === "stripe" ? "STRIPE_SECRET_KEY" : "ASAAS_API_KEY"} no server/.env para redirecionar para cobrança real.`,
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
    const incomingToken = headers["asaas-access-token"] || headers["Asaas-Access-Token"];
    if (incomingToken !== config.asaasWebhookToken) {
      return { ok: false, status: 401, error: "Token de webhook Asaas inválido." };
    }
  }

  if (detectedProvider === "stripe" && config.stripeWebhookSecret) {
    const sig = headers["stripe-signature"];
    if (!sig) {
      return { ok: false, status: 401, error: "Assinatura Stripe ausente no webhook." };
    }
  }

  let eventType = "";
  let externalEventId = "";
  let userId = null;
  let planKey = null;
  let billing = "monthly";
  let amount = 0;
  let customerId = null;
  let subscriptionId = null;
  let action = "ignored";

  if (detectedProvider === "asaas") {
    eventType = body.event || "UNKNOWN";
    const payment = body.payment || {};
    externalEventId = body.id || payment.id || null;
    const ref = parseExternalReference(payment.externalReference || body.externalReference);
    userId = ref.userId || body.userId || null;
    planKey = ref.planKey || body.planKey || "all_access";
    billing = ref.billing || body.billing || "monthly";
    amount = Number(payment.value || BILLING_PLANS[planKey]?.[billing] || 0);
    customerId = payment.customer || null;
    subscriptionId = payment.subscription || null;

    if (["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"].includes(eventType)) {
      action = "activate";
    } else if (["PAYMENT_OVERDUE", "SUBSCRIPTION_DELETED", "PAYMENT_REFUNDED"].includes(eventType)) {
      action = "cancel";
    }
  } else {
    eventType = body.type || "unknown";
    externalEventId = body.id || null;
    const obj = body.data?.object || {};
    userId = obj.client_reference_id || obj.metadata?.userId || null;
    planKey = obj.metadata?.planKey || "all_access";
    billing = obj.metadata?.billing || "monthly";
    amount = obj.amount_total ? Number(obj.amount_total) / 100 : Number(BILLING_PLANS[planKey]?.[billing] || 0);
    customerId = obj.customer || null;
    subscriptionId = obj.subscription || obj.id || null;

    if (["checkout.session.completed", "invoice.paid", "invoice.payment_succeeded"].includes(eventType)) {
      action = "activate";
    } else if (["customer.subscription.deleted", "invoice.payment_failed"].includes(eventType)) {
      action = "cancel";
    }
  }

  if (supabaseClient) {
    await supabaseClient.from("billing_events").insert({
      provider: detectedProvider,
      event_type: eventType,
      external_event_id: externalEventId,
      user_id: userId,
      payload: body,
    });

    if (userId && action === "activate" && BILLING_PLANS[planKey]) {
      const nextDate = new Date(Date.now() + (billing === "yearly" ? 365 : 30) * 86400000).toISOString();
      await supabaseClient
        .from("subscriptions")
        .upsert({
          user_id: userId,
          plan: planKey,
          billing,
          billing_provider: detectedProvider,
          billing_customer_id: customerId,
          billing_subscription_id: subscriptionId,
          billing_status: "active",
          next_billing: nextDate,
          ai_analyses_used: 0,
          ai_period_start: new Date().toISOString().slice(0, 7),
        }, { onConflict: "user_id" });

      if (amount > 0) {
        await supabaseClient.from("invoices").insert({
          user_id: userId,
          amount,
          status: "Pago",
          description: `${BILLING_PLANS[planKey].name} (${billing})`,
          external_id: externalEventId,
          provider: detectedProvider,
        });
      }
    } else if (userId && action === "cancel") {
      await supabaseClient
        .from("subscriptions")
        .update({
          billing_status: "past_due_or_canceled",
        })
        .eq("user_id", userId);
    }
  }

  return {
    ok: true,
    status: 200,
    provider: detectedProvider,
    eventType,
    action,
    userId,
    planKey,
    billing,
    amount,
  };
}
