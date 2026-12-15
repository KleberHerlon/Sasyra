import { runAIAnalysis } from "../../lib/aiClient";
import { getSystemPromptForSpecialty } from "./promptRegistry";
import { buildClinicalFallbackAnalysis } from "./clinicalFallbackEngine";
import { anonymizeClinicalText } from "./lgpdAnonymizer";

/**
 * Serviço de IA totalmente isolado do Motor do Prontuário (EHR).
 * - Consome somente strings/DTOs read-only (ClinicalSnapshot), sem nunca escrever
 *   nas chaves do prontuário (`sasyra_ehr_module:*`, `sasyra_assessments`, etc.).
 * - Persiste resultados exclusivamente em `sasyra_ai_analysis:{moduleId}:{patientId}`.
 */

const AI_STORAGE_PREFIX = "sasyra_ai_analysis";

export function getAIAnalysisStorageKey(moduleId, patientId) {
  return `${AI_STORAGE_PREFIX}:${moduleId || "geral"}:${patientId || "anon"}`;
}

function hasStorage() {
  return typeof localStorage !== "undefined";
}

export function readSavedAIAnalysis(moduleId, patientId, legacyEnhancerKey = null) {
  if (!patientId || !hasStorage()) return "";
  try {
    const primary = localStorage.getItem(getAIAnalysisStorageKey(moduleId, patientId));
    if (primary) {
      const parsed = JSON.parse(primary);
      return typeof parsed === "string" ? parsed : (parsed?.text || "");
    }
    // Leitura retroativa caso análise antiga tenha ficado salva como string pura na chave legada
    if (legacyEnhancerKey) {
      const legacy = localStorage.getItem(legacyEnhancerKey);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        if (typeof parsed === "string") return parsed;
        if (parsed && typeof parsed === "object" && typeof parsed.aiRes === "string") return parsed.aiRes;
      }
    }
  } catch {}
  return "";
}

export function saveAIAnalysisResult(moduleId, patientId, text, meta = {}) {
  if (!patientId || !hasStorage()) return;
  try {
    const payload = {
      schemaVersion: 2,
      moduleId: moduleId || "geral",
      patientId,
      text: text || "",
      model: meta.model || null,
      inputTokens: meta.inputTokens || 0,
      outputTokens: meta.outputTokens || 0,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(getAIAnalysisStorageKey(moduleId, patientId), JSON.stringify(payload));
  } catch {}
}

export function clearSavedAIAnalysis(moduleId, patientId) {
  if (!patientId || !hasStorage()) return;
  try {
    localStorage.removeItem(getAIAnalysisStorageKey(moduleId, patientId));
  } catch {}
}

export async function analyzeClinicalSnapshot({
  moduleId = "fisioterapia",
  specialty = "fisioterapia",
  language,
  patientId,
  patientName,
  queixa,
  summaryText,
  snapshot = null,
  quotaHandler = null,
  forceOverage = false,
  allowFallback = true,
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

  const knownPii = {
    patientName: patientName || snapshot?.patient?.nome,
  };
  const specialtyPrompt = getSystemPromptForSpecialty(specialty, activeLanguage);
  const rawContext = summaryText && typeof summaryText === "string" && summaryText.trim().length > 0
    ? summaryText
    : (snapshot ? JSON.stringify(snapshot, null, 2) : (isEnglish ? "No additional data provided." : "Sem dados adicionais fornecidos."));
  const contextText = anonymizeClinicalText(rawContext, knownPii);
  const cleanComplaint = anonymizeClinicalText(
    queixa || snapshot?.conditions?.[0]?.label || "",
    knownPii
  );

  let result;
  try {
    result = await runAIAnalysis({
      model: "gemini-3.5-flash-lite",
      max_tokens: 2800,
      specialty,
      language: activeLanguage,
      _patientName: "Paciente Anonimizado",
      _queixa: cleanComplaint,
      system: isEnglish
        ? `Specialty context (${moduleId}). ${specialtyPrompt}`
        : `Contexto da especialidade (${moduleId}). ${specialtyPrompt}`,
      messages: [{
        role: "user",
        content: isEnglish
          ? `Based on the anonymized read-only clinical EHR data below, generate a complete evidence-based clinical analysis:\n\nCLINICAL DATA:\n${contextText}`
          : `Com base nos dados clínicos anonimizados abaixo (somente leitura do prontuário), gere uma análise completa baseada em evidências científicas:\n\nDADOS CLÍNICOS DO PACIENTE:\n${contextText}`,
      }],
    }, signal);
  } catch (err) {
    if (err?.name === "AbortError" || err?.status === 401 || err?.status === 403) {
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
      reason: err?.message || "External AI provider unreachable",
    });
  }

  if (deferredCommit && typeof quotaHandler === "function") {
    await quotaHandler({ moduleId, forceOverage, phase: "commit", result });
  }

  if (patientId && result?.text) {
    saveAIAnalysisResult(moduleId, patientId, result.text, result);
  }

  return result;
}
