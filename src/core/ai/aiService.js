import { runAIAnalysis } from "../../lib/aiClient";
import { getSystemPromptForSpecialty } from "./promptRegistry";
import { buildClinicalFallbackAnalysis } from "./clinicalFallbackEngine";
import { anonymizeClinicalText } from "./lgpdAnonymizer";
import { resolveScaleInterpretation } from "../reports/reportSanitizer";
import { extractStructuredPlanFromAiText, saveStructuredPlan, readStructuredPlan } from "../evolution/structuredPlan";
import { EVIDENCE_RECORDS, searchApprovedEvidence, validateCitationsInAnalysis } from "../evidence/evidenceLibrary";
import {
  buildStructuredClinicalQuery,
  mergeAndDeduplicateEvidence,
  saveApprovedRecordsToCuratedCache,
} from "../evidence/liveEvidenceSearch";

async function fetchLiveApprovedEvidence({ moduleId, queixa, contextText, appliedScales, redFlags, signal, timeoutMs = 4500 }) {
  if (typeof fetch !== "function") {
    return { liveAttempted: false, liveSucceeded: false, records: [], excludedCount: 0, basesQueried: [], errors: ["fetch_unavailable"] };
  }
  const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
  const onAbort = () => ac?.abort();
  if (signal && ac) signal.addEventListener("abort", onAbort, { once: true });

  try {
    const res = await fetch("/api/evidence/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moduleId, queixa, contextText, appliedScales, redFlags }),
      signal: ac ? ac.signal : signal,
    });
    if (!res?.ok) {
      return { liveAttempted: true, liveSucceeded: false, records: [], excludedCount: 0, basesQueried: [], errors: [`HTTP ${res?.status || 500}`] };
    }
    const data = await res.json();
    const records = Array.isArray(data?.approvedRecords) ? data.approvedRecords : [];
    const excludedCount = Array.isArray(data?.excludedRecords) ? data.excludedRecords.length : 0;
    const basesQueried = Array.isArray(data?.basesQueried) ? data.basesQueried : [];
    const errors = Array.isArray(data?.errors) ? data.errors : [];
    return {
      liveAttempted: true,
      liveSucceeded: basesQueried.length > 0 && errors.length < 2,
      records,
      excludedCount,
      basesQueried,
      errors,
    };
  } catch (err) {
    return {
      liveAttempted: true,
      liveSucceeded: false,
      records: [],
      excludedCount: 0,
      basesQueried: [],
      errors: [String(err?.message || "live_fetch_error")],
    };
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && ac) signal.removeEventListener("abort", onAbort);
  }
}

/**
 * Serviço de IA totalmente isolado do Motor do Prontuário (EHR).
 * - Consome somente strings/DTOs read-only (ClinicalSnapshot), sem nunca escrever
 *   nas chaves do prontuário (`sasyra_ehr_module:*`, `sasyra_assessments`, etc.).
 * - Persiste resultados exclusivamente em `sasyra_ai_analysis:{moduleId}:{patientId}`.
 */

const AI_STORAGE_PREFIX = "sasyra_ai_analysis";

export function getAIAnalysisStorageKey(moduleId, patientId, assessmentId = null) {
  const base = `${AI_STORAGE_PREFIX}:${moduleId || "geral"}:${patientId || "anon"}`;
  return assessmentId != null && assessmentId !== "" ? `${base}:assess:${assessmentId}` : base;
}

function hasStorage() {
  return typeof localStorage !== "undefined";
}

const AI_SCHEMA_VERSION = 3;

/**
 * Análises antigas (pré-formatação em tópicos) não devem ser exibidas:
 * detecta o formato legado ("HIPÓTESE DIAGNÓSTICA...", "METAS SMART...") e
 * invalida para forçar reprocessamento, evitando textão antigo com testes errados.
 */
export function isOutdatedAIAnalysis(text = "") {
  const t = String(text || "").trim();
  if (!t) return false;
  const hasNewStructure = /resumo do caso|achados principais|(?:sugest[aã]o\s+de\s+)?conduta e plano de tratamento/i.test(t);
  const hasOldStructure = /hip[óo]tese diagn[óo]stica funcional|metas smart & plano/i.test(t);
  return hasOldStructure && !hasNewStructure;
}

export function readSavedAIAnalysis(moduleId, patientId, legacyEnhancerKey = null, assessmentId = null) {
  if (!patientId || !hasStorage()) return "";
  try {
    if (assessmentId != null && assessmentId !== "") {
      const scoped = localStorage.getItem(getAIAnalysisStorageKey(moduleId, patientId, assessmentId));
      if (scoped) {
        const parsed = JSON.parse(scoped);
        const text = typeof parsed === "string" ? parsed : (parsed?.text || "");
        if (parsed && typeof parsed === "object" && parsed.schemaVersion && parsed.schemaVersion < AI_SCHEMA_VERSION) {
          return "";
        }
        if (isOutdatedAIAnalysis(text)) return "";
        return text;
      }
      return "";
    }
    const primary = localStorage.getItem(getAIAnalysisStorageKey(moduleId, patientId));
    if (primary) {
      const parsed = JSON.parse(primary);
      const text = typeof parsed === "string" ? parsed : (parsed?.text || "");
      if (parsed && typeof parsed === "object" && parsed.schemaVersion && parsed.schemaVersion < AI_SCHEMA_VERSION) {
        return "";
      }
      if (isOutdatedAIAnalysis(text)) return "";
      return text;
    }
    // Leitura retroativa caso análise antiga tenha ficado salva como string pura na chave legada
    if (legacyEnhancerKey) {
      const legacy = localStorage.getItem(legacyEnhancerKey);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        let text = "";
        if (typeof parsed === "string") text = parsed;
        if (parsed && typeof parsed === "object" && typeof parsed.aiRes === "string") text = parsed.aiRes;
        if (isOutdatedAIAnalysis(text)) return "";
        return text;
      }
    }
  } catch {}
  return "";
}

const MODULE_AI_ALIASES = {
  ortopedica: ["ortopedica", "ortopedico", "orto", "orthopedics", "geral"],
  cardiorespiratoria: [
    "cardioRespiratoria",
    "cardiorespiratoria",
    "cardiorespiratorio",
    "cardiorrespiratoria",
    "cardiorrespiratorio",
    "cardio",
    "ehr_cardioRespiratoria",
    "ehr_cardiorespiratoria",
    "ehr_cardiorespiratorio",
  ],
  neurologica: ["neurologica", "neurologico", "neurofuncional", "neuro", "ehr_neurologica"],
};

function normModAlias(mod) {
  return String(mod || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function moduleMatchesAlias(targetMod, candidateMod) {
  const t = normModAlias(targetMod);
  const c = normModAlias(candidateMod);
  if (!c) return true; // registro legado sem module_id explícito
  if (t === c) return true;
  for (const group of Object.values(MODULE_AI_ALIASES)) {
    const normGroup = group.map(normModAlias);
    if (normGroup.includes(t) && normGroup.includes(c)) return true;
  }
  return false;
}

function extractTextFromStoredAI(raw) {
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string") return parsed.trim();
    if (parsed && typeof parsed === "object") {
      return String(parsed.text || parsed.aiRes || parsed.responseText || parsed.response_text || "").trim();
    }
  } catch {
    return String(raw).trim();
  }
  return "";
}

/**
 * Detecta se o paciente possui análise por IA salva (formato novo OU legado),
 * cobrindo cloud (`ai_analyses` / `module_data`), `assessmentHistory` e `localStorage`.
 * Usado apenas para exibir selo visual discreto na lista de pacientes.
 */
export function hasAnySavedAIAnalysis(
  moduleId,
  patientId,
  { assessmentHistory = [], cloudPresence = null, legacyKeys = [], storage = hasStorage() ? localStorage : null } = {}
) {
  if (!patientId) return false;
  const pidStr = String(patientId);

  // 1) Cloud presence (ai_analyses + module_data)
  if (cloudPresence && typeof cloudPresence === "object") {
    const entry = cloudPresence[pidStr];
    if (entry) {
      const mods = Array.isArray(entry.modules) ? entry.modules : Array.from(entry.modules || []);
      if (entry.any && mods.length === 0) return true;
      if (mods.some((m) => moduleMatchesAlias(moduleId, m))) return true;
    }
  }

  // 2) Assessment history (Orto avaliações salvas com aiRes)
  if (Array.isArray(assessmentHistory)) {
    const hit = assessmentHistory.some(
      (a) => String(a?.patientId) === pidStr && Boolean(String(a?.aiRes || "").trim())
    );
    if (hit) return true;
  }

  // 3) localStorage (chaves novas, legadas e prefixo com assessmentId)
  if (storage) {
    const tNorm = normModAlias(moduleId);
    const aliases = Object.values(MODULE_AI_ALIASES).find((g) => g.map(normModAlias).includes(tNorm)) || [moduleId];
    const candidateKeys = new Set(legacyKeys.filter(Boolean));
    for (const al of aliases) {
      candidateKeys.add(`${AI_STORAGE_PREFIX}:${al}:${pidStr}`);
      candidateKeys.add(`sasyra_ehr:${al}:${pidStr}`);
      candidateKeys.add(`sasyra_${al}_${pidStr}`);
      candidateKeys.add(`${al}_${pidStr}`);
    }
    for (const k of candidateKeys) {
      try {
        const txt = extractTextFromStoredAI(storage.getItem(k));
        if (txt && txt !== "Carregando...") return true;
      } catch { /* ignore */ }
    }
    try {
      const len = storage.length || 0;
      for (let i = 0; i < len; i += 1) {
        const k = storage.key(i);
        if (!k) continue;
        const isScopedAi = aliases.some((al) => k.startsWith(`${AI_STORAGE_PREFIX}:${al}:${pidStr}:`));
        if (isScopedAi) {
          const txt = extractTextFromStoredAI(storage.getItem(k));
          if (txt && txt !== "Carregando...") return true;
        }
      }
    } catch { /* ignore */ }
  }

  return false;
}

export function saveAIAnalysisResult(moduleId, patientId, text, meta = {}) {
  if (!patientId || !hasStorage()) return;
  try {
    const assessmentId = meta.assessmentId ?? null;
    const payload = {
      schemaVersion: AI_SCHEMA_VERSION,
      moduleId: moduleId || "geral",
      patientId,
      assessmentId,
      text: text || "",
      model: meta.model || null,
      inputTokens: meta.inputTokens || 0,
      outputTokens: meta.outputTokens || 0,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(getAIAnalysisStorageKey(moduleId, patientId), JSON.stringify(payload));
    if (assessmentId != null && assessmentId !== "") {
      localStorage.setItem(getAIAnalysisStorageKey(moduleId, patientId, assessmentId), JSON.stringify(payload));
    }
    const structured = extractStructuredPlanFromAiText(text || "", {
      patientId,
      assessmentId,
      moduleId: moduleId || "geral",
      generatedAt: payload.updatedAt,
    });
    saveStructuredPlan(structured);
  } catch {}
}

export function readOrExtractStructuredPlan(moduleId, patientId, assessmentId = null, fallbackAiText = "") {
  const saved = readStructuredPlan(moduleId, patientId, assessmentId);
  if (saved) return saved;
  if (fallbackAiText && String(fallbackAiText).trim()) {
    return extractStructuredPlanFromAiText(fallbackAiText, {
      patientId,
      assessmentId,
      moduleId: moduleId || "ortopedica",
    });
  }
  return null;
}

export function clearSavedAIAnalysis(moduleId, patientId) {
  if (!patientId || !hasStorage()) return;
  try {
    localStorage.removeItem(getAIAnalysisStorageKey(moduleId, patientId));
  } catch {}
}

function syncServerQuotaToClient(quota) {
  if (!quota || typeof quota.used !== "number") return false;
  if (typeof localStorage === "undefined" || typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem("sasyra_subscription");
    const cur = raw ? JSON.parse(raw) : {};
    const next = {
      ...cur,
      ...(quota.plan ? { plan: quota.plan } : {}),
      aiAnalysesUsed: quota.used,
      ...(quota.currentMonth ? { aiPeriodStart: quota.currentMonth } : {}),
      ...(quota.plan === "trial" ? { trialEvaluationsUsed: quota.used } : {}),
    };
    localStorage.setItem("sasyra_subscription", JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("sasyra-sub-changed"));
    return true;
  } catch {
    return false;
  }
}

function requestSubscriptionRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sasyra-sub-refresh"));
  }
}

export async function analyzeClinicalSnapshot({
  moduleId = "fisioterapia",
  specialty = "fisioterapia",
  language,
  patientId,
  assessmentId = null,
  patientName,
  queixa,
  summaryText,
  snapshot = null,
  appliedScales = [],
  escalas_aplicadas = null,
  redFlags = [],
  quotaHandler = null,
  forceOverage = false,
  allowFallback = true,
  onRecovering = null,
  onProgress = null,
  strictCitationEnforcement = false,
  recoveryPollTimeoutMs,
  recoveryPollIntervalMs,
  signal,
}) {
  let deferredCommit = false;
  if (typeof quotaHandler === "function") {
    const quotaDecision = await quotaHandler({ moduleId, forceOverage, phase: "check" });
    if (quotaDecision && quotaDecision.allowed === false) {
      throw new Error(quotaDecision.reason || "Limite de análises de IA excedido.");
    }
    deferredCommit = Boolean(quotaDecision?.deferredCommit);
  }

  let activeLanguage = language;
  if (!activeLanguage && typeof localStorage !== "undefined") {
    try {
      activeLanguage = localStorage.getItem("sasyra_lang") || "pt-BR";
    } catch {
      activeLanguage = "pt-BR";
    }
  }
  activeLanguage = activeLanguage || "pt-BR";
  const isEnglish = String(activeLanguage).toLowerCase().startsWith("en");

  const rawScales = Array.isArray(escalas_aplicadas) ? escalas_aplicadas : (Array.isArray(appliedScales) ? appliedScales : []);
  const escalasAplicadas = rawScales
    .filter(Boolean)
    .map((s) => ({
      name: s.name || s.scaleName || s.shortName || s.scale || "",
      score: s.score ?? s.raw ?? null,
      max: s.max ?? null,
      pct: s.pct ?? null,
      classification: resolveScaleInterpretation(s, language),
    }))
    .filter((s) => s.name);

  const knownPii = {
    patientName: patientName || snapshot?.patient?.nome,
  };
  const specialtyPrompt = getSystemPromptForSpecialty(specialty, activeLanguage);
  const rawContext = summaryText && typeof summaryText === "string" && summaryText.trim().length > 0
    ? summaryText
    : (snapshot ? JSON.stringify(snapshot, null, 2) : (isEnglish ? "No additional data provided." : "Sem dados adicionais fornecidos."));
  const contextText = anonymizeClinicalText(rawContext, knownPii);
  const registeredFlags = Array.isArray(redFlags) ? redFlags.filter(Boolean).map(String).filter((s) => s.trim()) : [];
  const safetyPriorityTriggered =
    registeredFlags.length > 0 ||
    /\b(dor tor[aá]cica|dispneia importante|febre|suspeita de fratura|infec[cç][aã]o|tumor|perda de for[cç]a progressiva|altera[cç][aã]o esfincteriana|cauda equina|piora neurol[oó]gica)\b/i.test(
      `${queixa || ""} ${contextText}`
    );
  const redFlagsSection = safetyPriorityTriggered
    ? (isEnglish
        ? `\n\nPATIENT SAFETY PRIORITY (RED FLAGS DETECTED${registeredFlags.length ? `: ${registeredFlags.join(", ")}` : ""}): Prioritize medical evaluation/referral immediately. DO NOT recommend progressive loading, high-risk manipulation, invasive techniques, or maximal exertion.`
        : `\n\nPRIORIDADE DE SEGURANÇA DO PACIENTE (RED FLAGS DETECTADAS${registeredFlags.length ? `: ${registeredFlags.join(", ")}` : ""}): Priorize encaminhamento e avaliação médica imediata. PROIBIDO recomendar exercício progressivo, carga máxima, manipulação de alto risco ou técnica invasiva.`)
    : "";
  const contextWithFlags = contextText + redFlagsSection;
  const cleanComplaint = anonymizeClinicalText(
    queixa || snapshot?.conditions?.[0]?.label || "",
    knownPii
  );
  const scalesPromptSection = escalasAplicadas.length > 0
    ? (isEnglish
        ? `\n\nAPPLIED SCALES (escalas_aplicadas — DO NOT suggest re-applying these; use their scores for SMART goals and safety alerts):\n${JSON.stringify(escalasAplicadas)}`
        : `\n\nESCALAS JÁ APLICADAS (escalas_aplicadas — NÃO sugerir aplicar novamente; use os escores para metas SMART e alertas de segurança):\n${JSON.stringify(escalasAplicadas)}`)
    : "";

  const emitProgress = (stage, label, bases = []) => {
    try {
      if (typeof onProgress === "function") onProgress({ stage, label, bases });
    } catch {}
  };

  emitProgress(
    "reading_assessment",
    isEnglish ? "Reading clinical assessment..." : "Lendo avaliação clínica..."
  );

  const structuredQuery = buildStructuredClinicalQuery({
    moduleId,
    queixa: cleanComplaint,
    contextText,
    snapshot,
    appliedScales: escalasAplicadas,
    redFlags: registeredFlags,
  });

  emitProgress(
    "building_query",
    isEnglish ? "Building structured scientific query..." : "Montando query científica estruturada...",
    structuredQuery.meshTerms
  );

  emitProgress(
    "querying_library",
    isEnglish ? "Querying curated cache + live PubMed & Europe PMC..." : "Consultando cache curado + PubMed e Europe PMC ao vivo...",
    ["Cache Curado", "PubMed (E-utilities)", "Europe PMC", "PEDro (curadoria >=8)"]
  );

  const cacheRetrieval = searchApprovedEvidence({
    moduleId,
    conditionText: `${cleanComplaint} ${contextText}`.trim(),
    limit: 5,
  });

  const liveRetrieval = await fetchLiveApprovedEvidence({
    moduleId,
    queixa: cleanComplaint,
    contextText,
    appliedScales: escalasAplicadas,
    redFlags: registeredFlags,
    signal,
  });

  emitProgress(
    "filtering_quality",
    isEnglish ? "Filtering gold-standard & compatibility..." : "Filtrando padrão-ouro e compatibilidade...",
    Array.from(new Set([...(cacheRetrieval.basesUsed || []), ...(liveRetrieval.basesQueried || [])]))
  );

  if (liveRetrieval.records.length > 0) {
    saveApprovedRecordsToCuratedCache({
      queryInfo: structuredQuery,
      approvedRecords: liveRetrieval.records,
      excludedRecords: [],
      existingBaseRecords: EVIDENCE_RECORDS,
    });
  }

  const mergedApprovedRecords = mergeAndDeduplicateEvidence({
    liveRecords: liveRetrieval.records,
    cachedRecords: cacheRetrieval.approvedRecords,
    conditionText: `${cleanComplaint} ${contextText}`.trim(),
    conditionKey: structuredQuery.conditionKey,
    limit: 6,
  });

  const retrieval = {
    ...cacheRetrieval,
    approvedRecords: mergedApprovedRecords,
    basesUsed: Array.from(new Set(mergedApprovedRecords.map((r) => r.base))),
  };

  emitProgress(
    "building_package",
    isEnglish ? "Building lean evidence package..." : "Montando pacote enxuto de evidências...",
    retrieval.basesUsed
  );

  const formatLeanEvidenceChunk = (r) => {
    const scoreTag = r.pedroScore != null ? `PEDro ${r.pedroScore}/10` : (r.grade || "Verificada");
    const inclusion = r.inclusionCriteria || `Padrão-ouro ${r.base} (${r.studyType}) compatível com ${structuredQuery.conditionLabel}`;
    const effect = r.effectDirection || r.summarySnippet || "Ver achado principal";
    return [
      `- [${r.id}] ${r.title} (${r.authors || "Autores indexados"}, ${r.year})`,
      `  Fonte: ${r.base} | Tipo: ${r.studyType} | ${scoreTag} | DOI:${r.doi || "N/A"} | PMID:${r.pmid || "N/A"} | Link:${r.url || "N/A"}`,
      `  População: ${r.population || "Compatível"} | Intervenção: ${r.intervention || "Fisioterapêutica"} | Comparador: ${r.comparator || "Controle"}`,
      `  Desfecho: ${r.outcomes || "Dor/Função"} | Direção do efeito: ${effect}`,
      `  Limitações: ${r.limitations || "Verificar aplicabilidade individual"} | Inclusão: ${inclusion}`,
    ].join("\n");
  };

  const clinicalSafetyFooter = isEnglish
    ? "\n\nCLINICAL ACCURACY & SAFETY RULES: Separate Assessment Facts, Clinical Inference, Retrieved Evidence [EV-xxx], and Uncertainty (state explicitly if evidence is mixed/low certainty). Plan must include functional goal, intervention, supported dose/frequency, progression criteria, regression/pause criteria, stop-and-seek-help alerts, and reassessment (pain, function, ROM, strength, scale). Never recommend contraindicated/high-risk/invasive procedures without screening; final decision belongs to the physical therapist."
    : "\n\nREGRAS DE ACURÁCIA E SEGURANÇA CLÍNICA: Separe claramente Fato da Avaliação, Inferência Clínica, Evidência Recuperada [EV-xxx] e Incerteza (declare quando a evidência for mista/baixa certeza). O plano deve ser progressivo, dosado e revisável: objetivo funcional, intervenção, dose/frequência sustentada, critérios de progressão, critérios de regressão/pausa, sinais de alerta para parar e reavaliação (dor, função, ADM, força e escala). Nunca recomende técnica invasiva, manipulação de alto risco ou carga máxima sem triagem; a decisão final é do fisioterapeuta responsável.";

  const insufficientEvidenceSignal = retrieval.approvedRecords.length === 0;
  const evidencePromptBlock = !insufficientEvidenceSignal
    ? (isEnglish
        ? `\n\nAPPROVED SCIENTIFIC EVIDENCE PACKAGE (Library v${retrieval.libraryVersion} — cite ONLY [EV-xxx] IDs below; PROHIBITED to cite outside this package, invent DOIs/PMIDs, overstate weak evidence, or promise cure):\n` +
          retrieval.approvedRecords.map(formatLeanEvidenceChunk).join("\n") + clinicalSafetyFooter
        : `\n\nPACOTE ENXUTO DE EVIDÊNCIAS APROVADAS (Biblioteca v${retrieval.libraryVersion} — cite EXCLUSIVAMENTE os IDs [EV-xxx] abaixo; PROIBIDO citar estudo fora deste pacote, inventar referência, transformar evidência fraca em certeza ou prometer melhora):\n` +
          retrieval.approvedRecords.map(formatLeanEvidenceChunk).join("\n") + clinicalSafetyFooter)
    : (isEnglish
        ? `\n\nAPPROVED SCIENTIFIC EVIDENCE PACKAGE (Library v${retrieval.libraryVersion}): INSUFFICIENT APPROVED EVIDENCE for this condition. Declare explicitly "Insufficient approved evidence in the library for this condition/intervention", use conservative clinical reasoning, and DO NOT invent studies, DOIs, or PMIDs.` + clinicalSafetyFooter
        : `\n\nPACOTE ENXUTO DE EVIDÊNCIAS APROVADAS (Biblioteca v${retrieval.libraryVersion}): NENHUMA evidência aprovada recuperada para esta condição. Declare explicitamente "Evidência aprovada insuficiente na biblioteca para esta condição/intervenção.", use raciocínio clínico conservador e NÃO invente estudos, DOIs ou PMIDs.` + clinicalSafetyFooter);

  emitProgress(
    "generating",
    isEnglish ? "Generating internal clinical reasoning..." : "Gerando sugestão interna...",
    retrieval.basesUsed
  );

  const startedAtMs = Date.now();
  let result;
  let citationCheck = {
    valid: true,
    citedIds: [],
    validCitedIds: [],
    invalidIds: [],
    invalidExternalIds: [],
    insufficientDeclared: false,
    cleanedText: "",
  };
  let citationRejected = false;

  try {
    result = await runAIAnalysis({
      model: "gemini-3.5-flash-lite",
      max_tokens: 4096,
      specialty,
      language: activeLanguage,
      _patientName: "Paciente Anonimizado",
      _patientId: patientId,
      _assessmentId: assessmentId,
      _moduleId: moduleId,
      _queixa: cleanComplaint,
      escalas_aplicadas: escalasAplicadas,
      system: isEnglish
        ? `Specialty context (${moduleId}). ${specialtyPrompt}`
        : `Contexto da especialidade (${moduleId}). ${specialtyPrompt}`,
      messages: [{
        role: "user",
        content: isEnglish
          ? `Based on the anonymized read-only clinical EHR data below and strictly conditioned to the retrieved approved evidence, generate a complete clinical analysis:\n\nCLINICAL DATA:\n${contextWithFlags}${scalesPromptSection}${evidencePromptBlock}`
          : `Com base nos dados clínicos anonimizados abaixo (somente leitura do prontuário) e estritamente condicionado às evidências aprovadas recuperadas, gere uma análise clínica completa:\n\nDADOS CLÍNICOS DO PACIENTE:\n${contextWithFlags}${scalesPromptSection}${evidencePromptBlock}`,
      }],
    }, signal, onRecovering, { pollTimeoutMs: recoveryPollTimeoutMs, pollIntervalMs: recoveryPollIntervalMs });

    emitProgress(
      "validating_citations",
      isEnglish ? "Validating scientific citations..." : "Validando citações científicas...",
      retrieval.basesUsed
    );
    citationCheck = validateCitationsInAnalysis({
      text: result?.text || "",
      retrievedRecords: retrieval.approvedRecords,
    });
    const hasFabricatedCitation = citationCheck.invalidIds.length > 0 || citationCheck.invalidExternalIds.length > 0;
    const failedStrict = Boolean(strictCitationEnforcement && !citationCheck.valid);

    if (hasFabricatedCitation || failedStrict) {
      citationRejected = true;
      if (!allowFallback) {
        const citeErr = new Error(
          isEnglish
            ? "Generated analysis contained unverified or fabricated scientific citations and was blocked."
            : "A análise gerada continha citações científicas não verificadas e foi bloqueada sem desconto de crédito."
        );
        citeErr.code = "CITATION_VALIDATION_FAILED";
        throw citeErr;
      }
      result = buildClinicalFallbackAnalysis({
        moduleId,
        specialty,
        language: activeLanguage,
        patientName: isEnglish ? "Anonymized Patient" : "Paciente Anonimizado",
        queixa: cleanComplaint,
        summaryText: contextText,
        snapshot,
        appliedScales: escalasAplicadas,
        redFlags: registeredFlags,
        reason: isEnglish
          ? "Response blocked by citation validator (unverified reference). No credit was deducted."
          : "Resposta bloqueada pelo validador de citações (referência não verificada). Nenhum crédito foi descontado.",
      });
    }
  } catch (err) {
    if (err?.name === "AbortError" || err?.status === 401 || err?.status === 403 || err?.code === "CITATION_VALIDATION_FAILED") {
      throw err;
    }
    if (err?.status === 429 || err?.code === "AI_RATE_LIMIT") {
      const rateLimitMsg = isEnglish
        ? "Temporary AI rate limit reached (HTTP 429). Please wait a few seconds and try again — no Free Trial evaluation was deducted."
        : "Limite temporário de requisições da IA atingido (HTTP 429). Aguarde alguns segundos e tente novamente — nenhuma avaliação do seu Trial foi descontada.";
      const rateErr = new Error(rateLimitMsg);
      rateErr.status = 429;
      rateErr.code = "AI_RATE_LIMIT";
      throw rateErr;
    }
    if (!allowFallback) {
      throw err;
    }
    result = buildClinicalFallbackAnalysis({
      moduleId,
      specialty,
      language: activeLanguage,
      patientName: isEnglish ? "Anonymized Patient" : "Paciente Anonimizado",
      queixa: cleanComplaint,
      summaryText: contextText,
      snapshot,
      appliedScales: escalasAplicadas,
      redFlags: registeredFlags,
      reason: isEnglish
        ? "Temporary clinical analysis server instability. Please try again in a few seconds — no credits were deducted."
        : "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado.",
    });
  }

  const elapsedMs = Date.now() - startedAtMs;
  if (result && typeof result === "object") {
    result.evidenceAudit = {
      libraryVersion: retrieval.libraryVersion,
      updatedAt: retrieval.updatedAt,
      query: String(retrieval.query || "").slice(0, 240),
      structuredQuery: {
        conditionKey: structuredQuery.conditionKey,
        conditionLabel: structuredQuery.conditionLabel,
        bodyRegion: structuredQuery.bodyRegion,
        symptomDuration: structuredQuery.symptomDuration,
        painIntensity: structuredQuery.painIntensity,
        irritability: structuredQuery.irritability,
        candidateIntervention: structuredQuery.candidateIntervention,
        desiredOutcome: structuredQuery.desiredOutcome,
        meshTerms: structuredQuery.meshTerms,
        pubmedQuery: structuredQuery.pubmedQuery,
        europePmcQuery: structuredQuery.europePmcQuery,
      },
      insufficientEvidenceSignal,
      safetyPriorityTriggered,
      liveSearchAttempted: liveRetrieval.liveAttempted,
      liveSearchSucceeded: liveRetrieval.liveSucceeded,
      liveBasesQueried: liveRetrieval.basesQueried,
      liveRetrievedCount: liveRetrieval.records.length,
      cacheRetrievedCount: cacheRetrieval.approvedRecords.length,
      liveErrors: liveRetrieval.errors,
      moduleId,
      retrievedIds: retrieval.approvedRecords.map((r) => r.id),
      basesUsed: retrieval.basesUsed,
      excludedCounts: retrieval.excludedCounts,
      citedIds: citationCheck.citedIds,
      validCitedIds: citationCheck.validCitedIds,
      invalidIds: citationCheck.invalidIds,
      invalidExternalIds: citationCheck.invalidExternalIds,
      insufficientDeclared: citationCheck.insufficientDeclared,
      citationValid: citationCheck.valid,
      citationRejected,
      provider: result?.provider || (result?.fallback ? "local-contingency" : "unknown"),
      model: result?.model || "gemini-3.5-flash-lite",
      elapsedMs,
      error: citationRejected ? "CITATION_VALIDATION_FAILED" : null,
    };
  }
  emitProgress(
    "done",
    isEnglish ? "Completed" : "Concluído",
    retrieval.basesUsed
  );

  // Nunca descontar cota/créditos quando a requisição falhar ou entrar em contingência local
  if (result?.quota && !result?.fallback) {
    syncServerQuotaToClient(result.quota);
  }
  if (deferredCommit && typeof quotaHandler === "function" && !result?.fallback) {
    await quotaHandler({ moduleId, forceOverage, phase: "commit", result });
  }
  if (!result?.quota) {
    requestSubscriptionRefresh();
  }

  if (patientId && result?.text) {
    saveAIAnalysisResult(moduleId, patientId, result.text, result);
  }

  return result;
}
