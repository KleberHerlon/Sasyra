/**
 * Busca Científica em Tempo Real + Filtro Padrão-Ouro + Ranking + Cache Curado Dinâmico.
 *
 * Fontes consultadas ao vivo (APIs públicas oficiais, sem scraping):
 * - PubMed / NCBI E-utilities (esearch.fcgi + esummary.fcgi)
 * - Europe PMC REST API (search?format=json&resultType=core)
 *
 * Fontes sem API pública gratuita viável (curadoria manual auditável):
 * - PEDro (proíbe scraping; sem API pública em massa; critério >= 8 quando disponível)
 * - Cochrane Library (full text protegido por licença; metadados via PubMed/Europe PMC ou curadoria manual)
 */

const CONDITION_MAPPINGS = [
  {
    key: "lombalgia",
    label: "Dor Lombar",
    module: "ortopedica",
    patterns: [/lombar|lombalg|ciatic|hernia.*disco|lumbago|low back/i],
    englishTerms: '("low back pain"[MeSH Terms] OR "low back pain"[Title/Abstract] OR "lumbar radiculopathy"[Title/Abstract])',
    europeTerms: '("low back pain" OR "lumbar radiculopathy")',
    meshTerms: ["Low Back Pain", "Physical Therapy Modalities", "Exercise Therapy"],
  },
  {
    key: "cervicalgia",
    label: "Dor Cervical",
    module: "ortopedica",
    patterns: [/cervical|cervicalg|pescoco|whiplash|chicote/i],
    englishTerms: '("neck pain"[MeSH Terms] OR "neck pain"[Title/Abstract] OR "cervicalgia"[Title/Abstract])',
    europeTerms: '("neck pain" OR "cervicalgia" OR "whiplash")',
    meshTerms: ["Neck Pain", "Exercise Therapy", "Musculoskeletal Manipulations"],
  },
  {
    key: "ombro_rotador",
    label: "Ombro / Manguito Rotador",
    module: "ortopedica",
    patterns: [/ombro|manguito|rotador|supraesp|subacrom|capsulite|shoulder|rotator cuff/i],
    englishTerms: '("rotator cuff"[MeSH Terms] OR "shoulder pain"[MeSH Terms] OR "rotator cuff"[Title/Abstract] OR "subacromial"[Title/Abstract])',
    europeTerms: '("rotator cuff" OR "shoulder pain" OR "subacromial impingement")',
    meshTerms: ["Rotator Cuff", "Shoulder Pain", "Physical Therapy Modalities"],
  },
  {
    key: "joelho_oa",
    label: "Osteoartrite de Joelho",
    module: "ortopedica",
    patterns: [/artrose.*joelho|osteoartrite.*joelho|gonartrose|knee osteoarthritis|gonalgia/i],
    englishTerms: '("osteoarthritis, knee"[MeSH Terms] OR "knee osteoarthritis"[Title/Abstract])',
    europeTerms: '("knee osteoarthritis" OR "gonarthrosis")',
    meshTerms: ["Osteoarthritis, Knee", "Exercise Therapy", "Rehabilitation"],
  },
  {
    key: "tendinopatia",
    label: "Tendinopatias (Patelar / Aquiles / Lateral)",
    module: "ortopedica",
    patterns: [/tendinop|tendinite|patelar|aquiles|calcaneo|epicondil|tenis|fascite/i],
    englishTerms: '("tendinopathy"[MeSH Terms] OR "patellar tendinopathy"[Title/Abstract] OR "achilles tendinopathy"[Title/Abstract] OR "tennis elbow"[Title/Abstract])',
    europeTerms: '("tendinopathy" OR "patellar tendinopathy" OR "achilles tendinopathy")',
    meshTerms: ["Tendinopathy", "Exercise Therapy", "Eccentric Exercise"],
  },
  {
    key: "tornozelo_entorse",
    label: "Tornozelo / Entorse",
    module: "ortopedica",
    patterns: [/tornozelo|entorse|instabilidade.*tornozelo|ankle sprain/i],
    englishTerms: '("ankle injuries"[MeSH Terms] OR "ankle sprain"[Title/Abstract] OR "chronic ankle instability"[Title/Abstract])',
    europeTerms: '("ankle sprain" OR "chronic ankle instability")',
    meshTerms: ["Ankle Injuries", "Proprioception", "Exercise Therapy"],
  },
  {
    key: "pos_op_orto",
    label: "Pós-Operatório Ortopédico",
    module: "ortopedica",
    patterns: [/pos[- ]?op|lca|ligamento cruzado|artroplastia|meniscect|reparo.*manguito|acl reconstruction|arthroplasty/i],
    englishTerms: '("anterior cruciate ligament reconstruction"[MeSH Terms] OR "arthroplasty, replacement, knee"[MeSH Terms] OR "postoperative rehabilitation"[Title/Abstract])',
    europeTerms: '("ACL reconstruction rehabilitation" OR "total knee arthroplasty physiotherapy" OR "postoperative rehabilitation")',
    meshTerms: ["Anterior Cruciate Ligament Reconstruction", "Arthroplasty, Replacement, Knee", "Rehabilitation"],
  },
  {
    key: "avc",
    label: "AVC / Hemiparesia",
    module: "neurologica",
    patterns: [/avc|ave|acidente vascular|hemipares|hemipleg|stroke/i],
    englishTerms: '("stroke rehabilitation"[MeSH Terms] OR "stroke"[MeSH Terms] OR "hemiparesis"[Title/Abstract])',
    europeTerms: '("stroke rehabilitation" OR "post-stroke physiotherapy")',
    meshTerms: ["Stroke Rehabilitation", "Gait", "Postural Balance"],
  },
  {
    key: "parkinson",
    label: "Doença de Parkinson",
    module: "neurologica",
    patterns: [/parkinson|freezing|bradicines|rigidez/i],
    englishTerms: '("parkinson disease"[MeSH Terms] OR "parkinson disease"[Title/Abstract])',
    europeTerms: '("Parkinson disease" AND ("physiotherapy" OR "rehabilitation" OR "cueing"))',
    meshTerms: ["Parkinson Disease", "Physical Therapy Modalities", "Gait Disorders, Neurologic"],
  },
  {
    key: "esclerose_multipla",
    label: "Esclerose Múltipla",
    module: "neurologica",
    patterns: [/esclerose multipla|multiple sclerosis/i],
    englishTerms: '("multiple sclerosis"[MeSH Terms] OR "multiple sclerosis"[Title/Abstract])',
    europeTerms: '("multiple sclerosis") AND ("rehabilitation" OR "physiotherapy" OR "exercise")',
    meshTerms: ["Multiple Sclerosis", "Rehabilitation", "Exercise Therapy"],
  },
  {
    key: "lesao_medular",
    label: "Lesão Medular",
    module: "neurologica",
    patterns: [/lesao medular|spinal cord injury|raquimedular|parapleg|tetrapleg/i],
    englishTerms: '("spinal cord injuries"[MeSH Terms] OR "spinal cord injury"[Title/Abstract])',
    europeTerms: '("spinal cord injury") AND ("rehabilitation" OR "physiotherapy" OR "locomotor")',
    meshTerms: ["Spinal Cord Injuries", "Rehabilitation", "Physical Therapy Modalities"],
  },
  {
    key: "dpoc",
    label: "DPOC / Reabilitação Pulmonar",
    module: "cardioRespiratoria",
    patterns: [/dpoc|copd|enfisema|bronquite cronica|pulmonar|dispneia/i],
    englishTerms: '("pulmonary disease, chronic obstructive"[MeSH Terms] OR "COPD"[Title/Abstract] OR "pulmonary rehabilitation"[Title/Abstract])',
    europeTerms: '("COPD" OR "chronic obstructive pulmonary disease" OR "pulmonary rehabilitation")',
    meshTerms: ["Pulmonary Disease, Chronic Obstructive", "Pulmonary Rehabilitation", "Breathing Exercises"],
  },
  {
    key: "asma",
    label: "Asma",
    module: "cardioRespiratoria",
    patterns: [/asma|asthma|broncoespasmo/i],
    englishTerms: '("asthma"[MeSH Terms] OR "asthma"[Title/Abstract])',
    europeTerms: '("asthma" AND ("breathing exercises" OR "pulmonary rehabilitation" OR "GINA"))',
    meshTerms: ["Asthma", "Breathing Exercises", "Exercise Therapy"],
  },
  {
    key: "insuficiencia_cardiaca",
    label: "Insuficiência Cardíaca / Reabilitação Cardíaca",
    module: "cardioRespiratoria",
    patterns: [/insuficiencia cardiaca|heart failure|cardiac|coronari|infarto|iam|pos[- ]?infarto/i],
    englishTerms: '("heart failure"[MeSH Terms] OR "cardiac rehabilitation"[MeSH Terms] OR "heart failure"[Title/Abstract])',
    europeTerms: '("heart failure" OR "cardiac rehabilitation")',
    meshTerms: ["Heart Failure", "Cardiac Rehabilitation", "Exercise Therapy"],
  },
  {
    key: "incontinencia_urinaria",
    label: "Incontinência Urinária",
    module: "uroginecologica",
    patterns: [/incontinencia urinaria|assoalho pelvico|urinary incontinence|pelvic floor|perda urinaria/i],
    englishTerms: '("urinary incontinence"[MeSH Terms] OR "pelvic floor"[Title/Abstract])',
    europeTerms: '("urinary incontinence") AND ("pelvic floor muscle training" OR "physiotherapy")',
    meshTerms: ["Urinary Incontinence", "Pelvic Floor", "Exercise Therapy"],
  },
  {
    key: "cancer_mama_linfedema",
    label: "Câncer de Mama / Linfedema",
    module: "oncologica",
    patterns: [/cancer de mama|linfedema|breast cancer|lymphedema|mastectom/i],
    englishTerms: '("breast neoplasms"[MeSH Terms] OR "lymphedema"[MeSH Terms])',
    europeTerms: '("breast cancer" OR "lymphedema") AND ("physiotherapy" OR "rehabilitation")',
    meshTerms: ["Breast Neoplasms", "Lymphedema", "Physical Therapy Modalities"],
  },
  {
    key: "fibromialgia",
    label: "Fibromialgia / Dor Crônica",
    module: "reumatologica",
    patterns: [/fibromialgia|dor cronica|fibromyalgia|chronic pain|dor generalizada/i],
    englishTerms: '("fibromyalgia"[MeSH Terms] OR "chronic pain"[MeSH Terms])',
    europeTerms: '("fibromyalgia" OR "chronic widespread pain") AND ("exercise" OR "physiotherapy")',
    meshTerms: ["Fibromyalgia", "Chronic Pain", "Exercise Therapy"],
  },
  {
    key: "neuropatia_diabetica",
    label: "Neuropatia Diabética",
    module: "neurologica",
    patterns: [/neuropatia diabetica|diabetic neuropath|pe diabetico/i],
    englishTerms: '("diabetic neuropathies"[MeSH Terms] OR "diabetic neuropathy"[Title/Abstract])',
    europeTerms: '("diabetic neuropathy") AND ("exercise" OR "physiotherapy" OR "balance")',
    meshTerms: ["Diabetic Neuropathies", "Exercise Therapy", "Postural Balance"],
  },
];

export const TRACKED_FREQUENT_CONDITIONS = Object.freeze(
  CONDITION_MAPPINGS.map((c) => ({
    key: c.key,
    label: c.label,
    module: c.module,
  }))
);

const MODULE_REHAB_FILTER = {
  ortopedica: '("physical therapy modalities"[MeSH Terms] OR "physiotherapy"[Title/Abstract] OR "exercise therapy"[Title/Abstract] OR "manual therapy"[Title/Abstract] OR "rehabilitation"[Title/Abstract])',
  neurologica: '("neurological rehabilitation"[MeSH Terms] OR "physical therapy modalities"[MeSH Terms] OR "physiotherapy"[Title/Abstract] OR "gait training"[Title/Abstract] OR "rehabilitation"[Title/Abstract])',
  cardioRespiratoria: '("cardiac rehabilitation"[MeSH Terms] OR "pulmonary rehabilitation"[Title/Abstract] OR "respiratory therapy"[MeSH Terms] OR "inspiratory muscle training"[Title/Abstract] OR "physiotherapy"[Title/Abstract])',
};

const PUBMED_QUALITY_FILTER =
  '("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Randomized Controlled Trial"[Publication Type] OR "Practice Guideline"[Publication Type] OR "Guideline"[Publication Type]) ' +
  'NOT ("Case Reports"[Publication Type] OR "Editorial"[Publication Type] OR "Letter"[Publication Type] OR "Comment"[Publication Type] OR "Preprint"[Publication Type] OR "Retracted Publication"[Publication Type])';

const EXCLUDED_TERM_REGEX = /\b(preprint|medrxiv|biorxiv|case report|case series|animal model|murine|rats|mice|in vitro|cadaver|cadaveric|retracted|retraction|erratum|protocol only|study protocol)\b/i;

const EVIDENCE_RANK_WEIGHT = {
  "Clinical Practice Guideline": 100,
  "Cochrane Systematic Review": 92,
  "Systematic Review": 85,
  "Meta-Analysis": 85,
  "Randomized Controlled Trial": 72,
};

const CURATED_CACHE_KEY = "sasyra_evidence_curated_cache_v1";
const CURATED_CACHE_MAX_ITEMS = 120;

function hasStorage() {
  return typeof localStorage !== "undefined";
}

function stripHtmlTags(v = "") {
  return String(v || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/<[^>]*$/g, "")
    .replace(/<\/?[a-z0-9_:-]*$/gi, "")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function norm(v = "") {
  return stripHtmlTags(v)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function buildStructuredClinicalQuery({
  moduleId = "ortopedica",
  queixa = "",
  contextText = "",
  snapshot = null,
  appliedScales = [],
  redFlags = [],
} = {}) {
  const combined = `${queixa || ""} ${contextText || ""} ${snapshot?.conditions?.[0]?.label || ""}`.trim();
  const matched = CONDITION_MAPPINGS.find((m) => m.patterns.some((re) => re.test(combined)));

  const conditionKey = matched?.key || null;
  const englishConditionTerms = matched?.englishTerms ||
    (queixa ? `("${String(queixa).replace(/"/g, "").slice(0, 80)}"[Title/Abstract])` : '("physical therapy"[Title/Abstract])');
  const europeCondition = matched?.europeTerms ||
    (queixa ? `"${String(queixa).replace(/"/g, "").slice(0, 80)}"` : '"physical therapy"');
  const meshTerms = matched?.meshTerms || ["Physical Therapy Modalities", "Rehabilitation"];

  const modFilter = MODULE_REHAB_FILTER[moduleId] || MODULE_REHAB_FILTER.ortopedica;
  const pubmedQuery = `${englishConditionTerms} AND ${modFilter} AND ${PUBMED_QUALITY_FILTER}`;
  const europePmcQuery = `${europeCondition} AND (physiotherapy OR rehabilitation OR "exercise therapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Randomized Controlled Trial" OR PUB_TYPE:"Practice Guideline") NOT (PUB_TYPE:"Case Reports" OR PUB_TYPE:"Preprint")`;

  const evaMatch = combined.match(/EVA[^0-9]*([0-9]{1,2})/i);
  const painIntensity = evaMatch ? `${evaMatch[1]}/10` : null;
  const irritability = painIntensity && Number(evaMatch[1]) >= 7
    ? "alta"
    : /repouso|noturna|agud|irritab/i.test(combined)
      ? "moderada_alta"
      : "controlada";

  return {
    moduleId,
    conditionKey,
    conditionLabel: matched?.label || (queixa ? queixa.slice(0, 60) : "Condição Geral"),
    bodyRegion: matched?.label || null,
    symptomDuration: /cr[oô]nic|meses|anos|chronic/i.test(combined)
      ? "crônico"
      : /agud|dias|recente|acute/i.test(combined)
        ? "agudo"
        : "não informado",
    painIntensity,
    irritability,
    functionalLimitation: snapshot?.functionalLimitation || (/marcha|avd|elevar|subir|sentar|dispneia/i.test(combined) ? "limitação funcional registrada" : null),
    patientGoal: snapshot?.goal || null,
    comorbiditiesAndContraindications: Array.isArray(redFlags) && redFlags.length > 0 ? redFlags.join("; ") : null,
    candidateIntervention: moduleId === "cardioRespiratoria"
      ? "reabilitação cardiorrespiratória / exercício supervisionado / TMI"
      : moduleId === "neurologica"
        ? "treino orientado à tarefa / equilíbrio / marcha"
        : "cinesioterapia / exercício terapêutico / terapia manual",
    desiredOutcome: "dor, função, capacidade funcional e qualidade de vida",
    englishConditionTerms,
    meshTerms,
    pubmedQuery,
    europePmcQuery,
    extractedSignals: {
      hasRedFlags: Array.isArray(redFlags) && redFlags.length > 0,
      scalesCount: Array.isArray(appliedScales) ? appliedScales.length : 0,
      chronicityHint: /cr[oô]nic|meses|anos|chronic/i.test(combined)
        ? "chronic"
        : /agud|dias|recente|acute/i.test(combined)
          ? "acute"
          : "unspecified",
    },
    builtAt: new Date().toISOString(),
  };
}

function classifyStudyType(pubTypes = [], title = "", journal = "") {
  const joined = `${(pubTypes || []).join(" ")} ${title} ${journal}`.toLowerCase();
  if (/cochrane database/.test(joined)) return "Cochrane Systematic Review";
  if (/practice guideline|guideline/.test(joined)) return "Clinical Practice Guideline";
  if (/meta-analysis/.test(joined)) return "Meta-Analysis";
  if (/systematic review/.test(joined)) return "Systematic Review";
  if (/randomized controlled trial|randomised controlled trial/.test(joined)) return "Randomized Controlled Trial";
  return null;
}

export function evaluateAndNormalizeLiveRecord(raw, { moduleId = "ortopedica", conditionKey = null, currentYear = new Date().getFullYear() } = {}) {
  if (!raw || typeof raw !== "object") return { accepted: false, reason: "invalid_object" };

  const title = stripHtmlTags(raw.title || "");
  const journal = stripHtmlTags(raw.journal || "");
  const pmid = raw.pmid ? String(raw.pmid).trim() : null;
  const doi = raw.doi ? String(raw.doi).trim().toLowerCase() : null;
  const pedroId = raw.pedroId ? String(raw.pedroId).trim() : null;
  const pubTypes = Array.isArray(raw.pubTypes) ? raw.pubTypes : (raw.studyType ? [raw.studyType] : []);

  if (!pmid && !doi && !pedroId) {
    return { accepted: false, reason: "missing_verifiable_id" };
  }
  if (!title || EXCLUDED_TERM_REGEX.test(`${title} ${pubTypes.join(" ")}`)) {
    return { accepted: false, reason: "excluded_design_or_retracted_or_animal" };
  }

  const studyType = classifyStudyType(pubTypes, title, journal);
  if (!studyType) {
    return { accepted: false, reason: "weak_or_unclassified_study_type" };
  }

  if (raw.pedroScore != null && Number(raw.pedroScore) < 8) {
    return { accepted: false, reason: "pedro_score_below_8" };
  }

  const yearNum = Number(raw.year) || 0;
  const isClassicException = studyType === "Clinical Practice Guideline" || studyType === "Cochrane Systematic Review";
  if (yearNum > 0 && yearNum < currentYear - 10 && !isClassicException && !raw.recencyExceptionReason) {
    return { accepted: false, reason: "outdated_gt_10_years" };
  }

  const idToken = pmid ? `PMID-${pmid}` : (pedroId ? `PEDRO-${pedroId}` : `DOI-${doi.replace(/[^a-z0-9]/gi, "").slice(0, 12)}`);
  const normalized = {
    id: raw.id || `EV-LIVE-${idToken}`,
    base: studyType === "Cochrane Systematic Review" ? "Cochrane" : (raw.source === "EuropePMC" ? "EuropePMC" : "PubMed"),
    sourceChannel: raw.source || (studyType === "Cochrane Systematic Review" ? "PubMed/EuropePMC" : "PubMed"),
    title,
    authors: stripHtmlTags(raw.authors || "Autores indexados"),
    year: yearNum || currentYear,
    journal: journal || "Periódico indexado",
    doi,
    pmid,
    pedroId,
    baseId: pmid || doi || pedroId,
    url: pmid
      ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`
      : `https://doi.org/${doi}`,
    studyType,
    population: stripHtmlTags(raw.population || "População clínica compatível"),
    condition: stripHtmlTags(raw.condition || conditionKey || "Condição fisioterapêutica"),
    intervention: stripHtmlTags(raw.intervention || "Intervenção fisioterapêutica baseada em evidência"),
    comparator: stripHtmlTags(raw.comparator || "Comparador clínico / controle"),
    outcomes: stripHtmlTags(raw.outcomes || "Dor, função e desfechos clínicos"),
    sasyraModules: [moduleId],
    conditionKeys: conditionKey ? [conditionKey] : [],
    keywords: [],
    pedroScore: raw.pedroScore ?? null,
    grade: studyType === "Clinical Practice Guideline" ? "Diretriz/Consenso" : (studyType === "Randomized Controlled Trial" && raw.pedroScore == null ? "ECR (score PEDro não disponível na API)" : "Alta qualidade metodológica"),
    riskOfBias: studyType === "Randomized Controlled Trial" && raw.pedroScore == null ? "Verificar RoB integral (metadado PubMed/EuropePMC)" : "Baixo risco / revisão estruturada",
    limitations: stripHtmlTags(raw.limitations || (raw.isOpenAccess ? "Metadados ao vivo (Open Access)" : "Metadados recuperados em tempo real; texto integral sujeito à licença do periódico.")),
    includedAt: new Date().toISOString().slice(0, 10),
    lastVerifiedAt: new Date().toISOString().slice(0, 10),
    status: "approved",
    isLive: true,
    summarySnippet: stripHtmlTags(raw.summarySnippet || `${studyType} (${yearNum || currentYear}) indexado em ${journal || "PubMed/Europe PMC"}.`),
  };

  return { accepted: true, record: normalized, reason: "approved_gold_standard" };
}

export function rankEvidenceRecords(records = [], { conditionText = "", conditionKey = null } = {}) {
  const queryNorm = norm(conditionText);
  const tokens = queryNorm.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
  const currentYear = new Date().getFullYear();

  return [...(records || [])]
    .map((r) => {
      let score = EVIDENCE_RANK_WEIGHT[r.studyType] || 65;
      if (r.pedroScore != null && Number(r.pedroScore) >= 8) {
        score += Number(r.pedroScore) * 1.5;
      }
      const age = Math.max(0, currentYear - (Number(r.year) || 2015));
      score += Math.max(0, 15 - age);
      if (conditionKey && Array.isArray(r.conditionKeys) && r.conditionKeys.includes(conditionKey)) {
        score += 20;
      }
      const hay = norm(`${r.title} ${r.condition} ${r.intervention} ${(r.keywords || []).join(" ")}`);
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 2;
      }
      return { record: r, rankScore: score };
    })
    .sort((a, b) => b.rankScore - a.rankScore)
    .map((item) => item.record);
}

export async function fetchPubMedLive(query, { maxResults = 6, timeoutMs = 4000, fetchFn = fetch } = {}) {
  const searchUrl =
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=${maxResults}&tool=sasyra_clinical&term=${encodeURIComponent(query)}`;
  const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(searchUrl, ac ? { signal: ac.signal } : undefined);
    if (!res?.ok) throw new Error(`PubMed esearch HTTP ${res?.status}`);
    const data = await res.json();
    const ids = data?.esearchresult?.idlist || [];
    if (ids.length === 0) return [];

    const sumUrl =
      `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&tool=sasyra_clinical&id=${ids.join(",")}`;
    const sumRes = await fetchFn(sumUrl, ac ? { signal: ac.signal } : undefined);
    if (!sumRes?.ok) throw new Error(`PubMed esummary HTTP ${sumRes?.status}`);
    const sumData = await sumRes.json();
    const resultMap = sumData?.result || {};

    return ids
      .map((pmid) => {
        const doc = resultMap[pmid];
        if (!doc) return null;
        const articleIds = Array.isArray(doc.articleids) ? doc.articleids : [];
        const doiObj = articleIds.find((a) => a.idtype === "doi");
        const authors = Array.isArray(doc.authors) ? doc.authors.slice(0, 4).map((a) => a.name).join(", ") : "";
        return {
          source: "PubMed",
          pmid: String(pmid),
          doi: doiObj?.value || null,
          title: doc.title || "",
          authors,
          journal: doc.fulljournalname || doc.source || "",
          year: Number(String(doc.pubdate || "").slice(0, 4)) || null,
          pubTypes: Array.isArray(doc.pubtype) ? doc.pubtype : [],
        };
      })
      .filter(Boolean);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchEuropePmcLive(query, { maxResults = 6, timeoutMs = 4000, fetchFn = fetch } = {}) {
  const url =
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&resultType=core&pageSize=${maxResults}`;
  const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(url, ac ? { signal: ac.signal } : undefined);
    if (!res?.ok) throw new Error(`Europe PMC HTTP ${res?.status}`);
    const data = await res.json();
    const rows = data?.resultList?.result || [];
    return rows.map((r) => ({
      source: "EuropePMC",
      pmid: r.pmid ? String(r.pmid) : null,
      doi: r.doi ? String(r.doi) : null,
      title: stripHtmlTags(r.title || ""),
      authors: stripHtmlTags(r.authorString || ""),
      journal: stripHtmlTags(r.journalTitle || ""),
      year: Number(r.pubYear) || null,
      pubTypes: Array.isArray(r.pubTypeList?.pubType) ? r.pubTypeList.pubType : (r.pubType ? [r.pubType] : []),
      isOpenAccess: r.isOpenAccess === "Y",
      summarySnippet: r.abstractText ? stripHtmlTags(r.abstractText).slice(0, 260) : undefined,
    }));
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function executeLiveEvidenceSearch({
  moduleId = "ortopedica",
  queixa = "",
  contextText = "",
  snapshot = null,
  appliedScales = [],
  redFlags = [],
  fetchFn = typeof fetch === "function" ? fetch : null,
  timeoutMs = 4000,
  maxPerSource = 5,
} = {}) {
  const queryInfo = buildStructuredClinicalQuery({
    moduleId,
    queixa,
    contextText,
    snapshot,
    appliedScales,
    redFlags,
  });

  if (!fetchFn) {
    return {
      queryInfo,
      approvedRecords: [],
      excludedRecords: [],
      basesQueried: [],
      errors: ["fetch_unavailable"],
    };
  }

  const basesQueried = ["PubMed (NCBI E-utilities)", "Europe PMC"];
  const errors = [];
  const rawResults = [];

  const [pmSettled, epSettled] = await Promise.allSettled([
    fetchPubMedLive(queryInfo.pubmedQuery, { maxResults: maxPerSource, timeoutMs, fetchFn }),
    fetchEuropePmcLive(queryInfo.europePmcQuery, { maxResults: maxPerSource, timeoutMs, fetchFn }),
  ]);

  if (pmSettled.status === "fulfilled") rawResults.push(...pmSettled.value);
  else errors.push(`PubMed: ${pmSettled.reason?.message || "timeout"}`);

  if (epSettled.status === "fulfilled") rawResults.push(...epSettled.value);
  else errors.push(`EuropePMC: ${epSettled.reason?.message || "timeout"}`);

  const seenKeys = new Set();
  const approvedRecords = [];
  const excludedRecords = [];

  for (const raw of rawResults) {
    const dedupeKey = raw.pmid ? `pmid:${raw.pmid}` : (raw.doi ? `doi:${String(raw.doi).toLowerCase()}` : null);
    if (dedupeKey && seenKeys.has(dedupeKey)) continue;
    if (dedupeKey) seenKeys.add(dedupeKey);

    const evaluated = evaluateAndNormalizeLiveRecord(raw, {
      moduleId,
      conditionKey: queryInfo.conditionKey,
    });
    if (evaluated.accepted) {
      approvedRecords.push(evaluated.record);
    } else {
      excludedRecords.push({
        title: raw.title || "(sem título)",
        pmid: raw.pmid || null,
        doi: raw.doi || null,
        source: raw.source || "Live",
        reason: evaluated.reason,
        status: "excluded",
      });
    }
  }

  const ranked = rankEvidenceRecords(approvedRecords, {
    conditionText: `${queixa} ${contextText}`,
    conditionKey: queryInfo.conditionKey,
  });

  return {
    queryInfo,
    approvedRecords: ranked,
    excludedRecords,
    basesQueried,
    errors,
  };
}

function normalizeTitleKey(title = "") {
  return norm(title).replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120);
}

export function readCuratedEvidenceCache() {
  if (!hasStorage()) return [];
  try {
    const raw = localStorage.getItem(CURATED_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.records) ? parsed.records : [];
  } catch {
    return [];
  }
}

export function readCuratedCacheMetadata() {
  if (!hasStorage()) return { updatedAt: null, history: [], excludedLog: [] };
  try {
    const raw = localStorage.getItem(CURATED_CACHE_KEY);
    if (!raw) return { updatedAt: null, history: [], excludedLog: [] };
    const parsed = JSON.parse(raw);
    return {
      updatedAt: parsed?.updatedAt || null,
      libraryVersion: parsed?.libraryVersion || null,
      history: Array.isArray(parsed?.history) ? parsed.history : [],
      excludedLog: Array.isArray(parsed?.excludedLog) ? parsed.excludedLog : [],
    };
  } catch {
    return { updatedAt: null, history: [], excludedLog: [] };
  }
}

export function rollbackCuratedCache() {
  if (!hasStorage()) return { ok: false, recordsCount: 0 };
  try {
    const raw = localStorage.getItem(CURATED_CACHE_KEY);
    if (!raw) return { ok: false, recordsCount: 0 };
    const parsed = JSON.parse(raw);
    const history = Array.isArray(parsed?.history) ? parsed.history : [];
    const previous = history.pop();
    if (!previous) return { ok: false, recordsCount: (parsed?.records || []).length };
    localStorage.setItem(
      CURATED_CACHE_KEY,
      JSON.stringify({
        updatedAt: new Date().toISOString(),
        libraryVersion: previous.libraryVersion || parsed?.libraryVersion,
        records: previous.records || [],
        excludedLog: previous.excludedLog || [],
        history,
      })
    );
    return { ok: true, recordsCount: (previous.records || []).length };
  } catch {
    return { ok: false, recordsCount: 0 };
  }
}

export function saveApprovedRecordsToCuratedCache({
  queryInfo,
  approvedRecords = [],
  excludedRecords = [],
  existingBaseRecords = [],
  libraryVersion = "2026.12.29-v4",
} = {}) {
  if (!hasStorage()) return { added: 0, skippedExistingInBase: 0, total: 0 };
  try {
    const rawExisting = localStorage.getItem(CURATED_CACHE_KEY);
    const parsedExisting = rawExisting ? JSON.parse(rawExisting) : {};
    const existing = Array.isArray(parsedExisting?.records) ? parsedExisting.records : [];
    const history = Array.isArray(parsedExisting?.history) ? parsedExisting.history : [];

    const byKey = new Map();
    const seenTitles = new Set();
    const registerItem = (item) => {
      if (!item) return;
      if (item.pmid) byKey.set(`pmid:${item.pmid}`, item);
      if (item.doi) byKey.set(`doi:${String(item.doi).toLowerCase()}`, item);
      if (item.pedroId) byKey.set(`pedro:${item.pedroId}`, item);
      const nt = normalizeTitleKey(item.title);
      if (nt) seenTitles.add(nt);
    };

    const baseKeys = new Set();
    const baseTitles = new Set();
    for (const b of existingBaseRecords || []) {
      if (!b) continue;
      if (b.pmid) baseKeys.add(`pmid:${b.pmid}`);
      if (b.doi) baseKeys.add(`doi:${String(b.doi).toLowerCase()}`);
      if (b.pedroId) baseKeys.add(`pedro:${b.pedroId}`);
      const nt = normalizeTitleKey(b.title);
      if (nt) baseTitles.add(nt);
    }

    for (const item of existing) registerItem(item);

    let added = 0;
    let skippedExistingInBase = 0;
    let skippedAlreadyInDynamicCache = 0;
    for (const rec of approvedRecords) {
      if (!rec || rec.status !== "approved" || (!rec.pmid && !rec.doi && !rec.pedroId)) continue;
      if (queryInfo?.moduleId && Array.isArray(rec.sasyraModules) && !rec.sasyraModules.includes(queryInfo.moduleId)) {
        continue;
      }
      const pKey = rec.pmid ? `pmid:${rec.pmid}` : null;
      const dKey = rec.doi ? `doi:${String(rec.doi).toLowerCase()}` : null;
      const peKey = rec.pedroId ? `pedro:${rec.pedroId}` : null;
      const nt = normalizeTitleKey(rec.title);

      if ((pKey && baseKeys.has(pKey)) || (dKey && baseKeys.has(dKey)) || (peKey && baseKeys.has(peKey)) || (nt && baseTitles.has(nt))) {
        skippedExistingInBase++;
        continue;
      }
      if ((pKey && byKey.has(pKey)) || (dKey && byKey.has(dKey)) || (peKey && byKey.has(peKey)) || (nt && seenTitles.has(nt))) {
        skippedAlreadyInDynamicCache++;
        continue;
      }

      const key = pKey || dKey || peKey;
      byKey.set(key, {
        ...rec,
        title: stripHtmlTags(rec.title),
        summarySnippet: stripHtmlTags(rec.summarySnippet || ""),
        origin: rec.sourceChannel || rec.base || "Live",
        cachedFromQuery: queryInfo?.conditionLabel || queryInfo?.pubmedQuery || "",
        conditionKey: queryInfo?.conditionKey || rec.conditionKeys?.[0] || null,
        criteria: "gold_standard_filter (SR/MA/CPG/RCT + DOI/PMID + recency)",
        libraryVersion,
        normalizedTitle: nt,
        cachedAt: new Date().toISOString(),
      });
      if (nt) seenTitles.add(nt);
      added++;
    }

    const uniqueOut = [];
    const seenOut = new Set();
    for (const val of byKey.values()) {
      const uid = val.pmid ? `pmid:${val.pmid}` : (val.doi ? `doi:${String(val.doi).toLowerCase()}` : val.id);
      if (seenOut.has(uid)) continue;
      seenOut.add(uid);
      uniqueOut.push(val);
    }

    const nextSnapshot = {
      libraryVersion: parsedExisting?.libraryVersion || libraryVersion,
      records: existing,
      excludedLog: Array.isArray(parsedExisting?.excludedLog) ? parsedExisting.excludedLog : [],
    };
    const nextHistory = added > 0 ? [...history.slice(-4), nextSnapshot] : history;
    const merged = uniqueOut.slice(-CURATED_CACHE_MAX_ITEMS);
    const prevExcluded = Array.isArray(parsedExisting?.excludedLog) ? parsedExisting.excludedLog : [];
    const nextExcluded = [
      ...prevExcluded,
      ...(excludedRecords || []).slice(0, 20).map((ex) => ({
        ...ex,
        query: queryInfo?.conditionLabel || "",
        at: new Date().toISOString(),
      })),
    ].slice(-60);

    localStorage.setItem(
      CURATED_CACHE_KEY,
      JSON.stringify({
        updatedAt: new Date().toISOString(),
        libraryVersion,
        lastExcludedCount: nextExcluded.length,
        excludedLog: nextExcluded,
        history: nextHistory,
        records: merged,
      })
    );
    return { added, skippedExistingInBase, skippedAlreadyInDynamicCache, total: merged.length };
  } catch {
    return { added: 0, skippedExistingInBase: 0, skippedAlreadyInDynamicCache: 0, total: 0 };
  }
}

export function mergeAndDeduplicateEvidence({ liveRecords = [], cachedRecords = [], conditionText = "", conditionKey = null, limit = 6 } = {}) {
  const byKey = new Map();
  const byTitle = new Map();
  const merged = [];

  const registerRecord = (r, isLiveItem) => {
    if (!r) return;
    const pKey = r.pmid ? `pmid:${r.pmid}` : null;
    const dKey = r.doi ? `doi:${String(r.doi).toLowerCase()}` : null;
    const peKey = r.pedroId ? `pedro:${r.pedroId}` : null;
    const nt = normalizeTitleKey(r.title);

    const existing =
      (pKey && byKey.get(pKey)) ||
      (dKey && byKey.get(dKey)) ||
      (peKey && byKey.get(peKey)) ||
      (nt && byTitle.get(nt)) ||
      null;

    if (existing) {
      // Funde item ao vivo no registro curado sem criar duplicata nem dupla contagem
      if (isLiveItem && !existing.isLive) {
        existing.mergedWithLive = true;
        existing.liveSourceChannel = r.sourceChannel || r.base || "Live";
      }
      return;
    }

    const copy = { ...r };
    if (pKey) byKey.set(pKey, copy);
    if (dKey) byKey.set(dKey, copy);
    if (peKey) byKey.set(peKey, copy);
    if (nt) byTitle.set(nt, copy);
    merged.push(copy);
  };

  // Prioriza registros curados primeiro para que o item ao vivo com mesmo PMID/DOI se funda a ele
  for (const r of cachedRecords || []) registerRecord(r, false);
  for (const r of liveRecords || []) registerRecord(r, true);

  return rankEvidenceRecords(merged, { conditionText, conditionKey }).slice(0, limit);
}
