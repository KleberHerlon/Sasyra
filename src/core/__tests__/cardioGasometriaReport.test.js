import { describe, it, expect } from "vitest";
import { buildModuleReportHTML } from "../reports/reportSanitizer.js";

describe("Item 1 — Gasometria e Ventilação Mecânica no relatório Cardio", () => {
  it("imprime gasometria completa e ventilação mecânica juntas no relatório", () => {
    const html = buildModuleReportHTML({
      moduleLabel: "Fisioterapia Cardiorrespiratória",
      patientName: "Paciente QA",
      professional: { nome: "Dra. Ana Fisio", crefito: "CREFITO-3/998877-F" },
      clinicalData: {
        queixa: "DPOC descompensado",
        gasometria: [
          ["Tipo de amostra", "Arterial"],
          ["FiO₂ da coleta", "40%"],
          ["pH", "7.32"],
          ["PaO₂", "68 mmHg"],
          ["PaCO₂", "58 mmHg"],
          ["HCO₃⁻", "29 mEq/L"],
          ["BE", "3 mEq/L"],
          ["SaO₂", "90%"],
          ["Lactato", "1.4 mmol/L"],
          ["Relação PaO₂/FiO₂ (P/F)", "170 — SARA grave"],
          ["Gradiente alvéolo-arterial", "12 mmHg"],
          ["Distúrbio ácido-base", "Acidose respiratória — compensada"],
        ],
        ventilacao: [
          ["Modo ventilatório", "VCV"],
          ["PEEP", "8 cmH₂O"],
          ["Volume corrente (VT)", "420 mL"],
          ["Driving pressure", "12 cmH₂O"],
          ["Complacência estática", "35 mL/cmH₂O"],
        ],
      },
    });

    // Gasometria
    expect(html).toContain("Gasometria");
    expect(html).toContain("Tipo de amostra");
    expect(html).toContain("Relação PaO₂/FiO₂ (P/F)");
    expect(html).toContain("Gradiente alvéolo-arterial");
    expect(html).toContain("Distúrbio ácido-base");
    expect(html).toContain("Acidose respiratória");

    // Ventilação mecânica (não pode sumir)
    expect(html).toContain("Ventilação Mecânica");
    expect(html).toContain("Driving pressure");
    expect(html).toContain("Complacência estática");
  });

  it("não quebra quando só há gasometria (sem ventilação)", () => {
    const html = buildModuleReportHTML({
      moduleLabel: "Cardiorrespiratória",
      clinicalData: {
        gasometria: [["pH", "7.40"], ["PaO₂/FiO₂", "400"]],
      },
    });
    expect(html).toContain("Gasometria");
    expect(html).not.toContain("Ventilação Mecânica");
  });
});
