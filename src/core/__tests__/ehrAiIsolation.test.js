import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const mockStore = {};
const mockLocalStorage = {
  getItem: (key) => mockStore[key] ?? null,
  setItem: (key, val) => { mockStore[key] = String(val); },
  removeItem: (key) => { delete mockStore[key]; },
  clear: () => { Object.keys(mockStore).forEach(k => delete mockStore[k]); },
  get length() { return Object.keys(mockStore).length; },
  key: (i) => Object.keys(mockStore)[i] ?? null,
};
vi.stubGlobal("localStorage", mockLocalStorage);

import {
  readModuleEHR,
  writeModuleEHR,
  clearEHRCache,
  getEHRStorageKey,
} from "../ehr/clinicalRecordStore";
import {
  saveAIAnalysisResult,
  readSavedAIAnalysis,
  getAIAnalysisStorageKey,
} from "../ai/aiService";
import { getSystemPromptForSpecialty } from "../ai/promptRegistry";

describe("Isolamento absoluto entre Motor do Prontuário (EHR) e Motor de IA", () => {
  beforeEach(() => {
    localStorage.clear();
    clearEHRCache();
  });

  it("não possui imports de IA, aiClient ou Subscription dentro de src/core/ehr/", () => {
    const ehrDir = path.resolve(process.cwd(), "src/core/ehr");
    const files = fs.readdirSync(ehrDir).filter(f => f.endsWith(".js"));
    expect(files.length).toBeGreaterThanOrEqual(3);

    for (const file of files) {
      const content = fs.readFileSync(path.join(ehrDir, file), "utf8");
      expect(content).not.toMatch(/from\s+["'][^"']*(core\/ai|aiClient|useSubscription)/);
      expect(content).not.toMatch(/import\s*\([^)]*(core\/ai|aiClient|useSubscription)/);
    }
  });

  it("não contém chaves hardcoded da DeepSeek ou Gemini em src/lib/aiClient.js", () => {
    const aiClientPath = path.resolve(process.cwd(), "src/lib/aiClient.js");
    const content = fs.readFileSync(aiClientPath, "utf8");
    expect(content).not.toMatch(/sk-[a-zA-Z0-9]{10,}/);
    expect(content).not.toMatch(/AQ\.[a-zA-Z0-9_-]{10,}/);
  });

  it("salva pain, logs e redFlags atomicamente no EHR sem sobrescrita mútua", () => {
    writeModuleEHR("neurofuncional", "p1", { pain: { evaMov: 7, evaRep: 3, localDor: ["Lombar"] } });
    writeModuleEHR("neurofuncional", "p1", { logs: [{ id: 1, date: "2026-12-10", eva: 6, evolucao: "Boa resposta" }] });
    writeModuleEHR("neurofuncional", "p1", { redFlags: ["Déficit motor progressivo"] });

    const record = readModuleEHR("neurologica", "p1");
    expect(record.pain.evaMov).toBe(7);
    expect(record.pain.localDor).toEqual(["Lombar"]);
    expect(record.logs).toHaveLength(1);
    expect(record.redFlags).toEqual(["Déficit motor progressivo"]);
  });

  it("recupera dados legados sem misturar texto de IA dentro do prontuário", () => {
    localStorage.setItem("neuro_enhancer_p2", JSON.stringify("Texto legado de análise IA"));
    const ehr = readModuleEHR("neurofuncional", "p2", "neuro_enhancer_p2");
    expect(ehr.pain.evaMov).toBe(0);
    expect(ehr.logs).toEqual([]);
    expect(ehr.redFlags).toEqual([]);

    const aiText = readSavedAIAnalysis("neurofuncional", "p2", "neuro_enhancer_p2");
    expect(aiText).toBe("Texto legado de análise IA");
  });

  it("grava análises de IA em chave exclusiva sem tocar nas chaves do prontuário", () => {
    writeModuleEHR("cardioRespiratoria", "p3", { pain: { evaMov: 4 }, redFlags: ["Dispneia em repouso"] });
    const ehrKey = getEHRStorageKey("cardioRespiratoria", "p3");
    const ehrBefore = localStorage.getItem(ehrKey);

    saveAIAnalysisResult("cardioRespiratoria", "p3", "Conduta sugerida pela IA", { model: "deepseek-chat" });
    const aiKey = getAIAnalysisStorageKey("cardioRespiratoria", "p3");

    expect(localStorage.getItem(aiKey)).toContain("Conduta sugerida pela IA");
    expect(localStorage.getItem(ehrKey)).toBe(ehrBefore);
  });

  it("fornece prompts distintos por especialidade e modo multiespecialidade", () => {
    const fisio = getSystemPromptForSpecialty("fisioterapia");
    const nutri = getSystemPromptForSpecialty("nutricao");
    const multi = getSystemPromptForSpecialty("multiespecialidade");

    expect(fisio).toMatch(/fisioterapêuticas/i);
    expect(nutri).toMatch(/nutricionista/i);
    expect(multi).toMatch(/multiespecialidade/i);
    expect(fisio).not.toBe(nutri);
    expect(multi).not.toBe(fisio);
  });
});
