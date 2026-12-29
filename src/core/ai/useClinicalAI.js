import { useState, useRef, useEffect, useCallback } from "react";
import {
  analyzeClinicalSnapshot,
  readSavedAIAnalysis,
  saveAIAnalysisResult,
} from "./aiService";
import { fetchLatestSavedAnalysis } from "../../lib/aiClient";
import { getUnifiedPatientRecord, extractClinicalSnapshot, formatSnapshotForPrompt } from "../ehr/centralRecord";

const FRIENDLY_AI_ERROR =
  "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado.";

// Só exibe mensagens que são comprovadamente amigáveis e intencionais (quota/limite).
// Qualquer outra (raw de provedor, rede, JSON, status HTTP) vira a mensagem amigável padrão.
function isFriendlyAiMessage(msg = "") {
  const m = String(msg || "");
  if (!m.trim()) return false;
  return /avalia[çc][õo]es|trial|limite de|limite tempor[áa]rio|http 429|tente novamente|nenhum cr[ée]dito|nenhuma avalia[çc][ãa]o|aguarde/i.test(m);
}

/**
 * Hook isolado para execução e persistência de análises de IA clínica.
 * Lê o prontuário apenas via DTO read-only (`extractClinicalSnapshot`) quando
 * nenhum `summaryText` explícito é passado, e nunca escreve no store do prontuário.
 */
export function useClinicalAI({
  moduleId,
  specialty,
  patientId,
  patientName,
  legacyStorageKey = null,
  quotaHandler = null,
} = {}) {
  const [aiRes, setAiResState] = useState(() => readSavedAIAnalysis(moduleId, patientId, legacyStorageKey));
  const [loading, setLoading] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [progressStage, setProgressStage] = useState(null);
  const [error, setError] = useState(null);
  const [fallback, setFallback] = useState(false);
  const abortRef = useRef(null);

  useEffect(() => {
    // Troca de paciente/módulo: aborta requisição em voo e zera o estado,
    // evitando que a análise do paciente anterior vaze para o novo.
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setAiResState(readSavedAIAnalysis(moduleId, patientId, legacyStorageKey));
    setError(null);
    setLoading(false);
    setRecovering(false);
    setProgressStage(null);
    setFallback(false);
  }, [moduleId, patientId, legacyStorageKey]);

  // Ao abrir, carrega a última análise já gravada no servidor (ai_analyses) para o
  // paciente/módulo — exibe sem gerar e sem consumir crédito.
  useEffect(() => {
    if (!patientId) return;
    let active = true;
    fetchLatestSavedAnalysis({ moduleId, patientId })
      .then((saved) => {
        if (!active || !saved?.text) return;
        setAiResState((prev) => {
          if (prev && prev !== "Carregando...") return prev;
          if (patientId && saved.text) saveAIAnalysisResult(moduleId, patientId, saved.text, saved);
          return saved.text;
        });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [moduleId, patientId]);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, []);

  const setAiRes = useCallback((updater) => {
    setAiResState(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (patientId && typeof next === "string" && next !== "Carregando...") {
        saveAIAnalysisResult(moduleId, patientId, next);
      }
      return next;
    });
  }, [moduleId, patientId]);

  const abort = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const runAI = useCallback(async (summaryOrOpts = "") => {
    abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const optsObj = (summaryOrOpts && typeof summaryOrOpts === "object") ? summaryOrOpts : null;
    const forceOverage = optsObj ? Boolean(optsObj.forceOverage) : (summaryOrOpts === true);
    let summaryText = optsObj ? String(optsObj.summaryText || "") : (typeof summaryOrOpts === "string" ? summaryOrOpts : "");
    const appliedScales = optsObj && Array.isArray(optsObj.appliedScales) ? optsObj.appliedScales : [];
    const redFlags = optsObj && Array.isArray(optsObj.redFlags) ? optsObj.redFlags : [];
    const queixaOverride = optsObj?.queixa || undefined;
    let activeLanguage = optsObj?.language || undefined;
    if (!activeLanguage && typeof localStorage !== "undefined") {
      try { activeLanguage = localStorage.getItem("sasyra_lang") || undefined; } catch {}
    }
    let snapshot = null;

    try {
      if (!summaryText.trim() && patientId) {
        const unified = getUnifiedPatientRecord(patientId);
        snapshot = extractClinicalSnapshot(unified, moduleId);
        summaryText = formatSnapshotForPrompt(snapshot);
      }
    } catch {
      setError(FRIENDLY_AI_ERROR);
      setAiResState("");
      return null;
    }

    setLoading(true);
    setError(null);
    setFallback(false);
    setProgressStage({
      stage: "reading_assessment",
      label: String(activeLanguage || "").toLowerCase().startsWith("en")
        ? "Reading clinical assessment..."
        : "Lendo avaliação clínica...",
      bases: [],
    });
    setAiResState("Carregando...");

    try {
      const result = await analyzeClinicalSnapshot({
        moduleId,
        specialty: specialty || moduleId,
        language: activeLanguage || "pt-BR",
        patientId,
        patientName,
        queixa: queixaOverride,
        summaryText,
        snapshot,
        appliedScales,
        redFlags,
        quotaHandler,
        forceOverage,
        onRecovering: (v) => setRecovering(v),
        onProgress: (info) => {
          if (!controller.signal.aborted && info) {
            setProgressStage(info);
          }
        },
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        const text = result && typeof result.text === "string" ? result.text : "";
        setAiResState(text);
        setFallback(Boolean(result?.fallback));
      }
      return result;
    } catch (err) {
      if (err && err.name === "AbortError") return null;
      const rawMsg = String((err && err.message) || "");
      const safeMsg = isFriendlyAiMessage(rawMsg) ? rawMsg : FRIENDLY_AI_ERROR;
      if (!controller.signal.aborted) {
        setError(safeMsg);
        // Nunca marcar a análise como concluída em caso de erro: mantém status "Pendente".
        setAiResState("");
      }
      return null;
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [abort, moduleId, specialty, patientId, patientName, quotaHandler]);

  return {
    aiRes,
    setAiRes,
    loading,
    recovering,
    progressStage,
    error,
    fallback,
    runAI,
    abort,
  };
}
