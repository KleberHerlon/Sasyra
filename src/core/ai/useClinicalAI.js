import { useState, useRef, useEffect, useCallback } from "react";
import {
  analyzeClinicalSnapshot,
  readSavedAIAnalysis,
  saveAIAnalysisResult,
} from "./aiService";
import { getUnifiedPatientRecord, extractClinicalSnapshot, formatSnapshotForPrompt } from "../ehr/centralRecord";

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
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    setAiResState(readSavedAIAnalysis(moduleId, patientId, legacyStorageKey));
    setError(null);
  }, [moduleId, patientId, legacyStorageKey]);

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

  const runAI = useCallback(async (summaryOrForce = "") => {
    abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const forceOverage = summaryOrForce === true;
    let summaryText = typeof summaryOrForce === "string" ? summaryOrForce : "";
    let snapshot = null;

    if (!summaryText.trim() && patientId) {
      const unified = getUnifiedPatientRecord(patientId);
      snapshot = extractClinicalSnapshot(unified, moduleId);
      summaryText = formatSnapshotForPrompt(snapshot);
    }

    setLoading(true);
    setError(null);
    setAiResState("Carregando...");

    try {
      const result = await analyzeClinicalSnapshot({
        moduleId,
        specialty: specialty || moduleId,
        patientId,
        patientName,
        summaryText,
        snapshot,
        quotaHandler,
        forceOverage,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setAiResState(result.text || "");
      }
      return result;
    } catch (err) {
      if (err.name === "AbortError") return null;
      const msg = "Erro ao consultar IA.\n\n" + (err.message || "Verifique sua conexão e configuração de API.");
      if (!controller.signal.aborted) {
        setError(err.message || "Erro ao consultar IA.");
        setAiResState(msg);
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
    error,
    runAI,
    abort,
  };
}
