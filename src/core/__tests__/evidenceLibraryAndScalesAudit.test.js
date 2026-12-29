import { describe, it, expect, beforeEach, vi } from "vitest";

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
  EVIDENCE_LIBRARY_VERSION,
  EVIDENCE_RECORDS,
  isApprovedEvidence,
  searchApprovedEvidence,
  validateCitationsInAnalysis,
  getEvidenceLibraryStatus,
} from "../evidence/evidenceLibrary.js";
import { analyzeClinicalSnapshot } from "../ai/aiService.js";
import { sanitizeAiForReport } from "../reports/reportSanitizer.js";
import SCALES from "../../scales.js";
import { buildScalesCatalog } from "../../data/scalesCatalog.js";

function makeProxyResponse(text) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      content: [{ type: "text", text }],
      text,
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
    }),
  };
}

describe("Auditoria e Renovação da Biblioteca Científica & Escalas", () => {
  beforeEach(() => {
    mockLocalStorage.clear();
    vi.restoreAllMocks();
  });

  it("1. Critério PEDro > 8: exclui escore 8 e inclui escores 9 e 10", () => {
    const pedro8 = EVIDENCE_RECORDS.find((r) => r.id === "EV-EXCL-PEDRO8");
    const pedro9 = EVIDENCE_RECORDS.find((r) => r.id === "EV-ORTHO-002");
    expect(pedro8).toBeDefined();
    expect(pedro8.pedroScore).toBe(8);
    expect(isApprovedEvidence(pedro8)).toBe(false);

    expect(pedro9).toBeDefined();
    expect(pedro9.pedroScore).toBeGreaterThanOrEqual(9);
    expect(isApprovedEvidence(pedro9)).toBe(true);
  });

  it("2. Critério PubMed e Retratadas: exclui relato de caso/observacional fraco e estudo retratado", () => {
    const weak = EVIDENCE_RECORDS.find((r) => r.id === "EV-EXCL-PUBMED-WEAK");
    const retracted = EVIDENCE_RECORDS.find((r) => r.id === "EV-RETR-001");
    expect(isApprovedEvidence(weak)).toBe(false);
    expect(isApprovedEvidence(retracted)).toBe(false);

    const searchRes = searchApprovedEvidence({
      moduleId: "ortopedica",
      conditionText: "ombro manguito rotador exercício fisioterapia",
    });
    const ids = searchRes.approvedRecords.map((r) => r.id);
    expect(ids).not.toContain("EV-EXCL-PEDRO8");
    expect(ids).not.toContain("EV-EXCL-PUBMED-WEAK");
    expect(ids).not.toContain("EV-RETR-001");
    expect(ids.length).toBeGreaterThan(0);
  });

  it("3. Status e governança da biblioteca reportam versão, contagens, políticas e staleness", () => {
    const fresh = getEvidenceLibraryStatus({ now: new Date("2026-12-30T00:00:00Z") });
    expect(fresh.version).toBe(EVIDENCE_LIBRARY_VERSION);
    expect(fresh.approvedCount).toBeGreaterThanOrEqual(10);
    expect(fresh.excludedCount).toBeGreaterThanOrEqual(3);
    expect(fresh.isStale).toBe(false);
    expect(fresh.sourcePolicies.PEDro.autoUpdateSupported).toBe(false);
    expect(fresh.sourcePolicies.PubMed.autoUpdateSupported).toBe(true);

    const stale = getEvidenceLibraryStatus({ now: new Date("2027-06-01T00:00:00Z") });
    expect(stale.isStale).toBe(true);
  });

  it("4. Pipeline condicionado: recupera [EV-xxx], emite estágios reais de loading, audita e consome 1 crédito", async () => {
    let capturedPrompt = "";
    vi.stubGlobal("fetch", vi.fn(async (url, opts) => {
      if (String(url).includes("/api/anthropic")) {
        const body = JSON.parse(opts.body);
        capturedPrompt = body.messages?.[0]?.content || JSON.stringify(body);
        return makeProxyResponse(
          "# Resumo do caso\n- Dor no ombro direito (manguito rotador).\n\n" +
          "# Achados principais\n- EVA 7/10, Neer positivo.\n\n" +
          "# Alertas de segurança\n- Sem red flags.\n\n" +
          "# Evidência científica\n- Baseado em [EV-ORTHO-001] e [EV-ORTHO-002].\n\n" +
          "# Conduta e plano de tratamento\n- Fase 1: Exercício terapêutico progressivo [EV-ORTHO-001].\n\n" +
          "# Prognóstico e pontos de atenção\n- Favorável.\n\n" +
          "# Próximos passos\n- Reavaliar em 4 semanas."
        );
      }
      return { ok: false, status: 500, json: async () => ({}) };
    }));

    const stages = [];
    let committed = 0;
    const res = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "pat-ev-1",
      patientName: "Ana Teste",
      queixa: "Dor no ombro direito ao elevar o braço, suspeita de síndrome do manguito rotador",
      summaryText: "Queixa: dor no ombro direito e manguito rotador. EVA 7/10.",
      recoveryPollTimeoutMs: 0,
      strictCitationEnforcement: true,
      onProgress: (info) => stages.push(info.stage),
      quotaHandler: ({ phase, result }) => {
        if (phase === "check") return { allowed: true, deferredCommit: true };
        if (phase === "commit" && !result?.fallback) committed += 1;
        return { allowed: true };
      },
    });

    expect(stages).toEqual([
      "reading_assessment",
      "querying_library",
      "filtering_quality",
      "generating",
      "validating_citations",
      "done",
    ]);
    expect(capturedPrompt).toContain("[EV-ORTHO-001]");
    expect(res.fallback).toBeFalsy();
    expect(committed).toBe(1);
    expect(res.evidenceAudit.libraryVersion).toBe(EVIDENCE_LIBRARY_VERSION);
    expect(res.evidenceAudit.citationValid).toBe(true);
    expect(res.evidenceAudit.validCitedIds).toContain("EV-ORTHO-001");
  });

  it("5. Citação inventada ([EV-FAKE-999] ou DOI fabricado) é bloqueada sem consumir crédito", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      if (String(url).includes("/api/anthropic")) {
        return makeProxyResponse(
          "# Resumo do caso\n- Ombro.\n\n" +
          "# Evidência científica\n- Estudo [EV-FAKE-999] DOI: 10.9999/inventado.2026.\n\n" +
          "# Conduta e plano de tratamento\n- Exercícios."
        );
      }
      return { ok: false, status: 500, json: async () => ({}) };
    }));

    let committed = 0;
    const res = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "pat-ev-2",
      patientName: "Carlos Teste",
      queixa: "Dor no ombro direito manguito rotador",
      summaryText: "Queixa: dor no ombro manguito rotador",
      recoveryPollTimeoutMs: 0,
      quotaHandler: ({ phase, result }) => {
        if (phase === "check") return { allowed: true, deferredCommit: true };
        if (phase === "commit" && !result?.fallback) committed += 1;
        return { allowed: true };
      },
    });

    expect(res.fallback).toBe(true);
    expect(committed).toBe(0);
    expect(res.evidenceAudit.citationRejected).toBe(true);
    expect(res.evidenceAudit.invalidIds).toContain("EV-FAKE-999");
  });

  it("6. Condição sem evidência aprovada declara insuficiência e não inventa estudo", async () => {
    let capturedPrompt = "";
    vi.stubGlobal("fetch", vi.fn(async (url, opts) => {
      if (String(url).includes("/api/anthropic")) {
        const body = JSON.parse(opts.body);
        capturedPrompt = body.messages?.[0]?.content || JSON.stringify(body);
        return makeProxyResponse(
          "# Resumo do caso\n- Condição rara sem evidência indexada.\n\n" +
          "# Evidência científica\n- Evidência aprovada insuficiente na biblioteca para esta condição/intervenção.\n\n" +
          "# Conduta e plano de tratamento\n- Monitoramento clínico conservador individualizado."
        );
      }
      return { ok: false, status: 500, json: async () => ({}) };
    }));

    const res = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "pat-ev-3",
      patientName: "Teste Raro",
      queixa: "Síndrome rara Xyz123 sem estudo indexado",
      summaryText: "Queixa: síndrome rara Xyz123",
      recoveryPollTimeoutMs: 0,
      strictCitationEnforcement: true,
    });

    expect(capturedPrompt).toContain("NENHUMA evidência aprovada recuperada");
    expect(res.evidenceAudit.retrievedIds).toEqual([]);
    expect(res.evidenceAudit.insufficientDeclared).toBe(true);
    expect(res.evidenceAudit.citationValid).toBe(true);
  });

  it("7. Validador limpa marcação de citação inválida e relatório final não expõe IA/auditoria", () => {
    const check = validateCitationsInAnalysis({
      text: "Conduta [EV-ORTHO-001] e falsa [EV-INVENTADO-1].",
      retrievedRecords: [EVIDENCE_RECORDS.find((r) => r.id === "EV-ORTHO-001")],
    });
    expect(check.valid).toBe(false);
    expect(check.invalidIds).toContain("EV-INVENTADO-1");
    expect(check.cleanedText).toContain("[CITAÇÃO REMOVIDA — NÃO VERIFICADA]");

    const clean = sanitizeAiForReport("# Conduta e plano de tratamento\n- Exercício ativo.\nEsta análise apoia o raciocínio clínico e NÃO substitui a decisão do fisioterapeuta.");
    expect(clean).not.toMatch(/Inteligência Artificial|sugestão da IA|roteiro|evidenceAudit|EV-ORTHO/i);
  });

  it("8. Biblioteca de Escalas reconcilia exatamente 116 escalas, busca/filtra e marca sem fonte primária como não validado", () => {
    expect(Object.keys(SCALES).length).toBe(116);
    const { reconciliation, items } = buildScalesCatalog();
    expect(reconciliation.totalPublicCount).toBe(116);
    expect(reconciliation.uniqueIds).toBe(116);
    expect(reconciliation.accessibleActiveModules).toBe(116);
    expect(reconciliation.itemByItem).toBe(69);
    expect(reconciliation.directNumeric).toBe(47);
    expect(reconciliation.abbreviatedVariants).toBe(7);
    expect(reconciliation.duplicatesAcrossModules).toBe(0);
    expect(items.length).toBe(116);

    const ases = items.filter((s) => s.key.toUpperCase().includes("ASES"));
    expect(ases.length).toBeGreaterThan(0);
    expect(ases.some((s) => s.validationStatus === "validado")).toBe(true);

    const berg = items.filter((s) => s.key.toLowerCase().includes("berg"));
    expect(berg.length).toBeGreaterThan(0);
    expect(berg.some((s) => s.validationStatus === "validado")).toBe(true);

    const unvalidated = items.filter((s) => s.validationStatus === "não validado");
    expect(unvalidated.length).toBe(reconciliation.notValidatedCount);
    expect(unvalidated.length).toBeGreaterThan(0);
  });
});
