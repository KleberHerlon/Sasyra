const G = "#4ADE80";
const GD = "#22C55E";
const A = "#FBBF24";
const R = "#F87171";

export function calcMinnesota(scores) {
  const total = Object.values(scores || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  const level = total <= 5 ? "Impacto mínimo" : total <= 30 ? "Impacto leve" : total <= 60 ? "Impacto moderado" : total <= 90 ? "Impacto grave" : "Impacto muito grave";
  const color = total <= 5 ? G : total <= 30 ? GD : total <= 60 ? A : total <= 90 ? R : "#DC2626";
  return { total, level, color, max: 105 };
}

export function calcAgeFromBirthDate(dataNasc, fallback = 60) {
  if (!dataNasc) return fallback;
  const birth = new Date(dataNasc);
  if (Number.isNaN(birth.getTime())) return fallback;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age > 0 && age < 120 ? age : fallback;
}

/**
 * Equação de Enright & Sherrill (1998) para distância predita no TC6M.
 */
export function calcTC6MPredito(alturaCm, pesoKg, idade, sexo = "Masculino", distanciaReal = null) {
  const altura = Number(alturaCm);
  const peso = Number(pesoKg);
  const age = Number(idade);
  if (!altura || !peso || !age || altura <= 0 || peso <= 0) return null;

  const isFemale = sexo === "Feminino" || sexo === "female" || sexo === "F";
  const rawPredito = isFemale
    ? (2.11 * altura) - (2.29 * peso) - (5.78 * age) + 667
    : (7.57 * altura) - (5.02 * age) - (1.76 * peso) - 309;

  const predito = Math.max(100, Math.round(rawPredito));
  const dist = distanciaReal != null && distanciaReal !== "" ? Number(distanciaReal) : null;
  const pctPredito = dist != null && !Number.isNaN(dist) ? Math.round((dist / predito) * 100) : null;
  const color = pctPredito == null ? G : pctPredito >= 80 ? G : pctPredito >= 60 ? A : R;
  const interpretation = pctPredito == null
    ? "Aguardando distância"
    : pctPredito >= 80
      ? "Capacidade funcional preservada"
      : pctPredito >= 60
        ? "Redução leve a moderada"
        : "Redução importante da capacidade funcional";

  return { predito, pctPredito, color, interpretation };
}

export function calcSpirometry(cvfL, vef1L) {
  const cvf = Number(cvfL);
  const vef1 = Number(vef1L);
  if (!cvf || !vef1 || cvf <= 0 || vef1 <= 0) return null;
  const ratio = Math.round((vef1 / cvf) * 100);
  const pattern = ratio < 70
    ? "Padrão obstrutivo provável (VEF1/CVF < 70% — GOLD)"
    : "Relação VEF1/CVF preservada (≥ 70%)";
  const color = ratio < 70 ? A : G;
  return { cvf, vef1, ratio, pattern, color };
}

export function calcLCADL(scores) {
  const total = Object.values(scores).reduce((a, b) => a + (Number(b) || 0), 0);
  const pct = Math.round((total / 75) * 100);
  const level = pct < 20 ? "Leve" : pct < 50 ? "Moderada" : pct < 80 ? "Grave" : "Muito grave";
  const color = pct < 20 ? G : pct < 50 ? GD : pct < 80 ? A : R;
  return { total, level, color, max: 75, pct };
}

export function calcDASI(scores) {
  const weights = {
    dasi_1: 2.75, dasi_2: 1.75, dasi_3: 2.75, dasi_4: 5.50,
    dasi_5: 8.00, dasi_6: 2.70, dasi_7: 3.50, dasi_8: 8.00,
    dasi_9: 4.50, dasi_10: 5.25, dasi_11: 6.00, dasi_12: 7.50,
  };
  const max = 58.2;
  let total = 0;
  for (const [key, val] of Object.entries(scores)) {
    total += (Number(val) && weights[key]) ? weights[key] : 0;
  }
  total = Math.round(total * 100) / 100;
  const pct = Math.round((total / max) * 100);
  const level = pct >= 80 ? "Excelente" : pct >= 60 ? "Moderado" : pct >= 40 ? "Reduzido" : "Muito reduzido";
  const color = pct >= 80 ? G : pct >= 60 ? GD : pct >= 40 ? A : R;
  return { total, level, color, max, pct };
}
