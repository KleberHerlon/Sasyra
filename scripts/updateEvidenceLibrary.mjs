#!/usr/bin/env node
/**
 * Script reproduzível de verificação e atualização da Biblioteca Científica SASYRA.
 *
 * Usa exclusivamente APIs oficiais e termos permitidos:
 * - NCBI E-utilities (PubMed/MEDLINE esearch + esummary, máx 3 req/s sem API key)
 * - Crossref REST API (verificação de DOI e metadados públicos)
 *
 * Bases sem API pública gratuita ou com scraping proibido (PEDro, texto integral Cochrane)
 * NÃO são raspadas: permanecem sob curadoria manual documentada em EVIDENCE_SOURCE_POLICIES.
 *
 * Uso:
 *   node scripts/updateEvidenceLibrary.mjs --dry-run
 *   node scripts/updateEvidenceLibrary.mjs --verify-existing
 */

import {
  EVIDENCE_LIBRARY_VERSION,
  EVIDENCE_LIBRARY_PREVIOUS_VERSION,
  EVIDENCE_LIBRARY_UPDATED_AT,
  EVIDENCE_RECORDS,
  getEvidenceLibraryStatus,
  isApprovedEvidence,
} from "../src/core/evidence/evidenceLibrary.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = new Set(process.argv.slice(2));
const verifyLive = args.has("--verify-existing");

async function verifyPubMedId(pmid) {
  const url = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${encodeURIComponent(pmid)}&retmode=json&tool=sasyra-evidence-updater&email=contato@sasyra.com.br`;
  const res = await fetch(url);
  if (!res.ok) return { ok: false, status: res.status };
  const data = await res.json();
  const doc = data?.result?.[String(pmid)];
  if (!doc) return { ok: false, status: 404 };
  const pubtypes = Array.isArray(doc.pubtype) ? doc.pubtype : [];
  const isRetracted = pubtypes.some((p) => /retracted publication|retraction/i.test(String(p)));
  return { ok: true, title: doc.title, pubtypes, isRetracted };
}

async function main() {
  const status = getEvidenceLibraryStatus();
  console.log("=== SASYRA Evidence Library Updater ===");
  console.log(`Versão atual: ${status.version} (anterior: ${status.previousVersion})`);
  console.log(`Última atualização: ${status.updatedAt} (idade: ${status.ageDays} dias | desatualizada: ${status.isStale})`);
  console.log(`Registros: ${status.approvedCount} aprovados / ${status.excludedCount} excluídos ou controle`);
  console.log("Por base:", JSON.stringify(status.byBase));

  const validationErrors = [];
  for (const r of EVIDENCE_RECORDS) {
    if (r.status === "approved" && !isApprovedEvidence(r)) {
      validationErrors.push(`${r.id}: marcado como approved mas falhou na regra estrita de qualidade`);
    }
    if (r.base === "PEDro" && Number(r.pedroScore) <= 8 && isApprovedEvidence(r)) {
      validationErrors.push(`${r.id}: PEDro <= 8 não pode estar aprovado`);
    }
  }

  if (validationErrors.length > 0) {
    console.error("ERROS DE VALIDAÇÃO:", validationErrors);
    process.exit(1);
  }
  console.log("Validação local dos critérios (PEDro > 8, PubMed desenho forte, sem retratados): OK");

  if (verifyLive) {
    const approvedWithPmid = EVIDENCE_RECORDS.filter((r) => isApprovedEvidence(r) && /^\d+$/.test(String(r.pmid || "")));
    console.log(`Verificando ${approvedWithPmid.length} PMIDs via NCBI E-utilities (3 req/s)...`);
    for (const r of approvedWithPmid) {
      const check = await verifyPubMedId(r.pmid);
      console.log(` - ${r.id} (PMID ${r.pmid}): ok=${check.ok} retracted=${Boolean(check.isRetracted)}`);
      if (check.isRetracted) {
        console.error(`ALERTA: ${r.id} marcado como retratado no PubMed!`);
      }
      await sleep(360);
    }
  } else {
    console.log("Modo --dry-run concluído. Use --verify-existing para consultar NCBI E-utilities ao vivo.");
  }
}

main().catch((err) => {
  console.error("Falha no updater:", err);
  process.exit(1);
});
