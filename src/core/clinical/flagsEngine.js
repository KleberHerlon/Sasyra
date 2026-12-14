/**
 * Motor unificado de Red Flags (encaminhamento médico urgente) e
 * Yellow Flags (fatores psicossociais e prognósticos) para os módulos ativos:
 * Ortopedia, Neurofuncional e Cardiorrespiratória.
 */

export const MODULE_RED_FLAGS = Object.freeze({
  ortopedica: [
    "Déficit neurológico progressivo / paresia",
    "Síndrome da cauda equina (bexiga/reto)",
    "Suspeita de fratura ou trauma de alta energia",
    "Neoplasia conhecida / perda de peso inexplicada",
    "Febre + dor noturna intensa (infecção)",
    "Sinais de TVP (edema unilateral, calor, empastamento)",
  ],
  neurologica: [
    "Déficit neurológico agudo ou progressivo",
    "Alteração súbita do nível de consciência (Glasgow < 13)",
    "Cefaleia intensa súbita / sinais meníngeos",
    "Crise convulsiva recente ou não controlada",
    "Instabilidade autonômica / disreflexia autonômica",
    "Suspeita de TVP ou embolia pulmonar",
    "Sinais de infecção (febre, rigidez de nuca)",
  ],
  cardioRespiratoria: [
    "Dor torácica típica / angina em repouso",
    "Dessaturação grave (SpO2 < 88% em repouso ou esforço)",
    "Dispneia em repouso / ortopneia aguda",
    "Síncope / pré-síncope ou tontura ao esforço",
    "Arritmia nova ou FC > 130 bpm em repouso",
    "Hipotensão sintomática (PAS < 90 mmHg)",
    "Hemoptise ou cianose central",
  ],
});

export const MODULE_YELLOW_FLAGS = Object.freeze([
  "Catastrofização",
  "Cinesiofobia",
  "Baixa autoeficácia",
  "Depressão/ansiedade",
  "Insatisfação no trabalho",
  "Baixa expectativa de recuperação",
  "Comportamento de doença",
  "Conflitos familiares",
  "Litígio/afastamento laboral",
  "Isolamento social",
  "Fadiga crônica",
  "Sobrecarga do cuidador",
]);

export function evaluateRedFlags(selectedFlags = [], moduleId = "ortopedica") {
  const list = Array.isArray(selectedFlags) ? selectedFlags.filter(Boolean) : [];
  const count = list.length;
  const urgentReferral = count > 0;
  return {
    moduleId,
    hasRedFlags: urgentReferral,
    count,
    flags: list,
    urgentReferral,
    bannerMessage: urgentReferral
      ? `ALERTA DE RED FLAG (${count}): Recomendar avaliação/encaminhamento médico urgente antes de prosseguir com condutas de carga.`
      : "",
  };
}

export function evaluateYellowFlags(selectedFlags = []) {
  const list = Array.isArray(selectedFlags) ? selectedFlags.filter(Boolean) : [];
  const count = list.length;
  const highPsychosocialRisk = count >= 3;
  return {
    count,
    flags: list,
    highPsychosocialRisk,
    recommendation: highPsychosocialRisk
      ? `${count} yellow flags identificadas — alto risco de cronificação. Considerar abordagem biopsicossocial (PNE, CFT, exposição gradual) e suporte multidisciplinar.`
      : count > 0
        ? `${count} fator(es) psicossocial(is) registrado(s) — monitorar adesão e barreiras funcionais.`
        : "",
  };
}
