import { describe, it, expect, afterEach } from "vitest";
import {
  ACTIVE_LAUNCH_MODULE_IDS,
  registerModule,
  unregisterModule,
  getModule,
  getAllModules,
  getActiveModules,
  getComingSoonModules,
  getModuleLabelsMap,
} from "../modules/moduleRegistry";
import {
  evaluateModuleAccess,
  evaluateTrialStatus,
  MAX_MODULES_WITHOUT_ALL_ACCESS,
} from "../licensing/moduleEntitlements";
import { PLANS, PLAN_ORDER, PLAN_LIMITS, TRIAL_LIMITS } from "../../data/plans";

describe("Arquitetura Plug-and-Play, Curadoria 3 Módulos e Trial/All Access", () => {
  const TEST_MOD_ID = "pneumologia_plugin_test";

  afterEach(() => {
    unregisterModule(TEST_MOD_ID);
  });

  it("exibe apenas o trio ativo da Fisioterapia (Ortopedia, Neurofuncional, Cardiorrespiratória) e marca demais como coming_soon", () => {
    expect(ACTIVE_LAUNCH_MODULE_IDS).toEqual(["ortopedica", "neurologica", "cardioRespiratoria"]);
    const activeIds = getActiveModules().map(m => m.id);
    expect(activeIds).toEqual(["ortopedica", "neurologica", "cardioRespiratoria"]);

    const comingSoon = getComingSoonModules();
    expect(comingSoon.length).toBe(11);
    const comingSoonIds = comingSoon.map(m => m.id);
    expect(comingSoonIds).toContain("pediatrica");
    expect(comingSoonIds).toContain("educacaoFisica");
    expect(comingSoonIds).toContain("nutricao");
    expect(comingSoonIds).toContain("terapiaOcupacional");
  });

  it("permite registrar novo módulo plug-and-play sem modificar código core", () => {
    const beforeCount = getAllModules().length;

    registerModule({
      id: TEST_MOD_ID,
      category: "fisioterapia",
      icon: "🫁",
      title: "Pneumologia Funcional",
      desc: "Módulo plug-and-play de teste",
      color: "var(--blue)",
      storagePrefix: "pneumo_test",
      protocolId: "cardioRespiratoria",
      status: "active",
      loader: () => Promise.resolve({ default: () => null }),
    });

    expect(getAllModules().length).toBe(beforeCount + 1);
    expect(getModule(TEST_MOD_ID)?.title).toBe("Pneumologia Funcional");
    expect(getModuleLabelsMap()[TEST_MOD_ID]).toBe("Pneumologia Funcional");
  });

  it("rejeita manifesto de módulo incompleto", () => {
    expect(() => registerModule({ id: "broken" })).toThrow();
  });

  it("define tabela comercial competitiva para Fisioterapia (Trial, R$ 69,90, R$ 119,90 e All Access R$ 149,90)", () => {
    expect(MAX_MODULES_WITHOUT_ALL_ACCESS).toBe(2);
    expect(PLAN_ORDER).toEqual(["trial", "especialidade_1", "combo_2", "all_access"]);
    expect(PLANS.trial.monthly).toBe(0);
    expect(PLANS.especialidade_1.monthly).toBe(69.90);
    expect(PLANS.combo_2.monthly).toBe(119.90);
    expect(PLANS.all_access.monthly).toBe(149.90);

    expect(PLAN_LIMITS.trial.maxModules).toBe(2);
    expect(PLAN_LIMITS.especialidade_1.maxModules).toBe(1);
    expect(PLAN_LIMITS.combo_2.maxModules).toBe(2);
    expect(PLAN_LIMITS.all_access.maxModules).toBe(Infinity);
    expect(TRIAL_LIMITS).toEqual({ days: 7, maxEvaluations: 5 });
  });

  it("trava plano de 1 especialidade no 2º módulo direcionando para combo_2", () => {
    const step1 = evaluateModuleAccess({
      plan: "especialidade_1",
      unlockedModules: [],
      targetModuleId: "ortopedica",
      moduleStatus: "active",
    });
    expect(step1.allowed).toBe(true);
    expect(step1.nextUnlockedModules).toEqual(["ortopedica"]);

    const step2 = evaluateModuleAccess({
      plan: "especialidade_1",
      unlockedModules: step1.nextUnlockedModules,
      targetModuleId: "neurologica",
      moduleStatus: "active",
    });
    expect(step2.allowed).toBe(false);
    expect(step2.reason).toBe("MODULE_LIMIT_REACHED");
    expect(step2.requiredPlan).toBe("combo_2");
  });

  it("libera 1º e 2º módulo no Trial/Combo2, mas trava o 3º módulo ativo (Cardiorrespiratória) forçando upgrade para All Access", () => {
    for (const plan of ["trial", "combo_2", "start", "evidencia"]) {
      const step1 = evaluateModuleAccess({
        plan,
        unlockedModules: [],
        targetModuleId: "ortopedica",
        moduleStatus: "active",
      });
      expect(step1.allowed).toBe(true);

      const step2 = evaluateModuleAccess({
        plan,
        unlockedModules: step1.nextUnlockedModules,
        targetModuleId: "neurologica",
        moduleStatus: "active",
      });
      expect(step2.allowed).toBe(true);
      expect(step2.nextUnlockedModules).toEqual(["ortopedica", "neurologica"]);
      expect(step2.remainingSlots).toBe(0);

      const revisit = evaluateModuleAccess({
        plan,
        unlockedModules: step2.nextUnlockedModules,
        targetModuleId: "ortopedica",
        moduleStatus: "active",
      });
      expect(revisit.allowed).toBe(true);
      expect(revisit.reason).toBe("ALREADY_UNLOCKED");

      const step3 = evaluateModuleAccess({
        plan,
        unlockedModules: step2.nextUnlockedModules,
        targetModuleId: "cardioRespiratoria",
        moduleStatus: "active",
      });
      expect(step3.allowed).toBe(false);
      expect(step3.reason).toBe("MODULE_LIMIT_REACHED");
      expect(step3.requiredPlan).toBe("all_access");
      expect(step3.message).toContain("All Access");
    }
  });

  it("desbloqueia o trio completo no All Access, mas mantém módulos coming_soon ocultos/bloqueados para ativação", () => {
    const res3 = evaluateModuleAccess({
      plan: "all_access",
      unlockedModules: ["ortopedica", "neurologica"],
      targetModuleId: "cardioRespiratoria",
      moduleStatus: "active",
    });
    expect(res3.allowed).toBe(true);
    expect(res3.reason).toBe("ALL_ACCESS");

    const blockedComingSoon = evaluateModuleAccess({
      plan: "all_access",
      unlockedModules: ["ortopedica", "neurologica", "cardioRespiratoria"],
      targetModuleId: "pediatrica",
      moduleStatus: "coming_soon",
    });
    expect(blockedComingSoon.allowed).toBe(false);
    expect(blockedComingSoon.reason).toBe("MODULE_COMING_SOON");
  });

  it("controla Trial Gratuito (7 dias, 5 avaliações IA e paywall na exportação completa)", () => {
    const day0 = new Date("2026-06-01T10:00:00Z");
    const activeTrial = evaluateTrialStatus(
      { plan: "trial", startDate: "2026-06-01T10:00:00Z", trialEvaluationsUsed: 3 },
      new Date("2026-06-03T10:00:00Z")
    );
    expect(activeTrial.isTrial).toBe(true);
    expect(activeTrial.evaluationsRemaining).toBe(2);
    expect(activeTrial.daysRemaining).toBe(5);
    expect(activeTrial.canRunEvaluation).toBe(true);
    expect(activeTrial.canExportFullReport).toBe(false);
    expect(activeTrial.isOver).toBe(false);

    const limitReached = evaluateTrialStatus(
      { plan: "trial", startDate: day0.toISOString(), trialEvaluationsUsed: 5 },
      new Date("2026-06-02T10:00:00Z")
    );
    expect(limitReached.isLimitReached).toBe(true);
    expect(limitReached.canRunEvaluation).toBe(false);
    expect(limitReached.isOver).toBe(true);

    const expired = evaluateTrialStatus(
      { plan: "trial", startDate: day0.toISOString(), trialEvaluationsUsed: 1 },
      new Date("2026-06-09T10:00:00Z")
    );
    expect(expired.isExpired).toBe(true);
    expect(expired.canRunEvaluation).toBe(false);
    expect(expired.isOver).toBe(true);

    const paid = evaluateTrialStatus({ plan: "especialidade_1", aiAnalysesUsed: 2 }, day0);
    expect(paid.isTrial).toBe(false);
    expect(paid.canExportFullReport).toBe(true);
  });
});
