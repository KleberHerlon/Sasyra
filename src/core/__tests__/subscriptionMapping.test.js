import { describe, it, expect } from "vitest";
import {
  mapSubscriptionFromServer,
  computeAiQuota,
  isNoSubscriptionRow,
  monthKey,
} from "../licensing/subscriptionMapping";
import {
  evaluateTrialStatus,
  getMaxModulesForPlan,
  isAllAccessPlan,
} from "../licensing/moduleEntitlements";
import { ACTIVE_LAUNCH_MODULE_IDS } from "../modules/moduleRegistry";

describe("Mapeamento e cota de assinatura (regressão: pago exibido como Trial)", () => {
  it("mapeia linha all_access do banco preservando plano pago e uso de IA", () => {
    const mapped = mapSubscriptionFromServer(
      {
        plan: "all_access",
        billing: "monthly",
        start_date: "2026-12-15T00:00:00Z",
        next_billing: "2027-01-15T00:00:00Z",
        ai_analyses_used: 7,
        trial_evaluations_used: 0,
        ai_period_start: "2026-12",
        billing_status: "active",
        unlocked_modules: [],
      },
      { plan: "trial", aiAnalysesUsed: 0 }
    );

    expect(mapped.plan).toBe("all_access");
    expect(mapped.aiAnalysesUsed).toBe(7);
    expect(mapped.trialEvaluationsUsed).toBe(0);
    expect(mapped.billingStatus).toBe("active");
  });

  it("usuário all_access com 7 usadas exibe 113/120 (cota correta)", () => {
    const quota = computeAiQuota(
      { plan: "all_access", aiAnalysesUsed: 7, aiPeriodStart: "2026-12" },
      new Date("2026-12-20T12:00:00Z")
    );

    expect(quota.aiLimit).toBe(120);
    expect(quota.aiAnalysesUsed).toBe(7);
    expect(quota.aiRemaining).toBe(113);
    expect(`${quota.aiRemaining}/${quota.aiLimit}`).toBe("113/120");
  });

  it("usuário all_access desbloqueia os 3 módulos ativos (Infinity)", () => {
    expect(isAllAccessPlan("all_access")).toBe(true);
    expect(getMaxModulesForPlan("all_access")).toBe(Infinity);
    expect(ACTIVE_LAUNCH_MODULE_IDS.length).toBe(3);
  });

  it("usuário trial real continua Trial 5/5 e até 2 módulos", () => {
    const sub = { plan: "trial", trialEvaluationsUsed: 0, aiAnalysesUsed: 0 };
    const trialStatus = evaluateTrialStatus(sub, new Date("2026-12-20T12:00:00Z"));
    const quota = computeAiQuota(
      { plan: "trial", aiAnalysesUsed: 0, aiPeriodStart: "2026-12" },
      new Date("2026-12-20T12:00:00Z")
    );

    expect(trialStatus.isTrial).toBe(true);
    expect(trialStatus.maxEvaluations).toBe(5);
    expect(trialStatus.evaluationsRemaining).toBe(5);
    expect(`${trialStatus.evaluationsRemaining}/${trialStatus.maxEvaluations}`).toBe("5/5");
    expect(quota.aiLimit).toBe(5);
    expect(quota.aiRemaining).toBe(5);
    expect(getMaxModulesForPlan("trial")).toBe(2);
  });

  it("trata PGRST116 como 'sem linha' (não é erro de leitura)", () => {
    expect(isNoSubscriptionRow({ code: "PGRST116" })).toBe(true);
    expect(isNoSubscriptionRow({ code: "PGRST204" })).toBe(false);
    expect(isNoSubscriptionRow(null)).toBe(false);
  });

  it("monthKey gera chave YYYY-MM estável", () => {
    expect(monthKey(new Date("2026-12-20T12:00:00Z"))).toBe("2026-12");
  });
});
