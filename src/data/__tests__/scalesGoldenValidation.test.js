import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "fs";
import { resolve } from "path";
import SCALES from "../../scales.js";
import ScaleModal from "../../ScaleModal.jsx";
import { resolveScale } from "../../components/ScalePickerDropdown.jsx";
import { formatScaleScore, extractSpecialTestsRows } from "../../core/reports/reportSanitizer.js";
import { buildReportWhatsAppText, buildEvolutionWhatsAppText } from "../../utils/whatsappShare.js";
import { calcMinnesota, calcTC6MPredito, calcDASI } from "../cardioScales.js";
import { calcGlasgow, calcMAS, calcBBS as calcNeuroBBS, calcMIF } from "../neuroScales.js";
import { KB } from "../orthoKnowledgeBase.js";
import { NEURO_TESTES } from "../clinicalVideos.js";

function parseOptScore(opt) {
  if (typeof opt !== "string") return opt?.s ?? null;
  const m = opt.match(/^\s*(\d+(?:[.,]\d+)?)(?:\s*$|\s*[:—–]|\s+-)/);
  return m ? parseFloat(m[1].replace(",", ".")) : null;
}

function buildAnswers(scale, pick = "min") {
  const ans = {};
  for (const q of scale.questions || []) {
    const opts = q.o || [];
    const vals = opts.map((o, i) => {
      const p = parseOptScore(o);
      return p != null ? p : i;
    });
    ans[q.id] = pick === "max" ? Math.max(...vals) : Math.min(...vals);
  }
  return ans;
}

describe("Validação Dourada — Escalas Prioritárias (NPRS, ASES, Berg, Barthel, MAS, Glasgow, NYHA, Borg, mMRC, TC6M, MLHFQ, BODE)", () => {
  it("NPRS: 0-10 pts, cortes e exibição 8/10 (nunca null%)", () => {
    const s = SCALES["Numeric Pain Rating Scale (NPRS)"];
    expect(s.interpret(0).pct.level).toBe("Dor leve");
    expect(s.interpret(3).pct.level).toBe("Dor leve");
    expect(s.interpret(4).pct.level).toBe("Dor moderada");
    expect(s.interpret(6).pct.level).toBe("Dor moderada");
    expect(s.interpret(7).pct.level).toBe("Dor intensa");
    expect(s.interpret(9).pct.level).toBe("Dor insuportável");
    expect(s.interpret(10).pct.level).toBe("Dor insuportável");

    expect(formatScaleScore({ scale: "nprs", shortName: "NPRS", raw: 8, max: 10, pct: null })).toBe("8/10");
    // Legado sem max
    expect(formatScaleScore({ scale: "nprs", shortName: "NPRS", raw: 8, pct: null })).toBe("8/10");

    const wa = buildReportWhatsAppText({
      patientName: "Paciente Teste",
      scales: [{ scale: "nprs", shortName: "NPRS", raw: 8, pct: null, interpretation: "Dor intensa" }],
    });
    expect(wa).toContain("8/10");
    expect(wa).not.toMatch(/null|undefined|NaN|null%/i);

    const waEvol = buildEvolutionWhatsAppText({
      patientName: "Paciente Teste",
      log: { data: "2026-12-21", eva: 8, sessionScales: [{ scale: "nprs", shortName: "NPRS", raw: 8, pct: null, interpretation: "Dor intensa" }] },
    });
    expect(waEvol).toContain("8/10");
    expect(waEvol).not.toMatch(/null|undefined|NaN|null%/i);
  });

  it("ASES: 0 dor + 0 dificuldade = 100% Excelente; pior caso = 0% Muito ruim; item faltante normalizado", () => {
    const s = SCALES["ASES (American Shoulder and Elbow Surgeons)"];
    const best = s.calculate(buildAnswers(s, "min"));
    expect(best.pct).toBe(100);
    expect(best.formulaVersion).toBe(2);
    expect(s.interpret(best.pct).level).toBe("Excelente");

    const worst = s.calculate(buildAnswers(s, "max"));
    expect(worst.pct).toBe(0);
    expect(s.interpret(worst.pct).level).toBe("Muito ruim");

    // Caso intermediário: dor 4/10 (30 pts) + metade da função (2/4 em cada = 25 pts) => 55%
    const midAns = { ases_dor: 4 };
    s.questions.slice(1).forEach((q) => { midAns[q.id] = 2; });
    const mid = s.calculate(midAns);
    expect(mid.pct).toBe(55);
    expect(s.interpret(mid.pct).level).toBe("Ruim");

    // Item faltante permitido: dor 0 (50) + apenas 2 itens funcionais com 0 (50) => 100%
    const partial = s.calculate({ ases_dor: 0, ases_func_coat: 0, ases_func_sleep: 0 });
    expect(partial.pct).toBe(100);
    expect(formatScaleScore({ scale: "ases", shortName: "ASES", raw: 55, max: 100, pct: 55 })).toBe("55%");
  });

  it("Berg (BBS): 0-56 pts, exibe pontos (não %) mesmo em legado sem max", () => {
    const s = SCALES["Berg Balance Scale (BBS)"];
    expect(s.interpret(0).level).toBe("Alto risco de queda");
    expect(s.interpret(37).level).toBe("Alto risco de queda");
    expect(s.interpret(38).level).toBe("Médio risco de queda");
    expect(s.interpret(79).level).toBe("Médio risco de queda");
    expect(s.interpret(80).level).toBe("Baixo risco de queda");
    expect(formatScaleScore({ scale: "bbs", shortName: "BBS", raw: 42 })).toBe("42/56");
    expect(calcNeuroBBS({ b1: 4, b2: 4 }).total).toBe(8);
  });

  it("Barthel: soma escores reais (0/5/10/15), min 0 e max 100", () => {
    const s = SCALES["Barthel Index"];
    expect(s.calculate(buildAnswers(s, "min")).raw).toBe(0);
    expect(s.calculate(buildAnswers(s, "max")).raw).toBe(100);
    expect(s.interpret(89).level).toBe("Dependência leve");
    expect(s.interpret(90).level).toBe("Independência");
    expect(s.interpret(59).level).toBe("Dependência moderada");
    expect(s.interpret(60).level).toBe("Dependência leve");
    expect(s.interpret(39).level).toBe("Dependência grave");
    expect(s.interpret(40).level).toBe("Dependência moderada");
  });

  it("MAS, Glasgow, NYHA, Borg CR10, mMRC, 6MWT, MLHFQ e BODE", () => {
    // MAS
    expect(calcMAS({ m1: 0, m2: 0 }).level).toBe("Sem espasticidade");
    expect(calcMAS({ m1: 3, m2: 4 }).total).toBe(7);
    expect(formatScaleScore({ scale: "mas", shortName: "MAS", raw: 8 })).toBe("8/24");

    // Glasgow (GCS): 3-15
    const gcs = SCALES["Glasgow Coma Scale (GCS)"];
    expect(gcs.calculate({ gcs_ocular: 1, gcs_verbal: 1, gcs_motora: 1 }).raw).toBe(3);
    expect(gcs.calculate({ gcs_ocular: 4, gcs_verbal: 5, gcs_motora: 6 }).raw).toBe(15);
    expect(calcGlasgow({ o: 4, v: 5, m: 6 }).total).toBe(15);
    expect(calcGlasgow({ o: 10, v: 10, m: 10 }).total).toBe(15);
    expect(formatScaleScore({ scale: "gcs", shortName: "GCS", raw: 15 })).toBe("15/15");

    // NYHA, Borg, mMRC, BODE, 6MWT
    expect(formatScaleScore({ scale: "nyha", shortName: "NYHA", raw: 2, pct: null })).toBe("2/4");
    expect(formatScaleScore({ scale: "borg", shortName: "Borg CR10", raw: 4, pct: null })).toBe("4/10");
    expect(formatScaleScore({ scale: "mmrc", shortName: "mMRC", raw: 2, pct: null })).toBe("2/4");
    expect(formatScaleScore({ scale: "bode", shortName: "BODE", raw: 4, pct: null })).toBe("4/10");
    expect(formatScaleScore({ scale: "mwt6", shortName: "6MWT", raw: 450, max: 800, pct: null })).toBe("450 m");

    // TC6M Enright & Sherrill
    const pred = calcTC6MPredito(170, 70, 60, "Masculino", 500);
    expect(pred.predito).toBe(554);
    expect(pred.pctPredito).toBe(90);

    // MLHFQ (Minnesota)
    expect(calcMinnesota({ q1: 0 }).total).toBe(0);
    expect(calcMinnesota({ q1: 5 }).level).toBe("Impacto mínimo");
    expect(calcMinnesota({ q1: 6 }).level).toBe("Impacto leve");
    expect(calcMinnesota({ q1: 31 }).level).toBe("Impacto moderado");
    expect(calcMinnesota({ q1: 61 }).level).toBe("Impacto grave");
    expect(calcMinnesota({ q1: 91 }).level).toBe("Impacto muito grave");
  });
});

describe("Validação Dourada — Escalas Invertidas, Pesos e Faixas Corrigidas", () => {
  const invertedNames = [
    "KOOS (Knee injury and Osteoarthritis Outcome Score)",
    "IKDC Subjective Knee Form",
    "ACL-RSI (Return to Sport after Injury)",
    "WORC (Western Ontario Rotator Cuff Index)",
    "ASES (American Shoulder and Elbow Surgeons)",
    "VISA-A (Victorian Institute of Sport Assessment – Achilles)",
    "VISA-P (Victorian Institute of Sport Assessment – Patellar)",
    "AKPS (Anterior Knee Pain Scale)",
    "VISA-G (Victorian Institute of Sport Assessment – Gluteal)",
    "iHOT-12 (International Hip Outcome Tool)",
    "HOS (Hip Outcome Score)",
    "HOOS (Hip disability and Osteoarthritis Outcome Score)",
    "SRS-22 (Scoliosis Research Society)",
    "HAGOS (Copenhagen Hip and Groin Outcome Score)",
    "CAIT (Cumberland Ankle Instability Tool)",
  ];

  it.each(invertedNames)("%s: assintomático = 100% e pior quadro = 0%", (name) => {
    const s = SCALES[name];
    // Em ACL-RSI as opções já vão de 10 (melhor) a 0 (pior); em IKDC/VISA-G o último item é 0-10 highIsGood.
    const minAns = buildAnswers(s, "min");
    const maxAns = buildAnswers(s, "max");
    if (name.includes("ACL-RSI")) {
      expect(s.calculate(maxAns).pct).toBe(100);
      expect(s.calculate(minAns).pct).toBe(0);
    } else if (name.includes("IKDC")) {
      const best = { ...minAns, ikdc_func: 10 };
      const worst = { ...maxAns, ikdc_func: 0 };
      expect(s.calculate(best).pct).toBe(100);
      expect(s.calculate(worst).pct).toBe(0);
    } else if (name.includes("VISA-G")) {
      const best = { ...minAns, visag_geral: 10 };
      const worst = { ...maxAns, visag_geral: 0 };
      expect(s.calculate(best).pct).toBe(100);
      expect(s.calculate(worst).pct).toBe(0);
    } else {
      expect(s.calculate(minAns).pct).toBe(100);
      expect(s.calculate(maxAns).pct).toBe(0);
    }
  });

  it("SCIM, MNA, DASI, Tinetti e Oxford Knee/Hip respeitam máximo exato (nunca >100%)", () => {
    const scim = SCALES["SCIM (Spinal Cord Independence Measure)"];
    expect(scim.calculate(buildAnswers(scim, "max")).raw).toBe(82);
    expect(scim.calculate(buildAnswers(scim, "max")).pct).toBe(100);

    const mna = SCALES["MNA (Mini Nutritional Assessment)"];
    expect(mna.calculate(buildAnswers(mna, "max")).raw).toBe(30);
    expect(mna.calculate(buildAnswers(mna, "max")).pct).toBe(100);

    const dasi = SCALES["Duke Activity Status Index (DASI)"];
    const dasiAll = Object.fromEntries(dasi.questions.map((q) => [q.id, 1]));
    expect(dasi.calculate(dasiAll).raw).toBe(58.2);
    expect(dasi.calculate(dasiAll).pct).toBe(100);
    expect(calcDASI(dasiAll).max).toBe(58.2);

    const tinetti = SCALES["Tinetti Performance Oriented Mobility Assessment"];
    const tinMax = tinetti.calculate(buildAnswers(tinetti, "max"));
    expect(tinMax.raw).toBe(29);
    expect(tinMax.max).toBe(29);
    expect(tinMax.pct).toBe(100);

    // Oxford Knee/Hip: opção "15-30 min" não pode ser parseada como 15 pontos
    expect(parseOptScore("15-30 min")).toBeNull();
    expect(parseOptScore("5-15 min")).toBeNull();
    expect(parseOptScore("1-2x/mês")).toBeNull();
    expect(parseOptScore("10 — Independente")).toBe(10);

    // FES-I: 16 itens pontuados 1..4 (total 16..64) e cortes 16-19 / 20-27 / >=28
    const fesi = SCALES["FES-I (Falls Efficacy Scale)"];
    const fesiMin = fesi.calculate(buildAnswers(fesi, "min"));
    expect(fesiMin.raw).toBe(16);
    expect(fesiMin.max).toBe(64);
    expect(fesi.interpret(fesiMin.pct).level).toBe("Baixa preocupação");

    const fesiModAns = Object.fromEntries(fesi.questions.map((q, i) => [q.id, i < 8 ? 1 : 0])); // 8*2 + 8*1 = 24 pts
    const fesiMod = fesi.calculate(fesiModAns);
    expect(fesiMod.raw).toBe(24);
    expect(fesi.interpret(fesiMod.pct).level).toBe("Preocupação moderada");

    const fesiMax = fesi.calculate(buildAnswers(fesi, "max"));
    expect(fesiMax.raw).toBe(64);
    expect(fesiMax.pct).toBe(100);
    expect(fesi.interpret(fesiMax.pct).level).toBe("Alta preocupação");

    // Fugl-Meyer e Lysholm: goodDirection = highIsGood
    expect(SCALES["Fugl-Meyer Assessment"].goodDirection).toBe("highIsGood");
    expect(SCALES["Lysholm Knee Score"].goodDirection).toBe("highIsGood");
  });
});

describe("Validação Global — 116 Escalas (IDs únicos) e 81 Testes/Manobras", () => {
  it("todas as escalas em SCALES possuem ID único e nunca formatam null/undefined/NaN", () => {
    const ids = new Set();
    for (const [name, s] of Object.entries(SCALES)) {
      expect(ids.has(s.id), `ID duplicado: ${s.id} (${name})`).toBe(false);
      ids.add(s.id);
      const formatted = formatScaleScore({ scale: s.id, shortName: s.shortName, raw: 5, pct: null });
      expect(formatted).not.toMatch(/null|undefined|NaN/i);
    }
  });

  it("81 testes/manobras (69 KB Orto + 12 NEURO_TESTES) possuem estrutura válida e formatação limpa", () => {
    const kbTests = [];
    for (const [cond, entry] of Object.entries(KB)) {
      if (Array.isArray(entry.tests)) {
        entry.tests.forEach((t) => kbTests.push({ cond, name: t.name }));
      }
    }
    const neuroTests = Object.entries(NEURO_TESTES);
    expect(kbTests.length).toBe(69);
    expect(neuroTests.length).toBe(12);
    expect(kbTests.length + neuroTests.length).toBe(81);

    const rows = extractSpecialTestsRows({
      "impacto-ombro|Neer": "Positivo",
      "avc|romberg": "Negativo",
    });
    expect(rows).toHaveLength(2);
    expect(rows[0].result).toBe("Positivo");
    expect(rows[1].name).toContain("Romberg");
  });

  it("ScaleModal: troca entre escalas simples não herda valor anterior nem exibe fora da faixa", () => {
    const nprs = SCALES["Numeric Pain Rating Scale (NPRS)"];
    const gmfcs = SCALES["GMFCS (Gross Motor Function Classification System)"];
    const modalSrc = readFileSync(resolve(process.cwd(), "src/ScaleModal.jsx"), "utf8");
    expect(modalSrc).toContain("if (scaleKey !== prevKey)");
    expect(modalSrc).toContain('setSimpleVal("")');

    const htmlNprs = renderToStaticMarkup(createElement(ScaleModal, { scale: nprs, open: true, initial: { raw: 8 }, onClose: () => {}, onSave: () => {} }));
    expect(htmlNprs).toContain('value="8"');

    // Ao abrir GMFCS [1,5] sem initial, inicia vazio e nunca exibe 8/5
    const htmlGmfcsEmpty = renderToStaticMarkup(createElement(ScaleModal, { scale: gmfcs, open: true, onClose: () => {}, onSave: () => {} }));
    expect(htmlGmfcsEmpty).toContain('value=""');
    expect(htmlGmfcsEmpty).not.toContain("8/5");

    // Mesmo com initial legado fora da faixa, faz clamp para [1,5]
    const htmlGmfcsClamped = renderToStaticMarkup(createElement(ScaleModal, { scale: gmfcs, open: true, initial: { raw: 8 }, onClose: () => {}, onSave: () => {} }));
    expect(htmlGmfcsClamped).toContain("5/5");
    expect(htmlGmfcsClamped).not.toContain("8/5");
  });

  it("ScaleModal + SCALES: GCS sem % indevido e sem pré-preencher antes de responder; 6MWT e TUG com unidades m/s no MCID; MLHFQ acessível", () => {
    const gcs = SCALES["Glasgow Coma Scale (GCS)"];
    expect(gcs.calculate({}).raw).toBeNull();
    expect(gcs.calculate({}).pct).toBeNull();

    const gcsEmptyHtml = renderToStaticMarkup(createElement(ScaleModal, { scale: gcs, open: true, onClose: () => {}, onSave: () => {} }));
    expect(gcsEmptyHtml).toContain("GCS: —/15 pts");
    expect(gcsEmptyHtml).not.toContain("15/15");
    expect(gcsEmptyHtml).not.toContain("3/15");
    expect(gcsEmptyHtml).not.toContain("(100%)");

    const gcsFullHtml = renderToStaticMarkup(createElement(ScaleModal, {
      scale: gcs,
      open: true,
      initial: { gcs_ocular: 4, gcs_verbal: 5, gcs_motora: 6 },
      onClose: () => {},
      onSave: () => {},
    }));
    expect(gcsFullHtml).toContain("GCS: 15/15 pts");
    expect(gcsFullHtml).not.toContain("(100%)");
    expect(gcsFullHtml).toContain("MCID: ±2 pts");

    // 6MWT com unidade m e MCID ±30 m
    const mwt6 = SCALES["6 Minute Walk Test (6MWT)"];
    expect(mwt6.unit).toBe("m");
    expect(mwt6.mcid).toBe(30);
    const mwt6Html = renderToStaticMarkup(createElement(ScaleModal, { scale: mwt6, open: true, initial: { raw: 450 }, onClose: () => {}, onSave: () => {} }));
    expect(mwt6Html).toContain("450 m");
    expect(mwt6Html).toContain("MCID: ±30 m");

    // TUG com unidade s
    const tug = SCALES["Timed Up and Go (TUG)"];
    const tugHtml = renderToStaticMarkup(createElement(ScaleModal, { scale: tug, open: true, initial: { raw: 12 }, onClose: () => {}, onSave: () => {} }));
    expect(tugHtml).toContain("12 s");
    expect(tugHtml).toContain("MCID: ±3 s");

    // MLHFQ acessível no seletor e calculável
    const mlhfq = resolveScale("MLHFQ");
    expect(mlhfq).toBeTruthy();
    expect(mlhfq.id).toBe("mlhfq");
    expect(mlhfq.questions).toHaveLength(21);
    const ans30 = Object.fromEntries(mlhfq.questions.slice(0, 6).map((q) => [q.id, 5]));
    const res30 = mlhfq.calculate(ans30);
    expect(res30.raw).toBe(30);
    expect(res30.max).toBe(105);
    expect(mlhfq.interpret(res30.pct, res30.raw).level).toBe("Impacto leve");
    expect(Object.keys(SCALES).length).toBe(116);
    const indexHtml = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    const coreI18n = readFileSync(resolve(process.cwd(), "src/i18n/core.js"), "utf8");
    const loginSrc = readFileSync(resolve(process.cwd(), "src/screens/Login.jsx"), "utf8");
    for (const src of [indexHtml, coreI18n, loginSrc]) {
      expect(src).toContain("116");
      expect(src).not.toMatch(/\+45|\b96\s*(escalas|scales|Escalas|Auto-Calculated)|\b115\b/);
    }
  });
});
