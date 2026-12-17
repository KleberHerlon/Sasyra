import { describe, it, expect } from "vitest";
import {
  detectLocalDor,
  detectLaterality,
  detectKB,
  detectMultipleKB,
  detectClinicalAcronyms,
  recommendClinicalTestsAndVideos,
  resolveKBWithTests,
  extractClinicalEntities,
} from "../../utils/clinicalDetection";
import { KB } from "../../data/orthoKnowledgeBase";

describe("Varredura Semântica Clínica — Segmentos, Lateralidade, Siglas e Vídeos", () => {
  it("reconhece abreviações e lateralidades de segmentos corporais (MMSS, MMII, MSD, MSE, MID, MIE, bilateral, cinturas, coluna e ATM)", () => {
    expect(detectLocalDor("Dor em MSD e MSE há 3 semanas")).toEqual(
      expect.arrayContaining(["Ombro D", "Braço D", "Antebraço D", "Mão D", "Ombro E", "Braço E", "Antebraço E", "Mão E"])
    );
    expect(detectLocalDor("Fraqueza em MID e MIE após treino")).toEqual(
      expect.arrayContaining(["Quadril D", "Joelho D", "Tornozelo D", "Pé D", "Quadril E", "Joelho E", "Tornozelo E", "Pé E"])
    );
    expect(detectLocalDor("Limitação em MMSS com dor na cintura escapular")).toEqual(
      expect.arrayContaining(["Trapézio", "Ombro D", "Ombro E", "Braço D", "Mão E"])
    );
    expect(detectLocalDor("Instabilidade na cintura pélvica e MMII bilateral")).toEqual(
      expect.arrayContaining(["Sacroilíaca", "Glúteos", "Quadril D", "Quadril E", "Joelho D", "Joelho E"])
    );
    expect(detectLaterality("dor bilateral em mmii")).toBe("Bilateral");
    expect(detectLaterality("dor isolada no joelho direito")).toBe("Direito");
    expect(detectLaterality("dor em membro superior esquerdo")).toBe("Esquerdo");

    expect(detectLocalDor("Estalido em ATM e coluna torácica e cervical")).toEqual(
      expect.arrayContaining(["Cabeça", "Torácica", "Cervical"])
    );
  });

  it("mapeia condições clínicas e siglas da rotina fisioterapêutica para a base de testes", () => {
    expect(detectKB("Paciente com impacto subacromial em MSD")).toBe("impacto-ombro");
    expect(detectKB("Hérnia discal com lombociatalgia irradiada para MID")).toBe("hernia-disco-lombar");
    expect(detectKB("Cervicobraquialgia com parestesia em MSE")).toBe("radiculopatia-cervical");
    expect(detectKB("PO de reconstrução de LCA no joelho esquerdo")).toBe("lca");
    expect(detectKB("Lesão de LCP pós-trauma")).toBe("lca");
    expect(detectKB("Fasciite plantar bilateral matinal")).toBe("fascite-plantar");
    expect(detectKB("Epicondilite lateral ECR")).toBe("epicondilite-lateral");
    expect(detectKB("Entorse de tornozelo lateral recente")).toBe("entorse-tornozelo");

    const multi = detectMultipleKB("Lombociatalgia associada a impacto subacromial em ombro direito e cervicobraquialgia");
    expect(multi).toEqual(expect.arrayContaining(["hernia-disco-lombar", "impacto-ombro", "radiculopatia-cervical"]));
  });

  it("detecta siglas clínicas (ADM, FM, EVA, AVDs, DPOC, AVE/AVC, LCA, LCP, ECR, PO)", () => {
    const text = "PO de LCA em MID com déficit de ADM, redução de FM, EVA 8/10 e limitação nas AVDs. Antecedente de DPOC, AVE prévio, sem lesão de LCP ou ECR.";
    const acronyms = detectClinicalAcronyms(text);
    const codes = acronyms.map(a => a.acronym);
    expect(codes).toEqual(
      expect.arrayContaining(["PO", "LCA", "ADM", "FM", "EVA", "AVDs", "DPOC", "AVE/AVC", "LCP", "ECR"])
    );

    const entities = extractClinicalEntities("Cervicobraquialgia e redução de ADM em MSE");
    expect(entities.regions).toContain("Cervical");
    expect(entities.regions).toContain("Ombro E");
    expect(entities.acronyms.map(a => a.acronym)).toContain("ADM");
    expect(entities.laterality).toBe("Esquerdo");
  });

  it("indica testes clínicos contextualizados e seus vídeos demonstrativos alinhados à queixa e lateralidade", () => {
    const recOmbro = recommendClinicalTestsAndVideos(
      "Paciente com impacto subacromial no MSD, EVA 7/10 e redução de ADM",
      KB
    );
    expect(recOmbro.length).toBeGreaterThan(0);
    expect(recOmbro.every(t => t.laterality === "Direito")).toBe(true);
    expect(recOmbro.some(t => t.conditionKey === "impacto-ombro")).toBe(true);
    expect(recOmbro.some(t => t.testName.includes("Neer") || t.testName.includes("Hawkins"))).toBe(true);
    expect(recOmbro.every(t => typeof t.hasValidVideo === "boolean")).toBe(true);

    const recJoelho = recommendClinicalTestsAndVideos("PO de LCA em MIE com instabilidade", KB);
    expect(recJoelho.length).toBeGreaterThan(0);
    expect(recJoelho.every(t => t.laterality === "Esquerdo")).toBe(true);
    expect(recJoelho.some(t => t.conditionKey === "lca")).toBe(true);
    expect(recJoelho.some(t => t.testName.toLowerCase().includes("lachman"))).toBe(true);

    // Garante indicação de testes com vídeo válido ativo (ex: dorsiflexão / ligamento / ombro válido)
    const recLombar = recommendClinicalTestsAndVideos("Lombociatalgia por hérnia discal em MIE", KB);
    expect(recLombar.some(t => t.hasValidVideo && t.videoUrl?.includes("youtube.com"))).toBe(true);

    // Garante que resolveKBWithTests enriquece KB["impacto-ombro"] para Assessment.jsx e detectLocalDor limpa contralateral unilateral
    const resolvedOmbro = resolveKBWithTests("impacto-ombro", KB);
    expect(resolvedOmbro?.tests?.length).toBeGreaterThan(0);

    const regionsMSD = detectLocalDor("Impacto subacromial em MSD com EVA 7/10, redução de ADM e FM");
    expect(regionsMSD).toContain("Ombro D");
    expect(regionsMSD).not.toContain("Ombro E");
  });

  it("respeita lateralidade em regiões resolvidas genericamente (face posterior da coxa direita não marca Perna E)", () => {
    const regions = detectLocalDor("Dor na face posterior da coxa direita");
    expect(regions).toContain("Perna D");
    expect(regions).not.toContain("Perna E");
    expect(regions).not.toContain("Quadril E");
    expect(regions).not.toContain("Joelho E");
  });
});
