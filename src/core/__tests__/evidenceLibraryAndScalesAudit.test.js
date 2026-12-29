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
import {
  buildStructuredClinicalQuery,
  evaluateAndNormalizeLiveRecord,
  executeLiveEvidenceSearch,
  readCuratedEvidenceCache,
  rollbackCuratedCache,
  saveApprovedRecordsToCuratedCache,
} from "../evidence/liveEvidenceSearch.js";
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

  it("1. Critério PEDro >= 8: exclui escore < 8 e inclui escores >= 8", () => {
    const pedro7 = EVIDENCE_RECORDS.find((r) => r.id === "EV-EXCL-PEDRO7");
    const pedro8Approved = { ...EVIDENCE_RECORDS.find((r) => r.id === "EV-ORTHO-002"), id: "EV-PEDRO-8-OK", pedroScore: 8 };
    const pedro9 = EVIDENCE_RECORDS.find((r) => r.id === "EV-ORTHO-002");
    expect(pedro7).toBeDefined();
    expect(pedro7.pedroScore).toBe(7);
    expect(isApprovedEvidence(pedro7)).toBe(false);

    expect(isApprovedEvidence(pedro8Approved)).toBe(true);
    expect(pedro9).toBeDefined();
    expect(pedro9.pedroScore).toBeGreaterThanOrEqual(8);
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
    expect(ids).not.toContain("EV-EXCL-PEDRO7");
    expect(ids).not.toContain("EV-EXCL-PUBMED-WEAK");
    expect(ids).not.toContain("EV-RETR-001");
    expect(ids.length).toBeGreaterThan(0);
  });

  it("3. Status e governança da biblioteca reportam versão, unicidade por DOI/PMID, cobertura 10-20 das 18 condições e zero HTML/tag truncada", () => {
    const fresh = getEvidenceLibraryStatus({ now: new Date("2026-12-30T00:00:00Z") });
    expect(fresh.version).toBe(EVIDENCE_LIBRARY_VERSION);
    expect(fresh.curatedBaseCount).toBeGreaterThanOrEqual(195);
    expect(fresh.totalUniqueApproved).toBe(fresh.curatedBaseCount);
    expect(fresh.excludedCount).toBeGreaterThanOrEqual(3);
    expect(fresh.isStale).toBe(false);
    expect(fresh.sourcePolicies.PEDro.liveApiSupported).toBe(false);
    expect(fresh.sourcePolicies.Cochrane.liveApiSupported).toBe(false);
    expect(fresh.sourcePolicies.Guideline.liveApiSupported).toBe(false);
    expect(fresh.sourcePolicies.PubMed.liveApiSupported).toBe(true);
    expect(fresh.sourcePolicies.EuropePMC.liveApiSupported).toBe(true);
    expect(fresh.conditionCoverage.length).toBe(18);
    expect(fresh.conditionCoverage.every((c) => c.count >= 10 && c.count <= 20)).toBe(true);
    expect(fresh.hasInsufficientCoverage).toBe(false);

    // Unicidade estrita de DOI (incluindo CD003331.pub6 com PMID oficial 38451843)
    const cd3331 = EVIDENCE_RECORDS.filter((r) => /10\.1002\/14651858\.CD003331\.pub6/i.test(r.doi || ""));
    expect(cd3331.length).toBe(1);
    expect(cd3331[0].pmid).toBe("38451843");

    // Nenhum registro aprovado pode conter HTML cru ou tag truncada no fim
    expect(EVIDENCE_RECORDS.every((r) => !/<[a-z/!][^>]*>?$/i.test(`${r.title} ${r.summarySnippet}`) && !/<[a-z][\s\S]*>/i.test(`${r.title} ${r.summarySnippet}`))).toBe(true);

    const stale = getEvidenceLibraryStatus({ now: new Date("2027-06-01T00:00:00Z") });
    expect(stale.isStale).toBe(true);
  });

  it("3b. Limpa HTML e tag truncada (Methods</), rejeita RCT antigo (>10 anos) e impede dupla contagem curadoria vs cache", () => {
    const htmlCleaned = evaluateAndNormalizeLiveRecord({
      source: "EuropePMC",
      pmid: "88881111",
      doi: "10.1000/html-clean",
      title: "<b>Exercise</b> in &amp; COPD",
      summarySnippet: "<h4>Background</h4><p>Pulmonary rehab &nbsp; works. Methods</",
      year: 2024,
      pubTypes: ["Systematic Review"],
    });
    expect(htmlCleaned.accepted).toBe(true);
    expect(htmlCleaned.record.title).toBe("Exercise in & COPD");
    expect(htmlCleaned.record.summarySnippet).toBe("Background Pulmonary rehab works. Methods");
    expect(htmlCleaned.record.sourceChannel).toBe("EuropePMC");

    const oldRct = evaluateAndNormalizeLiveRecord({
      source: "PubMed",
      pmid: "77771111",
      doi: "10.1000/old-rct-2003",
      title: "Old psychotherapy RCT from 2003",
      year: 2003,
      pubTypes: ["Randomized Controlled Trial"],
    });
    expect(oldRct.accepted).toBe(false);
    expect(oldRct.reason).toBe("outdated_gt_10_years");

    const existingSample = EVIDENCE_RECORDS.find((r) => r.status === "approved" && r.pmid);
    const cacheRes = saveApprovedRecordsToCuratedCache({
      queryInfo: { moduleId: existingSample.sasyraModules[0], conditionLabel: "Teste" },
      approvedRecords: [existingSample, htmlCleaned.record],
      existingBaseRecords: EVIDENCE_RECORDS,
    });
    expect(cacheRes.skippedExistingInBase).toBe(1);
    expect(cacheRes.added).toBe(1);
    const cacheRes2 = saveApprovedRecordsToCuratedCache({
      queryInfo: { moduleId: existingSample.sasyraModules[0], conditionLabel: "Teste" },
      approvedRecords: [htmlCleaned.record],
      existingBaseRecords: EVIDENCE_RECORDS,
    });
    expect(cacheRes2.skippedAlreadyInDynamicCache).toBe(1);
    expect(cacheRes2.added).toBe(0);
    rollbackCuratedCache();
  });

  it("4. Pipeline condicionado + busca ao vivo: emite estágios reais, cresce cache curado e audita", async () => {
    let capturedPrompt = "";
    vi.stubGlobal("fetch", vi.fn(async (url, opts) => {
      if (String(url).includes("/api/evidence/search")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            basesQueried: ["PubMed (NCBI E-utilities)", "Europe PMC"],
            approvedRecords: [
              {
                id: "EV-LIVE-PMID-99887766",
                base: "PubMed",
                title: "Heavy slow resistance vs eccentric training in patellar tendinopathy: systematic review",
                authors: "Beyer R et al.",
                year: 2024,
                journal: "Br J Sports Med",
                doi: "10.1136/bjsports-2024-patellar",
                pmid: "99887766",
                studyType: "Systematic Review",
                sasyraModules: ["ortopedica"],
                conditionKeys: ["tendinopatia"],
                status: "approved",
                summarySnippet: "Carga progressiva (HSR e excêntrica) reduz dor e melhora VISA-P na tendinopatia patelar.",
              },
            ],
            excludedRecords: [{ title: "Case report", reason: "excluded_design_or_retracted_or_animal" }],
            errors: [],
          }),
        };
      }
      if (String(url).includes("/api/anthropic")) {
        const body = JSON.parse(opts.body);
        capturedPrompt = body.messages?.[0]?.content || JSON.stringify(body);
        return makeProxyResponse(
          "# Resumo do caso\n- Tendinopatia patelar direita.\n\n" +
          "# Achados principais\n- Dor à carga EVA 7/10.\n\n" +
          "# Alertas de segurança\n- Sem red flags.\n\n" +
          "# Evidência científica\n- Baseado em [EV-LIVE-PMID-99887766] e [EV-ORTHO-009].\n\n" +
          "# Conduta e plano de tratamento\n- Fase 1: Programa de carga progressiva HSR [EV-LIVE-PMID-99887766].\n\n" +
          "# Prognóstico e pontos de atenção\n- Favorável.\n\n" +
          "# Próximos passos\n- Reavaliar VISA-P em 4 semanas."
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
      queixa: "Tendinopatia patelar em joelho direito ao saltar",
      summaryText: "Queixa: tendinopatia patelar joelho direito. EVA 7/10.",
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
      "building_query",
      "querying_library",
      "filtering_quality",
      "building_package",
      "generating",
      "validating_citations",
      "done",
    ]);
    expect(capturedPrompt).toContain("[EV-LIVE-PMID-99887766]");
    expect(res.fallback).toBeFalsy();
    expect(committed).toBe(1);
    expect(res.evidenceAudit.libraryVersion).toBe(EVIDENCE_LIBRARY_VERSION);
    expect(res.evidenceAudit.liveSearchAttempted).toBe(true);
    expect(res.evidenceAudit.liveSearchSucceeded).toBe(true);
    expect(res.evidenceAudit.liveRetrievedCount).toBe(1);
    expect(res.evidenceAudit.structuredQuery.conditionKey).toBe("tendinopatia");
    expect(res.evidenceAudit.citationValid).toBe(true);
    expect(res.evidenceAudit.validCitedIds).toContain("EV-LIVE-PMID-99887766");
    expect(readCuratedEvidenceCache().some((c) => c.pmid === "99887766")).toBe(true);
    const rb = rollbackCuratedCache();
    expect(rb.ok).toBe(true);
    expect(readCuratedEvidenceCache().some((c) => c.pmid === "99887766")).toBe(false);
  });

  it("4b. Query estruturada e busca ao vivo (PubMed + Europe PMC) filtram fracos/retratados/sem ID e rankeiam padrão-ouro", async () => {
    const qDpoc = buildStructuredClinicalQuery({ moduleId: "cardioRespiratoria", queixa: "DPOC com dispneia aos esforços" });
    expect(qDpoc.conditionKey).toBe("dpoc");
    expect(qDpoc.pubmedQuery).toContain("pulmonary disease, chronic obstructive");

    const qAvc = buildStructuredClinicalQuery({ moduleId: "neurologica", queixa: "AVC isquêmico com hemiparesia" });
    expect(qAvc.conditionKey).toBe("avc");
    expect(qAvc.pubmedQuery).toContain("stroke");

    const mockFetch = vi.fn(async (url) => {
      if (String(url).includes("esearch.fcgi")) {
        return { ok: true, json: async () => ({ esearchresult: { idlist: ["11111", "22222", "33333"] } }) };
      }
      if (String(url).includes("esummary.fcgi")) {
        return {
          ok: true,
          json: async () => ({
            result: {
              "11111": {
                title: "Pulmonary rehabilitation in COPD: updated guideline",
                fulljournalname: "European Respiratory Journal",
                pubdate: "2024",
                pubtype: ["Practice Guideline"],
                articleids: [{ idtype: "doi", value: "10.1183/copd-2024" }],
              },
              "22222": {
                title: "Case report of COPD breathing",
                fulljournalname: "Case Reports",
                pubdate: "2024",
                pubtype: ["Case Reports"],
                articleids: [{ idtype: "doi", value: "10.1000/case-copd" }],
              },
              "33333": {
                title: "Retracted COPD trial",
                fulljournalname: "Journal",
                pubdate: "2023",
                pubtype: ["Randomized Controlled Trial", "Retracted Publication"],
                articleids: [{ idtype: "doi", value: "10.1000/retr-copd" }],
              },
            },
          }),
        };
      }
      if (String(url).includes("europepmc")) {
        return {
          ok: true,
          json: async () => ({
            resultList: {
              result: [
                { pmid: "44444", doi: "10.1000/epmc-preprint", title: "COPD preprint", pubType: "Preprint", pubYear: "2025" },
                { pmid: null, doi: null, title: "Study without verifiable ID", pubType: "Systematic Review", pubYear: "2024" },
                { pmid: "55555", doi: "10.1002/cochrane-copd", title: "Inspiratory muscle training in COPD", journalTitle: "Cochrane Database of Systematic Reviews", pubType: "Systematic Review", pubYear: "2023", isOpenAccess: "Y" },
              ],
            },
          }),
        };
      }
      return { ok: false, status: 404 };
    });

    const liveRes = await executeLiveEvidenceSearch({
      moduleId: "cardioRespiratoria",
      queixa: "DPOC com dispneia",
      fetchFn: mockFetch,
    });
    expect(liveRes.approvedRecords.length).toBe(2);
    expect(liveRes.approvedRecords[0].studyType).toBe("Clinical Practice Guideline");
    expect(liveRes.approvedRecords[1].studyType).toBe("Cochrane Systematic Review");
    expect(liveRes.excludedRecords.length).toBe(4);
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
    expect(res.evidenceAudit.insufficientEvidenceSignal).toBe(true);
    expect(res.evidenceAudit.insufficientDeclared).toBe(true);
    expect(res.evidenceAudit.citationValid).toBe(true);
  });

  it("6b. Falha de rede na busca ao vivo degrada para cache compatível sem quebrar avaliação nem inventar citação", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      if (String(url).includes("/api/evidence/search")) {
        throw new Error("Network timeout");
      }
      if (String(url).includes("/api/anthropic")) {
        return makeProxyResponse(
          "# Resumo do caso\n- DPOC em reabilitação pulmonar.\n\n" +
          "# Evidência científica\n- Baseado em [EV-CARDIO-001].\n\n" +
          "# Conduta e plano de tratamento\n- Treino aeróbico e respiratório [EV-CARDIO-001]."
        );
      }
      return { ok: false, status: 500, json: async () => ({}) };
    }));

    const res = await analyzeClinicalSnapshot({
      moduleId: "cardioRespiratoria",
      specialty: "cardioRespiratoria",
      patientId: "pat-ev-netfail",
      patientName: "DPOC Rede Offline",
      queixa: "DPOC com dispneia aos esforços",
      summaryText: "Queixa: DPOC e reabilitação pulmonar.",
      recoveryPollTimeoutMs: 0,
      strictCitationEnforcement: true,
    });

    expect(res.fallback).toBeFalsy();
    expect(res.evidenceAudit.liveSearchAttempted).toBe(true);
    expect(res.evidenceAudit.liveSearchSucceeded).toBe(false);
    expect(res.evidenceAudit.cacheRetrievedCount).toBeGreaterThan(0);
    expect(res.evidenceAudit.citationValid).toBe(true);
  });

  it("6c. Bandeira vermelha aciona prioridade de segurança do paciente e proíbe carga progressiva/invasiva", async () => {
    let capturedPrompt = "";
    vi.stubGlobal("fetch", vi.fn(async (url, opts) => {
      if (String(url).includes("/api/anthropic")) {
        capturedPrompt = JSON.parse(opts.body).messages?.[0]?.content || "";
        return makeProxyResponse(
          "# Alertas de segurança\n- Encaminhamento médico imediato prioritário.\n\n" +
          "# Evidência científica\n- Baseado em [EV-ORTHO-003].\n\n" +
          "# Conduta e plano de tratamento\n- Suspender carga e aguardar avaliação médica [EV-ORTHO-003]."
        );
      }
      return { ok: false, status: 500, json: async () => ({}) };
    }));

    const res = await analyzeClinicalSnapshot({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientId: "pat-ev-redflag",
      patientName: "Paciente Alerta",
      queixa: "Lombalgia aguda com perda de força progressiva e alteração esfincteriana",
      summaryText: "Queixa: lombalgia aguda com síndrome da cauda equina suspeita.",
      redFlags: ["Alteração esfincteriana", "Perda de força progressiva"],
      recoveryPollTimeoutMs: 0,
      strictCitationEnforcement: true,
    });

    expect(capturedPrompt).toContain("PRIORIDADE DE SEGURANÇA DO PACIENTE");
    expect(res.evidenceAudit.safetyPriorityTriggered).toBe(true);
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
