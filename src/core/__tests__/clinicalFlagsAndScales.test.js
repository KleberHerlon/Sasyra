import { describe, it, expect } from "vitest";
import {
  evaluateRedFlags,
  evaluateYellowFlags,
} from "../clinical/flagsEngine";
import {
  calcTC6MPredito,
  calcSpirometry,
  calcAgeFromBirthDate,
  calcMinnesota,
} from "../../data/cardioScales";
import {
  calcGlasgow,
  calcTIS,
  calcMAS,
  calcBBS,
  calcMIF,
} from "../../data/neuroScales";
import {
  escapeHtml,
  safeText,
  safeList,
  formatEva,
  buildModuleReportHTML,
  buildIntegratedMultispecialtyReportHTML,
  buildReferralSummary,
} from "../reports/reportSanitizer";

describe("Validação Clínica de Red/Yellow Flags, Escalas e Relatórios", () => {
  it("dispara Red Flags com encaminhamento médico urgente nos 3 módulos ativos (Orto, Neuro, Cardio)", () => {
    const ortoRed = evaluateRedFlags(
      ["Síndrome da cauda equina (bexiga/reto)"],
      "ortopedica"
    );
    expect(ortoRed.hasRedFlags).toBe(true);
    expect(ortoRed.urgentReferral).toBe(true);
    expect(ortoRed.bannerMessage).toContain("encaminhamento médico urgente");

    const neuroRed = evaluateRedFlags(
      ["Alteração súbita do nível de consciência (Glasgow < 13)", "Déficit neurológico agudo ou progressivo"],
      "neurologica"
    );
    expect(neuroRed.urgentReferral).toBe(true);
    expect(neuroRed.count).toBe(2);

    const cardioRed = evaluateRedFlags(
      ["Dor torácica típica / angina em repouso", "Dessaturação grave (SpO2 < 88% em repouso ou esforço)"],
      "cardioRespiratoria"
    );
    expect(cardioRed.urgentReferral).toBe(true);
    expect(cardioRed.count).toBe(2);
  });

  it("identifica Yellow Flags prognósticas nos 3 módulos e sinaliza risco psicossocial alto com >= 3 fatores", () => {
    const yf = evaluateYellowFlags([
      "Catastrofização",
      "Cinesiofobia",
      "Depressão/ansiedade",
    ]);
    expect(yf.highPsychosocialRisk).toBe(true);
    expect(yf.count).toBe(3);
    expect(yf.recommendation).toContain("alto risco de cronificação");
  });

  it("valida fórmulas e pontos de corte da Fisioterapia Cardiorrespiratória (TC6M Enright & Sherrill + Espirometria)", () => {
    // calcTC6MPredito(alturaCm, pesoKg, idade, sexo, distanciaReal)
    const tc6mMale = calcTC6MPredito(175, 80, 60, "Masculino", 390);
    expect(tc6mMale.predito).toBeGreaterThan(500);
    expect(tc6mMale.pctPredito).toBeLessThan(80);
    expect(tc6mMale.interpretation).toContain("Redução");

    const tc6mFemaleOk = calcTC6MPredito(162, 65, 55, "Feminino", 520);
    expect(tc6mFemaleOk.pctPredito).toBeGreaterThanOrEqual(80);
    expect(tc6mFemaleOk.interpretation).toContain("preservada");

    // calcSpirometry(cvfL, vef1L)
    const spiroObs = calcSpirometry(3.1, 1.6);
    expect(spiroObs.ratio).toBe(52);
    expect(spiroObs.pattern).toContain("obstrutivo");

    expect(calcAgeFromBirthDate("1970-01-01")).toBeGreaterThanOrEqual(55);

    const minnesota = calcMinnesota(
      Array.from({ length: 21 }, (_, i) => [i + 1, 2]).reduce((a, [k, v]) => ({ ...a, [k]: v }), {})
    );
    expect(minnesota.total).toBe(42);
    expect(minnesota.level).toBe("Impacto moderado");
  });

  it("valida fórmulas e máximos da Fisioterapia Neurofuncional (Glasgow, TIS, MAS, BBS, MIF)", () => {
    expect(calcGlasgow({ ocular: 4, verbal: 5, motora: 6 }).total).toBe(15);
    expect(calcTIS({ estatico_1: 2, estatico_2: 2, estatico_3: 2 }).total).toBe(6);
    expect(calcMAS({ mb_e: 2, mb_d: 1 }).total).toBe(3);

    const bbsMax = calcBBS(Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`b${i}`, 4])));
    expect(bbsMax.total).toBe(56);
    expect(bbsMax.max).toBe(56);
    expect(bbsMax.level).toBe("Baixo risco de queda");

    const mifMax = calcMIF(Object.fromEntries(Array.from({ length: 18 }, (_, i) => [`m${i}`, 7])));
    expect(mifMax.total).toBe(126);
    expect(mifMax.max).toBe(126);
    expect(mifMax.level).toBe("Independência completa");
  });

  it("sanitiza todos os 4 relatórios clínicos sem campos undefined/null e escapa HTML", () => {
    expect(escapeHtml(`<script>alert("x")</script>`)).toContain("&lt;script&gt;");
    expect(safeText(undefined)).toBe("—");
    expect(safeList([])).toBe("—");
    expect(formatEva(0)).toBe("0/10");
    expect(formatEva(null)).toBe("—");

    const moduleHtml = buildModuleReportHTML({
      moduleLabel: "Fisioterapia Ortopédica",
      patientName: "Maria Silva",
      pain: { evaMov: null, evaRep: 3, localDor: ["Ombro D"] },
      logs: [{ data: "2026-06-01", eva: 4, evolucao: "Ganho de ADM", procedimentos: ["Cinesioterapia"] }],
      redFlags: [],
      aiRes: "",
    });
    expect(moduleHtml).not.toContain("undefined");
    expect(moduleHtml).not.toContain("null");
    expect(moduleHtml).toContain("Maria Silva");
    expect(moduleHtml).toContain("3/10");

    const unifiedRecord = {
      patient: { nome: "Carlos Souza", sexo: "M", dataNasc: "1968-02-14", profissao: "Motorista" },
      specialties: [
        { moduleId: "ortopedica", title: "Fisioterapia Ortopédica", evaMov: 6, assessment: { queixa: "Lombociatalgia" }, logs: [{ id: 1 }], redFlags: [] },
        { moduleId: "neurologica", title: "Fisioterapia Neurofuncional", evaMov: 4, assessment: { queixa: "Déficit marcha" }, logs: [{ id: 2 }], redFlags: [] },
      ],
      conditions: [{ label: "Lombociatalgia L5-S1", sourceTitle: "Ortopedia" }],
      activeRedFlags: [{ flag: "Déficit neurológico progressivo", sourceTitle: "Neurofuncional" }],
      metrics: { totalModules: 2, totalSessions: 2, avgEvaMov: 5 },
      timeline: [
        { date: "2026-06-01", moduleTitle: "Ortopedia", summary: "EVA 6/10, Lasègue +", eva: 6 },
      ],
    };

    const integratedHtml = buildIntegratedMultispecialtyReportHTML(unifiedRecord, { nome: "Dra. Ana", crefito: "278187-F" });
    expect(integratedHtml).not.toContain("undefined");
    expect(integratedHtml).not.toContain("null");
    expect(integratedHtml).toContain("RELATÓRIO INTEGRADO MULTIESPECIALIDADE");
    expect(integratedHtml).toContain("Carlos Souza");

    const referral = buildReferralSummary(unifiedRecord, "Neurocirurgia / Equipe Médica");
    expect(referral).not.toContain("undefined");
    expect(referral).toContain("RESUMO CLÍNICO PARA ENCAMINHAMENTO");
    expect(referral).toContain("Red Flags ativas");
  });
});
