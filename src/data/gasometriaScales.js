// ─────────────────────────────────────────────────────────────────────────────
// Gasometria Arterial / Venosa + Ventilação Mecânica — cálculos clínicos
// Fórmulas clássicas (Winter, anion gap, P/F, gradiente A-a, driving pressure).
// Funções puras e testáveis, sem efeitos colaterais.
// ─────────────────────────────────────────────────────────────────────────────

const NORM = { pH: 7.4, PaCO2: 40, HCO3: 24, PaO2: 90 };

function num(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/**
 * Relação PaO2/FiO2 (P/F). FiO2 deve ser passada em percentual (ex.: 40).
 * Classificação: >300 normal, 200–300 leve, 100–200 moderada, <100 grave.
 */
export function calcPaO2FiO2(paO2, fio2Pct) {
  const po2 = num(paO2);
  const fio2 = num(fio2Pct);
  if (po2 === null || fio2 === null || fio2 <= 0) return null;
  const ratio = Math.round(po2 / (fio2 / 100));
  const classification =
    ratio > 300 ? "TrocA gasosa normal" :
    ratio > 200 ? "Disfunção leve (SARA leve)" :
    ratio > 100 ? "Disfunção moderada (SARA moderada)" :
    "Disfunção grave (SARA grave)";
  return { ratio, classification };
}

/**
 * Gradiente alvéolo-arterial de O2 (A-a).
 * PAO2 = (FiO2% × (Patm − 47)) − (PaCO2 / 0.8). Padrão: Patm = 760 mmHg (nível do mar).
 */
export function calcAaGradient(paO2, paCO2, fio2Pct, patm = 760) {
  const po2 = num(paO2);
  const pco2 = num(paCO2);
  const fio2 = num(fio2Pct);
  if (po2 === null || pco2 === null || fio2 === null) return null;
  const paO2Ideal = (fio2 / 100) * (patm - 47) - pco2 / 0.8;
  const gradient = Math.round(paO2Ideal - po2);
  return { gradient, paO2Ideal: Math.round(paO2Ideal) };
}

/**
 * Anion gap = Na − (Cl + HCO3). Normal 8–12 mEq/L.
 */
export function calcAnionGap(sodio, cloro, hco3) {
  const na = num(sodio);
  const cl = num(cloro);
  const hco3v = num(hco3);
  if (na === null || cl === null || hco3v === null) return null;
  const gap = Math.round((na - (cl + hco3v)) * 10) / 10;
  return { gap, interpretation: gap > 12 ? "Elevado (acidose com ânions não mensuráveis)" : "Normal" };
}

/**
 * Interpretação ácido-base com compensação esperada (fórmulas clássicas).
 * Retorna distúrbio primário + status de compensação.
 */
export function interpretAcidBase({ pH, paCO2, hco3 } = {}) {
  const ph = num(pH);
  const pco2 = num(paCO2);
  const bic = num(hco3);
  if (ph === null || pco2 === null || bic === null) return null;

  let primary;
  if (ph < 7.35 && pco2 > 45) primary = "Acidose respiratória";
  else if (ph < 7.35 && bic < 22) primary = "Acidose metabólica";
  else if (ph > 7.45 && pco2 < 35) primary = "Alcalose respiratória";
  else if (ph > 7.45 && bic > 26) primary = "Alcalose metabólica";
  else primary = "Equilíbrio ácido-base preservado";

  let compensation = "";
  if (primary === "Acidose respiratória") {
    // HCO3 esperado: aguda +1 / 10 mmHg, crônica +3,5 / 10 mmHg acima de 40
    const delta = pco2 - 40;
    const acuteExpected = 24 + delta * 0.1;
    const chronicExpected = 24 + delta * 0.35;
    if (bic >= chronicExpected - 1.5) compensation = "compensação metabólica completa (crônica)";
    else if (bic > acuteExpected + 1) compensation = "compensação metabólica parcial";
    else compensation = "sem compensação (aguda)";
  } else if (primary === "Alcalose respiratória") {
    const delta = 40 - pco2;
    const acuteExpected = 24 - delta * 0.2;
    const chronicExpected = 24 - delta * 0.5;
    if (bic <= chronicExpected + 1.5) compensation = "compensação metabólica completa (crônica)";
    else if (bic <= acuteExpected - 1.5) compensation = "compensação metabólica parcial";
    else compensation = "sem compensação (aguda)";
  } else if (primary === "Acidose metabólica") {
    // Winter: PaCO2 esperado = 1,5 × HCO3 + 8 (±2)
    const expectedPco2 = 1.5 * bic + 8;
    if (Math.abs(pco2 - expectedPco2) <= 2) compensation = "compensação respiratória adequada";
    else if (pco2 < expectedPco2 - 2) compensation = "compensação respiratória parcial";
    else compensation = "alcalose respiratória associada";
  } else if (primary === "Alcalose metabólica") {
    const expectedPco2 = 0.7 * bic + 20;
    if (Math.abs(pco2 - expectedPco2) <= 2) compensation = "compensação respiratória adequada";
    else compensation = "compensação respiratória parcial";
  }

  return { primary, compensation, pH: ph, paCO2: pco2, hco3: bic };
}

/**
 * Peso predito (PBW) para ventilação protetora — ARDSNet.
 * Homem: 50 + 0,91 × (altura cm − 152,4). Mulher: 45,5 + 0,91 × (altura cm − 152,4).
 */
export function calcPredictedBodyWeight(alturaCm, sexo = "Masculino") {
  const h = num(alturaCm);
  if (h === null) return null;
  const base = /femin|mulher|f\b/i.test(String(sexo || "")) ? 45.5 : 50;
  const pbw = Math.round((base + 0.91 * (h - 152.4)) * 10) / 10;
  return pbw;
}

/**
 * Volume corrente em mL/kg de peso predito.
 */
export function calcVtPerKg(volumeCorrenteMl, pbwKg) {
  const vt = num(volumeCorrenteMl);
  const pbw = num(pbwKg);
  if (vt === null || pbw === null || pbw <= 0) return null;
  const mlPerKg = Math.round((vt / pbw) * 10) / 10;
  const alert = mlPerKg > 8 ? "Acima do alvo protetor (>8 mL/kg — risco de VILI)" : null;
  return { mlPerKg, alert };
}

/**
 * Driving pressure = Pplat − PEEP. Alerta quando > 15 cmH2O.
 */
export function calcDrivingPressure(pplat, peep) {
  const plat = num(pplat);
  const p = num(peep);
  if (plat === null || p === null) return null;
  const driving = Math.round((plat - p) * 10) / 10;
  const alert = driving > 15 ? `Driving pressure ${driving} cmH2O — acima de 15 (associado a maior mortalidade)` : null;
  return { driving, alert };
}

/**
 * Complacência estática = VT / (Pplat − PEEP), em mL/cmH2O.
 */
export function calcComplacency(volumeCorrenteMl, pplat, peep) {
  const vt = num(volumeCorrenteMl);
  const plat = num(pplat);
  const p = num(peep);
  if (vt === null || plat === null || p === null || plat - p <= 0) return null;
  return Math.round((vt / (plat - p)) * 10) / 10;
}

/**
 * Índice de respiração rápida e superficial (RSBI / Tobin) = FR / VT(L).
 * < 105 prediz sucesso no desmame.
 */
export function calcTobinIndex(frequencia, volumeCorrenteMl) {
  const fr = num(frequencia);
  const vt = num(volumeCorrenteMl);
  if (fr === null || vt === null || vt <= 0) return null;
  const rsbi = Math.round(fr / (vt / 1000));
  const interpretation = rsbi < 105 ? "Favorável ao desmame (<105)" : "Desfavorável ao desmame (≥105)";
  return { rsbi, interpretation };
}
