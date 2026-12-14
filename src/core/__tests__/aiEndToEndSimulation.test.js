import { describe, it, expect, beforeEach, vi } from "vitest";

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

import { clearEHRCache, writeModuleEHR } from "../ehr/clinicalRecordStore";
import {
  getUnifiedPatientRecord,
  extractClinicalSnapshot,
  formatSnapshotForPrompt,
} from "../ehr/centralRecord";
import { getSystemPromptForSpecialty } from "../ai/promptRegistry";
import { analyzeClinicalSnapshot, readSavedAIAnalysis } from "../ai/aiService";

describe("Simulação E2E de IA Clínica, Isolamento EHR/IA e Curadoria Científica", () => {
  beforeEach(() => {
    localStorage.clear();
    clearEHRCache();
    vi.restoreAllMocks();
    vi.stubGlobal("localStorage", mockLocalStorage);
  });

  it("restringe promptRegistry exclusivamente a bases de alta confiabilidade e proíbe DOIs fictícios", () => {
    for (const spec of ["ortopedica", "neurologica", "cardioRespiratoria"]) {
      const prompt = getSystemPromptForSpecialty(spec);
      expect(prompt).toContain("PubMed/MEDLINE");
      expect(prompt).toContain("Cochrane Library");
      expect(prompt).toContain("PEDro");
      expect(prompt).toContain("SciELO");
      expect(prompt).toContain("JOSPT");
      expect(prompt).toContain("BJSM");
      expect(prompt).toContain("Spine");
      expect(prompt).toMatch(/NUNCA invente.*DOI/i);
      expect(prompt).toContain("Conduta baseada em consenso clínico fisioterapêutico");
    }
  });

  it("executa casos clínicos reais nos 3 módulos ativos e caso integrado Orto+Neuro mantendo EHR isolado", async () => {
    const fetchMock = vi.fn(async (_url, opts) => {
      const body = JSON.parse(opts.body);
      return {
        ok: true,
        json: async () => ({
          content: [{
            type: "text",
            text: `CONDUTA_${body._specialty}: Baseado no prontuário (${body.system.includes("PubMed/MEDLINE") ? "curadoria estrita" : "sem curadoria"}). Conduta baseada em consenso clínico fisioterapêutico.`,
          }],
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    // 1. Ortopedia
    const pOrto = { id: "sim-orto-1", nome: "Ana Orto", dataNasc: "1988-04-12", sexo: "F" };
    // 2. Neurofuncional
    const pNeuro = { id: "sim-neuro-1", nome: "José Neuro", dataNasc: "1960-08-22", sexo: "M" };
    // 3. Cardiorrespiratória
    const pCardio = { id: "sim-cardio-1", nome: "Helena Cardio", dataNasc: "1957-11-05", sexo: "F" };
    // 4. Caso Integrado Multiespecialidade (Ortopedia + Neurofuncional no mesmo paciente)
    const pMulti = { id: "sim-multi-1", nome: "Roberto Multi", dataNasc: "1965-03-10", sexo: "M" };

    localStorage.setItem("sasyra_patients", JSON.stringify([pOrto, pNeuro, pCardio, pMulti]));
    localStorage.setItem("sasyra_assessments", JSON.stringify([
      {
        id: 1,
        patientId: pOrto.id,
        date: "2026-06-01",
        queixa: "Impacto subacromial em MSD há 3 meses, EVA 7/10 e redução de ADM",
        evaMov: 7,
        localDor: ["Ombro D"],
      },
      {
        id: 2,
        patientId: pMulti.id,
        date: "2026-06-02",
        queixa: "Lombociatalgia L5-S1 com irradiação para MIE e queda plantar",
        evaMov: 8,
        localDor: ["Lombar", "Perna E"],
      },
    ]));

    localStorage.setItem(`neuro_data_${pNeuro.id}`, JSON.stringify({
      date: "2026-06-01",
      queixa: "Hemiparesia esquerda pós-AVE isquêmico há 4 meses",
      evaMov: 2,
    }));
    writeModuleEHR("neurologica", pNeuro.id, {
      pain: { evaMov: 2, evaRep: 1 },
      logs: [{ id: 10, date: "2026-06-01", eva: 2, evolucao: "Treino de marcha e equilíbrio (BBS 36/56)" }],
    });

    localStorage.setItem(`cardio_data_${pCardio.id}`, JSON.stringify({
      date: "2026-06-01",
      queixa: "DPOC GOLD III com dispneia aos médios esforços (TC6M 340m, SpO2 91%)",
      evaMov: 3,
    }));
    writeModuleEHR("cardioRespiratoria", pCardio.id, {
      pain: { evaMov: 3, evaRep: 2 },
      logs: [{ id: 20, date: "2026-06-01", eva: 3, evolucao: "Reabilitação cardiopulmonar com treino intervalado" }],
    });

    localStorage.setItem(`neuro_data_${pMulti.id}`, JSON.stringify({
      date: "2026-06-03",
      queixa: "Neuropatia periférica fibular com déficit de dorsiflexão em MIE",
      evaMov: 5,
    }));
    writeModuleEHR("neurologica", pMulti.id, {
      pain: { evaMov: 5, evaRep: 2 },
      logs: [{ id: 30, date: "2026-06-03", eva: 5, evolucao: "FES em tibial anterior + treino de marcha" }],
    });

    const unifiedMulti = getUnifiedPatientRecord(pMulti.id);
    const snapMulti = extractClinicalSnapshot(unifiedMulti, "ortopedica");
    expect(snapMulti.specialties.map(s => s.moduleId)).toEqual(expect.arrayContaining(["ortopedica", "neurologica"]));
    expect(Object.isFrozen(snapMulti)).toBe(true);

    const promptText = formatSnapshotForPrompt(snapMulti);
    expect(promptText).toContain("Lombociatalgia");
    expect(promptText).toContain("Neuropatia");

    // Executa análise via aiService nos 3 módulos + integrado
    for (const [modId, pat] of [
      ["ortopedica", pOrto],
      ["neurologica", pNeuro],
      ["cardioRespiratoria", pCardio],
      ["ortopedica", pMulti],
    ]) {
      const rec = getUnifiedPatientRecord(pat.id);
      const snap = extractClinicalSnapshot(rec, modId);
      const specData = rec.specialties.find(s => s.moduleId === modId);
      const res = await analyzeClinicalSnapshot({
        moduleId: modId,
        specialty: "fisioterapia",
        patientId: pat.id,
        patientName: pat.nome,
        queixa: specData?.assessment?.queixa || "",
        snapshot: snap,
        summaryText: formatSnapshotForPrompt(snap),
      });
      expect(res.text).toContain("curadoria estrita");
      expect(readSavedAIAnalysis(modId, pat.id)).toContain("curadoria estrita");
    }

    // Garante que o prontuário central nunca armazenou respostas da IA
    const finalMulti = getUnifiedPatientRecord(pMulti.id);
    expect(finalMulti.aiRes).toBeUndefined();
    expect(JSON.stringify(finalMulti)).not.toContain("CONDUTA_");
  });
});
