import { describe, it, expect, vi } from "vitest";
import {
  BILLING_PLANS,
  createCheckoutSession,
  checkBillingPaymentStatus,
  processBillingWebhook,
} from "../../../server/billingService.js";
import { isValidCpfCnpj, formatCpfCnpj } from "../../utils/documentValidation.js";

function createMockSupabase() {
  const events = [];
  const upserts = [];
  const updates = [];
  const invoices = [];
  const queryChain = (rowsFn) => {
    const filters = [];
    const chain = {
      eq: (col, val) => { filters.push([col, val]); return chain; },
      in: (col, vals) => { filters.push([col, vals]); return chain; },
      order: () => chain,
      limit: () => {
        const rows = rowsFn().filter((r) => filters.every(([c, v]) => Array.isArray(v) ? v.includes(r[c]) : r[c] === v));
        return Promise.resolve({ data: rows, error: null });
      },
    };
    return chain;
  };
  return {
    events,
    upserts,
    updates,
    invoices,
    from: vi.fn((table) => {
      if (table === "billing_events") {
        return {
          select: () => queryChain(() => events),
          insert: async (payload) => { events.push({ ...payload, processed_at: new Date().toISOString() }); return { error: null }; },
        };
      }
      if (table === "subscriptions") {
        return {
          select: () => queryChain(() => upserts),
          upsert: async (payload) => { upserts.push(payload); return { error: null }; },
          update: (payload) => ({
            eq: (_col, val) => ({
              then(onFulfilled, onRejected) {
                updates.push({ payload, val });
                return Promise.resolve({ error: null }).then(onFulfilled, onRejected);
              },
            }),
          }),
        };
      }
      if (table === "invoices") {
        return {
          select: () => queryChain(() => invoices),
          insert: async (payload) => { invoices.push(payload); return { error: null }; },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    }),
  };
}

describe("Billing Gateway Service (Asaas & Stripe)", () => {
  it("mantem precificacao comercial oficial e suporta checkout sandbox sem chaves externas", async () => {
    expect(BILLING_PLANS.especialidade_1.monthly).toBe(69.9);
    expect(BILLING_PLANS.especialidade_1.quarterly).toBe(188.73);
    expect(BILLING_PLANS.especialidade_1.quarterlyMonth).toBe(62.91);
    expect(BILLING_PLANS.combo_2.monthly).toBe(119.9);
    expect(BILLING_PLANS.combo_2.quarterly).toBe(323.73);
    expect(BILLING_PLANS.all_access.monthly).toBe(149.9);
    expect(BILLING_PLANS.all_access.quarterly).toBe(404.73);

    const res = await createCheckoutSession({
      planKey: "all_access",
      billing: "monthly",
      user: { id: "user-1", email: "fisio@sasyra.com.br" },
      config: { provider: "asaas", mode: "sandbox", asaasApiKey: "", stripeSecretKey: "" },
    });

    expect(res.ok).toBe(true);
    expect(res.mode).toBe("sandbox_simulated");
    expect(res.provider).toBe("asaas");
    expect(res.amount).toBe(149.9);
  });

  it("cria cliente e assinatura transparente PIX e CREDIT_CARD no Asaas e Stripe quando chaves estão configuradas (mock)", async () => {
    expect(isValidCpfCnpj("52998224725")).toBe(true);
    expect(isValidCpfCnpj("11222333000181")).toBe(true);
    expect(isValidCpfCnpj("11111111111")).toBe(false);
    expect(formatCpfCnpj("52998224725")).toBe("529.982.247-25");

    await expect(
      createCheckoutSession({
        planKey: "especialidade_1",
        billing: "monthly",
        paymentMethod: "PIX",
        customer: { name: "Dr. Teste", email: "a@b.com", cpfCnpj: "111.111.111-11" },
        config: { provider: "asaas", mode: "production", asaasApiKey: "asaas_prod_mock" },
        fetchImpl: vi.fn(),
      })
    ).rejects.toThrow(/CPF ou CNPJ válido/i);

    const supabase = createMockSupabase();
    const pixCalls = [];
    const asaasPixFetch = vi.fn(async (url, opts) => {
      pixCalls.push({ url, method: opts?.method || "GET", body: opts?.body ? JSON.parse(opts.body) : null });
      if (url.includes("/customers?cpfCnpj=")) {
        return { ok: true, json: async () => ({ data: [] }) };
      }
      if (url.endsWith("/customers")) {
        return { ok: true, json: async () => ({ id: "cus_new_1" }) };
      }
      if (url.endsWith("/subscriptions")) {
        return { ok: true, json: async () => ({ id: "sub_pix_1", status: "ACTIVE" }) };
      }
      if (url.includes("/subscriptions/sub_pix_1/payments")) {
        return { ok: true, json: async () => ({ data: [{ id: "pay_pix_1", status: "PENDING" }] }) };
      }
      if (url.includes("/payments/pay_pix_1/pixQrCode")) {
        return {
          ok: true,
          json: async () => ({
            encodedImage: "BASE64_QR_MOCK",
            payload: "00020126580014BR.GOV.BCB.PIX",
            expirationDate: "2026-12-16 09:00:00",
          }),
        };
      }
      throw new Error(`Unexpected Asaas URL: ${url}`);
    });

    const asaasPix = await createCheckoutSession({
      planKey: "especialidade_1",
      billing: "quarterly",
      paymentMethod: "PIX",
      customer: { name: "Dra. Ana", email: "ana@clinica.com.br", cpfCnpj: "529.982.247-25", phone: "(11) 98765-4321" },
      user: { id: "u-q1", email: "ana@clinica.com.br" },
      config: { provider: "asaas", mode: "production", asaasApiKey: "asaas_prod_mock" },
      supabaseClient: supabase,
      fetchImpl: asaasPixFetch,
    });

    expect(asaasPix.paymentMethod).toBe("PIX");
    expect(asaasPix.subscriptionId).toBe("sub_pix_1");
    expect(asaasPix.paymentId).toBe("pay_pix_1");
    expect(asaasPix.encodedImage).toBe("BASE64_QR_MOCK");
    expect(asaasPix.payload).toContain("BR.GOV.BCB.PIX");
    expect(asaasPix.amount).toBe(188.73);

    const subReq = pixCalls.find((c) => c.url.endsWith("/subscriptions"));
    expect(subReq.body.billingType).toBe("PIX");
    expect(subReq.body.cycle).toBe("QUARTERLY");
    expect(subReq.body.value).toBe(188.73);
    expect(subReq.body.nextDueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(subReq.body.externalReference.length).toBeLessThanOrEqual(100);

    const asaasCardFetch = vi.fn(async (url, opts) => {
      if (url.includes("/customers?cpfCnpj=")) {
        return { ok: true, json: async () => ({ data: [{ id: "cus_existing_1" }] }) };
      }
      if (url.endsWith("/subscriptions")) {
        const body = JSON.parse(opts.body);
        expect(body.billingType).toBe("CREDIT_CARD");
        expect(body.cycle).toBe("YEARLY");
        expect(body.value).toBe(1151.04);
        expect(body.creditCardHolderInfo.postalCode).toBe("01310100");
        expect(body.remoteIp).toBe("177.10.20.30");
        return { ok: true, json: async () => ({ id: "sub_card_1", status: "ACTIVE" }) };
      }
      if (url.includes("/subscriptions/sub_card_1/payments")) {
        return { ok: true, json: async () => ({ data: [{ id: "pay_card_1", status: "CONFIRMED" }] }) };
      }
      throw new Error(`Unexpected Card URL: ${url}`);
    });

    const asaasCard = await createCheckoutSession({
      planKey: "combo_2",
      billing: "yearly",
      paymentMethod: "CREDIT_CARD",
      customer: { name: "Dr. Carlos", email: "carlos@clinica.com.br", cpfCnpj: "52998224725", phone: "11999998888" },
      creditCard: {
        holderName: "CARLOS SILVA",
        number: "4111111111111111",
        expiryMonth: "12",
        expiryYear: "2030",
        ccv: "123",
      },
      creditCardHolderInfo: {
        postalCode: "01310-100",
        addressNumber: "500",
        phone: "(11) 99999-8888",
      },
      remoteIp: "177.10.20.30",
      user: { id: "u-card-1", email: "carlos@clinica.com.br" },
      config: { provider: "asaas", mode: "production", asaasApiKey: "asaas_prod_mock" },
      supabaseClient: supabase,
      fetchImpl: asaasCardFetch,
    });

    expect(asaasCard.paymentMethod).toBe("CREDIT_CARD");
    expect(asaasCard.activated).toBe(true);
    expect(supabase.upserts[0]).toMatchObject({
      user_id: "u-card-1",
      plan: "combo_2",
      billing: "yearly",
      billing_status: "active",
    });

    const statusConfirmed = await checkBillingPaymentStatus({
      paymentId: "pay_pix_1",
      subscriptionId: "sub_pix_1",
      planKey: "especialidade_1",
      billing: "quarterly",
      userId: "u-q1",
      supabaseClient: null,
      config: { provider: "asaas", mode: "production", asaasApiKey: "asaas_prod_mock" },
      fetchImpl: vi.fn(async () => ({ ok: true, json: async () => ({ status: "RECEIVED" }) })),
    });
    expect(statusConfirmed).toMatchObject({ ok: true, confirmed: true, status: "RECEIVED", plan: "especialidade_1" });

    const stripeFetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" }),
    }));
    const stripeCheckout = await createCheckoutSession({
      planKey: "especialidade_1",
      billing: "monthly",
      user: { id: "u-3", email: "c@d.com" },
      config: { provider: "stripe", mode: "sandbox", stripeSecretKey: "sk_test_mock" },
      fetchImpl: stripeFetch,
    });
    expect(stripeCheckout.checkoutUrl).toBe("https://checkout.stripe.com/c/pay/cs_test_1");
    expect(stripeCheckout.provider).toBe("stripe");
  });

  it("processa webhooks Asaas e Stripe validando token e atualizando subscriptions e invoices", async () => {
    const supabase = createMockSupabase();

    const denied = await processBillingWebhook({
      provider: "asaas",
      headers: { "asaas-access-token": "wrong" },
      body: { event: "PAYMENT_CONFIRMED" },
      supabaseClient: supabase,
      config: { provider: "asaas", asaasWebhookToken: "secret-tok" },
    });
    expect(denied.ok).toBe(false);
    expect(denied.status).toBe(401);

    const okAsaas = await processBillingWebhook({
      provider: "asaas",
      headers: { "asaas-access-token": "secret-tok" },
      body: {
        id: "evt_1",
        event: "PAYMENT_CONFIRMED",
        payment: {
          id: "pay_1",
          value: 149.9,
          customer: "cus_1",
          subscription: "sub_1",
          externalReference: JSON.stringify({ userId: "user-99", planKey: "all_access", billing: "monthly" }),
        },
      },
      supabaseClient: supabase,
      config: { provider: "asaas", asaasWebhookToken: "secret-tok" },
    });
    expect(okAsaas.ok).toBe(true);
    expect(okAsaas.action).toBe("activate");
    expect(supabase.upserts[0]).toMatchObject({
      user_id: "user-99",
      plan: "all_access",
      billing_provider: "asaas",
      billing_status: "active",
    });
    expect(supabase.invoices[0]).toMatchObject({ user_id: "user-99", amount: 149.9 });

    const okStripe = await processBillingWebhook({
      provider: "stripe",
      headers: { "stripe-signature": "t=1,v1=abc" },
      body: {
        id: "evt_stripe_1",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_1",
            client_reference_id: "user-88",
            amount_total: 11990,
            customer: "cus_s1",
            subscription: "sub_s1",
            metadata: { planKey: "combo_2", billing: "monthly" },
          },
        },
      },
      supabaseClient: supabase,
      config: { provider: "stripe", stripeWebhookSecret: "whsec_test" },
    });
    expect(okStripe.action).toBe("activate");
    expect(supabase.upserts[1]).toMatchObject({ user_id: "user-88", plan: "combo_2", billing_provider: "stripe" });

    const okAsaasQuarterly = await processBillingWebhook({
      provider: "asaas",
      headers: { "asaas-access-token": "secret-tok" },
      body: {
        id: "evt_q1",
        event: "PAYMENT_RECEIVED",
        payment: {
          id: "pay_q1",
          value: 404.73,
          customer: "cus_q1",
          subscription: "sub_q1",
          externalReference: JSON.stringify({ userId: "user-q1", planKey: "all_access", billing: "quarterly" }),
        },
      },
      supabaseClient: supabase,
      config: { provider: "asaas", asaasWebhookToken: "secret-tok" },
    });
    expect(okAsaasQuarterly.action).toBe("activate");
    expect(supabase.upserts[2]).toMatchObject({
      user_id: "user-q1",
      plan: "all_access",
      billing: "quarterly",
      billing_status: "active",
    });
  });

  it("garante idempotência por external_event_id, trata evento fora de ordem e diferencia reembolso/cancelamento", async () => {
    const supabase = createMockSupabase();
    const cfg = { provider: "asaas", asaasWebhookToken: "tok-1" };

    // 1) Evento inicial PAYMENT_CONFIRMED (mais recente)
    const first = await processBillingWebhook({
      provider: "asaas",
      headers: { "asaas-access-token": "tok-1" },
      body: {
        id: "evt_dup_1",
        event: "PAYMENT_CONFIRMED",
        dateCreated: "2026-12-25T12:00:00Z",
        payment: {
          id: "pay_dup_1",
          value: 149.9,
          subscription: "sub_dup_1",
          externalReference: JSON.stringify({ userId: "user-dup", planKey: "all_access", billing: "monthly" }),
        },
      },
      supabaseClient: supabase,
      config: cfg,
    });
    expect(first.ok).toBe(true);
    expect(first.status).toBe(200);
    expect(first.action).toBe("activate");
    expect(supabase.upserts).toHaveLength(1);
    expect(supabase.invoices).toHaveLength(1);

    // 2) Repetição exata do mesmo evento -> ignorada sem duplicar assinatura ou fatura
    const repeated = await processBillingWebhook({
      provider: "asaas",
      headers: { "asaas-access-token": "tok-1" },
      body: {
        id: "evt_dup_1",
        event: "PAYMENT_CONFIRMED",
        dateCreated: "2026-12-25T12:00:00Z",
        payment: {
          id: "pay_dup_1",
          value: 149.9,
          subscription: "sub_dup_1",
          externalReference: JSON.stringify({ userId: "user-dup", planKey: "all_access", billing: "monthly" }),
        },
      },
      supabaseClient: supabase,
      config: cfg,
    });
    expect(repeated.ok).toBe(true);
    expect(repeated.duplicate).toBe(true);
    expect(repeated.action).toBe("duplicate_ignored");
    expect(supabase.upserts).toHaveLength(1);
    expect(supabase.invoices).toHaveLength(1);

    // 3) Evento PAYMENT_OVERDUE mais antigo chegando atrasado (fora de ordem) -> não rebaixa assinatura ativa
    const staleOverdue = await processBillingWebhook({
      provider: "asaas",
      headers: { "asaas-access-token": "tok-1" },
      body: {
        id: "evt_old_overdue",
        event: "PAYMENT_OVERDUE",
        dateCreated: "2026-12-24T10:00:00Z",
        payment: {
          id: "pay_old_1",
          subscription: "sub_dup_1",
          externalReference: JSON.stringify({ userId: "user-dup", planKey: "all_access", billing: "monthly" }),
        },
      },
      supabaseClient: supabase,
      config: cfg,
    });
    expect(staleOverdue.ok).toBe(true);
    expect(staleOverdue.action).toBe("ignored_out_of_order");
    expect(supabase.updates).toHaveLength(0);

    // 4) Estorno posterior válido -> atualiza billing_status para refunded e zera next_billing
    const refund = await processBillingWebhook({
      provider: "asaas",
      headers: { "asaas-access-token": "tok-1" },
      body: {
        id: "evt_refund_1",
        event: "PAYMENT_REFUNDED",
        dateCreated: "2026-12-25T15:00:00Z",
        payment: {
          id: "pay_dup_1",
          subscription: "sub_dup_1",
          externalReference: JSON.stringify({ userId: "user-dup", planKey: "all_access", billing: "monthly" }),
        },
      },
      supabaseClient: supabase,
      config: cfg,
    });
    expect(refund.ok).toBe(true);
    expect(supabase.updates[0].payload).toMatchObject({ billing_status: "refunded", next_billing: null });

    // 5) Diagnóstico seguro de 401 (missing_header vs token_mismatch) e trim de espaços
    const missing = await processBillingWebhook({
      provider: "asaas",
      headers: {},
      body: { id: "evt_x", event: "PAYMENT_CONFIRMED" },
      supabaseClient: supabase,
      config: cfg,
    });
    expect(missing.status).toBe(401);
    expect(missing.authReason).toBe("missing_header");

    const mismatch = await processBillingWebhook({
      provider: "asaas",
      headers: { "asaas-access-token": "wrong" },
      body: { id: "evt_x", event: "PAYMENT_CONFIRMED" },
      supabaseClient: supabase,
      config: cfg,
    });
    expect(mismatch.status).toBe(401);
    expect(mismatch.authReason).toBe("token_mismatch");
  });
});
