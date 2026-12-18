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
import { readFisioterapiaRestrictions } from "../../data/transitionBridge";

describe("Interoperabilidade do Prontuário Central Multiespecialidade", () => {
  beforeEach(() => {
    localStorage.clear();
    clearEHRCache();
  });

  it("consolida múltiplas avaliações e especialidades sem perda de histórico", () => {
    const pid = "pac-multi-01";
    localStorage.setItem("sasyra_patients", JSON.stringify([
      { id: pid, nome: "Maria Silva", sexo: "Feminino", dataNasc: "1972-04-10", peso: "68", altura: "162" },
    ]));

    // 2 avaliações ortopédicas históricas (não deve perder a mais antiga)
    localStorage.setItem("sasyra_assessments", JSON.stringify([
      { id: 1001, patientId: pid, date: "2026-01-10", queixa: "Lombalgia crônica", evaMov: 7, evaRep: 4, localDor: ["Lombar"], comorbid: ["Hipertensão"] },
      { id: 1002, patientId: pid, date: "2026-03-15", queixa: "Ombralgia direita", evaMov: 5, evaRep: 2, localDor: ["Ombro D"], comorbid: ["Diabetes tipo 2"] },
    ]));
    localStorage.setItem("sasyra_logs", JSON.stringify([
      { id: 2001, patientId: pid, data: "2026-03-20", eva: 4, evolucao: "Melhora da amplitude de ombro" },
    ]));

    // Registro simultâneo em Cardio-Respiratória
    localStorage.setItem(`cardio_data_${pid}`, JSON.stringify({
      date: "2026-04-01",
      queixa: "Dispneia aos médios esforços",
      evaMov: 3,
      selectedRedFlags: ["Dessaturação SpO2 < 90%"],
    }));
    writeModuleEHR("cardioRespiratoria", pid, {
      pain: { evaMov: 3, evaRep: 1, localDor: ["Tórax"] },
      logs: [{ id: 3001, date: "2026-04-02", eva: 3, evolucao: "Treino aeróbio intervalado" }],
      redFlags: ["Dessaturação SpO2 < 90%"],
    });

    // Registro simultâneo em Nutrição
    localStorage.setItem(`nutri_data_${pid}`, JSON.stringify({
      date: "2026-04-05",
      queixa: "Controle glicêmico e perda ponderal",
      comorbid: ["Resistência insulínica"],
    }));

    const unified = getUnifiedPatientRecord(pid);
    expect(unified.patient.nome).toBe("Maria Silva");
    expect(unified.metrics.totalModules).toBe(3);
    expect(unified.metrics.totalSessions).toBe(2);
    expect(unified.metrics.totalRedFlags).toBe(1);

    const ortho = unified.specialties.find(s => s.moduleId === "ortopedica");
    expect(ortho.assessments).toHaveLength(2);
    expect(unified.conditions.some(c => c.label === "Lombalgia crônica")).toBe(true);
    expect(unified.conditions.some(c => c.label === "Ombralgia direita")).toBe(true);
    expect(unified.conditions.some(c => c.label === "Dispneia aos médios esforços")).toBe(true);
    expect(unified.conditions.some(c => c.label === "Resistência insulínica")).toBe(true);

    // Timeline preserva eventos das 3 especialidades ordenados
    expect(unified.timeline.length).toBeGreaterThanOrEqual(5);

    // Snapshot read-only para IA
    const snapshot = extractClinicalSnapshot(unified, "educacaoFisica");
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(snapshot.specialties).toHaveLength(3);
    const promptText = formatSnapshotForPrompt(snapshot);
    expect(promptText).toContain("Maria Silva");
    expect(promptText).toContain("Lombalgia crônica");
    expect(promptText).toContain("Ombralgia direita");
    expect(promptText).toContain("Dessaturação SpO2 < 90%");
  });

  it("Transition Bridge lê restrições de todas as avaliações e especialidades do paciente", () => {
    const pid = "pac-bridge-02";
    localStorage.setItem("sasyra_assessments", JSON.stringify([
      { id: 1, patientId: pid, date: "2026-01-10", queixa: "Lombalgia" },
      { id: 2, patientId: pid, date: "2026-03-10", queixa: "Condromalácia patelar" },
    ]));
    localStorage.setItem(`esportiva_data_${pid}`, JSON.stringify({
      date: "2026-04-01",
      queixa: "Impacto ombro durante arremesso",
    }));

    const restrictions = readFisioterapiaRestrictions(pid);
    const keys = restrictions.map(r => r.key);
    expect(keys).toContain("lombalgia");
    expect(keys).toContain("condromalacia");
    expect(keys).toContain("impacto-ombro");
  });
});
