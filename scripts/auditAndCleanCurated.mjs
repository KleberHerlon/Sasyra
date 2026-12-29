#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CURATED_EXPANDED_RECORDS } from "../src/core/evidence/curatedEvidenceExpanded.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, "../src/core/evidence/curatedEvidenceExpanded.js");

function stripHtml(v = "") {
  return String(v || "")
    .replace(/<[^>]*>/g, " ")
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
  return stripHtml(v)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function tokenSet(title = "") {
  return new Set(
    norm(title)
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 4)
  );
}

function jaccard(aSet, bSet) {
  if (!aSet.size || !bSet.size) return 0;
  let inter = 0;
  for (const x of aSet) if (bSet.has(x)) inter++;
  return inter / (aSet.size + bSet.size - inter);
}

const CONDITION_RULES = {
  lombalgia: {
    must: /low back|lumbar|sciatica|radiculopathy|lombalg/i,
    forbid: /cervical|neck pain|autis|type 1 diabetes/i,
  },
  cervicalgia: {
    must: /neck pain|cervical|whiplash/i,
    forbid: /lumbar spinal stenosis|low back/i,
  },
  ombro_rotador: {
    must: /shoulder|rotator cuff|subacromial|impingement|adhesive capsulitis|frozen shoulder/i,
    forbid: /knee|hip|ankle|lumbar/i,
  },
  joelho_oa: {
    must: /knee osteoarthritis|osteoarthritis.*knee|gonarthrosis/i,
    forbid: /shoulder|ankle/i,
  },
  tendinopatia: {
    must: /tendinopath|tendinitis|tendon|patellar|achilles|epicondyl|rotator cuff tendin/i,
    forbid: /arthroplasty|stroke/i,
  },
  tornozelo_entorse: {
    must: /ankle|sprain/i,
    forbid: /shoulder|knee osteoarthritis/i,
  },
  pos_op_orto: {
    must: /anterior cruciate|acl|arthroplasty|postoperative|replacement|menisc|rotator cuff repair/i,
    forbid: /stroke|parkinson|copd/i,
  },
  avc: {
    must: /stroke|cerebrovascular|hemipares|post-stroke/i,
    forbid: /autis|pediatric|children with autism/i,
  },
  parkinson: {
    must: /parkinson/i,
    forbid: /stroke|multiple sclerosis/i,
  },
  esclerose_multipla: {
    must: /multiple sclerosis/i,
    forbid: /parkinson|stroke/i,
  },
  lesao_medular: {
    must: /spinal cord injur|paraplegi|tetraplegi/i,
    forbid: /lumbar spinal stenosis|diabetes|prevalence of diabetes|decompression/i,
  },
  dpoc: {
    must: /copd|chronic obstructive pulmonary|pulmonary rehabilitation|emphysema/i,
    forbid: /asthma only|post-tb|tuberculosis/i,
  },
  asma: {
    must: /asthma/i,
    forbid: /copd|chronic obstructive|post-tb|tuberculosis/i,
  },
  insuficiencia_cardiaca: {
    must: /heart failure|cardiac rehabilitation/i,
    forbid: /copd|asthma/i,
  },
  incontinencia_urinaria: {
    must: /urinary incontinence|pelvic floor/i,
    forbid: /fecal only/i,
  },
  cancer_mama_linfedema: {
    must: /breast cancer|lymphedema|mastectomy/i,
    forbid: /prostate|lung cancer/i,
  },
  fibromialgia: {
    must: /fibromyalgia|chronic widespread pain/i,
    forbid: /low back pain|lumbar|neck pain/i,
  },
  neuropatia_diabetica: {
    must: /diabetic neuropath|diabetic peripheral neuropath|polyneuropath|diabetic foot/i,
    forbid: /hypoglycemia|type 1 diabetes.*hypoglycemia/i,
  },
};

const CURRENT_YEAR = 2026;
const RECENCY_CUTOFF = CURRENT_YEAR - 10; // 2016

function extractCochraneBase(doi = "") {
  const m = String(doi || "").match(/(CD\d{6})/i);
  return m ? m[1].toUpperCase() : null;
}

const stats = {
  before: CURATED_EXPANDED_RECORDS.length,
  removedMistagged: [],
  removedOutdated: [],
  removedDuplicates: [],
  removedSupersededCochrane: [],
};

// 1. Clean HTML + filter mistagged + filter outdated (>10y unless Guideline/Cochrane)
const stage1 = [];
for (const raw of CURATED_EXPANDED_RECORDS) {
  const rec = {
    ...raw,
    title: stripHtml(raw.title),
    authors: stripHtml(raw.authors),
    journal: stripHtml(raw.journal),
    summarySnippet: stripHtml(raw.summarySnippet),
  };
  const cKey = rec.conditionKeys?.[0];
  const rule = CONDITION_RULES[cKey];
  if (rule) {
    if (!rule.must.test(rec.title) || rule.forbid.test(rec.title)) {
      stats.removedMistagged.push({ id: rec.id, condition: cKey, title: rec.title });
      continue;
    }
  }

  const yr = Number(rec.year) || 0;
  const isClassicException = rec.studyType === "Clinical Practice Guideline" || rec.studyType === "Cochrane Systematic Review";
  if (yr < RECENCY_CUTOFF && !isClassicException) {
    stats.removedOutdated.push({ id: rec.id, year: yr, studyType: rec.studyType, title: rec.title });
    continue;
  }

  stage1.push(rec);
}

// 2. Keep newest Cochrane version per CDxxxxxx
const cochraneLatest = new Map();
for (const rec of stage1) {
  const cd = extractCochraneBase(rec.doi);
  if (!cd) continue;
  const prev = cochraneLatest.get(cd);
  if (!prev || Number(rec.year) > Number(prev.year)) {
    cochraneLatest.set(cd, rec);
  }
}

const stage2 = [];
const seenPmid = new Set();
const seenDoi = new Set();
const acceptedTokens = [];

// Sort newest first so we keep newer versions when near-duplicates appear
stage1.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));

for (const rec of stage1) {
  const cd = extractCochraneBase(rec.doi);
  if (cd && cochraneLatest.get(cd)?.pmid !== rec.pmid) {
    stats.removedSupersededCochrane.push({ id: rec.id, cd, year: rec.year, title: rec.title });
    continue;
  }

  const pmid = rec.pmid ? String(rec.pmid).trim() : null;
  const doi = rec.doi ? String(rec.doi).trim().toLowerCase() : null;
  if ((pmid && seenPmid.has(pmid)) || (doi && seenDoi.has(doi))) {
    stats.removedDuplicates.push({ id: rec.id, reason: "exact_id", title: rec.title });
    continue;
  }

  const tSet = tokenSet(rec.title);
  const nearDup = acceptedTokens.find((prev) => jaccard(tSet, prev.tokens) >= 0.82);
  if (nearDup) {
    stats.removedDuplicates.push({ id: rec.id, reason: `near_dup_of_${nearDup.id}`, title: rec.title });
    continue;
  }

  if (pmid) seenPmid.add(pmid);
  if (doi) seenDoi.add(doi);
  acceptedTokens.push({ id: rec.id, tokens: tSet });
  stage2.push(rec);
}

// Re-number clean IDs per condition
const byCond = {};
const finalRecords = [];
for (const rec of stage2) {
  const cKey = rec.conditionKeys?.[0] || "geral";
  byCond[cKey] = (byCond[cKey] || 0) + 1;
  finalRecords.push({
    ...rec,
    id: `EV-CUR-${cKey.toUpperCase()}-${String(byCond[cKey]).padStart(2, "0")}`,
  });
}

const header = `/**\n * Base Curada Expandida Verificada via PubMed E-utilities & Europe PMC (2026-12-29).\n * Auditada e limpa: sem HTML cru, sem mistagged, sem duplicados/versões superadas.\n */\n\nexport const CURATED_EXPANDED_RECORDS = Object.freeze(${JSON.stringify(finalRecords, null, 2)});\n`;
fs.writeFileSync(OUT_FILE, header, "utf8");

console.log(JSON.stringify({
  before: stats.before,
  after: finalRecords.length,
  removedMistagged: stats.removedMistagged.length,
  removedOutdated: stats.removedOutdated.length,
  removedSupersededCochrane: stats.removedSupersededCochrane.length,
  removedDuplicates: stats.removedDuplicates.length,
  byCondition: byCond,
  sampleRemovedMistagged: stats.removedMistagged.slice(0, 10),
  sampleRemovedOutdated: stats.removedOutdated.slice(0, 10),
  sampleRemovedSuperseded: stats.removedSupersededCochrane,
  sampleRemovedDuplicates: stats.removedDuplicates.slice(0, 10),
}, null, 2));
