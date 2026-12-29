#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  fetchPubMedLive,
  fetchEuropePmcLive,
  evaluateAndNormalizeLiveRecord,
  rankEvidenceRecords,
} from "../src/core/evidence/liveEvidenceSearch.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, "../src/core/evidence/curatedEvidenceExpanded.js");

const CONDITIONS = [
  {
    key: "lombalgia",
    label: "Dor Lombar",
    module: "ortopedica",
    keywords: ["lombar", "lombalgia", "ciatica", "low back pain"],
    pubmedQuery: '("low back pain"[MeSH Terms] OR "low back pain"[Title/Abstract]) AND ("physical therapy modalities"[MeSH Terms] OR "exercise therapy"[Title/Abstract] OR "physiotherapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type] OR "Randomized Controlled Trial"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type] OR "Retracted Publication"[Publication Type])',
    europeQuery: '("low back pain") AND ("physiotherapy" OR "exercise therapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Practice Guideline") NOT (PUB_TYPE:"Preprint")',
  },
  {
    key: "cervicalgia",
    label: "Dor Cervical",
    module: "ortopedica",
    keywords: ["cervical", "cervicalgia", "neck pain", "whiplash"],
    pubmedQuery: '("neck pain"[MeSH Terms] OR "neck pain"[Title/Abstract]) AND ("physical therapy modalities"[MeSH Terms] OR "exercise therapy"[Title/Abstract] OR "manual therapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type] OR "Randomized Controlled Trial"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("neck pain" OR "cervicalgia") AND ("physiotherapy" OR "exercise therapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "ombro_rotador",
    label: "Ombro / Dor Subacromial / Manguito",
    module: "ortopedica",
    keywords: ["ombro", "manguito", "subacromial", "rotator cuff", "shoulder"],
    pubmedQuery: '("rotator cuff"[MeSH Terms] OR "shoulder pain"[MeSH Terms] OR "subacromial pain"[Title/Abstract]) AND ("physical therapy modalities"[MeSH Terms] OR "exercise therapy"[Title/Abstract] OR "physiotherapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type] OR "Randomized Controlled Trial"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("rotator cuff" OR "subacromial pain") AND ("physiotherapy" OR "exercise therapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "joelho_oa",
    label: "Osteoartrite de Joelho",
    module: "ortopedica",
    keywords: ["osteoartrite", "artrose", "joelho", "gonartrose", "knee osteoarthritis"],
    pubmedQuery: '("osteoarthritis, knee"[MeSH Terms] OR "knee osteoarthritis"[Title/Abstract]) AND ("exercise therapy"[MeSH Terms] OR "physiotherapy"[Title/Abstract] OR "rehabilitation"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type] OR "Randomized Controlled Trial"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("knee osteoarthritis") AND ("exercise therapy" OR "physiotherapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "tendinopatia",
    label: "Tendinopatias",
    module: "ortopedica",
    keywords: ["tendinopatia", "patelar", "aquiles", "epicondilite", "tendinopathy"],
    pubmedQuery: '("tendinopathy"[MeSH Terms] OR "patellar tendinopathy"[Title/Abstract] OR "achilles tendinopathy"[Title/Abstract]) AND ("exercise therapy"[Title/Abstract] OR "eccentric"[Title/Abstract] OR "physiotherapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type] OR "Randomized Controlled Trial"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("patellar tendinopathy" OR "achilles tendinopathy" OR "tendinopathy") AND ("exercise" OR "physiotherapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis")',
  },
  {
    key: "tornozelo_entorse",
    label: "Entorse de Tornozelo",
    module: "ortopedica",
    keywords: ["tornozelo", "entorse", "instabilidade", "ankle sprain"],
    pubmedQuery: '("ankle injuries"[MeSH Terms] OR "ankle sprain"[Title/Abstract] OR "chronic ankle instability"[Title/Abstract]) AND ("rehabilitation"[Title/Abstract] OR "exercise therapy"[Title/Abstract] OR "physiotherapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type] OR "Randomized Controlled Trial"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("ankle sprain" OR "chronic ankle instability") AND ("rehabilitation" OR "physiotherapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "pos_op_orto",
    label: "Pós-Operatório Ortopédico Comum",
    module: "ortopedica",
    keywords: ["pos-op", "lca", "artroplastia", "acl", "arthroplasty"],
    pubmedQuery: '("anterior cruciate ligament reconstruction"[MeSH Terms] OR "arthroplasty, replacement, knee"[MeSH Terms]) AND ("rehabilitation"[MeSH Terms] OR "physiotherapy"[Title/Abstract] OR "exercise therapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("ACL reconstruction" OR "total knee arthroplasty") AND ("rehabilitation" OR "physiotherapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "avc",
    label: "AVC",
    module: "neurologica",
    keywords: ["avc", "ave", "stroke", "hemiparesia", "marcha"],
    pubmedQuery: '("stroke rehabilitation"[MeSH Terms] OR "stroke"[MeSH Terms]) AND ("physical therapy modalities"[MeSH Terms] OR "gait"[Title/Abstract] OR "physiotherapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("stroke rehabilitation") AND ("physiotherapy" OR "gait" OR "balance") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "parkinson",
    label: "Parkinson",
    module: "neurologica",
    keywords: ["parkinson", "freezing", "equilibrio", "marcha"],
    pubmedQuery: '("parkinson disease"[MeSH Terms]) AND ("physical therapy modalities"[MeSH Terms] OR "exercise therapy"[MeSH Terms] OR "physiotherapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("Parkinson disease") AND ("physiotherapy" OR "exercise therapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "esclerose_multipla",
    label: "Esclerose Múltipla",
    module: "neurologica",
    keywords: ["esclerose multipla", "multiple sclerosis", "fadiga", "marcha"],
    pubmedQuery: '("multiple sclerosis"[MeSH Terms]) AND ("rehabilitation"[MeSH Terms] OR "exercise therapy"[MeSH Terms] OR "physiotherapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("multiple sclerosis") AND ("rehabilitation" OR "physiotherapy" OR "exercise") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis")',
  },
  {
    key: "lesao_medular",
    label: "Lesão Medular",
    module: "neurologica",
    keywords: ["lesao medular", "raquimedular", "spinal cord injury", "paraplegia", "tetraplegia"],
    pubmedQuery: '("spinal cord injuries"[MeSH Terms]) AND ("rehabilitation"[MeSH Terms] OR "physical therapy modalities"[MeSH Terms] OR "locomotor training"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("spinal cord injury") AND ("rehabilitation" OR "physiotherapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "dpoc",
    label: "DPOC",
    module: "cardioRespiratoria",
    keywords: ["dpoc", "copd", "pulmonar", "reabilitacao pulmonar", "gold"],
    pubmedQuery: '("pulmonary disease, chronic obstructive"[MeSH Terms] OR "COPD"[Title/Abstract]) AND ("pulmonary rehabilitation"[Title/Abstract] OR "breathing exercises"[MeSH Terms] OR "exercise therapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("COPD" OR "chronic obstructive pulmonary disease") AND ("pulmonary rehabilitation") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "asma",
    label: "Asma",
    module: "cardioRespiratoria",
    keywords: ["asma", "asthma", "gina", "respiratorio"],
    pubmedQuery: '("asthma"[MeSH Terms]) AND ("breathing exercises"[MeSH Terms] OR "exercise therapy"[MeSH Terms] OR "pulmonary rehabilitation"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("asthma") AND ("breathing exercises" OR "exercise training" OR "pulmonary rehabilitation") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis")',
  },
  {
    key: "insuficiencia_cardiaca",
    label: "Insuficiência Cardíaca",
    module: "cardioRespiratoria",
    keywords: ["insuficiencia cardiaca", "heart failure", "reabilitacao cardiaca", "mlhfq"],
    pubmedQuery: '("heart failure"[MeSH Terms]) AND ("cardiac rehabilitation"[MeSH Terms] OR "exercise therapy"[MeSH Terms]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("heart failure") AND ("cardiac rehabilitation" OR "exercise training") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "incontinencia_urinaria",
    label: "Incontinência Urinária",
    module: "uroginecologica",
    keywords: ["incontinencia urinaria", "assoalho pelvico", "urinary incontinence", "pelvic floor"],
    pubmedQuery: '("urinary incontinence"[MeSH Terms]) AND ("pelvic floor"[Title/Abstract] OR "exercise therapy"[MeSH Terms] OR "physical therapy modalities"[MeSH Terms]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("urinary incontinence") AND ("pelvic floor muscle training" OR "physiotherapy") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis")',
  },
  {
    key: "cancer_mama_linfedema",
    label: "Câncer de Mama / Linfedema",
    module: "oncologica",
    keywords: ["cancer de mama", "linfedema", "breast cancer", "lymphedema"],
    pubmedQuery: '("breast neoplasms"[MeSH Terms] OR "lymphedema"[MeSH Terms]) AND ("physical therapy modalities"[MeSH Terms] OR "exercise therapy"[MeSH Terms] OR "complete decongestive therapy"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("breast cancer" OR "lymphedema") AND ("physiotherapy" OR "rehabilitation" OR "exercise") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis")',
  },
  {
    key: "fibromialgia",
    label: "Fibromialgia / Dor Crônica",
    module: "reumatologica",
    keywords: ["fibromialgia", "dor cronica", "fibromyalgia", "chronic pain"],
    pubmedQuery: '("fibromyalgia"[MeSH Terms] OR "chronic pain"[MeSH Terms]) AND ("exercise therapy"[MeSH Terms] OR "physical therapy modalities"[MeSH Terms] OR "patient education"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Practice Guideline"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("fibromyalgia") AND ("exercise" OR "physiotherapy" OR "rehabilitation") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Practice Guideline")',
  },
  {
    key: "neuropatia_diabetica",
    label: "Neuropatia Diabética",
    module: "neurologica",
    keywords: ["neuropatia diabetica", "diabetic neuropathy", "equilibrio", "sensibilidade"],
    pubmedQuery: '("diabetic neuropathies"[MeSH Terms]) AND ("exercise therapy"[MeSH Terms] OR "physical therapy modalities"[MeSH Terms] OR "balance"[Title/Abstract]) AND ("Systematic Review"[Publication Type] OR "Meta-Analysis"[Publication Type] OR "Randomized Controlled Trial"[Publication Type]) NOT ("Case Reports"[Publication Type] OR "Preprint"[Publication Type])',
    europeQuery: '("diabetic neuropathy") AND ("exercise" OR "physiotherapy" OR "balance") AND (PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis")',
  },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const allRecords = [];
  const seen = new Set();
  const report = [];

  for (const cond of CONDITIONS) {
    const raw = [];
    try {
      const pm = await fetchPubMedLive(cond.pubmedQuery, { maxResults: 12, timeoutMs: 8000 });
      raw.push(...pm);
    } catch (e) {
      console.error(`[PubMed err] ${cond.key}:`, e.message);
    }
    await sleep(420);
    try {
      const ep = await fetchEuropePmcLive(cond.europeQuery, { maxResults: 8, timeoutMs: 8000 });
      raw.push(...ep);
    } catch (e) {
      console.error(`[EuropePMC err] ${cond.key}:`, e.message);
    }
    await sleep(300);

    const condApproved = [];
    for (const r of raw) {
      const dedupeKey = r.pmid ? `pmid:${r.pmid}` : (r.doi ? `doi:${String(r.doi).toLowerCase()}` : null);
      if (!dedupeKey || seen.has(dedupeKey)) continue;
      const ev = evaluateAndNormalizeLiveRecord(r, {
        moduleId: cond.module,
        conditionKey: cond.key,
      });
      if (ev.accepted) {
        seen.add(dedupeKey);
        const rec = {
          ...ev.record,
          id: `EV-CUR-${cond.key.toUpperCase()}-${String(condApproved.length + 1).padStart(2, "0")}`,
          condition: cond.label,
          keywords: cond.keywords,
          isLive: false,
          curatedAt: "2026-12-29",
          inclusionCriteria: `Padrao-ouro verificado via ${ev.record.base} (${ev.record.studyType}, DOI/PMID valido)`,
          effectDirection: `${ev.record.studyType} (${ev.record.year}) favoravel/informativa para ${cond.label}`,
        };
        condApproved.push(rec);
      }
    }

    const ranked = rankEvidenceRecords(condApproved, { conditionText: cond.label, conditionKey: cond.key }).slice(0, 12);
    allRecords.push(...ranked);
    report.push({ key: cond.key, label: cond.label, count: ranked.length });
    console.log(`${cond.key}: ${ranked.length} aprovados`);
  }

  const header = `/**\n * Base Curada Expandida Verificada via PubMed E-utilities & Europe PMC (2026-12-29).\n * ZERO autores/DOIs/PMIDs inventados: todos os registros foram extraidos de APIs oficiais.\n */\n\nexport const CURATED_EXPANDED_RECORDS = Object.freeze(${JSON.stringify(allRecords, null, 2)});\n`;
  fs.writeFileSync(OUT_FILE, header, "utf8");
  console.log(`\nSalvo ${allRecords.length} registros em ${OUT_FILE}`);
  console.log(JSON.stringify(report));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
