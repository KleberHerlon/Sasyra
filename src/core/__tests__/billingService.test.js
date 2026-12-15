import { describe, it, expect, vi } from "vitest";
import {
  BILLING_PLANS,
  createCheckoutSession,
  processBillingWebhook,
} from "../../../server/billingService.js";

function createMockSupabase() {
  const events = [];
  const upserts = [];
  const updates = [];
  const invoices = [];
  return {
    events,
    upserts,
    updates,
    invoices,
    from: vi.fn((table) => {
      if (table === "billing_events") {
        return {
          insert: async (payload) => { events.push(payload); return { error: null }; },
        };
      }
      if (table === "subscriptions") {
        return {
          upsert: async (payload) => { upserts.push(payload); return { error: null }; },
          update: (payload) => ({
            eq: async (_col, val) => { updates.push({ payload, val }); return { error: null }; },
          }),
        };
      }
      if (table === "invoices") {
        return {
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
    expect(BILLING_PLANS.combo_2.monthly).toBe(119.9);
    expect(BILLING_PLANS.all_access.monthly).toBe(149.9);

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

  it("gera paymentLink no Asaas e session no Stripe quando chaves estão configuradas (mock)", async () => {
    const asaasFetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ id: "pl_123", url: "https://sandbox.asaas.com/c/pl_123" }),
    }));
    const asaasCheckout = await createCheckoutSession({
      planKey: "combo_2",
      billing: "yearly",
      user: { id: "u-2", email: "a@b.com" },
      config: { provider: "asaas", mode: "sandbox", asaasApiKey: "asaas_key_mock" },
      fetchImpl: asaasFetch,
    });
    expect(asaasCheckout.checkoutUrl).toBe("https://sandbox.asaas.com/c/pl_123");
    expect(asaasCheckout.amount).toBe(1151.04);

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
  });
});
