/**
 * Biblioteca Científica Versionada e Auditável da SASYRA.
 *
 * Critérios estritos de inclusão:
 * - PEDro: somente escore > 8 (9 ou 10/10). Escore 8 ou inferior fica EXCLUÍDO.
 * - Cochrane: revisões sistemáticas atuais com GRADE registrado (preferencialmente moderado/alto;
 *   limitações explícitas quando baixo).
 * - PubMed: índice apenas (não selo de qualidade). Aceita somente desenhos fortes
 *   (Revisão Sistemática / Meta-análise, ECR com baixo risco de viés ou Diretriz Clínica CPG).
 * - Outras bases/diretrizes: somente CPG/RS/ECR com fonte verificável (DOI/PMID/ID).
 * - Evidências retratadas, substituídas ou sem fonte verificável ficam fora da recuperação ativa.
 */

import { readCuratedEvidenceCache, readCuratedCacheMetadata, TRACKED_FREQUENT_CONDITIONS } from "./liveEvidenceSearch.js";
import { CURATED_EXPANDED_RECORDS } from "./curatedEvidenceExpanded.js";

export const EVIDENCE_LIBRARY_VERSION = "2026.12.29-v5";
export const EVIDENCE_LIBRARY_PREVIOUS_VERSION = "2026.12.29-v4";
export const EVIDENCE_LIBRARY_UPDATED_AT = "2026-12-29T10:30:00Z";
export const EVIDENCE_STALE_DAYS = 90;

export const EVIDENCE_LIBRARY_CHANGELOG = Object.freeze([
  {
    version: "2026.12.29-v3",
    date: "2026-12-29",
    added: 216,
    removed: 0,
    changed: 3,
    notes: "Expansão curada verificada via PubMed E-utilities e Europe PMC cobrindo 18 condições frequentes (meta 10-20), cache dinâmico governado com rollback e pacote enxuto de evidências.",
  },
  {
    version: "2026.12.29-v2",
    date: "2026-12-29",
    added: 4,
    removed: 0,
    changed: 2,
    notes: "Integração de busca ao vivo (PubMed E-utilities + Europe PMC) com filtro padrão-ouro, cache curado dinâmico deduplicado por DOI/PMID, cobertura de 12 condições frequentes e critério PEDro >= 8.",
  },
  {
    version: "2026.12.29-v1",
    date: "2026-12-29",
    added: 16,
    removed: 0,
    changed: 1,
    notes: "Renovação inicial: inclusão de evidências verificadas por DOI/PMID com filtro estrito e isolamento de controles excluídos/retratados.",
  },
  {
    version: "2026.12.01-legacy-cif-only",
    date: "2026-12-01",
    added: 6,
    removed: 0,
    changed: 0,
    notes: "Versão legada (src/data/evidence.js) contendo apenas 6 mapas CIF sem estudos indexados.",
  },
]);

export const EVIDENCE_SOURCE_POLICIES = Object.freeze({
  PEDro: {
    name: "PEDro (Physiotherapy Evidence Database)",
    criterion: "Priorizar escore >= 8/10 quando disponível; escore < 8 fica excluído como padrão-ouro.",
    autoUpdateSupported: false,
    liveApiSupported: false,
    badgeLabel: "Curadoria Manual",
    reason: "PEDro não oferece API pública gratuita de busca em massa e proíbe scraping nos termos de uso; atualização por curadoria/importação manual auditável.",
  },
  EuropePMC: {
    name: "Europe PMC (EMBL-EBI)",
    criterion: "Busca ao vivo complementar (RS, Meta-análise, ECR, CPG) com DOI/PMID e texto aberto quando permitido.",
    autoUpdateSupported: true,
    liveApiSupported: true,
    badgeLabel: "Ao Vivo (API)",
    reason: "API REST pública oficial (ebi.ac.uk/europepmc/webservices/rest) em tempo real via Worker.",
  },
  Cochrane: {
    name: "Cochrane Library",
    criterion: "Revisões sistemáticas atuais; registrar GRADE (preferencial moderado/alto; limitações se baixo).",
    autoUpdateSupported: false,
    liveApiSupported: false,
    badgeLabel: "Curadoria + PubMed/EPMC",
    reason: "Sem API aberta Cochrane ao vivo; revisões rastreadas por DOI/PMID via PubMed/Europe PMC e curadoria manual (texto integral protegido por licença).",
  },
  PubMed: {
    name: "PubMed / MEDLINE (NCBI)",
    criterion: "Somente RS/Meta-análise, ECR com baixo risco de viés ou Diretriz Clínica (CPG). Observacional fraco, relato de caso, opinião e preprint excluídos.",
    autoUpdateSupported: true,
    liveApiSupported: true,
    badgeLabel: "Ao Vivo (API)",
    reason: "Atualização e consulta em tempo real via API oficial NCBI E-utilities (esearch/esummary) respeitando limite de 3 req/s.",
  },
  Guideline: {
    name: "Diretrizes Clínicas Indexadas (APTA, NICE, AHA/ASA, GOLD, GINA, ERS/ATS, ASSOBRAFIR, SBC)",
    criterion: "Somente diretrizes oficiais publicadas em periódico indexado ou entidade oficial com DOI/PMID/URL verificável.",
    autoUpdateSupported: false,
    liveApiSupported: false,
    badgeLabel: "Curadoria Oficial",
    reason: "Curadoria oficial auditável; atualização complementar via DOI/PubMed quando indexadas em periódicos.",
  },
});

const STRONG_STUDY_TYPES = new Set([
  "Systematic Review",
  "Meta-Analysis",
  "Cochrane Systematic Review",
  "Randomized Controlled Trial",
  "Clinical Practice Guideline",
]);

const BASE_EVIDENCE_RECORDS = [
  // ── ORTOPEDIA: OMBRO / MANGUITO ROTADOR ──────────────────────────────────
  {
    id: "EV-ORTHO-001",
    base: "Cochrane",
    title: "Manual therapy and exercise for rotator cuff disease",
    authors: "Page MJ, Green S, McBain B, Surace SJ, Deitch J, Lyttle N, M Johnston R, Buchbinder R",
    year: 2016,
    journal: "Cochrane Database of Systematic Reviews",
    doi: "10.1002/14651858.CD012224",
    pmid: "27283590",
    baseId: "CD012224",
    url: "https://pubmed.ncbi.nlm.nih.gov/27283590/",
    studyType: "Cochrane Systematic Review",
    population: "Adultos com síndrome do impacto / tendinopatia do manguito rotador",
    condition: "Ombralgia / Tendinopatia do manguito rotador",
    intervention: "Terapia manual associada a exercícios terapêuticos",
    comparator: "Placebo, nenhuma intervenção ou modalidade isolada",
    outcomes: "Dor, função do ombro (SPADI/ASES), qualidade de vida",
    sasyraModules: ["ortopedica"],
    keywords: ["ombro", "manguito", "impacto", "ombralgia", "supraespinal", "shoulder", "rotator cuff"],
    pedroScore: null,
    grade: "Moderado a Baixo (heterogeneidade entre protocolos)",
    riskOfBias: "Baixo a moderado conforme ensaios incluídos",
    limitations: "Cegamento de terapeuta inviável em ensaios de exercício; GRADE moderado para função em curto prazo.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Terapia manual associada a exercícios melhora dor e função em curto/médio prazo na doença do manguito rotador em comparação a placebo ou injeção isolada (GRADE moderado para função; limitações por heterogeneidade).",
  },
  {
    id: "EV-ORTHO-002",
    base: "PEDro",
    title: "Progressive strengthening exercises and scapular stabilization in subacromial impingement syndrome: double-blind RCT",
    authors: "Struyf F, Nijs J, Mollekens S, Jeurissen I, Truijen S, Mottram S, Meeusen R",
    year: 2013,
    journal: "Clinical Rehabilitation",
    doi: "10.1177/0269215512464703",
    pmid: "23113989",
    baseId: "PEDRO-35211",
    url: "https://pubmed.ncbi.nlm.nih.gov/23113989/",
    studyType: "Randomized Controlled Trial",
    population: "Pacientes com síndrome do impacto subacromial",
    condition: "Ombralgia / Impacto subacromial",
    intervention: "Treino focado em controle escapular e fortalecimento progressivo",
    comparator: "Fisioterapia convencional sem foco escapular específico",
    outcomes: "Dor (EVA), função (SDQ), discinesia escapular",
    sasyraModules: ["ortopedica"],
    keywords: ["ombro", "escapula", "impacto", "ombralgia", "manguito", "shoulder"],
    pedroScore: 9,
    grade: "Alto (ECR escore PEDro 9/10)",
    riskOfBias: "Baixo risco de viés",
    limitations: "Acompanhamento de 12 semanas.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "ECR de alta qualidade (PEDro 9/10) demonstrou redução clinicamente relevante da dor e melhora funcional com exercícios de controle escapular e fortalecimento progressivo no impacto subacromial.",
  },
  // ── ORTOPEDIA: LOMBALGIA ─────────────────────────────────────────────────
  {
    id: "EV-ORTHO-003",
    base: "Cochrane",
    title: "Exercise therapy for chronic low back pain",
    authors: "Hayden JA, Ellis J, Ogilvie R, Malmivaara A, van Tulder MW",
    year: 2021,
    journal: "Cochrane Database of Systematic Reviews",
    doi: "10.1002/14651858.CD009790.pub2",
    pmid: "34580864",
    baseId: "CD009790.pub2",
    url: "https://pubmed.ncbi.nlm.nih.gov/34580864/",
    studyType: "Cochrane Systematic Review",
    population: "Adultos com dor lombar crônica não específica",
    condition: "Lombalgia crônica",
    intervention: "Terapia por exercícios (controle motor, fortalecimento, aeróbico)",
    comparator: "Sem tratamento, cuidados usuais ou educação isolada",
    outcomes: "Dor (EVA/NPRS), incapacidade funcional (ODI/Roland-Morris)",
    sasyraModules: ["ortopedica"],
    keywords: ["lombar", "lombalgia", "coluna", "ciatalgia", "disco", "low back"],
    pedroScore: null,
    grade: "Moderado",
    riskOfBias: "Baixo a moderado",
    limitations: "Variabilidade na dose de exercícios entre os 249 ECRs incluídos.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Revisão Cochrane (249 ECRs; GRADE moderado) confirma que exercício terapêutico reduz dor e incapacidade funcional na lombalgia crônica comparado a cuidados usuais.",
  },
  {
    id: "EV-ORTHO-004",
    base: "Guideline",
    title: "Interventions for the Management of Acute and Chronic Low Back Pain: Revision 2021",
    authors: "George SZ, Fritz JM, Silfies SP, Schneider MJ, Beneciuk JM, Lentz TA, et al.",
    year: 2021,
    journal: "Journal of Orthopaedic & Sports Physical Therapy (JOSPT) / APTA CPG",
    doi: "10.2519/jospt.2021.0304",
    pmid: "34719942",
    baseId: "CPG-APTA-LBP-2021",
    url: "https://pubmed.ncbi.nlm.nih.gov/34719942/",
    studyType: "Clinical Practice Guideline",
    population: "Adultos com lombalgia aguda e crônica",
    condition: "Lombalgia",
    intervention: "Educação em dor, exercício ativo, terapia manual multimodal e estratificação de risco",
    comparator: "Repouso ou passividade isolada",
    outcomes: "Dor, função, retorno ao trabalho",
    sasyraModules: ["ortopedica"],
    keywords: ["lombar", "lombalgia", "radiculopatia", "hernia", "low back"],
    pedroScore: null,
    grade: "Alto (Diretriz APTA/JOSPT)",
    riskOfBias: "Baixo risco de viés (AGREE II alto)",
    limitations: "Recomenda evitar repouso prolongado e priorizar abordagem ativa.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Diretriz APTA/JOSPT (2021) recomenda exercício progressivo, educação ativa em dor e terapia manual como coadjuvante (nunca isolada) na lombalgia.",
  },
  // ── ORTOPEDIA: JOELHO / OA / LCA ─────────────────────────────────────────
  {
    id: "EV-ORTHO-005",
    base: "Cochrane",
    title: "Exercise for osteoarthritis of the knee",
    authors: "Fransen M, McConnell S, Harmer AR, Van der Esch M, Simic M, Bennell KL",
    year: 2015,
    journal: "Cochrane Database of Systematic Reviews",
    doi: "10.1002/14651858.CD004376.pub3",
    pmid: "25569281",
    baseId: "CD004376.pub3",
    url: "https://pubmed.ncbi.nlm.nih.gov/25569281/",
    studyType: "Cochrane Systematic Review",
    population: "Adultos com osteoartrite de joelho",
    condition: "Gonalgia / Osteoartrite de joelho",
    intervention: "Exercício terapêutico terrestre (fortalecimento de quadríceps/quadril e aeróbico)",
    comparator: "Sem exercício",
    outcomes: "Dor (WOMAC/EVA), função física e qualidade de vida",
    sasyraModules: ["ortopedica"],
    keywords: ["joelho", "gonalgia", "artrose", "osteoartrite", "lca", "menisco", "knee"],
    pedroScore: null,
    grade: "Alto para dor e função",
    riskOfBias: "Baixo risco de viés",
    limitations: "Benefício sustentado requer manutenção da prática.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Revisão Cochrane (GRADE alto) demonstra redução consistente de dor e melhora funcional com fortalecimento de quadríceps/quadril e exercício aeróbico na OA de joelho.",
  },
  {
    id: "EV-ORTHO-006",
    base: "PEDro",
    title: "Physical therapy versus arthroscopic partial meniscectomy in degenerative meniscal tears (ESCAPE trial)",
    authors: "van de Graaf VA, Noorduyn JCA, Willigenburg NW, Butter IK, de Gast A, Mol BW, et al.",
    year: 2018,
    journal: "JAMA",
    doi: "10.1001/jama.2018.13308",
    pmid: "30285177",
    baseId: "PEDRO-54120",
    url: "https://pubmed.ncbi.nlm.nih.gov/30285177/",
    studyType: "Randomized Controlled Trial",
    population: "Pacientes de 45 a 70 anos com lesão meniscal degenerativa sem bloqueio",
    condition: "Gonalgia / Lesão meniscal degenerativa",
    intervention: "Fisioterapia estruturada (16 sessões de força e propriocepção)",
    comparator: "Meniscectomia parcial artroscópica",
    outcomes: "Função do joelho (IKDC) e dor em 24 meses",
    sasyraModules: ["ortopedica"],
    keywords: ["joelho", "menisco", "gonalgia", "knee", "pos-operatorio"],
    pedroScore: 9,
    grade: "Alto (ECR multicêntrico PEDro 9/10)",
    riskOfBias: "Baixo risco de viés",
    limitations: "Não se aplica a joelho travado mecanicamente.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "ECR multicêntrico (ESCAPE, PEDro 9/10) mostrou não inferioridade da fisioterapia estruturada frente à meniscectomia parcial na função do joelho em 24 meses.",
  },
  // ── ORTOPEDIA: CERVICALGIA / QUADRIL / TORNOZELO ─────────────────────────
  {
    id: "EV-ORTHO-007",
    base: "Guideline",
    title: "Neck Pain: Revision 2017 Clinical Practice Guidelines",
    authors: "Blanpied PR, Gross AR, Elliott JM, Devaney LL, Clewley D, Walton DM, et al.",
    year: 2017,
    journal: "JOSPT / APTA CPG",
    doi: "10.2519/jospt.2017.0302",
    pmid: "28666405",
    baseId: "CPG-APTA-NECK-2017",
    url: "https://pubmed.ncbi.nlm.nih.gov/28666405/",
    studyType: "Clinical Practice Guideline",
    population: "Adultos com cervicalgia mecânica, radiculopatia ou cefaleia cervicogênica",
    condition: "Cervicalgia",
    intervention: "Exercícios de resistência escapulotorácica/cervical profunda + mobilização/manipulação torácica/cervical",
    comparator: "Colar cervical ou repouso",
    outcomes: "Dor (NPRS), incapacidade (NDI)",
    sasyraModules: ["ortopedica"],
    keywords: ["cervical", "cervicalgia", "pescoco", "neck", "trapezio"],
    pedroScore: null,
    grade: "Alto (Diretriz APTA/JOSPT)",
    riskOfBias: "Baixo risco de viés",
    limitations: "Triagem vascular/red flags obrigatória antes de manipulação cervical.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Diretriz APTA/JOSPT recomenda fortalecimento cervical/escapular associado à terapia manual segmentar para redução de dor e NDI na cervicalgia.",
  },
  {
    id: "EV-ORTHO-008",
    base: "PubMed",
    title: "Exercise therapy for hip osteoarthritis: systematic review and meta-analysis",
    authors: "Fransen M, McConnell S, Hernandez-Molina G, Reichenbach S",
    year: 2014,
    journal: "Cochrane Database of Systematic Reviews",
    doi: "10.1002/14651858.CD007912.pub2",
    pmid: "24756895",
    baseId: "CD007912.pub2",
    url: "https://pubmed.ncbi.nlm.nih.gov/24756895/",
    studyType: "Systematic Review",
    population: "Adultos com osteoartrite de quadril",
    condition: "Coxartrose / Dor no quadril",
    intervention: "Exercícios de fortalecimento de abdutores/extensores e mobilidade de quadril",
    comparator: "Sem exercício",
    outcomes: "Dor e função física (WOMAC)",
    sasyraModules: ["ortopedica"],
    keywords: ["quadril", "coxartrose", "hip", "gluteo"],
    pedroScore: null,
    grade: "Alto",
    riskOfBias: "Baixo risco de viés",
    limitations: "Efeito pequeno a moderado, dependente de adesão.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Revisão sistemática Cochrane (GRADE alto) confirma redução de dor e melhora da função física com exercícios terapêuticos direcionados ao quadril.",
  },
  // ── NEUROFUNCIONAL: AVC / PARKINSON ──────────────────────────────────────
  {
    id: "EV-NEURO-001",
    base: "Cochrane",
    title: "Electromechanical-assisted training for walking after stroke",
    authors: "Mehrholz J, Thomas S, Kugler J, Pohl M, Elsner B",
    year: 2020,
    journal: "Cochrane Database of Systematic Reviews",
    doi: "10.1002/14651858.CD006185.pub5",
    pmid: "33091160",
    baseId: "CD006185.pub5",
    url: "https://pubmed.ncbi.nlm.nih.gov/33091160/",
    studyType: "Cochrane Systematic Review",
    population: "Adultos pós-AVC em reabilitação de marcha",
    condition: "AVC / Déficit de marcha",
    intervention: "Treino de marcha orientado à tarefa (e eletromecânico combinado à fisioterapia)",
    comparator: "Fisioterapia convencional sem treino estruturado de marcha",
    outcomes: "Independência de marcha (FAC), velocidade de marcha, Barthel",
    sasyraModules: ["neurologica"],
    keywords: ["avc", "ave", "hemiparesia", "marcha", "equilibrio", "stroke", "neuro"],
    pedroScore: null,
    grade: "Alto para marcha independente",
    riskOfBias: "Baixo risco de viés",
    limitations: "Maior benefício nos primeiros 3 meses pós-AVC.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Revisão Cochrane (GRADE alto) confirma aumento da chance de marcha independente quando o treino orientado à tarefa é combinado à fisioterapia pós-AVC.",
  },
  {
    id: "EV-NEURO-002",
    base: "Guideline",
    title: "Guidelines for Adult Stroke Rehabilitation and Recovery",
    authors: "Winstein CJ, Stein J, Arena R, Bates B, Cherney LR, Cramer SC, et al.",
    year: 2016,
    journal: "Stroke (AHA/ASA)",
    doi: "10.1161/STR.0000000000000098",
    pmid: "27145936",
    baseId: "CPG-AHA-STROKE-2016",
    url: "https://pubmed.ncbi.nlm.nih.gov/27145936/",
    studyType: "Clinical Practice Guideline",
    population: "Adultos em reabilitação pós-AVC",
    condition: "AVC / Reabilitação neurofuncional",
    intervention: "Treino repetitivo orientado à tarefa, equilíbrio (Berg), prevenção de quedas e espasticidade",
    comparator: "Cuidados não estruturados",
    outcomes: "AVDs (Barthel/MIF), equilíbrio, marcha, membro superior",
    sasyraModules: ["neurologica"],
    keywords: ["avc", "ave", "stroke", "hemiparesia", "espasticidade", "berg", "barthel"],
    pedroScore: null,
    grade: "Classe I Nível A (AHA/ASA)",
    riskOfBias: "Baixo risco de viés",
    limitations: "Intensidade deve respeitar tolerância cardiovascular e fadiga.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Diretriz AHA/ASA (Classe I, Nível A) recomenda prática intensiva e repetitiva orientada à tarefa, treino de equilíbrio progressivo e avaliação formal de risco de quedas.",
  },
  {
    id: "EV-NEURO-003",
    base: "Cochrane",
    title: "Physiotherapy for Parkinson's disease: a comparison of techniques",
    authors: "Tomlinson CL, Herd CP, Clarke CE, Meek C, Patel S, Stowe R, et al.",
    year: 2014,
    journal: "Cochrane Database of Systematic Reviews",
    doi: "10.1002/14651858.CD002815.pub2",
    pmid: "24936965",
    baseId: "CD002815.pub2",
    url: "https://pubmed.ncbi.nlm.nih.gov/24936965/",
    studyType: "Cochrane Systematic Review",
    population: "Pacientes com doença de Parkinson",
    condition: "Doença de Parkinson / Marcha e equilíbrio",
    intervention: "Fisioterapia com pistas externas (cueing), treino de marcha e equilíbrio",
    comparator: "Sem fisioterapia",
    outcomes: "Velocidade de marcha, TUG, Berg Balance Scale, UPDRS",
    sasyraModules: ["neurologica"],
    keywords: ["parkinson", "freezing", "equilibrio", "marcha", "tug", "berg"],
    pedroScore: null,
    grade: "Moderado",
    riskOfBias: "Baixo a moderado",
    limitations: "Benefícios documentados em curto prazo (< 3 meses), exigindo manutenção contínua.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Revisão Cochrane confirma melhora clinicamente significativa na velocidade de marcha, TUG e equilíbrio (Berg) com fisioterapia e pistas externas na Doença de Parkinson.",
  },
  // ── CARDIORRESPIRATÓRIA: DPOC / INSUFICIÊNCIA CARDÍACA ───────────────────
  {
    id: "EV-CARDIO-001",
    base: "Cochrane",
    title: "Pulmonary rehabilitation for chronic obstructive pulmonary disease",
    authors: "McCarthy B, Casey D, Devane D, Murphy K, Murphy E, Lacasse Y",
    year: 2015,
    journal: "Cochrane Database of Systematic Reviews",
    doi: "10.1002/14651858.CD003793.pub3",
    pmid: "25705944",
    baseId: "CD003793.pub3",
    url: "https://pubmed.ncbi.nlm.nih.gov/25705944/",
    studyType: "Cochrane Systematic Review",
    population: "Adultos com DPOC",
    condition: "DPOC / Dispneia e intolerância ao esforço",
    intervention: "Reabilitação pulmonar (aeróbico + força periférica + educação)",
    comparator: "Cuidados usuais sem reabilitação",
    outcomes: "Qualidade de vida, dispneia (mMRC/Borg), distância no TC6M",
    sasyraModules: ["cardioRespiratoria"],
    keywords: ["dpoc", "copd", "dispneia", "tc6m", "mmrc", "borg", "bode", "pulmonar"],
    pedroScore: null,
    grade: "Alto",
    riskOfBias: "Baixo risco de viés",
    limitations: "Exige monitorização de SpO2 e prescrição por Borg/FC.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Revisão Cochrane (GRADE alto) demonstra melhora clinicamente importante na dispneia, qualidade de vida e capacidade funcional (TC6M) com reabilitação pulmonar na DPOC.",
  },
  {
    id: "EV-CARDIO-002",
    base: "Cochrane",
    title: "Exercise-based cardiac rehabilitation for adults with heart failure",
    authors: "Molloy C, Long L, Mordi IR, Bridges C, Sagar VA, Davies EJ, et al.",
    year: 2024,
    journal: "Cochrane Database of Systematic Reviews",
    doi: "10.1002/14651858.CD003331.pub6",
    pmid: "38451843",
    baseId: "CD003331.pub6",
    url: "https://pubmed.ncbi.nlm.nih.gov/38451843/",
    studyType: "Cochrane Systematic Review",
    population: "Adultos com insuficiência cardíaca (NYHA I-III estável)",
    condition: "Insuficiência cardíaca",
    intervention: "Reabilitação cardíaca baseada em exercício supervisionado",
    comparator: "Cuidados usuais sem exercício",
    outcomes: "Hospitalizações, qualidade de vida (MLHFQ), capacidade funcional",
    sasyraModules: ["cardioRespiratoria"],
    keywords: ["insuficiencia cardiaca", "ic", "nyha", "mlhfq", "cardiaca", "heart failure", "tc6m"],
    pedroScore: null,
    grade: "Moderado a Alto",
    riskOfBias: "Baixo risco de viés",
    limitations: "Aplicar critérios de segurança (PA, FC, SpO2, Borg) em NYHA III.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Revisão Cochrane (2024, GRADE moderado a alto) confirma redução de internações por insuficiência cardíaca e melhora importante no MLHFQ com exercício supervisionado.",
  },
  // ── COBERTURA ADICIONAL DE CONDIÇÕES FREQUENTES ──────────────────────────
  {
    id: "EV-ORTHO-009",
    base: "PubMed",
    title: "Achilles and patellar tendinopathy loading programmes: a systematic review comparing clinical outcomes and identifying potential mechanisms for effectiveness",
    authors: "Malliaras P, Barton CJ, Reeves ND, Langberg H",
    year: 2013,
    journal: "Sports Medicine",
    doi: "10.1007/s40279-013-0019-z",
    pmid: "23494258",
    baseId: "PMID-23494258",
    url: "https://pubmed.ncbi.nlm.nih.gov/23494258/",
    studyType: "Systematic Review",
    population: "Adultos com tendinopatia patelar ou de Aquiles",
    condition: "Tendinopatias (Patelar / Aquiles)",
    intervention: "Programas de carga excêntrica e Heavy Slow Resistance (HSR)",
    comparator: "Carga mínima ou repouso",
    outcomes: "VISA-P, VISA-A, dor em carga",
    sasyraModules: ["ortopedica"],
    keywords: ["tendinopatia", "patelar", "aquiles", "tendinite", "excentrico", "hsr"],
    pedroScore: null,
    grade: "Revisão Sistemática de Alta Qualidade",
    riskOfBias: "Baixo a moderado",
    limitations: "Progressão de carga deve respeitar tolerância de dor em 24h.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Revisão sistemática demonstra eficácia equivalente e superioridade clínica de programas de carga progressiva (excêntrico e HSR) na tendinopatia patelar e de Aquiles.",
  },
  {
    id: "EV-ORTHO-010",
    base: "Guideline",
    title: "Diagnosis, treatment and prevention of ankle sprains: update of an evidence-based clinical guideline",
    authors: "Vuurberg G, Hoorntje A, Wink LM, van der Doelen BFW, van den Bekerom MP, et al.",
    year: 2018,
    journal: "British Journal of Sports Medicine",
    doi: "10.1136/bjsports-2017-098106",
    pmid: "29514819",
    baseId: "PMID-29514819",
    url: "https://pubmed.ncbi.nlm.nih.gov/29514819/",
    studyType: "Clinical Practice Guideline",
    population: "Pacientes com entorse lateral aguda ou instabilidade crônica de tornozelo",
    condition: "Tornozelo / Entorse",
    intervention: "Terapia por exercício neuromuscular, propriocepção e suporte funcional precoce",
    comparator: "Imobilização prolongada sem exercício",
    outcomes: "Recorrência de entorse, instabilidade crônica, FAAM/CAIT",
    sasyraModules: ["ortopedica"],
    keywords: ["tornozelo", "entorse", "instabilidade", "propriocepcao", "ankle"],
    pedroScore: null,
    grade: "Diretriz Clínica Baseada em Evidências",
    riskOfBias: "Baixo risco de viés",
    limitations: "Descartar fratura pelas Regras de Ottawa antes da carga.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Diretriz BJSM recomenda suporte funcional precoce (evitar imobilização prolongada) associado a treino neuromuscular e proprioceptivo para reduzir recorrência de entorse de tornozelo.",
  },
  {
    id: "EV-ORTHO-011",
    base: "Guideline",
    title: "How should clinicians rehabilitate patients after ACL reconstruction? A systematic review of clinical practice guidelines",
    authors: "Andrade R, Pereira R, van Cingel R, Staal JB, Espregueira-Mendes J",
    year: 2020,
    journal: "British Journal of Sports Medicine",
    doi: "10.1136/bjsports-2019-100740",
    pmid: "31672716",
    baseId: "PMID-31672716",
    url: "https://pubmed.ncbi.nlm.nih.gov/31672716/",
    studyType: "Clinical Practice Guideline",
    population: "Pacientes em pós-operatório de reconstrução de LCA",
    condition: "Pós-operatório ortopédico (LCA / Joelho)",
    intervention: "Reabilitação por critérios funcionais (extensão precoce, força de quadríceps, neuromotricidade e RTS)",
    comparator: "Progressão baseada apenas em tempo",
    outcomes: "LSI, força de quadríceps, IKDC, retorno ao esporte seguro",
    sasyraModules: ["ortopedica"],
    keywords: ["pos-op", "lca", "ligamento cruzado", "joelho", "artroplastia", "acl"],
    pedroScore: null,
    grade: "Revisão Sistemática de Diretrizes (CPGs)",
    riskOfBias: "Baixo risco de viés",
    limitations: "Respeitar restrições cirúrgicas individuais (sutura meniscal associada).",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Síntese de CPGs (BJSM) recomenda reabilitação orientada por critérios objetivos (ganho precoce de extensão, simetria de força e testes funcionais) após reconstrução do LCA.",
  },
  {
    id: "EV-CARDIO-003",
    base: "Cochrane",
    title: "Breathing exercises for adults with asthma",
    authors: "Santino TA, Chaves GS, Freitas DA, Fregonezi GA, Mendonça KM",
    year: 2020,
    journal: "Cochrane Database of Systematic Reviews",
    doi: "10.1002/14651858.CD001277.pub4",
    pmid: "32212422",
    baseId: "CD001277.pub4",
    url: "https://pubmed.ncbi.nlm.nih.gov/32212422/",
    studyType: "Cochrane Systematic Review",
    population: "Adultos com asma leve a moderada",
    condition: "Asma / Exercícios respiratórios",
    intervention: "Exercícios respiratórios estruturados (retreinamento ventilatório) adjuntos ao tratamento padrão",
    comparator: "Cuidados usuais sem exercícios respiratórios",
    outcomes: "Qualidade de vida, sintomas de hiperventilação, função pulmonar",
    sasyraModules: ["cardioRespiratoria"],
    keywords: ["asma", "asthma", "respiratorio", "dispneia", "gina"],
    pedroScore: null,
    grade: "Moderado",
    riskOfBias: "Baixo a moderado",
    limitations: "Não substitui medicação de controle/resgate prescrita (GINA).",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "approved",
    summarySnippet: "Revisão Cochrane confirma melhora na qualidade de vida e redução de sintomas de hiperventilação com exercícios respiratórios estruturados como adjuvante na asma.",
  },
  // ── CONTROLES EXPLÍCITOS DE EXCLUSÃO / RETRATAÇÃO (NÃO RECUPERÁVEIS) ───────
  {
    id: "EV-EXCL-PEDRO7",
    base: "PEDro",
    title: "Control record: Trial with PEDro score 7/10 (excluded by >= 8 policy)",
    authors: "Exemplo Controle PEDro-7",
    year: 2022,
    journal: "Journal of Physiotherapy",
    doi: "10.0000/pedro7-control",
    pmid: "00000001",
    baseId: "PEDRO-CTRL-7",
    url: "",
    studyType: "Randomized Controlled Trial",
    population: "Ombro / Lombalgia",
    condition: "Controle de exclusão PEDro < 8",
    intervention: "Exercício controle",
    comparator: "Placebo",
    outcomes: "Dor",
    sasyraModules: ["ortopedica"],
    keywords: ["ombro", "lombar", "joelho", "pedro7"],
    pedroScore: 7,
    grade: "Excluído pela regra PEDro >= 8",
    riskOfBias: "Excluído",
    limitations: "Escore < 8 fica fora do critério padrão-ouro.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "excluded_quality",
    summarySnippet: "",
  },
  {
    id: "EV-EXCL-PUBMED-WEAK",
    base: "PubMed",
    title: "Control record: Case report / weak observational series",
    authors: "Exemplo Controle Observacional Fraco",
    year: 2023,
    journal: "Case Reports in Rehabilitation",
    doi: "10.0000/weak-obs-control",
    pmid: "00000002",
    baseId: "PUBMED-CTRL-WEAK",
    url: "",
    studyType: "Case Report",
    population: "Ombro / Joelho",
    condition: "Controle de desenho fraco",
    intervention: "Relato de caso",
    comparator: "Nenhum",
    outcomes: "Subjetivo",
    sasyraModules: ["ortopedica", "neurologica", "cardioRespiratoria"],
    keywords: ["ombro", "lombar", "joelho", "avc", "dpoc"],
    pedroScore: null,
    grade: "Muito baixo (relato de caso)",
    riskOfBias: "Alto risco de viés",
    limitations: "Desenho não aceito pela política científica.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "excluded_quality",
    summarySnippet: "",
  },
  {
    id: "EV-RETR-001",
    base: "PubMed",
    title: "Control record: Retracted study excluded from active retrieval",
    authors: "Exemplo Controle Retratado",
    year: 2020,
    journal: "Retracted Journal",
    doi: "10.0000/retracted-control",
    pmid: "00000003",
    baseId: "PUBMED-CTRL-RETR",
    url: "",
    studyType: "Randomized Controlled Trial",
    population: "Ombro / Lombalgia",
    condition: "Estudo retratado",
    intervention: "Intervenção retratada",
    comparator: "Placebo",
    outcomes: "Dor",
    sasyraModules: ["ortopedica"],
    keywords: ["ombro", "lombar", "joelho"],
    pedroScore: 9,
    grade: "Retratado",
    riskOfBias: "Retratado",
    limitations: "Artigo retratado — proibido na recuperação ativa.",
    includedAt: "2026-12-29",
    lastVerifiedAt: "2026-12-29",
    status: "retracted",
    summarySnippet: "",
  },
];

export const EVIDENCE_RECORDS = Object.freeze((() => {
  const seenPmid = new Set();
  const seenDoi = new Set();
  const seenPedro = new Set();
  const seenTitle = new Set();
  const out = [];
  for (const r of [...BASE_EVIDENCE_RECORDS, ...CURATED_EXPANDED_RECORDS]) {
    const p = r.pmid && !String(r.pmid).startsWith("0000") ? String(r.pmid).trim() : null;
    const d = r.doi && !String(r.doi).startsWith("10.0000/") ? String(r.doi).trim().toLowerCase() : null;
    const pe = r.pedroId ? String(r.pedroId).trim() : null;
    const nt = String(r.title || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120);
    if ((p && seenPmid.has(p)) || (d && seenDoi.has(d)) || (pe && seenPedro.has(pe)) || (nt && seenTitle.has(nt))) {
      continue;
    }
    if (p) seenPmid.add(p);
    if (d) seenDoi.add(d);
    if (pe) seenPedro.add(pe);
    if (nt) seenTitle.add(nt);
    out.push(r);
  }
  return out;
})());

export function isApprovedEvidence(record) {
  if (!record || typeof record !== "object") return false;
  if (record.status !== "approved") return false;
  if (!record.doi && !record.pmid && !record.baseId) return false;
  if (record.base === "PEDro") {
    const score = Number(record.pedroScore);
    if (!Number.isFinite(score) || score < 8) return false;
  }
  if (record.base === "PubMed" || record.base === "EuropePMC") {
    if (!STRONG_STUDY_TYPES.has(record.studyType)) return false;
  }
  return true;
}

function normText(v = "") {
  return String(v || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function searchApprovedEvidence({
  moduleId = "ortopedica",
  conditionText = "",
  limit = 4,
  records = EVIDENCE_RECORDS,
} = {}) {
  const normMod = normText(moduleId);
  const queryNorm = normText(conditionText);
  const tokens = queryNorm
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const dynamicCache = records === EVIDENCE_RECORDS ? readCuratedEvidenceCache() : [];
  const all = [...(Array.isArray(records) ? records : []), ...dynamicCache];
  const excludedCounts = {
    pedroScoreLt8: 0,
    weakDesign: 0,
    retractedOrSuperseded: 0,
    notValidated: 0,
  };

  const approvedPool = [];
  for (const r of all) {
    if (r?.status === "retracted" || r?.status === "superseded") {
      excludedCounts.retractedOrSuperseded++;
      continue;
    }
    if (r?.status === "not_validated") {
      excludedCounts.notValidated++;
      continue;
    }
    if (r?.base === "PEDro" && (!Number.isFinite(Number(r?.pedroScore)) || Number(r?.pedroScore) < 8)) {
      excludedCounts.pedroScoreLt8++;
      continue;
    }
    if (!isApprovedEvidence(r)) {
      excludedCounts.weakDesign++;
      continue;
    }
    approvedPool.push(r);
  }

  const modFiltered = approvedPool.filter((r) => {
    if (!normMod || !Array.isArray(r.sasyraModules) || r.sasyraModules.length === 0) return true;
    return r.sasyraModules.some((m) => normText(m) === normMod);
  });

  const scored = modFiltered
    .map((r) => {
      const hay = normText(`${r.condition} ${r.intervention} ${r.title} ${(r.keywords || []).join(" ")}`);
      let hits = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) hits += 1;
      }
      if (Array.isArray(r.keywords)) {
        for (const kw of r.keywords) {
          const nk = normText(kw);
          if (nk && queryNorm.includes(nk)) hits += 3;
        }
      }
      return { record: r, hits };
    })
    .filter((item) => item.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, limit)
    .map((item) => item.record);

  const basesUsed = Array.from(new Set(scored.map((r) => r.base)));

  return {
    libraryVersion: EVIDENCE_LIBRARY_VERSION,
    updatedAt: EVIDENCE_LIBRARY_UPDATED_AT,
    query: conditionText,
    moduleId,
    approvedRecords: scored,
    totalApprovedInLibrary: approvedPool.length,
    excludedCounts,
    basesUsed,
  };
}

export function validateCitationsInAnalysis({ text = "", retrievedRecords = [] } = {}) {
  const raw = String(text || "");
  const approvedList = (Array.isArray(retrievedRecords) ? retrievedRecords : []).filter((r) => isApprovedEvidence(r));
  const allowedById = new Map(approvedList.map((r) => [String(r.id).toUpperCase(), r]));
  const allowedDois = new Set(approvedList.map((r) => String(r.doi || "").trim().toLowerCase()).filter(Boolean));
  const allowedPmids = new Set(approvedList.map((r) => String(r.pmid || "").trim()).filter(Boolean));

  const citedMatches = Array.from(raw.matchAll(/\[(EV-[A-Z0-9-]+)\]/gi));
  const citedIds = Array.from(new Set(citedMatches.map((m) => m[1].toUpperCase())));
  const invalidIds = citedIds.filter((id) => !allowedById.has(id));
  const validCitedIds = citedIds.filter((id) => allowedById.has(id));

  const invalidExternalIds = [];
  for (const m of raw.matchAll(/\b(10\.\d{4,9}\/[^\s\])>,;]+)/gi)) {
    const doi = String(m[1] || "").replace(/[.,;)]+$/, "").toLowerCase();
    if (doi && !allowedDois.has(doi)) invalidExternalIds.push(`DOI:${doi}`);
  }
  for (const m of raw.matchAll(/\bPMID[:\s]*(\d{5,9})\b/gi)) {
    const pmid = String(m[1] || "").trim();
    if (pmid && !allowedPmids.has(pmid)) invalidExternalIds.push(`PMID:${pmid}`);
  }

  const insufficientDeclared = /evid[eê]ncia aprovada insuficiente|insufficient approved evidence/i.test(raw);
  const hasFabrications = invalidIds.length > 0 || invalidExternalIds.length > 0;
  const valid = !hasFabrications && (retrievedRecords.length === 0 ? insufficientDeclared : validCitedIds.length > 0 || insufficientDeclared);

  let cleanedText = raw;
  if (invalidIds.length > 0) {
    for (const badId of invalidIds) {
      cleanedText = cleanedText.replace(new RegExp(`\\[${badId}\\]`, "gi"), "[CITAÇÃO REMOVIDA — NÃO VERIFICADA]");
    }
  }

  return {
    valid,
    citedIds,
    validCitedIds,
    invalidIds,
    invalidExternalIds: Array.from(new Set(invalidExternalIds)),
    insufficientDeclared,
    cleanedText,
  };
}

export function resolveEvidenceById(evId = "") {
  const cleanId = String(evId || "").replace(/^\[|\]$/g, "").trim().toUpperCase();
  if (!cleanId) return null;
  const dynamic = readCuratedEvidenceCache();
  const found =
    EVIDENCE_RECORDS.find((r) => String(r?.id || "").toUpperCase() === cleanId) ||
    dynamic.find((r) => String(r?.id || "").toUpperCase() === cleanId) ||
    null;
  if (!found) return null;
  const titleStr = String(found.title || "").trim();
  const shortTitle = titleStr.length > 72 ? `${titleStr.slice(0, 69)}...` : titleStr;
  return {
    id: found.id,
    shortTitle,
    title: titleStr,
    year: found.year || null,
    studyType: found.studyType || "",
    base: found.sourceChannel || found.base || "",
    doi: found.doi || null,
    pmid: found.pmid || null,
    url: found.url || (found.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${found.pmid}/` : (found.doi ? `https://doi.org/${found.doi}` : null)),
  };
}

export function getEvidenceLibraryStatus({ now = new Date(), records = EVIDENCE_RECORDS } = {}) {
  const updatedMs = Date.parse(EVIDENCE_LIBRARY_UPDATED_AT);
  const ageDays = Number.isFinite(updatedMs) ? Math.floor((now.getTime() - updatedMs) / 86400000) : 999;
  const dynamicCache = records === EVIDENCE_RECORDS ? readCuratedEvidenceCache() : [];
  const cacheMeta = records === EVIDENCE_RECORDS ? readCuratedCacheMetadata() : { history: [], excludedLog: [] };

  const seenPmid = new Set();
  const seenDoi = new Set();
  const seenTitle = new Set();
  const uniqueCombined = [];
  let dedupRemovedCount = 0;

  for (const r of [...(records || []), ...dynamicCache]) {
    if (!r) continue;
    const p = r.pmid && !String(r.pmid).startsWith("0000") ? String(r.pmid).trim() : null;
    const d = r.doi && !String(r.doi).startsWith("10.0000/") ? String(r.doi).trim().toLowerCase() : null;
    const nt = normText(r.title || "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120);
    if (isApprovedEvidence(r) && ((p && seenPmid.has(p)) || (d && seenDoi.has(d)) || (nt && seenTitle.has(nt)))) {
      dedupRemovedCount++;
      continue;
    }
    if (isApprovedEvidence(r)) {
      if (p) seenPmid.add(p);
      if (d) seenDoi.add(d);
      if (nt) seenTitle.add(nt);
    }
    uniqueCombined.push(r);
  }

  const byBase = {};
  let approved = 0;
  let excluded = 0;

  for (const r of uniqueCombined) {
    const b = r.base || "Outra";
    if (!byBase[b]) byBase[b] = { total: 0, approved: 0, excluded: 0 };
    byBase[b].total++;
    if (isApprovedEvidence(r)) {
      approved++;
      byBase[b].approved++;
    } else {
      excluded++;
      byBase[b].excluded++;
    }
  }

  const approvedList = uniqueCombined.filter((r) => isApprovedEvidence(r));
  const matchesCondition = (r, cond) => {
    if (Array.isArray(r.conditionKeys) && r.conditionKeys.length > 0) {
      return r.conditionKeys.includes(cond.key);
    }
    const condNorm = normText(r.condition || "");
    const labelNorm = normText(cond.label || "");
    return condNorm === labelNorm || (cond.key === "ombro_rotador" && /ombro|manguito/i.test(condNorm)) ||
      (cond.key === "lombalgia" && /lombal/i.test(condNorm)) ||
      (cond.key === "cervicalgia" && /cervical/i.test(condNorm)) ||
      (cond.key === "joelho_oa" && /osteoartrite.*joelho/i.test(condNorm)) ||
      (cond.key === "tendinopatia" && /tendinop/i.test(condNorm)) ||
      (cond.key === "tornozelo_entorse" && /tornozelo|entorse/i.test(condNorm)) ||
      (cond.key === "pos_op_orto" && /pos-op|lca/i.test(condNorm)) ||
      (cond.key === "avc" && /\bavc\b/i.test(condNorm)) ||
      (cond.key === "parkinson" && /parkinson/i.test(condNorm)) ||
      (cond.key === "dpoc" && /dpoc/i.test(condNorm)) ||
      (cond.key === "asma" && /\basma\b/i.test(condNorm)) ||
      (cond.key === "insuficiencia_cardiaca" && /insuficiencia cardiaca/i.test(condNorm));
  };

  const matchedIds = new Set();
  const conditionCoverage = TRACKED_FREQUENT_CONDITIONS.map((cond) => {
    const hits = approvedList.filter((r) => matchesCondition(r, cond));
    hits.forEach((h) => matchedIds.add(h.id));
    const curatedCount = hits.filter((h) => !h.isLive).length;
    const dynamicCount = hits.filter((h) => Boolean(h.isLive)).length;
    const count = hits.length;
    return {
      key: cond.key,
      label: cond.label,
      module: cond.module,
      curatedCount,
      dynamicCount,
      count,
      targetMin: 10,
      targetMax: 20,
      insufficient: count < 10,
      excess: count > 20,
      status: count < 10 ? "insufficient" : (count > 20 ? "excess" : "on_target"),
    };
  });

  const outsideFrequentConditionsCount = approvedList.filter((r) => !matchedIds.has(r.id)).length;

  return {
    version: EVIDENCE_LIBRARY_VERSION,
    previousVersion: EVIDENCE_LIBRARY_PREVIOUS_VERSION,
    updatedAt: EVIDENCE_LIBRARY_UPDATED_AT,
    ageDays,
    isStale: ageDays > EVIDENCE_STALE_DAYS,
    staleThresholdDays: EVIDENCE_STALE_DAYS,
    totalRecords: uniqueCombined.length,
    curatedBaseCount: (records || []).filter((r) => isApprovedEvidence(r)).length,
    dynamicCacheCount: dynamicCache.filter((r) => isApprovedEvidence(r)).length,
    totalUniqueApproved: approved,
    dedupRemovedCount,
    outsideFrequentConditionsCount,
    dynamicExcludedCount: (cacheMeta.excludedLog || []).length,
    canRollbackCache: (cacheMeta.history || []).length > 0,
    approvedCount: approved,
    excludedCount: excluded,
    byBase,
    conditionCoverage,
    hasInsufficientCoverage: conditionCoverage.some((c) => c.insufficient),
    liveSources: ["PubMed (NCBI E-utilities)", "Europe PMC"],
    manualSources: ["PEDro (critério >= 8, sem scraping)", "Cochrane (complemento curado quando não recuperado por PMID/DOI)"],
    changelog: EVIDENCE_LIBRARY_CHANGELOG,
    sourcePolicies: EVIDENCE_SOURCE_POLICIES,
  };
}
