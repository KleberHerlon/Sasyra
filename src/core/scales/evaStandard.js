/**
 * Padronização única de intensidade de dor pela EVA/NPRS (0–10) em todo o SASYRA.
 * Alinhada à NPRS (`src/scales.js`) e ao qualificador CIF `b280` (`evaMov >= 7 => .3 grave/intensa`).
 */

export const EVA_PAIN_BANDS = Object.freeze([
  { min: 0, max: 0, labelPt: "Sem dor", labelEn: "No pain", color: "#16A34A", qualifier: 0 },
  { min: 1, max: 3, labelPt: "Dor leve", labelEn: "Mild pain", color: "#16A34A", qualifier: 1 },
  { min: 4, max: 6, labelPt: "Dor moderada", labelEn: "Moderate pain", color: "#D97706", qualifier: 2 },
  { min: 7, max: 8, labelPt: "Dor intensa", labelEn: "Severe pain", color: "#DC2626", qualifier: 3 },
  { min: 9, max: 10, labelPt: "Dor insuportável", labelEn: "Unbearable pain", color: "#BE185D", qualifier: 4 },
]);

export function classifyEvaPain(value, language = "pt-BR") {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const clamped = Math.max(0, Math.min(10, num));
  const en = String(language || "").toLowerCase().startsWith("en");
  const band = EVA_PAIN_BANDS.find((b) => clamped >= b.min && clamped <= b.max) || EVA_PAIN_BANDS[3];
  return {
    value: clamped,
    level: en ? band.labelEn : band.labelPt,
    color: band.color,
    qualifier: band.qualifier,
    bandRange: `${band.min}–${band.max}`,
  };
}
