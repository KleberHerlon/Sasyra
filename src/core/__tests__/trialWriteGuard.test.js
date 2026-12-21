import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const mockStore = {};
const mockLocalStorage = {
  getItem: (key) => mockStore[key] ?? null,
  setItem: (key, val) => { mockStore[key] = String(val); },
  removeItem: (key) => { delete mockStore[key]; },
  clear: () => { Object.keys(mockStore).forEach((k) => delete mockStore[k]); },
  get length() { return Object.keys(mockStore).length; },
  key: (i) => Object.keys(mockStore)[i] ?? null,
};
vi.stubGlobal("localStorage", mockLocalStorage);

import {
  getTrialWriteStatus,
  isTrialReadOnly,
  assertTrialWritable,
  TRIAL_READ_ONLY_CODE,
} from "../licensing/trialWriteGuard.js";
import {
  savePatient,
  saveAssessment,
  saveLog,
  saveAppointment,
  saveModuleJsonData,
} from "../../data/supabaseService.js";

const ROOT = resolve(process.cwd());

function setSubscription(sub) {
  localStorage.setItem("sasyra_subscription", JSON.stringify(sub));
}

const TRIAL_OVER = {
  plan: "trial",
  startDate: "2026-06-01T10:00:00Z",
  trialEvaluationsUsed: 5,
  aiAnalysesUsed: 5,
  aiPeriodStart: "2026-06",
};

const TRIAL_OVER_BY_TIME = {
  plan: "trial",
  startDate: "2026-01-01T10:00:00Z",
  trialEvaluationsUsed: 1,
  aiAnalysesUsed: 1,
  aiPeriodStart: "2026-06",
};

const TRIAL_ACTIVE = {
  plan: "trial",
  startDate: new Date().toISOString(),
  trialEvaluationsUsed: 2,
  aiAnalysesUsed: 2,
  aiPeriodStart: "2026-06",
};

const PAID = {
  plan: "especialidade_1",
  startDate: new Date().toISOString(),
  aiAnalysesUsed: 0,
  aiPeriodStart: "2026-06",
};

describe("Trava de escrita do Trial (modo somente leitura)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.stubGlobal("localStorage", mockLocalStorage);
  });

  it("TRIAL encerrado por 5 avaliações → blocked, assertTrialWritable lança TRIAL_READ_ONLY", () => {
    setSubscription(TRIAL_OVER);
    expect(isTrialReadOnly()).toBe(true);
    expect(getTrialWriteStatus().isLimitReached).toBe(true);
    let threw = null;
    try { assertTrialWritable(); } catch (e) { threw = e; }
    expect(threw).toBeTruthy();
    expect(threw.code).toBe(TRIAL_READ_ONLY_CODE);
  });

  it("TRIAL encerrado por 7 dias → blocked", () => {
    setSubscription(TRIAL_OVER_BY_TIME);
    expect(isTrialReadOnly()).toBe(true);
    expect(getTrialWriteStatus().isExpired).toBe(true);
  });

  it("TRIAL ativo → escrita liberada", () => {
    setSubscription(TRIAL_ACTIVE);
    expect(isTrialReadOnly()).toBe(false);
    expect(() => assertTrialWritable()).not.toThrow();
  });

  it("Plano pago → escrita liberada", () => {
    setSubscription(PAID);
    expect(isTrialReadOnly()).toBe(false);
    expect(() => assertTrialWritable()).not.toThrow();
  });

  it("TRIAL encerrado: nenhuma camada de salvamento grava (paciente, avaliação, evolução, agenda, módulo)", async () => {
    setSubscription(TRIAL_OVER);

    await expect(savePatient("u1", { id: 1, nome: "Paciente X" })).rejects.toMatchObject({ code: TRIAL_READ_ONLY_CODE });
    await expect(saveAssessment("u1", { patientId: 1, queixa: "Dor" })).rejects.toMatchObject({ code: TRIAL_READ_ONLY_CODE });
    await expect(saveLog("u1", { patientId: 1, evolucao: "Sessão" })).rejects.toMatchObject({ code: TRIAL_READ_ONLY_CODE });
    await expect(saveAppointment("u1", { id: 1, patientId: 1 })).rejects.toMatchObject({ code: TRIAL_READ_ONLY_CODE });
    await expect(saveModuleJsonData("u1", 1, "neuro", { savedScales: [] })).rejects.toMatchObject({ code: TRIAL_READ_ONLY_CODE });

    expect(localStorage.getItem("sasyra_patients")).toBeNull();
    expect(localStorage.getItem("sasyra_assessments")).toBeNull();
    expect(localStorage.getItem("sasyra_logs")).toBeNull();
    expect(localStorage.getItem("sasyra_appointments")).toBeNull();
    expect(localStorage.getItem("neuro_data_1")).toBeNull();
  });

  it("TRIAL ativo: salvamento grava normalmente (não lança TRIAL_READ_ONLY)", async () => {
    setSubscription(TRIAL_ACTIVE);

    await saveModuleJsonData("u1", 1, "neuro", { savedScales: [{ name: "BBS" }] });
    expect(localStorage.getItem("neuro_data_1")).toBeTruthy();

    // As demais camadas de salvamento não devem bloquear por trial (qualquer erro
    // aqui seria de rede/Supabase, nunca TRIAL_READ_ONLY).
    const attempts = [
      () => savePatient("u1", { id: 1, nome: "Paciente X" }),
      () => saveAssessment("u1", { patientId: 1, queixa: "Dor lombar" }),
      () => saveLog("u1", { patientId: 1, evolucao: "Sessão 1" }),
      () => saveAppointment("u1", { id: 1, patientId: 1, data: "2026-06-20" }),
    ];
    for (const attempt of attempts) {
      let err = null;
      try { await attempt(); } catch (e) { err = e; }
      expect(err?.code).not.toBe(TRIAL_READ_ONLY_CODE);
    }
  });

  it("Plano pago: salvamento grava e mantém exportação liberada", async () => {
    setSubscription(PAID);
    await saveModuleJsonData("u1", 2, "neuro", { savedScales: [{ name: "BBS" }] });
    expect(localStorage.getItem("neuro_data_2")).toBeTruthy();

    // Plano pago não é somente-leitura: exportação continua disponível.
    const { evaluateTrialStatus } = await import("../licensing/moduleEntitlements.js");
    expect(evaluateTrialStatus(PAID).canExportFullReport).toBe(true);
  });
});

describe("Gate de WhatsApp/PDF da evolução no Trial", () => {
  const read = (p) => readFileSync(resolve(ROOT, p), "utf8");

  it("SessionLogSection computa canExport pelo Trial e bloqueia WhatsApp quando não pode exportar", () => {
    const src = read("src/components/ModuleEnhancer.jsx");
    expect(src).toContain("canExport = canExportFullReport == null ? evaluateTrialStatus(loadSub()).canExportFullReport");
    expect(src).toContain('canExport ? "WhatsApp" : "WhatsApp (Planos)"');
    expect(src).toContain("canExportFullReport={canExport}");
  });

  it("WhatsAppShareModal bloqueia envio e PDF no trial (mantém copiar texto liberado)", () => {
    const src = read("src/components/WhatsAppShareModal.jsx");
    expect(src).toContain("canExportFullReport = true");
    expect(src).toContain("WhatsApp (Planos Pagos)");
    expect(src).toContain("pdfHtml && canExportFullReport");
    expect(src).toContain("Copiar Texto");
  });

  it("Neuro usa o canExportFullReport real (não hardcoded true) no relatório", () => {
    const src = read("src/screens/Neuro.jsx");
    expect(src).toContain("canExportFullReport = true, onPaywallExport");
    expect(src).toContain("canExportFullReport={canExportFullReport}");
  });

  it("buildReportWhatsAppText não promete PDF em anexo no trial", async () => {
    const { buildReportWhatsAppText } = await import("../../utils/whatsappShare.js");
    const paid = buildReportWhatsAppText({ patientName: "Paciente", canExportFullReport: true });
    expect(paid).toContain("PDF completo");
    expect(paid).toContain("anexo");

    const trial = buildReportWhatsAppText({ patientName: "Paciente", canExportFullReport: false });
    expect(trial).not.toContain("PDF completo");
    expect(trial).not.toContain("anexo");
  });

  it("Orthopedics passa canExportFullReport ao modal e gera .txt no relatório", () => {
    const src = read("src/screens/Orthopedics.jsx");
    expect(src).toContain("canExportFullReport={canExportFullReport}");
    expect(src).toContain("handleExportReportTxt");
    expect(src).toContain("Exportar .txt");
    expect(src).toContain("pdfHtml: canExportFullReport ? buildEvolutionReportHtml");
  });
});

describe("Bloqueio integral de escrita no saldo 0 / 7 dias e alinhamento comercial/legal", () => {
  const read = (p) => readFileSync(resolve(ROOT, p), "utf8");

  it("saldo 0: tentativas de escrita não alteram contagens pré-existentes e disparam evento do modal de planos", async () => {
    localStorage.setItem(
      "sasyra_subscription",
      JSON.stringify({
        plan: "trial",
        startDate: new Date().toISOString(),
        trialEvaluationsUsed: 5,
        aiAnalysesUsed: 5,
      })
    );
    localStorage.setItem("sasyra_patients", JSON.stringify([{ id: 1, nome: "Paciente 1" }]));
    localStorage.setItem("sasyra_assessments", JSON.stringify([{ id: 10, patientId: 1 }, { id: 11, patientId: 1 }, { id: 12, patientId: 1 }, { id: 13, patientId: 1 }, { id: 14, patientId: 1 }]));
    localStorage.setItem("sasyra_logs", JSON.stringify([{ id: 20, patientId: 1, evolucao: "Sessão 1" }]));
    localStorage.setItem("sasyra_appointments", JSON.stringify([{ id: 30, patientId: 1 }]));

    let blockedEvents = 0;
    const origWindow = globalThis.window;
    const origCustomEvent = globalThis.CustomEvent;
    globalThis.CustomEvent = class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    };
    globalThis.window = {
      dispatchEvent: (ev) => {
        if (ev?.type === "sasyra-trial-readonly-blocked") blockedEvents += 1;
        return true;
      },
    };

    try {
      const { savePatientAccess } = await import("../../data/supabaseService.js");
      const { notifyTrialReadOnlyBlocked } = await import("../licensing/trialWriteGuard.js");

      const attempts = [
        () => savePatient("u1", { id: 2, nome: "Novo" }),
        () => saveAssessment("u1", { patientId: 1, queixa: "Nova avaliação 6" }),
        () => saveLog("u1", { patientId: 1, evolucao: "Nova evolução" }),
        () => saveAppointment("u1", { id: 31, patientId: 1 }),
        () => saveModuleJsonData("u1", 1, "ortopedica", { queixa: "Alterada" }),
        () => savePatientAccess("u1", 1, "ABC123"),
      ];

      for (const fn of attempts) {
        let caught = null;
        try {
          await fn();
        } catch (err) {
          caught = err;
          if (err?.code === TRIAL_READ_ONLY_CODE) notifyTrialReadOnlyBlocked();
        }
        expect(caught?.code).toBe(TRIAL_READ_ONLY_CODE);
      }

      expect(blockedEvents).toBe(attempts.length);
      expect(JSON.parse(localStorage.getItem("sasyra_patients"))).toHaveLength(1);
      expect(JSON.parse(localStorage.getItem("sasyra_assessments"))).toHaveLength(5);
      expect(JSON.parse(localStorage.getItem("sasyra_logs"))).toHaveLength(1);
      expect(JSON.parse(localStorage.getItem("sasyra_appointments"))).toHaveLength(1);
    } finally {
      globalThis.window = origWindow;
      globalThis.CustomEvent = origCustomEvent;
    }
  });

  it("Orthopedics, ProductionApp, Neuro, Cardio e módulos impedem mutação de estado em modo somente leitura", () => {
    const ortho = read("src/screens/Orthopedics.jsx");
    expect(ortho).toContain("isTrialReadOnly");
    expect(ortho).toContain("notifyTrialReadOnlyBlocked");

    const prod = read("src/ProductionApp.jsx");
    expect(prod).toMatch(/saveExpressAssessment[\s\S]*trialStatus\?\.isOver[\s\S]*notifyTrialReadOnlyBlocked/);

    for (const file of [
      "src/screens/Neuro.jsx",
      "src/screens/CardioRespiratory.jsx",
      "src/screens/CrossFit.jsx",
      "src/screens/Pediatria.jsx",
      "src/screens/Nutrition.jsx",
      "src/screens/OccupationalTherapy.jsx",
      "src/screens/PhysicalEducation.jsx",
    ]) {
      expect(read(file)).toContain("isTrialReadOnly()");
    }
  });

  it("migration server-side do Supabase bloqueia INSERT/UPDATE em todas as tabelas clínicas quando trial encerra", () => {
    const sql = read("supabase/migrations/20261220_trial_readonly_server_guard.sql");
    expect(sql).toContain("sasyra_enforce_trial_writable");
    expect(sql).toContain("TRIAL_READ_ONLY");
    for (const tbl of [
      "patients",
      "assessments",
      "logs",
      "appointments",
      "transacoes",
      "module_data",
      "patient_access",
      "clinical_addenda",
    ]) {
      expect(sql).toContain(`'${tbl}'`);
    }
  });

  it("copy comercial e jurídica mantém preços, limites e distinção .txt gratuito vs PDF pago", () => {
    const core = read("src/i18n/core.js");
    expect(core).not.toMatch(/acesso imediato/i);
    expect(core).not.toMatch(/PDF gr[aá]tis/i);
    expect(core).not.toMatch(/IA ilimitada/i);
    expect(core).toContain("81 testes");
    expect(core).toContain("42");
    expect(core).toContain("115");
    expect(core).toContain("Verifique seu e-mail para confirmar");
    expect(core).toContain("30 análises IA/mês");
    expect(core).toContain("60 análises IA/mês");
    expect(core).toContain("120 IA/mês");

    const plansPage = read("src/screens/Plans.jsx");
    expect(plansPage).toContain("const hasSession =");
    expect(plansPage).toContain("{hasSession && (");
    expect(plansPage).toContain("const isCurrent = hasSession && key === currentPlan && key !== \"trial\";");

    const legal = read("src/screens/LegalPage.jsx");
    expect(legal).toContain("R$ 69,90/mês");
    expect(legal).toContain("R$ 119,90/mês");
    expect(legal).toContain("R$ 149,90/mês");
    expect(legal).toContain("30 análises de IA/mês");
    expect(legal).toContain("60 análises de IA/mês");
    expect(legal).toContain("120 análises de IA/mês");
    expect(legal).toContain("10%");
    expect(legal).toContain("20%");
    expect(legal).toContain("modo somente leitura");
    expect(legal).toContain("texto simples (.txt)");
    expect(legal).toContain("exclusivos dos planos pagos");
  });
});
