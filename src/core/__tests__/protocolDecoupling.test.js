import { describe, it, expect } from "vitest";
import {
  createModuleProtocol,
  getBaseProtocol,
  getModuleProtocol,
  listModuleProtocols,
} from "../protocols/protocolRegistry";
import { calcIMC, calcRCQ, calcBioimpedancia } from "../protocols/anthropometry";

describe("Desacoplamento e Imutabilidade da Herança de Protocolos", () => {
  it("congela protocolos base impedindo mutação direta", () => {
    const baseAnamnesis = getBaseProtocol("core-anamnesis");
    expect(baseAnamnesis).not.toBeNull();
    expect(Object.isFrozen(baseAnamnesis)).toBe(true);
    expect(() => {
      baseAnamnesis.fields.push("campo_invasivo");
    }).toThrow();
  });

  it("permite herança e override em um módulo sem afetar a base nem módulos irmãos", () => {
    const modA = createModuleProtocol({
      moduleId: "teste_modulo_a",
      inherits: ["core-anamnesis", "core-pain-eva"],
      scales: ["ESCALA-A"],
      overrides: {
        protocols: {
          "core-pain-eva": { thresholds: { mildMax: 2, moderateMax: 5 } },
        },
      },
    });

    const modB = createModuleProtocol({
      moduleId: "teste_modulo_b",
      inherits: ["core-anamnesis", "core-pain-eva"],
      scales: ["ESCALA-B"],
    });

    expect(modA.protocols["core-pain-eva"].thresholds.mildMax).toBe(2);
    expect(modB.protocols["core-pain-eva"].thresholds.mildMax).toBe(3);
    expect(getBaseProtocol("core-pain-eva").thresholds.mildMax).toBe(3);
    expect(modB.scales).toEqual(["ESCALA-B"]);
    expect(Object.isFrozen(modA)).toBe(true);
  });

  it("rejeita herança de protocolo inexistente", () => {
    expect(() =>
      createModuleProtocol({ moduleId: "invalido", inherits: ["protocolo-nao-existe"] })
    ).toThrow();
  });

  it("mantém os 14 protocolos padrão registrados", () => {
    expect(getModuleProtocol("ortopedica")).not.toBeNull();
    expect(getModuleProtocol("neurologica")?.sessionExtensions).toContain("masSession");
    expect(listModuleProtocols().length).toBeGreaterThanOrEqual(14);
  });

  it("executa protocolo base de antropometria (IMC, RCQ, BIA) como funções puras", () => {
    expect(calcIMC(70, 175)).toEqual({ imc: 22.9, classificacao: "Peso normal" });
    expect(calcRCQ(80, 100, "Masculino")).toEqual({ rcq: 0.8, risco: "Baixo" });
    const bia = calcBioimpedancia(500, 60, "Masculino", 30, 75, 178);
    expect(bia.protocolo).toBe("Bioimpedância (BIA)");
    expect(bia.percentualGordura).toBeTypeOf("number");
  });
});
