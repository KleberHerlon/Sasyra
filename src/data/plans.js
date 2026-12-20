const calcBillingCycles = (m) => ({
  quarterly: Math.round(m * 3 * 0.9 * 100) / 100,
  quarterlyMonth: Math.round(m * 0.9 * 100) / 100,
  yearly: Math.round(m * 12 * 0.8 * 100) / 100,
  yearlyMonth: Math.round((m * 12 * 0.8) / 12 * 100) / 100,
});

const MAX_FREE_MODULES = 2;
const TRIAL_LIMITS = Object.freeze({
  days: 7,
  maxEvaluations: 5,
});

const e1 = calcBillingCycles(69.90);
const c2 = calcBillingCycles(119.90);
const aa = calcBillingCycles(149.90);

// Planos ocultos legados (retrocompatibilidade)
const av = calcBillingCycles(0);
const s = calcBillingCycles(29.90);
const ev = calcBillingCycles(59.90);
const cl = calcBillingCycles(149.90);

const PLANS = {
  trial: {
    key: "trial",
    name: "Trial Gratuito",
    tagline: "7 dias ou 5 avaliações completas com IA",
    monthly: 0,
    ...calcBillingCycles(0),
    badge: "GRÁTIS · 7 DIAS",
    highlight: false,
    hidden: false,
    trialDays: TRIAL_LIMITS.days,
    maxEvaluations: TRIAL_LIMITS.maxEvaluations,
    canExportFullReport: false,
    features: {
      modules:   { label: "Especialidades",     value: "Até 2 módulos ativos", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      ai:        { label: "Avaliações com IA",  value: "5 avaliações completas", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      patients:  { label: "Prontuário Central", value: "Multiespecialidade", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      cif:       { label: "CIF Automatizada",   value: "Com qualificadores", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      scales:    { label: "Escalas & Testes",   value: "Escalas + vídeos clínicos", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      agenda:    { label: "Agenda & Financeiro",value: "Disponível", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      report:    { label: "Exportar Relatório", value: "Tela, copiar texto e .txt no Trial", trial: false, especialidade_1: true, combo_2: true, all_access: true, note: "PDF timbrado, impressão e WhatsApp somente nos planos pagos" },
      future:    { label: "Futuras Atualizações",value: "Somente All Access", trial: false, especialidade_1: false, combo_2: false, all_access: true },
    },
    featuredNote: "7 dias ou 5 avaliações com IA em até 2 módulos, sem cartão. Relatório na tela, copiar texto simples e .txt liberados; PDF timbrado, impressão, WhatsApp e 3º módulo nos planos pagos.",
  },
  especialidade_1: {
    key: "especialidade_1",
    name: "1 Especialidade",
    tagline: "Fisioterapia focada em 1 área clínica",
    monthly: 69.90,
    ...e1,
    badge: "Essencial",
    highlight: false,
    hidden: false,
    canExportFullReport: true,
    features: {
      modules:   { label: "Especialidades",     value: "1 módulo ativo à escolha", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      ai:        { label: "Avaliações com IA",  value: "30 análises IA/mês", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      patients:  { label: "Pacientes",          value: "Ilimitado", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      cif:       { label: "CIF Automatizada",   value: "Com qualificadores", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      scales:    { label: "Escalas & Testes",   value: "Escalas + vídeos clínicos", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      agenda:    { label: "Agenda & Financeiro",value: "Completo", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      report:    { label: "Exportar Relatório", value: "PDF timbrado + Impressão + WhatsApp", trial: false, especialidade_1: true, combo_2: true, all_access: true },
      future:    { label: "Futuras Atualizações",value: "Apenas área contratada", trial: false, especialidade_1: false, combo_2: false, all_access: true },
    },
    featuredNote: "Escolha 1 entre Ortopedia, Neurofuncional ou Cardiorrespiratória com prontuário, 30 análises IA/mês e relatórios completos.",
  },
  combo_2: {
    key: "combo_2",
    name: "Combo 2 Especialidades",
    tagline: "Combine 2 áreas da Fisioterapia integradas",
    monthly: 119.90,
    ...c2,
    badge: "Combo 2",
    highlight: false,
    hidden: false,
    canExportFullReport: true,
    features: {
      modules:   { label: "Especialidades",     value: "2 módulos ativos integrados", trial: true, especialidade_1: true, combo_2: true, all_access: true, note: "3º módulo requer plano All Access" },
      ai:        { label: "Avaliações com IA",  value: "60 análises IA/mês", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      patients:  { label: "Prontuário Central", value: "Interoperável (2 áreas)", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      cif:       { label: "CIF Automatizada",   value: "Com qualificadores", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      scales:    { label: "Escalas & Testes",   value: "Escalas + vídeos clínicos", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      agenda:    { label: "Agenda & Financeiro",value: "Completo", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      report:    { label: "Exportar Relatório", value: "Integrado PDF + Impressão", trial: false, especialidade_1: true, combo_2: true, all_access: true },
      future:    { label: "Futuras Atualizações",value: "Upgrade para 3º+ módulo", trial: false, especialidade_1: false, combo_2: false, all_access: true },
    },
    featuredNote: "Combine 2 especialidades com prontuário central interoperável e 60 análises IA/mês. Ao precisar do 3º módulo, migre para o All Access.",
  },
  all_access: {
    key: "all_access",
    name: "All Access",
    tagline: "3 Módulos Ativos + Futuras atualizações",
    monthly: 149.90,
    ...aa,
    badge: "Mais Completo",
    highlight: true,
    hidden: false,
    canExportFullReport: true,
    features: {
      modules:   { label: "Especialidades",     value: "Todos os 3 módulos ativos", trial: true, especialidade_1: true, combo_2: true, all_access: true, note: "Ortopedia + Neurofuncional + Cardiorrespiratória" },
      ai:        { label: "Avaliações com IA",  value: "120 análises IA/mês", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      patients:  { label: "Prontuário Central", value: "Multiespecialidade completo", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      cif:       { label: "CIF Automatizada",   value: "Com qualificadores", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      scales:    { label: "Escalas & Testes",   value: "Todas as escalas + vídeos", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      agenda:    { label: "Agenda & Financeiro",value: "Completo", trial: true, especialidade_1: true, combo_2: true, all_access: true },
      report:    { label: "Exportar Relatório", value: "Multiespecialidade PDF + Impressão", trial: false, especialidade_1: true, combo_2: true, all_access: true },
      future:    { label: "Futuras Atualizações",value: "Incluso (Pediatria, EF, Nutrição…)", trial: false, especialidade_1: false, combo_2: false, all_access: true },
    },
    featuredNote: "Desbloqueie Ortopedia, Neurofuncional e Cardiorrespiratória agora + todas as futuras especialidades e atualizações sem custo extra.",
  },

  // ── Planos legados preservados para contas antigas (hidden: true) ─────────
  avulso: {
    key: "avulso",
    name: "Avulso (Legado)",
    tagline: "Uso avulso legado",
    monthly: 0,
    ...av,
    badge: null,
    highlight: false,
    hidden: true,
    canExportFullReport: false,
    features: {
      modules: { label: "Especialidades", value: "Até 2 módulos", avulso: true },
      ai:      { label: "Análise por IA", value: "R$ 5,90/análise", avulso: true },
    },
    featuredNote: "Plano legado.",
  },
  start: {
    key: "start",
    name: "Start (Legado)",
    tagline: "Plano legado",
    monthly: 29.90,
    ...s,
    badge: null,
    highlight: false,
    hidden: true,
    canExportFullReport: true,
    features: {
      modules: { label: "Especialidades", value: "Até 2 módulos", start: true },
      patients:{ label: "Pacientes", value: "Ilimitado", start: true },
    },
    featuredNote: "Plano legado.",
  },
  evidencia: {
    key: "evidencia",
    name: "Evidência (Legado)",
    tagline: "Plano legado",
    monthly: 59.90,
    ...ev,
    badge: null,
    highlight: false,
    hidden: true,
    canExportFullReport: true,
    features: {
      modules: { label: "Especialidades", value: "Até 2 módulos", evidencia: true },
      ai:      { label: "Análise por IA", value: "40 análises/mês", evidencia: true },
    },
    featuredNote: "Plano legado.",
  },
  clinicas: {
    key: "clinicas",
    name: "Clínica (Legado)",
    tagline: "Plano multi-profissional legado",
    monthly: 149.90,
    ...cl,
    badge: null,
    highlight: false,
    hidden: true,
    canExportFullReport: true,
    features: {
      modules: { label: "Especialidades", value: "Todos os módulos ativos", clinicas: true },
      ai:      { label: "Análise por IA", value: "150 análises/mês", clinicas: true },
    },
    featuredNote: "Plano legado para clínicas.",
  },
};

const PLAN_ORDER = ["trial", "especialidade_1", "combo_2", "all_access"];

const PLAN_LIMITS = {
  trial:           { maxPatients: Infinity, maxUsers: 1, voiceMinutes: Infinity, maxModules: 2, maxEvaluations: TRIAL_LIMITS.maxEvaluations, trialDays: TRIAL_LIMITS.days, canExportFullReport: false },
  especialidade_1: { maxPatients: Infinity, maxUsers: 1, voiceMinutes: Infinity, maxModules: 1, maxEvaluations: Infinity, trialDays: null, canExportFullReport: true },
  combo_2:         { maxPatients: Infinity, maxUsers: 1, voiceMinutes: Infinity, maxModules: 2, maxEvaluations: Infinity, trialDays: null, canExportFullReport: true },
  all_access:      { maxPatients: Infinity, maxUsers: 1, voiceMinutes: Infinity, maxModules: Infinity, maxEvaluations: Infinity, trialDays: null, canExportFullReport: true },
  // Legados
  avulso:          { maxPatients: 0, maxUsers: 0, voiceMinutes: 0, maxModules: 2, maxEvaluations: Infinity, trialDays: null, canExportFullReport: false },
  start:           { maxPatients: Infinity, maxUsers: 1, voiceMinutes: 60, maxModules: 2, maxEvaluations: Infinity, trialDays: null, canExportFullReport: true },
  evidencia:       { maxPatients: Infinity, maxUsers: 1, voiceMinutes: Infinity, maxModules: 2, maxEvaluations: Infinity, trialDays: null, canExportFullReport: true },
  clinicas:        { maxPatients: Infinity, maxUsers: 5, voiceMinutes: Infinity, maxModules: Infinity, maxEvaluations: Infinity, trialDays: null, canExportFullReport: true },
};

const MODULE_LIMITS = Object.fromEntries(
  Object.entries(PLAN_LIMITS).map(([k, v]) => [k, v.maxModules])
);

const PLAN_LABELS = {
  trial: "Trial Gratuito",
  especialidade_1: "1 Especialidade",
  combo_2: "Combo 2 Especialidades",
  all_access: "All Access",
  avulso: "Avulso",
  start: "Start",
  evidencia: "Evidência",
  clinicas: "Clínica",
};

const AI_LIMITS = {
  trial: 5,
  especialidade_1: 30,
  combo_2: 60,
  all_access: 120,
  avulso: 0,
  start: 0,
  evidencia: 40,
  clinicas: 150,
};

const AI_OVERAGE = {
  trial:           { pricePerAnalysis: 5.90, label: "Fim do trial: assine um plano" },
  especialidade_1: { pricePerAnalysis: 2.90, label: "R$ 2,90/análise" },
  combo_2:         { pricePerAnalysis: 2.50, label: "R$ 2,50/análise" },
  all_access:      { pricePerAnalysis: 2.00, label: "R$ 2,00/análise" },
  avulso:          { pricePerAnalysis: 5.90, label: "R$ 5,90/análise" },
  start:           { pricePerAnalysis: 5.90, label: "R$ 5,90/análise" },
  evidencia:       { pricePerAnalysis: 2.90, label: "R$ 2,90/análise" },
  clinicas:        { pricePerAnalysis: 2.50, label: "R$ 2,50/análise" },
};

export {
  PLANS,
  PLAN_ORDER,
  PLAN_LIMITS,
  PLAN_LABELS,
  AI_LIMITS,
  AI_OVERAGE,
  MODULE_LIMITS,
  MAX_FREE_MODULES,
  TRIAL_LIMITS,
};
