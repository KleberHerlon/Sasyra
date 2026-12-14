import { runAIAnalysis } from "../../lib/aiClient";
import { getSystemPromptForSpecialty } from "./promptRegistry";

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
  patientId,
  patientName,
  queixa,
  summaryText,
  snapshot = null,
  quotaHandler = null,
  forceOverage = false,
  signal,
}) {
  if (typeof quotaHandler === "function") {
    const quotaDecision = await quotaHandler({ moduleId, forceOverage });
    if (quotaDecision && quotaDecision.allowed === false) {
      throw new Error(quotaDecision.reason || "Limite de análises de IA excedido.");
    }
  }

  const specialtyPrompt = getSystemPromptForSpecialty(specialty);
  const contextText = summaryText && typeof summaryText === "string" && summaryText.trim().length > 0
    ? summaryText
    : (snapshot ? JSON.stringify(snapshot, null, 2) : "Sem dados adicionais fornecidos.");

  const result = await runAIAnalysis({
    model: "deepseek-chat",
    max_tokens: 2800,
    specialty,
    _patientName: patientName || snapshot?.patient?.nome || patientId || "Paciente",
    _queixa: queixa || snapshot?.conditions?.[0]?.label || "",
    system: `Contexto da especialidade (${moduleId}). ${specialtyPrompt}`,
    messages: [{
      role: "user",
      content: `Com base nos dados clínicos abaixo (somente leitura do prontuário), gere uma análise completa baseada em evidências científicas:\n\nDADOS DO PACIENTE:\n${contextText}`,
    }],
  }, signal);

  if (patientId && result?.text) {
    saveAIAnalysisResult(moduleId, patientId, result.text, result);
  }

  return result;
}
