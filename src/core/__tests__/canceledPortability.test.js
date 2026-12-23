import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  evaluateTrialStatus,
  isSubscriptionCanceledOrExpired,
} from "../licensing/moduleEntitlements.js";
import {
  assertTrialWritable,
  getTrialWriteStatus,
  isTrialReadOnly,
  TRIAL_READ_ONLY_CODE,
} from "../licensing/trialWriteGuard.js";
import {
  buildCompleteBackupTXT,
  buildCompleteDossierHTML,
  collectAllClinicalRecordsFromCloud,
} from "../reports/fullBackupExport.js";

function installMemoryStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
  return store;
}

describe("Portabilidade e Somente Leitura após Cancelamento ou Fim do Trial", () => {
  const prevStorage = globalThis.localStorage;

  beforeEach(() => {
    installMemoryStorage();
  });

  afterEach(() => {
    globalThis.localStorage = prevStorage;
  });

  it("1) Assinatura cancelada ou expirada bloqueia escrita e nova análise IA, preservando leitura e exportação", () => {
    const canceledSub = {
      plan: "all_access",
      status: "canceled",
      billingStatus: "canceled",
      aiAnalysesUsed: 2,
      aiPeriodStart: "2026-12",
    };
    localStorage.setItem("sasyra_subscription", JSON.stringify(canceledSub));

    expect(isSubscriptionCanceledOrExpired(canceledSub)).toBe(true);
    const trialEval = evaluateTrialStatus(canceledSub);
    expect(trialEval.isCanceledOrExpired).toBe(true);
    expect(trialEval.isOver).toBe(true);
    expect(trialEval.canRunEvaluation).toBe(false);

    const writeStatus = getTrialWriteStatus();
    expect(writeStatus.blocked).toBe(true);
    expect(writeStatus.isCanceled).toBe(true);
    expect(isTrialReadOnly()).toBe(true);

    let thrown = null;
    try {
      assertTrialWritable();
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeTruthy();
    expect(thrown.code).toBe(TRIAL_READ_ONLY_CODE);

    const hookSrc = readFileSync(resolve(process.cwd(), "src/hooks/useSubscription.js"), "utf8");
    expect(hookSrc).toContain("if (isCanceledOrExpired) return false;");
    expect(hookSrc).toContain('if (feature === "exportDossier" || feature === "exportTxt") return true;');
  });

  it("2) Trial encerrado por prazo (7 dias) ou limite (5 avaliações) também bloqueia escrita/IA e libera exportação", () => {
    const expiredTrial = {
      plan: "trial",
      startDate: new Date(Date.now() - 10 * 86400000).toISOString(),
      trialEvaluationsUsed: 2,
      aiAnalysesUsed: 2,
    };
    localStorage.setItem("sasyra_subscription", JSON.stringify(expiredTrial));

    const trialEval = evaluateTrialStatus(expiredTrial);
    expect(trialEval.isOver).toBe(true);
    expect(trialEval.isExpired).toBe(true);
    expect(trialEval.canRunEvaluation).toBe(false);
    expect(isTrialReadOnly()).toBe(true);
    expect(() => assertTrialWritable()).toThrow();
  });

  it("3) Exportação completa (HTML/PDF e TXT) inclui avaliações, evoluções, campos estruturados, deltas e fotos consentidas, com zero menção a IA", () => {
    const sampleBundle = {
      exportedAt: "2026-12-23T13:00:00.000Z",
      source: "localStorage",
      professional: { nome: "Dra. Ana Paula", crefito: "CREFITO-3/12345-F" },
      totalPatients: 1,
      totalAssessments: 1,
      totalEvolutions: 2,
      records: [
        {
          patient: { id: 1, nome: "Paciente Portabilidade", dataNasc: "1985-04-12", sexo: "Feminino", telefone: "11988887777" },
          orthoAssessments: [
            {
              id: 101,
              date: "2026-12-20",
              queixa: "Dor no ombro direito",
              evaMov: 8,
              evaRep: 3,
              hda: "Dor há 3 meses.",
              diagnosticoCinesio: "Disfunção do manguito rotador",
              aiRes: "# Sugestão de Conduta e Plano de Tratamento\n- Fortalecimento escapular progressivo.",
              photos: {
                consentSigned: true,
                includeInReport: true,
                beforeDataUrl: "data:image/png;base64,CONSENTED_BEFORE",
              },
            },
          ],
          orthoLogs: [
            {
              id: 201,
              moduleId: "ortopedica",
              data: "2026-12-21",
              eva: 6,
              evolucao: "Primeira sessão sem intercorrências.",
              structuredDetails: {
                exercicio: "Elevação escapular",
                series: "3",
                repeticoes: "12",
                carga: "2 kg",
                dorDurante: "4/10",
                reassessment: { ases: "43" },
              },
              photos: {
                consentSigned: false,
                includeInReport: true,
                beforeDataUrl: "data:image/png;base64,UNCONSENTED_MUST_NOT_APPEAR",
              },
            },
            {
              id: 202,
              moduleId: "ortopedica",
              data: "2026-12-23",
              eva: 4,
              evolucao: "Melhora da amplitude ativa.",
              structuredDetails: {
                exercicio: "Elevação escapular",
                series: "3",
                repeticoes: "15",
                carga: "3 kg",
                dorDurante: "2/10",
                progressaoRegressao: "Progrediu carga",
                adesaoDomiciliar: "Integral",
                reassessment: { ases: "58" },
              },
            },
          ],
          unified: { specialties: [] },
          moduleRecords: [],
          aiAnalyses: [],
          addenda: [],
        },
      ],
    };

    const html = buildCompleteDossierHTML(sampleBundle);
    expect(html).toContain("Paciente Portabilidade");
    expect(html).toContain("Dor no ombro direito");
    expect(html).toContain("Elevação escapular");
    expect(html).toContain("Dor durante a sessão:");
    expect(html).toContain("2/10");
    expect(html).toContain("Reavaliação (Delta):");
    expect(html).toContain("CONSENTED_BEFORE");
    expect(html).not.toContain("UNCONSENTED_MUST_NOT_APPEAR");
    expect(html).toContain("Conduta e Plano de Tratamento:");
    expect(html).not.toMatch(/Registros com apoio de IA|Intelig[eê]ncia Artificial|Sugest[aã]o de Conduta|IA e COFFITO|selo IA|roteiro|origem:/i);

    const txt = buildCompleteBackupTXT(sampleBundle);
    expect(txt).toContain("Paciente Portabilidade");
    expect(txt).toContain("Dor no ombro direito");
    expect(txt).toContain("Elevação escapular");
    expect(txt).toContain("Dor durante a sessão: 2/10");
    expect(txt).toContain("Reavaliação (Delta):");
    expect(txt).toContain("Fotos clínicas: Anexadas com consentimento assinado.");
    expect(txt).not.toMatch(/Intelig[eê]ncia Artificial|Sugest[aã]o de Conduta|IA e COFFITO|selo IA|roteiro|origem:/i);
  });

  it("4) Exportação completa com trial encerrado coleta paciente em memória mesmo com localStorage vazio e bloqueia toast falso de sucesso", async () => {
    localStorage.setItem("sasyra_subscription", JSON.stringify({
      plan: "trial",
      startDate: new Date(Date.now() - 10 * 86400000).toISOString(),
      trialEvaluationsUsed: 5,
    }));

    const bundle = await collectAllClinicalRecordsFromCloud({
      userId: null,
      professional: { nome: "Dra. Teste", crefito: "CREFITO-999" },
      patients: [{ id: 55, nome: "Paciente Fictício Teste Orto 02", assignedModules: ["ortopedica"] }],
      assessments: [{ id: 501, patientId: 55, date: "2026-12-23", queixa: "Dor ombro", evaMov: 6 }],
      logs: [{ id: 601, patientId: 55, moduleId: "ortopedica", data: "2026-12-23", eva: 4, evolucao: "Boa resposta", structuredDetails: { dorDurante: "3/10" } }],
    });

    expect(bundle.totalPatients).toBe(1);
    expect(bundle.totalAssessments).toBe(1);
    expect(bundle.totalEvolutions).toBe(1);

    const txt = buildCompleteBackupTXT(bundle);
    expect(txt).toContain("Paciente Fictício Teste Orto 02");
    expect(txt).toContain("Dor durante a sessão: 3/10");
    expect(txt).not.toMatch(/Intelig[eê]ncia Artificial|Sugest[aã]o de Conduta|selo IA|roteiro|origem:/i);

    const html = buildCompleteDossierHTML(bundle);
    expect(html).toContain("Paciente Fictício Teste Orto 02");
    expect(html).toContain("Dor durante a sessão:");

    // Toast falso de sucesso nunca dispara quando bloqueado e botões de escrita/IA ficam desabilitados
    const componentsSrc = readFileSync(resolve(process.cwd(), "src/components.jsx"), "utf8");
    expect(componentsSrc).toContain("if (isTrialReadOnly())");
    expect(componentsSrc).toContain("if (res === false) return false;");

    const assessmentSrc = readFileSync(resolve(process.cwd(), "src/Assessment.jsx"), "utf8");
    expect(assessmentSrc).toContain("disabled={saving || readOnly}");
    expect(assessmentSrc).toContain("disabled={aiLoad || !queixa || readOnly}");
    expect(assessmentSrc).toContain("Análise bloqueada (Somente leitura)");

    // ProductionApp importa isTrialReadOnly antes de usar no PatientList (evita ReferenceError ao abrir Orto)
    const appSrc = readFileSync(resolve(process.cwd(), "src/ProductionApp.jsx"), "utf8");
    expect(appSrc).toMatch(/import\s*\{[^}]*isTrialReadOnly[^}]*\}\s*from\s*"\.\/core\/licensing\/trialWriteGuard"/);
    expect(appSrc).toContain("Exclusão bloqueada no modo somente leitura");

    // archivePatient bloqueado em somente leitura e botões Excluir desabilitados em Orto, Cardio e Neuro
    const { archivePatient } = await import("../../data/supabaseService.js");
    await expect(archivePatient("u-1", 55)).rejects.toMatchObject({ code: TRIAL_READ_ONLY_CODE });
    const cardioSrc = readFileSync(resolve(process.cwd(), "src/screens/CardioRespiratory.jsx"), "utf8");
    expect(cardioSrc).toContain("Exclusão bloqueada no modo somente leitura");
    const neuroSrc = readFileSync(resolve(process.cwd(), "src/screens/Neuro.jsx"), "utf8");
    expect(neuroSrc).toContain("Exclusão bloqueada no modo somente leitura");
  });
});
