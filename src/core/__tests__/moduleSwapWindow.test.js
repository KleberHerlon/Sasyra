import { describe, it, expect, vi } from "vitest";
import {
  MODULE_SWAP_WINDOW_MS,
  formatRemainingSwapWindow,
  evaluateModuleSwapEligibility,
  evaluateAllModulesSwapStatus,
} from "../licensing/moduleEntitlements.js";
import {
  getModuleEntitlementStatus,
  activateModuleServer,
  deactivateModuleServer,
  resetCycleSwapWindowForRenewal,
} from "../../../server/moduleEntitlementService.js";
import { handleWorkerRequest } from "../../../worker/index.js";

function createSubscriptionStatefulSupabase({
  initialRow,
  userId = "user-swap-1",
  legacySchemaOnly = false,
} = {}) {
  const row = {
    user_id: userId,
    plan: "especialidade_1",
    billing: "monthly",
    start_date: "2026-12-01T10:00:00.000Z",
    next_billing: "2027-01-01T10:00:00.000Z",
    billing_status: "active",
    unlocked_modules: [],
    ai_expansion: {},
    module_activations: {},
    module_activated_at: null,
    module_swap_anchors: [],
    module_cycle_reset_at: null,
    ...initialRow,
  };

  const DEDICATED_COLS = [
    "module_activations",
    "module_activated_at",
    "module_swap_anchors",
    "module_cycle_reset_at",
  ];

  return {
    row,
    auth: {
      getUser: vi.fn(async (token) => {
        if (token === "valid-jwt") {
          return { data: { user: { id: userId, email: "fisio@sasyra.com.br" } }, error: null };
        }
        return { data: { user: null }, error: { message: "Invalid JWT" } };
      }),
    },
    from: vi.fn((table) => {
      if (table !== "subscriptions") {
        throw new Error(`Unexpected table ${table}`);
      }
      return {
        select: (cols = "") => {
          const wantsDedicated = DEDICATED_COLS.some((c) => cols.includes(c));
          return {
            eq: () => ({
              single: async () => {
                if (legacySchemaOnly && wantsDedicated) {
                  return {
                    data: null,
                    error: { code: "42703", message: "column subscriptions.module_activations does not exist" },
                  };
                }
                return { data: { ...row }, error: null };
              },
            }),
          };
        },
        update: (payload) => ({
          eq: async () => {
            if (legacySchemaOnly && DEDICATED_COLS.some((c) => c in payload)) {
              return { error: { code: "PGRST204", message: "Could not find the 'module_activations' column" } };
            }
            Object.assign(row, payload);
            return { error: null };
          },
        }),
      };
    }),
  };
}

describe("Janela Inteligente de Troca de Especialidade (24h + Trava de Ciclo)", () => {
  it("formata tempo restante de forma legível sem emojis", () => {
    expect(formatRemainingSwapWindow(23 * 3600000 + 45 * 60000, "pt-BR")).toBe("23h 45min");
    expect(formatRemainingSwapWindow(23 * 3600000 + 5 * 60000, "en")).toBe("23h 5m");
    expect(formatRemainingSwapWindow(42 * 60000, "pt-BR")).toBe("42min");
    expect(formatRemainingSwapWindow(20000, "pt-BR")).toBe("< 1min");
  });

  it("permite troca se < 24h e bloqueia exatamente em >= 24h para planos 1 Especialidade e Combo 2", () => {
    const activatedAt = new Date("2026-12-10T10:00:00.000Z");

    const within = evaluateModuleSwapEligibility({
      plan: "especialidade_1",
      unlockedModules: ["ortopedica"],
      moduleActivations: { ortopedica: activatedAt.toISOString() },
      moduleId: "ortopedica",
      nextBilling: "2027-01-10T10:00:00.000Z",
      now: new Date(activatedAt.getTime() + 12 * 3600000),
    });
    expect(within.canSwap).toBe(true);
    expect(within.reason).toBe("WITHIN_WINDOW");
    expect(within.remainingMs).toBe(12 * 3600000);
    expect(within.requiredPlan).toBe("combo_2");

    const atExact24h = evaluateModuleSwapEligibility({
      plan: "combo_2",
      unlockedModules: ["ortopedica", "neurologica"],
      moduleActivations: {
        ortopedica: activatedAt.toISOString(),
        neurologica: new Date("2026-12-10T22:00:00.000Z").toISOString(),
      },
      moduleId: "ortopedica",
      nextBilling: "2027-01-10T10:00:00.000Z",
      now: new Date(activatedAt.getTime() + MODULE_SWAP_WINDOW_MS),
    });
    expect(atExact24h.canSwap).toBe(false);
    expect(atExact24h.reason).toBe("WINDOW_EXPIRED");
    expect(atExact24h.remainingMs).toBe(0);
    expect(atExact24h.requiredPlan).toBe("all_access");

    const summary = evaluateAllModulesSwapStatus({
      plan: "combo_2",
      unlockedModules: ["ortopedica", "neurologica"],
      moduleActivations: {
        ortopedica: activatedAt.toISOString(),
        neurologica: new Date("2026-12-10T22:00:00.000Z").toISOString(),
      },
      now: new Date(activatedAt.getTime() + MODULE_SWAP_WINDOW_MS + 1000),
    });
    expect(summary.items).toHaveLength(2);
    expect(summary.anySwappable).toBe(true);
    expect(summary.items[0].canSwap).toBe(false);
    expect(summary.items[1].canSwap).toBe(true);

    const allAccess = evaluateModuleSwapEligibility({
      plan: "all_access",
      unlockedModules: ["ortopedica"],
      moduleId: "ortopedica",
    });
    expect(allAccess.canSwap).toBe(false);
    expect(allAccess.reason).toBe("ALL_ACCESS");
  });

  it("preserva âncora original de 24h no servidor para impedir trocas infinitas no mesmo ciclo e renova após pagamento", async () => {
    const t0 = new Date("2026-12-10T08:00:00.000Z");
    const supabaseClient = createSubscriptionStatefulSupabase({
      initialRow: { plan: "especialidade_1", unlocked_modules: [] },
    });

    const act1 = await activateModuleServer({
      supabaseClient,
      userId: "user-swap-1",
      moduleId: "ortopedica",
      now: t0,
    });
    expect(act1.ok).toBe(true);
    expect(act1.activatedAt).toBe(t0.toISOString());
    expect(act1.unlockedModules).toEqual(["ortopedica"]);

    // Troca na hora 23: ainda dentro de 24h
    const t23h = new Date(t0.getTime() + 23 * 3600000);
    const deact = await deactivateModuleServer({
      supabaseClient,
      userId: "user-swap-1",
      moduleId: "ortopedica",
      now: t23h,
    });
    expect(deact.ok).toBe(true);
    expect(deact.unlockedModules).toEqual([]);
    expect(deact.pendingAnchors).toEqual([t0.toISOString()]);

    // Escolhe Neurofuncional na hora 23: herda a âncora T0 (não reinicia 24h!)
    const act2 = await activateModuleServer({
      supabaseClient,
      userId: "user-swap-1",
      moduleId: "neurologica",
      now: new Date(t23h.getTime() + 5 * 60000),
    });
    expect(act2.ok).toBe(true);
    expect(act2.unlockedModules).toEqual(["neurologica"]);
    expect(act2.activatedAt).toBe(t0.toISOString());
    expect(act2.pendingAnchors).toEqual([]);

    // 2 horas depois (T0 + 25h): janela já encerrou e deve retornar 403
    const t25h = new Date(t0.getTime() + 25 * 3600000);
    const blocked = await deactivateModuleServer({
      supabaseClient,
      userId: "user-swap-1",
      moduleId: "neurologica",
      now: t25h,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe(403);
    expect(blocked.reason).toBe("WINDOW_EXPIRED");
    expect(blocked.requiredPlan).toBe("combo_2");

    // Na renovação mensal/ciclo, a janela volta a abrir por 24h
    const tRenewal = new Date("2027-01-01T10:00:00.000Z");
    await resetCycleSwapWindowForRenewal({
      supabaseClient,
      userId: "user-swap-1",
      planKey: "especialidade_1",
      now: tRenewal,
    });
    const statusAfterRenewal = await getModuleEntitlementStatus({
      supabaseClient,
      userId: "user-swap-1",
      now: new Date(tRenewal.getTime() + 2 * 3600000),
    });
    expect(statusAfterRenewal.swapStatus.anySwappable).toBe(true);
    expect(statusAfterRenewal.moduleActivations.neurologica).toBe(tRenewal.toISOString());
  });

  it("suporta fallback automático em schema legado via ai_expansion._moduleMeta", async () => {
    const t0 = new Date("2026-12-14T12:00:00.000Z");
    const supabaseClient = createSubscriptionStatefulSupabase({
      legacySchemaOnly: true,
      initialRow: { plan: "combo_2", unlocked_modules: [] },
    });

    const act = await activateModuleServer({
      supabaseClient,
      userId: "user-swap-1",
      moduleId: "cardioRespiratoria",
      now: t0,
    });
    expect(act.ok).toBe(true);
    expect(supabaseClient.row.ai_expansion._moduleMeta.activations.cardioRespiratoria).toBe(t0.toISOString());

    const status = await getModuleEntitlementStatus({
      supabaseClient,
      userId: "user-swap-1",
      now: new Date(t0.getTime() + 3600000),
    });
    expect(status.swapStatus.anySwappable).toBe(true);
    expect(status.swapStatus.items[0].moduleId).toBe("cardioRespiratoria");
  });

  it("expõe /api/modules/status, /api/modules/activate e /api/modules/deactivate no Cloudflare Worker com JWT", async () => {
    const supabaseClient = createSubscriptionStatefulSupabase({
      initialRow: { plan: "especialidade_1", unlocked_modules: [] },
    });

    const unauth = await handleWorkerRequest(
      new Request("https://sasyra.com.br/api/modules/status", { method: "GET" }),
      {},
      null,
      { supabaseClient }
    );
    expect(unauth.status).toBe(401);

    const activateRes = await handleWorkerRequest(
      new Request("https://sasyra.com.br/api/modules/activate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer valid-jwt",
        },
        body: JSON.stringify({ moduleId: "ortopedica" }),
      }),
      {},
      null,
      { supabaseClient }
    );
    expect(activateRes.status).toBe(200);
    const activateBody = await activateRes.json();
    expect(activateBody.unlockedModules).toEqual(["ortopedica"]);

    const statusRes = await handleWorkerRequest(
      new Request("https://sasyra.com.br/api/modules/status", {
        method: "GET",
        headers: { Authorization: "Bearer valid-jwt" },
      }),
      {},
      null,
      { supabaseClient }
    );
    expect(statusRes.status).toBe(200);
    const statusBody = await statusRes.json();
    expect(statusBody.swapStatus.anySwappable).toBe(true);

    // Dentro de 24h -> 200
    const deactivateOk = await handleWorkerRequest(
      new Request("https://sasyra.com.br/api/modules/deactivate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer valid-jwt",
        },
        body: JSON.stringify({ moduleId: "ortopedica" }),
      }),
      {},
      null,
      { supabaseClient }
    );
    expect(deactivateOk.status).toBe(200);
    const deactivateBody = await deactivateOk.json();
    expect(deactivateBody.unlockedModules).toEqual([]);

    // Simula módulo ativado há 30h -> 403
    supabaseClient.row.unlocked_modules = ["neurologica"];
    supabaseClient.row.module_activations = {
      neurologica: new Date(Date.now() - 30 * 3600000).toISOString(),
    };
    const deactivateExpired = await handleWorkerRequest(
      new Request("https://sasyra.com.br/api/modules/deactivate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer valid-jwt",
        },
        body: JSON.stringify({ moduleId: "neurologica" }),
      }),
      {},
      null,
      { supabaseClient }
    );
    expect(deactivateExpired.status).toBe(403);
    const expiredBody = await deactivateExpired.json();
    expect(expiredBody.reason).toBe("WINDOW_EXPIRED");
  });
});
