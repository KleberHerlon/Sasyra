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
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ClinicalAiFormattedText from "../../components/ClinicalAiFormattedText.jsx";
import { classifyEvaPain } from "../scales/evaStandard.js";
import { buildPatientClinicalSummary, speakPatientSummary } from "../patient/patientSummary.js";
import {
  buildStructuredClinicalQuery,
  evaluateAndNormalizeLiveRecord,
  executeLiveEvidenceSearch,
  mergeAndDeduplicateEvidence,
  readCuratedEvidenceCache,
  rollbackCuratedCache,
  saveApprovedRecordsToCuratedCache,
} from "../evidence/liveEvidenceSearch.js";
import { analyzeClinicalSnapshot } from "../ai/aiService.js";
import { sanitizeAiForReport, resolveScaleInterpretation, formatEvaWithLabel, sanitizeCrefitoDisplay, buildSessionFieldRows, buildExecutiveSummaryAndNextSteps } from "../reports/reportSanitizer.js";
import { resolveBodyMapPartPress, BODYMAP_OVERLAY_ZONES, BODYMAP_ACCESSIBLE_REGIONS, PART_SLUG, EvaSlider, PlanCard, isOutOfRange, getRef } from "../../components.jsx";
import { PLANS } from "../../data/plans.js";
import { isChunkLoadError, attemptChunkRecovery } from "../../utils/chunkRecovery.js";
import { filterScaleNamesByContext } from "../../components/ScalePickerDropdown.jsx";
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

  it("9. Rastreabilidade visível na análise interna, fusão ao vivo x curadoria, KOOS/TSK, EVA 7 padronizada e resumo falado/escrito", () => {
    // a) Análise interna mostra título curto, ano, tipo, fonte e link DOI/PMID; documento final omite [EV-xxx]
    const internalHtml = renderToStaticMarkup(
      createElement(ClinicalAiFormattedText, {
        text: "# Evidência científica\n- Exercício terapêutico [EV-ORTHO-001].",
        forFinalDocument: false,
      })
    );
    expect(internalHtml).toContain("Manual therapy and exercise for rotator cuff disease");
    expect(internalHtml).toContain("2016");
    expect(internalHtml).toContain("PMID 27283590");

    const finalHtml = renderToStaticMarkup(
      createElement(ClinicalAiFormattedText, {
        text: "# Conduta e plano de tratamento\n- Exercício terapêutico [EV-ORTHO-001].",
        forFinalDocument: true,
        showDisclaimer: false,
      })
    );
    expect(finalHtml).not.toContain("EV-ORTHO-001");

    // b) Fusão ao vivo x curadoria mantém registro curado sem duplicar
    const curated = EVIDENCE_RECORDS.find((r) => r.id === "EV-ORTHO-001");
    const liveDup = { ...curated, id: "EV-LIVE-PMID-27285589", isLive: true, sourceChannel: "PubMed" };
    const merged = mergeAndDeduplicateEvidence({ liveRecords: [liveDup], cachedRecords: [curated], limit: 5 });
    expect(merged.length).toBe(1);
    expect(merged[0].id).toBe("EV-ORTHO-001");
    expect(merged[0].mergedWithLive).toBe(true);

    // c) EVA 7 padronizada como Dor intensa
    expect(classifyEvaPain(7, "pt-BR").level).toBe("Dor intensa");
    expect(classifyEvaPain(6, "pt-BR").level).toBe("Dor moderada");

    // d) KOOS calcula subescalas 0-100 e TSK-17 traz nota honesta
    const koos = SCALES["KOOS (Knee injury and Osteoarthritis Outcome Score)"];
    const koosRes = koos.calculate({ koos_pain_freq: 2, koos_swell: 1, koos_desc_stairs: 2, koos_sport_squat: 3, koos_qol_aware: 2 });
    expect(koosRes.subscales.Dor).toBe(50);
    expect(koosRes.subscales.Sintomas).toBe(75);
    expect(koosRes.summaryNote).toContain("subescalas");
    expect(SCALES["Tampa Scale for Kinesiophobia (TSK-17)"].scaleNote).toContain("0–68");

    // e) Resumo falado e escrito sem menção a IA e com fallback sem voz
    const summary = buildPatientClinicalSummary({
      patient: { id: "p-complexo", nome: "DEMONSTRAÇÃO COMPLEXA LOMBAR-JOELHO 68A" },
      moduleId: "ortopedica",
      assessment: {
        queixa: "Dor lombar irradiada para perna direita e joelho direito",
        tempoDor: "6 meses",
        evaMov: 7,
        objTrat: "Reduzir dor e retomar caminhada",
        updatedAt: "2026-12-29T10:00:00Z",
      },
      logs: [{ data: "29/12/2026", eva: 5, evolucao: "Boa tolerância", metas: "Progressão de carga", recordedAt: "2026-12-29T11:00:00Z" }],
      summaryGeneratedAt: "2026-12-29T09:00:00Z",
    });
    expect(summary.writtenText).toContain("Dor atual (EVA): 5/10 — Dor moderada");
    expect(summary.writtenText).toContain("Redução de 2 pontos na EVA (7 → 5)");
    expect(summary.writtenText).not.toMatch(/\bIA\b|Inteligência Artificial|sugestão da IA/i);
    expect(summary.spokenScript.split(/\s+/).length).toBeGreaterThanOrEqual(25);
    expect(summary.isOutdated).toBe(true);
    const speechFallback = speakPatientSummary(summary.spokenScript);
    expect(speechFallback.supported).toBe(false);
  });

  it("10. BodyMap: lateralidade frente/costas e anatomia sem deslocamento (coxa!=quadril, panturrilha=perna, EVA 7 legado=Dor intensa)", () => {
    // Frente: observer left -> paciente Direito (D); observer right -> paciente Esquerdo (E)
    expect(resolveBodyMapPartPress("deltoids", "left", "front")).toBe("Ombro D");
    expect(resolveBodyMapPartPress("deltoids", "right", "front")).toBe("Ombro E");
    expect(resolveBodyMapPartPress("quadriceps", "left", "front")).toBe("Coxa D");
    expect(resolveBodyMapPartPress("quadriceps", "right", "front")).toBe("Coxa E");
    expect(resolveBodyMapPartPress("knees", "left", "front")).toBe("Joelho D");
    expect(resolveBodyMapPartPress("knees", "right", "front")).toBe("Joelho E");
    expect(resolveBodyMapPartPress("tibialis", "left", "front")).toBe("Perna D");
    expect(resolveBodyMapPartPress("tibialis", "right", "front")).toBe("Perna E");
    expect(resolveBodyMapPartPress("calves", "left", "front")).toBe("Perna D");
    expect(resolveBodyMapPartPress("feet", "left", "front")).toBe("Pé D");

    // Costas: right -> paciente Direito (D); left -> paciente Esquerdo (E)
    expect(resolveBodyMapPartPress("deltoids", "right", "back")).toBe("Ombro D");
    expect(resolveBodyMapPartPress("deltoids", "left", "back")).toBe("Ombro E");
    expect(resolveBodyMapPartPress("hamstring", "right", "back")).toBe("Coxa D");
    expect(resolveBodyMapPartPress("hamstring", "left", "back")).toBe("Coxa E");
    expect(resolveBodyMapPartPress("calves", "right", "back")).toBe("Perna D");
    expect(resolveBodyMapPartPress("calves", "left", "back")).toBe("Perna E");
    expect(resolveBodyMapPartPress("lower-back", undefined, "back")).toBe("Lombar");
    expect(resolveBodyMapPartPress("upper-back", undefined, "back")).toBe("Torácica");

    // Caso complexo: Lombar + Perna D + Joelho D
    const complex = [
      resolveBodyMapPartPress("lower-back", undefined, "back"),
      resolveBodyMapPartPress("calves", "right", "back"),
      resolveBodyMapPartPress("knees", "left", "front"),
    ];
    expect(complex).toEqual(["Lombar", "Perna D", "Joelho D"]);

    // EVA 7 salvo legado como "Dor moderada" deve exibir "Dor intensa" ao reabrir
    expect(
      resolveScaleInterpretation({ scale: "nprs", shortName: "NPRS", raw: 7, max: 10, classification: "Dor moderada" }, "pt-BR")
    ).toBe("Dor intensa");

    // EvaSlider na tela da avaliação exibe "Dor intensa" para EVA 7 (nunca "Moderada")
    const evaSliderHtml = renderToStaticMarkup(createElement(EvaSlider, { label: "EVA — Movimento", value: 7, onChange: () => {} }));
    expect(evaSliderHtml).toContain("Dor intensa");
    expect(evaSliderHtml).not.toContain("Moderada");

    // Tabela completa de lateralidade frente/costas e zonas overlay (quadril, cotovelo, punho, joelho costas, glúteo, peitoral, trapézio, cabeça)
    expect(resolveBodyMapPartPress("head", undefined, "front")).toBe("Cabeça");
    expect(resolveBodyMapPartPress("head", undefined, "back")).toBe("Cabeça");
    expect(resolveBodyMapPartPress("hair", undefined, "back")).toBe("Cabeça");
    expect(resolveBodyMapPartPress("neck", undefined, "front")).toBe("Cervical");
    expect(resolveBodyMapPartPress("chest", "left", "front")).toBe("Peitoral D");
    expect(resolveBodyMapPartPress("chest", "right", "front")).toBe("Peitoral E");
    expect(resolveBodyMapPartPress("trapezius", "right", "back")).toBe("Trapézio D");
    expect(resolveBodyMapPartPress("trapezius", "left", "back")).toBe("Trapézio E");
    expect(resolveBodyMapPartPress("gluteal", "right", "back")).toBe("Glúteo D");
    expect(resolveBodyMapPartPress("gluteal", "left", "back")).toBe("Glúteo E");
    expect(resolveBodyMapPartPress("biceps", "left", "front")).toBe("Braço D");
    expect(resolveBodyMapPartPress("triceps", "left", "back")).toBe("Braço E");
    expect(resolveBodyMapPartPress("forearm", "left", "front")).toBe("Antebraço D");
    expect(resolveBodyMapPartPress("forearm", "left", "back")).toBe("Antebraço E");
    expect(resolveBodyMapPartPress("hands", "left", "front")).toBe("Mão D");
    expect(resolveBodyMapPartPress("hands", "left", "back")).toBe("Mão E");
    expect(resolveBodyMapPartPress("adductors", "left", "front")).toBe("Adutores D");
    expect(resolveBodyMapPartPress("adductors", "left", "back")).toBe("Adutores E");
    expect(resolveBodyMapPartPress("ankles", "left", "front")).toBe("Tornozelo D");
    expect(resolveBodyMapPartPress("ankles", "left", "back")).toBe("Tornozelo E");
    expect(resolveBodyMapPartPress("abs", undefined, "front")).toBe("Abdômen");
    expect(resolveBodyMapPartPress("obliques", undefined, "front")).toBeNull();

    expect(BODYMAP_OVERLAY_ZONES.front.map((z) => z.id)).toEqual(
      expect.arrayContaining(["Trapézio D", "Trapézio E", "Cotovelo D", "Cotovelo E", "Antebraço D", "Antebraço E", "Punho D", "Punho E", "Quadril D", "Quadril E"])
    );
    expect(BODYMAP_OVERLAY_ZONES.back.map((z) => z.id)).toEqual(
      expect.arrayContaining(["Trapézio D", "Trapézio E", "Cotovelo D", "Cotovelo E", "Punho D", "Punho E", "Sacroilíaca", "Quadril D", "Quadril E", "Joelho D", "Joelho E", "Glúteo D", "Glúteo E"])
    );
    expect(PART_SLUG["Sacroilíaca"].F).toBeUndefined();
    expect(PART_SLUG["Sacroilíaca"].B).toBe("sacral-overlay");
    expect(formatEvaWithLabel(7, "pt-BR")).toBe("7/10 — Dor intensa");
  });

  it("13. Limpeza pós-v59: classifica todas as 116 escalas no módulo correto, mantém 25/91 honesto, protege chunk/cache contra tela branca e expõe botões nomeados no BodyMap", () => {
    const catalog = buildScalesCatalog(SCALES);
    expect(catalog.reconciliation.totalPublicCount).toBe(116);
    expect(catalog.reconciliation.validatedCount).toBe(25);
    expect(catalog.reconciliation.notValidatedCount).toBe(91);

    const byKey = Object.fromEntries(catalog.items.map((item) => [item.key, item.module]));
    expect(byKey["KOOS (Knee injury and Osteoarthritis Outcome Score)"]).toBe("Ortopedia");
    expect(byKey["WOMAC (Western Ontario and McMaster Universities Osteoarthritis Index)"]).toBe("Ortopedia");
    expect(byKey["HOOS (Hip disability and Osteoarthritis Outcome Score)"]).toBe("Ortopedia");
    expect(byKey["AOS (Ankle Osteoarthritis Scale)"]).toBe("Ortopedia");
    expect(byKey["Oxford Shoulder Score"]).toBe("Ortopedia");
    expect(byKey["Oxford Knee Score"]).toBe("Ortopedia");
    expect(byKey["Oxford Hip Score"]).toBe("Ortopedia");
    expect(byKey["AKPS (Anterior Knee Pain Scale)"]).toBe("Ortopedia");

    expect(byKey["Oxford Grading System (Assoalho Pélvico)"]).toBe("Uroginecologia");
    expect(byKey["PFIQ-7 (Pelvic Floor Impact Questionnaire)"]).toBe("Uroginecologia");
    expect(byKey["OAB-q (Overactive Bladder Questionnaire)"]).toBe("Uroginecologia");

    expect(byKey["BASDAI (Bath Ankylosing Spondylitis Disease Activity Index)"]).toBe("Reumatologia");
    expect(byKey["BASFI (Bath Ankylosing Spondylitis Functional Index)"]).toBe("Reumatologia");
    expect(byKey["SLEDAI (Systemic Lupus Erythematosus Disease Activity Index)"]).toBe("Reumatologia");

    expect(byKey["FACT-F (Functional Assessment of Cancer Therapy - Fatigue)"]).toBe("Oncologia");
    expect(byKey["PALLIA-10"]).toBe("Oncologia");
    expect(byKey["Distress Thermometer"]).toBe("Oncologia");
    expect(byKey["Karnofsky Performance Status (KPS)"]).toBe("Oncologia");

    expect(byKey["SCIM (Spinal Cord Independence Measure)"]).toBe("Neurofuncional");
    expect(byKey["FAC (Functional Ambulation Categories)"]).toBe("Neurofuncional");
    expect(byKey["DN4 (Douleur Neuropathique 4)"]).toBe("Neurofuncional");
    expect(byKey["Vignos Scale (Muscular Dystrophy)"]).toBe("Neurofuncional");

    expect(byKey["TUG Pediátrico"]).toBe("Pediatria");
    expect(byKey["GMFM (Gross Motor Function Measure)"]).toBe("Pediatria");
    expect(byKey["MACS (Manual Ability Classification System)"]).toBe("Pediatria");
    expect(byKey["MABC-2 (Motor Assessment Battery for Children)"]).toBe("Pediatria");
    expect(byKey["DENVER II"]).toBe("Pediatria");

    expect(byKey["MNA (Mini Nutritional Assessment)"]).toBe("Geriatria");
    expect(byKey["Clinical Frailty Scale (CFS)"]).toBe("Geriatria");
    expect(byKey["POSAS (Patient and Observer Scar Assessment Scale)"]).toBe("Dermatofuncional");
    expect(byKey["6 Minute Walk Test (6MWT)"]).toBe("Cardiorrespiratória");

    // Proteção contra tela branca por chunk velho pós-deploy
    expect(isChunkLoadError(new Error("Failed to fetch dynamically imported module: /assets/index-old.js"))).toBe(true);
    expect(isChunkLoadError(new Error("ChunkLoadError: Loading chunk 42 failed"))).toBe(true);
    expect(isChunkLoadError(new Error("Erro comum de validação"))).toBe(false);

    const mem = new Map();
    const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    let reloads = 0;
    expect(attemptChunkRecovery(new Error("Failed to fetch dynamically imported module"), {
      storage, cachesApi: null, reloadFn: () => { reloads += 1; }, now: 100_000,
    })).toBe(true);
    expect(reloads).toBe(1);
    // Anti-loop dentro da janela de 30s
    expect(attemptChunkRecovery(new Error("Failed to fetch dynamically imported module"), {
      storage, cachesApi: null, reloadFn: () => { reloads += 1; }, now: 110_000,
    })).toBe(false);
    expect(reloads).toBe(1);

    // Cobertura de botões nomeados/teclado no BodyMap mantendo lateralidade
    expect(BODYMAP_ACCESSIBLE_REGIONS).toEqual(
      expect.arrayContaining(["Lombar", "Perna D", "Joelho D", "Ombro D", "Ombro E", "Quadril D", "Quadril E"])
    );
    expect(BODYMAP_ACCESSIBLE_REGIONS.every((r) => Boolean(PART_SLUG[r]))).toBe(true);
  });

  it("14. Acabamento cosmético v61: todas as 116 escalas com área/condição específica (sem genérico), mantendo 25/91", () => {
    const catalog = buildScalesCatalog();
    expect(catalog.reconciliation.totalPublicCount).toBe(116);
    expect(catalog.reconciliation.validatedCount).toBe(25);
    expect(catalog.reconciliation.notValidatedCount).toBe(91);

    const byKey = Object.fromEntries(catalog.items.map((i) => [i.key, i]));
    expect(byKey["KOOS (Knee injury and Osteoarthritis Outcome Score)"].condition).toMatch(/joelho/i);
    expect(byKey["Oxford Knee Score"].condition).toMatch(/joelho/i);
    expect(byKey["AKPS (Anterior Knee Pain Scale)"].condition).toMatch(/joelho/i);
    expect(byKey["Oxford Shoulder Score"].condition).toMatch(/ombro/i);
    expect(byKey["Oxford Hip Score"].condition).toMatch(/quadril/i);

    const generics = catalog.items.filter((i) => i.condition === "Avaliação clínica funcional");
    expect(generics.map((g) => g.key)).toEqual([]);
  });

  it("15. Vitrine de planos v62: badges completos sem corte diagonal em Trial e All Access", () => {
    for (const key of ["trial", "especialidade_1", "combo_2", "all_access"]) {
      const plan = PLANS[key];
      expect(plan).toBeDefined();
      const html = renderToStaticMarkup(createElement(PlanCard, { plan, billingCycle: "monthly", onSelect: () => {} }));
      expect(html).not.toContain("rotate(45deg)");
      if (plan.badge) {
        expect(html).toContain(plan.badge);
      }
    }
    expect(PLANS.trial.badge).toBe("GRÁTIS · 7 DIAS");
    expect(PLANS.all_access.badge).toBe("Mais Completo");
  });

  it("16. Hardening geral (Principais 1–5 + Itens 6–16): goniometria na faixa, CREFITO placeholder, resumo sem futuro/ponto duplo", () => {
    expect(isOutOfRange(120, getRef("Flexão", "Ombro D"))).toBe(false);
    expect(isOutOfRange(185, getRef("Flexão", "Ombro D"))).toBe(true);
    expect(isOutOfRange(-5, getRef("Flexão", "Ombro D"))).toBe(true);

    expect(sanitizeCrefitoDisplay("000000-F")).toBe("");
    expect(sanitizeCrefitoDisplay("CREFITO-3/000000-F")).toBe("");
    expect(sanitizeCrefitoDisplay("CREFITO-3/123456-F")).toBe("CREFITO-3/123456-F");

    const summaryBruno = buildPatientClinicalSummary({
      patient: { id: "bruno-1", nome: "Bruno M." },
      moduleId: "ortopedica",
      assessment: { queixa: "Dor no ombro direito.", evaMov: 7, objTrat: "Ganhar ADM." },
      logs: [
        { data: "2026-12-20", eva: 5, evolucao: "Boa tolerância." },
        { data: "2026-12-29", eva: 1, evolucao: "Evolução excelente." },
        { data: "2027-01-08", eva: 9, evolucao: "Sessão futura agendada" },
      ],
    });
    expect(summaryBruno.writtenText).toContain("Dor atual (EVA): 1/10");
    expect(summaryBruno.writtenText).not.toContain("..");
  });

  it("17. Correções v64: CREFITO 000000-f/F omitido, BASDAI = espondiloartrite, metas/critérios só em Próximos Passos", () => {
    expect(sanitizeCrefitoDisplay("000000-f")).toBe("");
    expect(sanitizeCrefitoDisplay("000000-F")).toBe("");

    const catalog = buildScalesCatalog();
    const basdai = catalog.items.find((i) => i.key.includes("BASDAI"));
    expect(basdai.condition).toBe("Atividade da espondiloartrite");

    const sampleLog = {
      id: 1,
      data: "2026-12-30",
      eva: 4,
      evolucao: "Boa resposta ao treino.",
      metas: "Progredir carga em 10%.",
      structuredDetails: {
        criteriosAvancoAltaEncaminhamento: "Sem dor > 3/10 por 48h",
        proximosPassos: "Reavaliar ADM na sessão seguinte",
      },
    };
    const rows = buildSessionFieldRows(sampleLog, "pt-BR");
    const labels = rows.map(([k]) => k);
    expect(labels).not.toContain("Meta próxima sessão");
    expect(labels).not.toContain("Critérios de avanço / alta / encaminhamento");
    expect(labels).not.toContain("Próximos passos e Critérios");

    const exec = buildExecutiveSummaryAndNextSteps({
      queixa: "Dor no ombro",
      logs: [sampleLog],
      evaMov: 7,
      language: "pt-BR",
    });
    const nextLabels = exec.nextStepsItems.map(([k]) => k);
    expect(nextLabels).toContain("Meta da próxima sessão");
    expect(nextLabels).toContain("Critérios de avanço / alta");
  });

  it("18. Filtro contextual v65 em Adicionar outra escala: AVC/hemiparesia sem HAQ/EDSS; EDSS só em EM; HAQ só em Reumatologia", () => {
    const avcList = filterScaleNamesByContext({
      moduleId: "neurologica",
      clinicalContext: "AVC isquêmico com hemiparesia direita",
    });
    expect(avcList).toEqual(expect.arrayContaining([
      "Fugl-Meyer Assessment",
      "NIH Stroke Scale (NIHSS)",
      "Barthel Index",
      "Glasgow Coma Scale (GCS)",
      "Trunk Impairment Scale (TIS)",
    ]));
    expect(avcList.some((n) => /\bHAQ\b|Health Assessment Questionnaire/i.test(n))).toBe(false);
    expect(avcList.some((n) => /\bEDSS\b|Expanded Disability Status/i.test(n))).toBe(false);

    const msList = filterScaleNamesByContext({
      moduleId: "neurologica",
      clinicalContext: "Esclerose Múltipla remitente-recorrente",
    });
    expect(msList.some((n) => /\bEDSS\b|Expanded Disability Status/i.test(n))).toBe(true);
    expect(msList.some((n) => /\bHAQ\b|Health Assessment Questionnaire/i.test(n))).toBe(false);

    const rheumList = filterScaleNamesByContext({
      moduleId: "reumatologia",
      clinicalContext: "Artrite reumatoide",
    });
    expect(rheumList.some((n) => /\bHAQ\b|Health Assessment Questionnaire/i.test(n))).toBe(true);
  });

  it("19. Neuro AVC e Cardio DPOC no Adicionar outra escala não vazam escalas de outros módulos", () => {
    const neuroAvc = filterScaleNamesByContext({
      moduleId: "neurologica",
      clinicalContext: "AVC isquêmico com hemiparesia",
    });
    expect(neuroAvc.length).toBeLessThan(35);
    expect(neuroAvc).toEqual(expect.arrayContaining([
      "Fugl-Meyer Assessment",
      "NIH Stroke Scale (NIHSS)",
      "Barthel Index",
      "Glasgow Coma Scale (GCS)",
      "Trunk Impairment Scale (TIS)",
    ]));
    expect(neuroAvc.some((n) => /HAQ|EDSS|KOOS|Oxford|MLHFQ|ICIQ|PISQ/i.test(n))).toBe(false);

    const cardioDpoc = filterScaleNamesByContext({
      moduleId: "cardioRespiratoria",
      clinicalContext: "DPOC estável",
    });
    expect(cardioDpoc.length).toBeLessThan(25);
    expect(cardioDpoc).toEqual(expect.arrayContaining([
      "6 Minute Walk Test (6MWT)",
      "BODE Index",
      "Borg CR10 Scale",
      "mMRC Dyspnea Scale",
    ]));
    expect(cardioDpoc.some((n) => /HAQ|EDSS|Fugl-Meyer|KOOS|Oxford|ICIQ|PISQ/i.test(n))).toBe(false);
  });
});
