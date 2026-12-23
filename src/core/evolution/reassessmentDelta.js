/**
 * Motor reutilizável de Reavaliação Estruturada e Delta (vs Basal e Sessão Anterior).
 * Preserva integralmente os valores originais da avaliação inicial e sessões anteriores.
 * Base padrão para Ortopedia, Cardiorrespiratória, Neurofuncional e módulos futuros.
 */

function toNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function computeMetricDelta(currentVal, baselineVal, previousVal, { lowerIsBetter = false, unit = "" } = {}) {
  const cur = toNum(currentVal);
  const base = toNum(baselineVal);
  const prev = toNum(previousVal);
  const fmt = (n) => (n === null ? null : `${n > 0 ? "+" : ""}${Math.round(n * 100) / 100}${unit ? ` ${unit}` : ""}`);
  const deltaBaseNum = cur !== null && base !== null ? cur - base : null;
  const deltaPrevNum = cur !== null && prev !== null ? cur - prev : null;

  let status = "estavel";
  if (deltaBaseNum !== null && deltaBaseNum !== 0) {
    const improved = lowerIsBetter ? deltaBaseNum < 0 : deltaBaseNum > 0;
    status = improved ? "melhora" : "piora";
  }

  return {
    current: cur,
    baseline: base,
    previous: prev,
    deltaVsBaseline: fmt(deltaBaseNum),
    deltaVsPrevious: fmt(deltaPrevNum),
    status,
  };
}

function findScaleRaw(scales = [], idOrAlias) {
  const target = String(idOrAlias || "").toLowerCase();
  const hit = (Array.isArray(scales) ? scales : []).find((s) => {
    const id = String(s?.scale || s?.shortName || s?.name || "").toLowerCase();
    return id === target || id.includes(target);
  });
  return hit ? (hit.raw ?? hit.score ?? hit.pct ?? null) : null;
}

export function buildModuleReassessmentSummary(moduleId = "ortopedica", currentLog = {}, baselineAssessment = null, previousLog = null) {
  const mod = String(moduleId || "ortopedica").toLowerCase();
  const curR = currentLog?.reassessment || {};
  const prevR = previousLog?.reassessment || {};
  const base = baselineAssessment || {};
  const rows = [];

  const pushRow = (label, cur, baseVal, prevVal, opts = {}) => {
    const hasAny = cur !== null && cur !== undefined && String(cur).trim() !== "";
    if (!hasAny) return;
    const d = computeMetricDelta(cur, baseVal, prevVal, opts);
    rows.push({
      label,
      value: opts.unit && d.current !== null ? `${d.current} ${opts.unit}` : String(cur),
      baseline: baseVal !== null && baseVal !== undefined && baseVal !== "" ? String(baseVal) : null,
      previous: prevVal !== null && prevVal !== undefined && prevVal !== "" ? String(prevVal) : null,
      deltaVsBaseline: d.deltaVsBaseline,
      deltaVsPrevious: d.deltaVsPrevious,
      status: d.status,
    });
  };

  if (mod.includes("cardio")) {
    pushRow("Dispneia", curR.dispneia, base.dispneia, prevR.dispneia, { lowerIsBetter: true });
    pushRow("Borg", curR.borg ?? currentLog.borg, base.borg, prevR.borg ?? previousLog?.borg, { lowerIsBetter: true });
    pushRow("mMRC", curR.mmrc, findScaleRaw(base.scales, "mmrc"), prevR.mmrc, { lowerIsBetter: true });
    pushRow("NYHA", curR.nyha, findScaleRaw(base.scales, "nyha"), prevR.nyha, { lowerIsBetter: true });
    pushRow("SpO₂", curR.spo2 ?? currentLog.spo2, base.spo2, prevR.spo2 ?? previousLog?.spo2, { lowerIsBetter: false, unit: "%" });
    pushRow("FC", curR.fc ?? currentLog.heartRate, base.fc, prevR.fc ?? previousLog?.heartRate, { lowerIsBetter: false, unit: "bpm" });
    pushRow("FR", curR.fr, base.fr, prevR.fr, { lowerIsBetter: true, unit: "irpm" });
    pushRow("PA", curR.pa ?? currentLog.pa, base.pa, prevR.pa ?? previousLog?.pa);
    pushRow("TC6M", curR.tc6m, findScaleRaw(base.scales, "mwt6"), prevR.tc6m, { lowerIsBetter: false, unit: "m" });
    pushRow("MLHFQ", curR.mlhfq, findScaleRaw(base.scales, "mlhfq"), prevR.mlhfq, { lowerIsBetter: true, unit: "pts" });
    pushRow("BODE", curR.bode, findScaleRaw(base.scales, "bode"), prevR.bode, { lowerIsBetter: true, unit: "pts" });
    return rows;
  }

  if (mod.includes("neuro")) {
    pushRow("Marco funcional", curR.marcoFuncional, base.marcoFuncional, prevR.marcoFuncional);
    pushRow("Tônus / Ashworth", curR.ashworth ?? currentLog.tonusHoje, base.tono, prevR.ashworth ?? previousLog?.tonusHoje, { lowerIsBetter: true });
    pushRow("Equilíbrio (Berg)", curR.berg, findScaleRaw(base.scales, "bbs") ?? base.berg, prevR.berg, { lowerIsBetter: false, unit: "pts" });
    pushRow("Barthel / AVD", curR.barthel, findScaleRaw(base.scales, "barthel") ?? base.barthel, prevR.barthel, { lowerIsBetter: false, unit: "pts" });
    pushRow("Marcha", curR.marchaStatus, base.tipoMarcha || base.marcha, prevR.marchaStatus);
    pushRow("Distância de marcha", curR.marchaDistancia, base.marchaDistancia, prevR.marchaDistancia, { lowerIsBetter: false, unit: "m" });
    pushRow("Auxílio / Órtese", curR.marchaAuxilio, base.orteses, prevR.marchaAuxilio);
    pushRow("Força / Controle motor", curR.controleMotor, base.controleMotor, prevR.controleMotor);
    pushRow("Cognição / Comunicação", curR.cognicaoComunicacao, base.cognicao, prevR.cognicaoComunicacao);
    pushRow("Quedas no período", curR.quedas, base.quedas, prevR.quedas, { lowerIsBetter: true });
    return rows;
  }

  // Ortopedia e padrão base para módulos futuros
  pushRow("Dor (EVA/NPRS)", currentLog.eva ?? curR.dor, base.evaMov ?? findScaleRaw(base.scales, "nprs"), previousLog?.eva ?? prevR.dor, { lowerIsBetter: true, unit: "/10" });
  pushRow("ASES", curR.ases ?? findScaleRaw(currentLog.sessionScales, "ases"), findScaleRaw(base.scales, "ases"), prevR.ases ?? findScaleRaw(previousLog?.sessionScales, "ases"), { lowerIsBetter: false, unit: "%" });
  pushRow("Função / AVD", curR.funcao ?? currentLog.funcaoAvd, base.funcao, prevR.funcao ?? previousLog?.funcaoAvd);
  pushRow("ADM / Amplitude", curR.admResumo, base.admResumo, prevR.admResumo);
  pushRow("Força muscular", curR.forcaResumo, base.forcaResumo, prevR.forcaResumo);
  pushRow("Testes relevantes", curR.testesResumo, base.testesResumo, prevR.testesResumo);
  return rows;
}
