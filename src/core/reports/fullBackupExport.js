import { getUnifiedPatientRecord } from "../ehr/centralRecord";
import { safeReadJSON } from "../ehr/clinicalRecordStore";
import { fetchAllCloudClinicalData } from "../../data/supabaseService";
import { computeClinicalRecordHash, formatShortHash } from "../../utils/integrityHash";
import { SASYRA_LOGO_PRINT_SVG } from "../../components/SasyraLogo";
import { SITE_COMPANY, SITE_EMAILS } from "../../config/site";
import { buildSessionFieldRows, escapeHtml, extractSpecialTestsRows, formatEva, formatScaleScore, safeList, safeText, sanitizeAiForReport, stripInternalAiMarkersFromClinicalOutput } from "./reportSanitizer";

const NEUTRAL_CLINICAL_NOTE_PT = "Documento clínico sujeito à revisão técnica, validação clínica e assinatura do fisioterapeuta habilitado (CREFITO).";

function renderConsentedPhotosHtml(photos = null) {
  if (!photos || typeof photos !== "object") return "";
  if (!photos.consentSigned || photos.includeInReport === false) return "";
  const items = [];
  if (photos.beforeDataUrl) items.push(`<div><strong>Antes</strong><br/><img src="${escapeHtml(photos.beforeDataUrl)}" alt="Foto Antes" style="max-width:180px;max-height:140px;border-radius:6px;border:1px solid #cbd5e1;margin-top:4px"/></div>`);
  if (photos.afterDataUrl) items.push(`<div><strong>Depois</strong><br/><img src="${escapeHtml(photos.afterDataUrl)}" alt="Foto Depois" style="max-width:180px;max-height:140px;border-radius:6px;border:1px solid #cbd5e1;margin-top:4px"/></div>`);
  if (items.length === 0) return "";
  return `<div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:6px">${items.join("")}</div>`;
}

function formatTimestampPtBr(isoOrDate) {
  if (!isoOrDate) return "—";
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate);
  return d.toLocaleString("pt-BR");
}

function dedupeByKey(items = [], getKey) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (!item) continue;
    const key = getKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function mergePatientLists(cloudPatients = [], localPatients = []) {
  const map = new Map();
  for (const p of [...localPatients, ...cloudPatients]) {
    if (!p) continue;
    const key = p.id != null ? `id:${p.id}` : `nome:${String(p.nome || "").toLowerCase()}`;
    const prev = map.get(key) || {};
    map.set(key, { ...prev, ...p });
  }
  return Array.from(map.values());
}

/**
 * Coleta os prontuários presentes no dispositivo local (fallback síncrono).
 */
export function collectAllClinicalRecords({
  professional = null,
  patients = null,
  assessments = null,
  logs = null,
} = {}) {
  const storedAuth = safeReadJSON("sasyra_auth_user", {}) || {};
  const prof = {
    nome: professional?.nome || storedAuth?.nome || "Fisioterapeuta Responsável",
    email: professional?.email || storedAuth?.email || "",
    crefito: professional?.crefito || storedAuth?.crefito || "",
  };

  const patientList = Array.isArray(patients)
    ? patients
    : (safeReadJSON("sasyra_patients", []) || []);
  const rawAssessments = Array.isArray(assessments)
    ? assessments
    : (safeReadJSON("sasyra_assessments", []) || []);
  const rawLogs = Array.isArray(logs)
    ? logs
    : (safeReadJSON("sasyra_logs", []) || []);

  const records = patientList.map((patient) => {
    const pid = patient.id || patient.nome;
    const unified = getUnifiedPatientRecord(patient);
    const orthoAssessments = rawAssessments.filter((a) => String(a.patientId) === String(pid));
    const unifiedLogs = (unified?.specialties || []).flatMap((s) =>
      (s.logs || []).map((l) => ({ ...l, moduleId: l.moduleId || s.moduleId }))
    );
    const orthoLogs = dedupeByKey(
      [
        ...rawLogs.filter((l) => String(l.patientId) === String(pid)),
        ...unifiedLogs,
      ],
      (l) => String(l.contentHash || l.id || `${l.moduleId || ""}:${l.recordedAt || l.data || ""}:${l.evolucao || ""}`)
    );
    return {
      patient,
      unified,
      orthoAssessments,
      orthoLogs,
      moduleRecords: [],
      aiAnalyses: [],
      addenda: [],
    };
  });

  const totalAssessments = records.reduce(
    (s, r) => s + (r.orthoAssessments?.length || 0) + ((r.unified?.specialties || []).filter((sp) => sp.assessment && Object.keys(sp.assessment).length > 0).length),
    0
  );
  const totalEvolutions = records.reduce((s, r) => s + (r.orthoLogs?.length || 0), 0);

  const bundle = {
    exportedAt: new Date().toISOString(),
    source: "localStorage",
    legalBasis: "LGPD Art. 18, V (Portabilidade) · Resolução COFFITO nº 414/2012 (Guarda mínima de 5 anos)",
    company: {
      legalName: SITE_COMPANY.legalName,
      cnpj: SITE_COMPANY.cnpj,
      supportEmail: SITE_EMAILS.contact,
      privacyEmail: SITE_EMAILS.privacy,
    },
    professional: prof,
    totalPatients: records.length,
    totalAssessments,
    totalEvolutions,
    records,
  };
  bundle.bundleIntegrityHash = computeClinicalRecordHash({
    exportedAt: bundle.exportedAt,
    professional: prof,
    totalPatients: bundle.totalPatients,
    totalAssessments,
    totalEvolutions,
  });
  return bundle;
}

/**
 * Resgata 100% dos prontuários diretamente do banco de dados em nuvem (Supabase)
 * mesclando eventuais pendências locais sem qualquer bloqueio ou paywall.
 * Funciona mesmo em navegador limpo / dispositivo novo após cancelamento.
 */
export async function collectAllClinicalRecordsFromCloud({
  userId = null,
  professional = null,
  fetchCloudFn = fetchAllCloudClinicalData,
  patients = null,
  assessments = null,
  logs = null,
} = {}) {
  const storedAuth = safeReadJSON("sasyra_auth_user", {}) || {};
  const resolvedUserId = userId || professional?.id || storedAuth?.id || null;

  const cloud = resolvedUserId
    ? await fetchCloudFn(resolvedUserId).catch(() => null)
    : null;

  const lsPatients = safeReadJSON("sasyra_patients", []) || [];
  const lsAssessments = safeReadJSON("sasyra_assessments", []) || [];
  const lsLogs = safeReadJSON("sasyra_logs", []) || [];

  const localPatients = mergePatientLists(lsPatients, Array.isArray(patients) ? patients : []);
  const localAssessments = dedupeByKey(
    [...lsAssessments, ...(Array.isArray(assessments) ? assessments : [])],
    (a) => String(a.contentHash || a.id || `${a.patientId}:${a.data || a.date}:${a.queixa || ""}`)
  );
  const localLogs = dedupeByKey(
    [...lsLogs, ...(Array.isArray(logs) ? logs : [])],
    (l) => String(l.contentHash || l.id || `${l.patientId}:${l.moduleId || "ortopedica"}:${l.recordedAt || l.data || ""}`)
  );

  const prof = {
    nome: professional?.nome || cloud?.profile?.nome || storedAuth?.nome || "Fisioterapeuta Responsável",
    email: professional?.email || cloud?.profile?.email || storedAuth?.email || "",
    crefito: professional?.crefito || cloud?.profile?.crefito || storedAuth?.crefito || "",
  };

  const mergedPatients = mergePatientLists(cloud?.patients || [], localPatients);
  const mergedAssessments = dedupeByKey(
    [...(cloud?.assessments || []), ...localAssessments],
    (a) => String(a.contentHash || a.id || `${a.patientId}:${a.data || a.date}:${a.queixa || ""}`)
  );
  const mergedLogs = dedupeByKey(
    [...(cloud?.logs || []), ...localLogs],
    (l) => String(l.contentHash || l.id || `${l.patientId}:${l.moduleId || "ortopedica"}:${l.recordedAt || l.data || ""}`)
  );

  // Garante que pacientes com avaliações/logs não fiquem de fora mesmo se a lista de pacientes estiver incompleta
  const knownIds = new Set(mergedPatients.map((p) => String(p.id || p.nome)));
  for (const item of [...mergedAssessments, ...mergedLogs]) {
    const pid = item?.patientId;
    if (pid != null && !knownIds.has(String(pid))) {
      knownIds.add(String(pid));
      mergedPatients.push({ id: pid, nome: item.patientName || `Paciente ${pid}` });
    }
  }

  const cloudModuleRows = Array.isArray(cloud?.moduleData) ? cloud.moduleData : [];
  const cloudAiRows = Array.isArray(cloud?.aiAnalyses) ? cloud.aiAnalyses : [];
  const cloudAddendaRows = Array.isArray(cloud?.addenda) ? cloud.addenda : [];

  const records = mergedPatients.map((patient) => {
    const pid = patient.id || patient.nome;
    const pidStr = String(pid);
    const unified = getUnifiedPatientRecord(patient);

    const orthoAssessments = mergedAssessments
      .filter((a) => String(a.patientId) === pidStr)
      .sort((a, b) => String(b.createdAt || b.data || b.date || "").localeCompare(String(a.createdAt || a.data || a.date || "")));

    const patientModuleRows = cloudModuleRows.filter((m) => String(m.patientId) === pidStr);
    const ehrLogsFromCloud = patientModuleRows
      .filter((m) => String(m.module || "").startsWith("ehr_") && Array.isArray(m.data?.logs))
      .flatMap((m) =>
        m.data.logs.map((l) => ({
          ...l,
          moduleId: l.moduleId || m.module.replace(/^ehr_/, ""),
        }))
      );

    const unifiedLogs = (unified?.specialties || []).flatMap((s) =>
      (s.logs || []).map((l) => ({ ...l, moduleId: l.moduleId || s.moduleId }))
    );
    const orthoLogs = dedupeByKey(
      [
        ...mergedLogs.filter((l) => String(l.patientId) === pidStr),
        ...ehrLogsFromCloud,
        ...unifiedLogs,
      ],
      (l) => String(l.contentHash || l.id || `${l.moduleId || ""}:${l.recordedAt || l.data || ""}:${l.evolucao || ""}`)
    ).sort((a, b) => String(b.recordedAt || b.data || b.date || "").localeCompare(String(a.recordedAt || a.data || a.date || "")));

    const moduleRecords = patientModuleRows
      .filter((m) => !String(m.module || "").startsWith("ehr_"))
      .map((m) => ({
        module: m.module,
        updatedAt: m.updatedAt || m.data?.updatedAt || null,
        data: m.data || {},
      }));

    const aiAnalyses = cloudAiRows.filter((ai) => String(ai.patientId) === pidStr);
    const addenda = cloudAddendaRows.filter((ad) => String(ad.patientId) === pidStr);

    return {
      patient,
      unified,
      orthoAssessments,
      orthoLogs,
      moduleRecords,
      aiAnalyses,
      addenda,
    };
  });

  const totalAssessments = records.reduce(
    (sum, r) =>
      sum +
      (r.orthoAssessments?.length || 0) +
      (r.moduleRecords?.length || 0) +
      ((r.unified?.specialties || []).filter((sp) => sp.assessment && Object.keys(sp.assessment).length > 0).length),
    0
  );
  const totalEvolutions = records.reduce((sum, r) => sum + (r.orthoLogs?.length || 0), 0);

  const exportedAt = new Date().toISOString();
  const bundle = {
    exportedAt,
    source: cloud?.source === "supabase" ? "Banco de Dados em Nuvem (Supabase) + Cache Local" : "localStorage",
    legalBasis: "LGPD Art. 18, V (Portabilidade) · Resolução COFFITO nº 414/2012 (Guarda mínima de 5 anos)",
    company: {
      legalName: SITE_COMPANY.legalName,
      cnpj: SITE_COMPANY.cnpj,
      supportEmail: SITE_EMAILS.contact,
      privacyEmail: SITE_EMAILS.privacy,
    },
    professional: prof,
    totalPatients: records.length,
    totalAssessments,
    totalEvolutions,
    records,
  };

  bundle.bundleIntegrityHash = computeClinicalRecordHash({
    exportedAt,
    professional: prof,
    totalPatients: bundle.totalPatients,
    totalAssessments,
    totalEvolutions,
    records: records.map((r) => ({
      id: r.patient?.id,
      nome: r.patient?.nome,
      assessments: (r.orthoAssessments || []).map((a) => a.contentHash || a.id),
      logs: (r.orthoLogs || []).map((l) => l.contentHash || l.id),
    })),
  });

  return bundle;
}

function renderOrthoAssessmentsHtml(orthoAssessments = []) {
  if (!Array.isArray(orthoAssessments) || orthoAssessments.length === 0) return "";
  return orthoAssessments
    .map((a, idx) => {
      const specialTests = extractSpecialTestsRows(a.tests || {});
      return `
        <div class="spec-box report-block">
          <h3>Avaliação Ortopédica #${orthoAssessments.length - idx} · ${escapeHtml(safeText(a.data || a.date))}</h3>
          <p><strong>Queixa Principal:</strong> ${escapeHtml(safeText(a.queixa))}</p>
          ${a.hda ? `<p><strong>HDA:</strong> ${escapeHtml(a.hda)}</p>` : ""}
          ${a.diagnosticoCinesio ? `<p><strong>Diagnóstico Cinesiofuncional:</strong> ${escapeHtml(a.diagnosticoCinesio)}</p>` : ""}
          <p><strong>EVA Movimento:</strong> ${escapeHtml(formatEva(a.evaMov))} &nbsp;|&nbsp; <strong>EVA Repouso:</strong> ${escapeHtml(formatEva(a.evaRep))}</p>
          ${Array.isArray(a.localDor) && a.localDor.length > 0 ? `<p><strong>Regiões de Dor:</strong> ${escapeHtml(safeList(a.localDor))}</p>` : ""}
          ${Array.isArray(a.selectedRedFlags) && a.selectedRedFlags.length > 0 ? `<p><strong>Red Flags:</strong> ${escapeHtml(safeList(a.selectedRedFlags))}</p>` : ""}
          ${specialTests.length > 0 ? `<p><strong>Testes Especiais:</strong> ${escapeHtml(specialTests.map((t) => `${t.region ? `${t.region} — ` : ""}${t.name}: ${t.result}`).join(" ; "))}</p>` : ""}
          ${renderConsentedPhotosHtml(a.photos)}
          ${a.contentHash ? `<p class="seal"><strong>Selo de Integridade SHA-256:</strong> ${escapeHtml(a.contentHash)}</p>` : ""}
        </div>`;
    })
    .join("");
}

function renderCloudModuleRecordsHtml(moduleRecords = [], existingModuleIds = new Set()) {
  const filtered = (moduleRecords || []).filter((mr) => {
    const norm = mr.module === "neuro" ? "neurologica" : (mr.module === "cardio" ? "cardioRespiratoria" : mr.module);
    return !existingModuleIds.has(norm) && !existingModuleIds.has(mr.module);
  });
  if (filtered.length === 0) return "";
  return filtered
    .map((mr) => {
      const d = mr.data || {};
      const title = mr.module === "neuro" ? "Fisioterapia Neurofuncional" : (mr.module === "cardio" ? "Fisioterapia Cardiorrespiratória" : mr.module);
      const queixa = d.queixa || d.queixaCardio || "";
      const hda = d.hda || d.hdaCardio || "";
      const diag = d.diagnosticoCinesio || d.diagnosticoCinesioCardio || d.diagnosticoMedico || "";
      const scales = Array.isArray(d.savedScales) ? d.savedScales : [];
      return `
        <div class="spec-box report-block">
          <h3>${escapeHtml(title)} (Nuvem)</h3>
          ${queixa ? `<p><strong>Queixa Principal:</strong> ${escapeHtml(queixa)}</p>` : ""}
          ${hda ? `<p><strong>HDA:</strong> ${escapeHtml(hda)}</p>` : ""}
          ${diag ? `<p><strong>Diagnóstico Clínico/Cinesiofuncional:</strong> ${escapeHtml(diag)}</p>` : ""}
          ${scales.length > 0 ? `<p><strong>Escalas Aplicadas:</strong> ${escapeHtml(scales.map((s) => `${safeText(s.name || s.shortName || s.scale)}: ${formatScaleScore(s)} ${s.interpretation || s.level || ""}`).join(" ; "))}</p>` : ""}
        </div>`;
    })
    .join("");
}

function renderEvolutionLogsHtml(allLogs = []) {
  if (!Array.isArray(allLogs) || allLogs.length === 0) {
    return `<p><em>Sem evoluções registradas para este paciente.</em></p>`;
  }
  return `
    <div class="logs-sub report-block">
      <strong>Histórico Completo de Evoluções Registradas (${allLogs.length}):</strong>
      <ul>
        ${allLogs.map((l, idx) => {
          const prevLog = allLogs[idx + 1] || null;
          const rows = buildSessionFieldRows(l, "pt-BR", null, l.moduleId || "ortopedica", null, prevLog);
          const rowsHtml = rows.map(([k, v]) => `<div><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</div>`).join("");
          return `
          <li>
            <strong>${escapeHtml(safeText(l.data || l.date))}</strong>
            ${l.moduleId ? ` · [${escapeHtml(l.moduleId)}]` : ""}
            (EVA ${escapeHtml(formatEva(l.eva))})
            ${l.recordedAt ? ` · <em>Registrado em ${escapeHtml(formatTimestampPtBr(l.recordedAt))}</em>` : ""}
            ${l.recordedBy?.nome ? ` · <em>Por ${escapeHtml(l.recordedBy.nome)}${l.recordedBy.crefito ? ` (${escapeHtml(l.recordedBy.crefito)})` : ""}</em>` : ""}
            ${rowsHtml}
            ${renderConsentedPhotosHtml(l.photos)}
            ${l.contentHash ? ` <span class="seal">[SHA-256: ${escapeHtml(formatShortHash(l.contentHash, 12))}]</span>` : ""}
          </li>`;
        }).join("")}
      </ul>
    </div>`;
}

/**
 * Gera Dossiê HTML completo pronto para impressão/PDF de todos os prontuários do assinante.
 */
export function buildCompleteDossierHTML(bundle = collectAllClinicalRecords()) {
  const prof = bundle?.professional || {};
  const profName = safeText(prof.nome, "Fisioterapeuta Responsável");
  const profCrefito = prof.crefito
    ? escapeHtml(prof.crefito)
    : "CREFITO não informado (preencher no perfil profissional — Res. COFFITO nº 414/2012)";
  const exportedStr = formatTimestampPtBr(bundle?.exportedAt || new Date().toISOString());
  const records = Array.isArray(bundle?.records) ? bundle.records : [];
  const totalAssessments = bundle?.totalAssessments ?? records.reduce((s, r) => s + (r.orthoAssessments?.length || 0), 0);
  const totalEvolutions = bundle?.totalEvolutions ?? records.reduce((s, r) => s + (r.orthoLogs?.length || 0), 0);

  const patientsHtml = records.length > 0
    ? records.map((rec, idx) => {
        const pt = rec.patient || {};
        const specs = rec.unified?.specialties || [];
        const existingSpecIds = new Set(specs.map((s) => s.moduleId));
        const orthoAssessments = rec.orthoAssessments || [];
        const orthoLogs = rec.orthoLogs || [];
        const moduleRecords = rec.moduleRecords || [];
        const cloudAi = rec.aiAnalyses || [];
        const addenda = rec.addenda || [];

        const specsHtml = specs.length > 0
          ? specs.map((spec) => {
              const a = spec.assessment || {};
              const scales = Array.isArray(spec.scales) ? spec.scales : [];
              return `
                <div class="spec-box report-block">
                  <h3>${escapeHtml(safeText(spec.title || spec.moduleId))}</h3>
                  <p><strong>Queixa Principal:</strong> ${escapeHtml(safeText(a.queixa || a.queixaCardio))}</p>
                  ${(a.hda || a.hdaCardio) ? `<p><strong>HDA:</strong> ${escapeHtml(a.hda || a.hdaCardio)}</p>` : ""}
                  ${(a.diagnosticoCinesio || a.diagnosticoCinesioCardio) ? `<p><strong>Diagnóstico Cinesioterapêutico:</strong> ${escapeHtml(a.diagnosticoCinesio || a.diagnosticoCinesioCardio)}</p>` : ""}
                  <p><strong>EVA Movimento:</strong> ${escapeHtml(formatEva(spec.evaMov))} &nbsp;|&nbsp; <strong>EVA Repouso:</strong> ${escapeHtml(formatEva(spec.evaRep))}</p>
                  ${(spec.pain?.localDor || []).length ? `<p><strong>Regiões de Dor:</strong> ${escapeHtml(safeList(spec.pain.localDor))}</p>` : ""}
                  ${scales.length > 0 ? `<p><strong>Escalas Aplicadas:</strong> ${escapeHtml(scales.map((s) => typeof s === "string" ? s : `${safeText(s.name || s.shortName)}: ${safeText(s.score ?? s.pct)}`).join(" ; "))}</p>` : ""}
                </div>`;
            }).join("")
          : "";

        const orthoHtml = renderOrthoAssessmentsHtml(orthoAssessments);
        const cloudSpecsHtml = renderCloudModuleRecordsHtml(moduleRecords, existingSpecIds);

        const combinedLogs = dedupeByKey(
          [
            ...orthoLogs,
            ...specs.flatMap((s) => (s.logs || []).map((l) => ({ ...l, moduleId: l.moduleId || s.moduleId }))),
          ],
          (l) => String(l.contentHash || l.id || `${l.moduleId || ""}:${l.recordedAt || l.data || ""}:${l.evolucao || ""}`)
        );
        const logsHtml = renderEvolutionLogsHtml(combinedLogs);

        const aiTexts = dedupeByKey(
          [
            ...cloudAi.map((ai) => stripInternalAiMarkersFromClinicalOutput(sanitizeAiForReport(ai.responseText || ""))),
            ...orthoAssessments.map((a) => stripInternalAiMarkersFromClinicalOutput(sanitizeAiForReport(a?.aiRes || a?.impressaoClinica || ""))),
          ].filter(Boolean),
          (txt) => txt.slice(0, 120)
        );

        const addendaHtml = addenda.length > 0
          ? `<div class="spec-box report-block"><h3>Adendos / Retificações Registrados (${addenda.length})</h3><ul>${addenda.map((ad) => `<li><strong>${escapeHtml(formatTimestampPtBr(ad.createdAt))}</strong>${ad.reason ? ` (${escapeHtml(ad.reason)})` : ""}: ${escapeHtml(ad.content)} ${ad.contentHash ? `<span class="seal">[SHA-256: ${escapeHtml(formatShortHash(ad.contentHash, 12))}]</span>` : ""}</li>`).join("")}</ul></div>`
          : "";

        return `
          <section class="patient-section report-block">
            <h2>
              ${idx + 1}. Paciente: ${escapeHtml(safeText(pt.nome))}
              ${pt.archivedAt ? `<span class="archived-badge">Arquivado em ${escapeHtml(formatTimestampPtBr(pt.archivedAt))}</span>` : ""}
            </h2>
            <p class="meta">
              <strong>Nasc.:</strong> ${escapeHtml(safeText(pt.dataNasc))} &nbsp;|&nbsp;
              <strong>Sexo:</strong> ${escapeHtml(safeText(pt.sexo))} &nbsp;|&nbsp;
              <strong>Convênio:</strong> ${escapeHtml(safeText(pt.convenio))} &nbsp;|&nbsp;
              <strong>Telefone:</strong> ${escapeHtml(safeText(pt.telefone))}
            </p>
            ${orthoHtml}
            ${specsHtml}
            ${cloudSpecsHtml}
            ${logsHtml}
            ${addendaHtml}
            ${aiTexts.length > 0 ? `<div class="ai-note"><strong>Conduta e Plano de Tratamento:</strong><br/>${escapeHtml(aiTexts[0])}<div class="ai-disclaimer">${escapeHtml(NEUTRAL_CLINICAL_NOTE_PT)}</div></div>` : ""}
          </section>`;
      }).join("")
    : `<div class="report-block"><p>Nenhum paciente cadastrado até o momento desta exportação.</p></div>`;

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Dossiê Completo de Prontuários — SASYRA</title>
<style>
@page { margin: 15mm; }
body{font-family:Inter,'Segoe UI',sans-serif;padding:28px;color:#0f172a;line-height:1.55;font-size:12.5px;max-width:900px;margin:0 auto;background:#fff}
.header{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:2px solid #0F766E;padding-bottom:12px;margin-bottom:18px}
h1{font-size:16px;color:#0F766E;margin:0}
h2{font-size:14px;color:#0F766E;border-bottom:1px solid #cbd5e1;padding-bottom:4px;margin:0 0 8px}
h3{font-size:12.5px;color:#0f172a;margin:8px 0 4px}
p{margin:3px 0}
.meta{font-size:11.5px;color:#475569;margin-bottom:8px}
.patient-section{border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;margin-bottom:16px}
.spec-box{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px 12px;margin-top:8px}
.logs-sub{margin-top:8px}
.logs-sub ul{margin:4px 0 0 18px;padding:0}
.logs-sub li{margin:4px 0}
.seal{font-size:10.5px;color:#0F766E;font-family:monospace}
.archived-badge{display:inline-block;margin-left:8px;padding:1px 7px;border-radius:999px;font-size:10px;background:#fef3c7;color:#92400e;font-weight:700}
.ai-note{margin-top:8px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:10px}
.ai-disclaimer{margin-top:8px;padding:8px 10px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;font-size:11px;color:#92400e}
.report-block{break-inside:avoid;page-break-inside:avoid}
.footer{margin-top:24px;padding-top:10px;border-top:1px solid #cbd5e1;text-align:center;font-size:11px;color:#64748b}
@media print{body{padding:0}.no-print{display:none!important}}
</style></head><body>
<div class="header report-block">
  <div>${SASYRA_LOGO_PRINT_SVG}</div>
  <div style="text-align:right;font-size:11.5px;color:#475569">
    <h1>PORTABILIDADE DE PRONTUÁRIOS (LGPD / COFFITO)</h1>
    <div><strong>Profissional Controlador:</strong> ${escapeHtml(profName)} · ${profCrefito}</div>
    <div><strong>Pacientes:</strong> ${records.length} &nbsp;|&nbsp; <strong>Avaliações:</strong> ${totalAssessments} &nbsp;|&nbsp; <strong>Evoluções:</strong> ${totalEvolutions}</div>
    <div><strong>Fonte:</strong> ${escapeHtml(safeText(bundle?.source, "localStorage"))} &nbsp;|&nbsp; <strong>Exportado em:</strong> ${escapeHtml(exportedStr)}</div>
    ${bundle?.bundleIntegrityHash ? `<div class="seal"><strong>Selo SHA-256 do Dossiê:</strong> ${escapeHtml(formatShortHash(bundle.bundleIntegrityHash, 16))}</div>` : ""}
  </div>
</div>
<div class="ai-disclaimer report-block" style="margin-bottom:14px">
  <strong>Guarda Legal (Resolução COFFITO nº 414/2012):</strong> Documento integral exportado sem restrições pelo titular da conta Controladora para guarda mínima de 5 anos. ${escapeHtml(NEUTRAL_CLINICAL_NOTE_PT)}
</div>
${patientsHtml}
<div class="footer report-block">
  <strong>${escapeHtml(SITE_COMPANY.legalName)}</strong> · CNPJ ${escapeHtml(SITE_COMPANY.cnpj)} · Suporte: ${escapeHtml(SITE_EMAILS.contact)} · DPO/LGPD: ${escapeHtml(SITE_EMAILS.privacy)}
</div>
</body></html>`;
}

function triggerFileDownload(content, filename, mimeType) {
  if (typeof document === "undefined" || typeof URL === "undefined") return false;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function buildCompleteBackupTXT(bundle) {
  const b = bundle || collectAllClinicalRecords();
  const lines = [];
  const prof = b.professional || {};
  lines.push("SASYRA — Exportação em Texto Puro (Portabilidade LGPD Art. 18, V · COFFITO 5 anos)");
  lines.push(`Gerado em: ${new Date().toLocaleString("pt-BR")}`);
  lines.push(`Profissional: ${prof.nome || "Fisioterapeuta"}${prof.crefito ? ` (${prof.crefito})` : ""}`);
  lines.push(`Pacientes: ${b.totalPatients} | Avaliações: ${b.totalAssessments || 0} | Evoluções: ${b.totalEvolutions || 0}`);
  lines.push("=".repeat(64));
  for (const rec of b.records || []) {
    const p = rec.patient || {};
    lines.push("");
    lines.push(`PACIENTE: ${p.nome || "Sem nome"}`);
    if (p.dataNasc) lines.push(`  Nascimento: ${p.dataNasc}`);
    if (p.sexo) lines.push(`  Sexo: ${p.sexo}`);
    if (p.telefone) lines.push(`  Telefone: ${p.telefone}`);
    if (p.profissao) lines.push(`  Profissão: ${p.profissao}`);
    for (const a of rec.orthoAssessments || []) {
      lines.push(`  AVALIAÇÃO (Ortopedia)${a.data || a.date ? ` (${a.data || a.date})` : ""}:`);
      if (a.queixa) lines.push(`    Queixa: ${String(a.queixa).replace(/\n+/g, " ")}`);
      if (a.evaMov != null || a.evaRep != null) lines.push(`    EVA: Mov ${a.evaMov ?? "—"}/10 | Rep ${a.evaRep ?? "—"}/10`);
      if (a.hda) lines.push(`    HDA: ${String(a.hda).replace(/\n+/g, " ")}`);
      if (a.diagnosticoCinesio) lines.push(`    Diagnóstico: ${a.diagnosticoCinesio}`);
      const cleanPlan = stripInternalAiMarkersFromClinicalOutput(sanitizeAiForReport(String(a.impressaoClinica || a.aiRes || ""))).replace(/\s+/g, " ").trim();
      if (cleanPlan) lines.push(`    Conduta e Plano de Tratamento: ${cleanPlan}`);
      if (a.photos?.consentSigned && a.photos?.includeInReport !== false && (a.photos.beforeDataUrl || a.photos.afterDataUrl)) {
        lines.push("    Fotos clínicas: Anexadas com consentimento assinado.");
      }
    }
    const specs = rec.unified?.specialties || [];
    for (const spec of specs) {
      const a = spec.assessment || {};
      lines.push(`  AVALIAÇÃO (${spec.title || spec.moduleId}):`);
      if (a.queixa || a.queixaCardio) lines.push(`    Queixa: ${String(a.queixa || a.queixaCardio).replace(/\n+/g, " ")}`);
      if (a.hda || a.hdaCardio) lines.push(`    HDA: ${String(a.hda || a.hdaCardio).replace(/\n+/g, " ")}`);
      if (a.diagnosticoCinesio || a.diagnosticoCinesioCardio) lines.push(`    Diagnóstico: ${a.diagnosticoCinesio || a.diagnosticoCinesioCardio}`);
      if (Array.isArray(spec.scales) && spec.scales.length) {
        lines.push(`    Escalas: ${spec.scales.map((s) => typeof s === "string" ? s : `${safeText(s.name || s.shortName)}: ${formatScaleScore(s)}`).join("; ")}`);
      }
    }
    const allLogs = [
      ...(rec.orthoLogs || []),
      ...specs.flatMap((s) => (s.logs || []).map((l) => ({ ...l, moduleId: l.moduleId || s.moduleId }))),
    ];
    allLogs.forEach((l, idx) => {
      const prevLog = allLogs[idx + 1] || null;
      lines.push(`  EVOLUÇÃO${l.moduleId ? ` [${l.moduleId}]` : ""}${l.data || l.date ? ` (${l.data || l.date})` : ""}:`);
      if (l.eva != null && l.eva !== "") lines.push(`    EVA: ${l.eva}/10`);
      buildSessionFieldRows(l, "pt-BR", null, l.moduleId || "ortopedica", null, prevLog).forEach(([k, v]) => {
        lines.push(`    ${k}: ${v}`);
      });
      if (l.photos?.consentSigned && l.photos?.includeInReport !== false && (l.photos.beforeDataUrl || l.photos.afterDataUrl)) {
        lines.push("    Fotos clínicas: Anexadas com consentimento assinado.");
      }
    });
  }
  lines.push("");
  lines.push(NEUTRAL_CLINICAL_NOTE_PT);
  lines.push("Fim do documento. Este arquivo preserva integralmente seus registros clínicos em formato legível.");
  return lines.join("\n");
}

export function downloadCompleteBackupTXT(professional = null, extraData = {}) {
  const bundle = extraData?.precomputedBundle || collectAllClinicalRecords({ professional, ...extraData });
  const dateSlug = new Date().toISOString().slice(0, 10);
  triggerFileDownload(buildCompleteBackupTXT(bundle), `SASYRA_Prontuarios_Texto_${dateSlug}.txt`, "text/plain;charset=utf-8");
  return bundle;
}

export function downloadCompleteDossierHTML(professional = null, extraData = {}) {
  const bundle = extraData?.precomputedBundle || collectAllClinicalRecords({ professional, ...extraData });
  const html = buildCompleteDossierHTML(bundle);
  const dateSlug = new Date().toISOString().slice(0, 10);
  triggerFileDownload(html, `SASYRA_Dossie_Completo_Prontuarios_${dateSlug}.html`, "text/html;charset=utf-8");
  return bundle;
}

export function downloadCompleteBackupJSON(professional = null, extraData = {}) {
  const bundle = extraData?.precomputedBundle || collectAllClinicalRecords({ professional, ...extraData });
  const dateSlug = new Date().toISOString().slice(0, 10);
  triggerFileDownload(JSON.stringify(bundle, null, 2), `SASYRA_Backup_LGPD_${dateSlug}.json`, "application/json;charset=utf-8");
  return bundle;
}
