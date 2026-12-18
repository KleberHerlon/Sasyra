import { describe, it, expect } from "vitest";
import {
  calcPaO2FiO2,
  calcAaGradient,
  calcAnionGap,
  interpretAcidBase,
  calcPredictedBodyWeight,
  calcVtPerKg,
  calcDrivingPressure,
  calcComplacency,
  calcTobinIndex,
} from "../gasometriaScales";

describe("Gasometria e Ventilação Mecânica — cálculos clínicos", () => {
  it("calcula P/F: pH 7,28, PaO2 72, FiO2 40% => P/F 180", () => {
    const r = calcPaO2FiO2(72, 40);
    expect(r.ratio).toBe(180);
  });

  it("interpreta acidose respiratória com compensação parcial (pH 7,28 / PaCO2 58 / HCO3 27)", () => {
    const r = interpretAcidBase({ pH: 7.28, paCO2: 58, hco3: 27 });
    expect(r.primary).toBe("Acidose respiratória");
    expect(r.compensation).toContain("parcial");
  });

  it("driving pressure platô 28 / PEEP 10 => 18 com alerta", () => {
    const r = calcDrivingPressure(28, 10);
    expect(r.driving).toBe(18);
    expect(r.alert).toContain("acima de 15");
  });

  it("anion gap e complacência calculados corretamente", () => {
    const gap = calcAnionGap(140, 100, 24);
    expect(gap.gap).toBe(16);
    const compl = calcComplacency(500, 28, 10);
    expect(compl).toBeCloseTo(27.8, 1);
  });

  it("peso predito (PBW) e volume corrente mL/kg", () => {
    const pbw = calcPredictedBodyWeight(170, "Masculino");
    expect(pbw).toBeCloseTo(66, 0);
    const vt = calcVtPerKg(500, pbw);
    expect(vt.mlPerKg).toBeCloseTo(7.6, 1);
  });

  it("índice de Tobin (RSBI)", () => {
    const r = calcTobinIndex(20, 500);
    expect(r.rsbi).toBe(40);
  });
});
