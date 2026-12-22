import { describe, it, expect, beforeEach } from "vitest";
import { buildClinicalFallbackAnalysis } from "../ai/clinicalFallbackEngine.js";
import {
  isOutdatedAIAnalysis,
  readSavedAIAnalysis,
  saveAIAnalysisResult,
  getAIAnalysisStorageKey,
} from "../ai/aiService.js";

function mockLocalStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

describe("Item 2 — Segurança e formato da análise por IA", () => {
  beforeEach(() => {
    mockLocalStorage();
  });

  it("invalida análise antiga em formato legado (sem nova estrutura)", () => {
    const oldFormat = [
      "1. HIPÓTESE DIAGNÓSTICA FUNCIONAL & CIF",
      "2. ALERTAS DE SEGURANÇA",
      "3. METAS SMART & PLANO DE TRATAMENTO",
    ].join("\n");
    expect(isOutdatedAIAnalysis(oldFormat)).toBe(true);

    const newFormat = [
      "# Resumo do caso",
      "# Achados principais",
      "# Conduta e plano de tratamento",
    ].join("\n");
    expect(isOutdatedAIAnalysis(newFormat)).toBe(false);
    expect(isOutdatedAIAnalysis("")).toBe(false);
  });

  it("não lê do localStorage uma análise salva com formato antigo", () => {
    const key = getAIAnalysisStorageKey("ortopedica", "p-1");
    localStorage.setItem(key, JSON.stringify({ schemaVersion: 2, text: "1. HIPÓTESE DIAGNÓSTICA FUNCIONAL" }));
    expect(readSavedAIAnalysis("ortopedica", "p-1")).toBe("");
  });

  it("lê uma análise nova salva corretamente", () => {
    saveAIAnalysisResult("ortopedica", "p-2", "# Resumo do caso\n# Conduta e plano de tratamento");
    expect(readSavedAIAnalysis("ortopedica", "p-2")).toContain("Resumo do caso");
  });

  it("lombalgia gera estrutura nova e NUNCA sugere teste de tornozelo/pé", () => {
    const res = buildClinicalFallbackAnalysis({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientName: "Paciente QA",
      queixa: "Lombalgia crônica com irradiação para MMII",
      summaryText: "Queixa: Lombalgia crônica\nEVA mov: 7/10\nLocal: Lombar",
    });

    expect(res.text).toContain("Resumo do caso");
    expect(res.text).toContain("Sugestão de Conduta e Plano de Tratamento");
    // Não pode sugerir testes de tornozelo/pé para lombalgia
    expect(res.text).not.toContain("Talar Tilt");
    expect(res.text).not.toContain("Anterior Drawer");
    expect(res.text).not.toContain("Windlass");
    // Deve conter teste lombar (Lasègue)
    expect(res.text).toContain("Lasègue");
  });

  it("não expõe URL crua no texto da análise", () => {
    const res = buildClinicalFallbackAnalysis({
      moduleId: "ortopedica",
      specialty: "ortopedica",
      patientName: "Paciente QA",
      queixa: "Lombalgia crônica",
      summaryText: "Queixa: Lombalgia crônica",
    });
    expect(res.text).not.toMatch(/https?:\/\//);
  });
});
