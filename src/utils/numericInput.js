/**
 * Helpers para normalização de entradas numéricas com vírgula ou ponto decimal.
 */

export function normalizeDecimalString(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim().replace(/,/g, ".");
}

export function parseDecimalNumber(value) {
  const normalized = normalizeDecimalString(value);
  if (!normalized) return NaN;
  return parseFloat(normalized);
}

export function normalizePatientAnthropometrics(patient = {}) {
  if (!patient || typeof patient !== "object") return patient;
  const next = { ...patient };
  if ("peso" in next) next.peso = normalizeDecimalString(next.peso);
  if ("altura" in next) next.altura = normalizeDecimalString(next.altura);
  return next;
}
