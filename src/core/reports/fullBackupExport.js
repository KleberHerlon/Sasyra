import { getUnifiedPatientRecord } from "../ehr/centralRecord";
import { safeReadJSON } from "../ehr/clinicalRecordStore";
import { SASYRA_LOGO_PRINT_SVG } from "../../components/SasyraLogo";
import { AI_CLINICAL_DISCLAIMER_PT, SITE_COMPANY, SITE_EMAILS } from "../../config/site";
import { escapeHtml, formatEva, safeList, safeText, sanitizeAiForReport } from "./reportSanitizer";

function formatTimestampPtBr(isoOrDate) {
  if (!isoOrDate) return "—";
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate);
  return d.toLocaleString("pt-BR");
}

/**
 * Coleta 100% dos prontuários, avaliações, escalas e evoluções do profissional assinante
 * sem qualquer bloqueio ou verificação de paywall (Portabilidade LGPD Art. 18 + COFFITO 5 anos).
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
    const orthoAssessments = rawAssessments.filter((a) => a.patientId === pid);
    const orthoLogs = rawLogs.filter((l) => l.patientId === pid);
    return {
      patient,
      unified,
      orthoAssessments,
      orthoLogs,
    };
  });

  return {
    exportedAt: new Date().toISOString(),
    legalBasis: "LGPD Art. 18, V (Portabilidade) · Resolução COFFITO nº 414/2012 (Guarda mínima de 5 anos)",
    company: {
      legalName: SITE_COMPANY.legalName,
      cnpj: SITE_COMPANY.cnpj,
      supportEmail: SITE_EMAILS.contact,
      privacyEmail: SITE_EMAILS.privacy,
    },
    professional: prof,
    totalPatients: records.length,
    records,
  };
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

  const patientsHtml = records.length > 0
    ? records.map((rec, idx) => {
        const pt = rec.patient || {};
        const specs = rec.unified?.specialties || [];
        const orthoAssessments = rec.orthoAssessments || [];
        const orthoLogs = rec.orthoLogs || [];

        const specsHtml = specs.length > 0
          ? specs.map((spec) => {
              const logs = Array.isArray(spec.logs) ? spec.logs : [];
              const a = spec.assessment || {};
              const scales = Array.isArray(spec.scales) ? spec.scales : [];
              return `
                <div class="spec-box report-block">
                  <h3>${escapeHtml(safeText(spec.title || spec.moduleId))}</h3>
                  <p><strong>Queixa Principal:</strong> ${escapeHtml(safeText(a.queixa))}</p>
                  ${a.hda ? `<p><strong>HDA:</strong> ${escapeHtml(a.hda)}</p>` : ""}
                  ${a.diagnosticoCinesio ? `<p><strong>Diagnóstico Cinesioterapêutico:</strong> ${escapeHtml(a.diagnosticoCinesio)}</p>` : ""}
                  <p><strong>EVA Movimento:</strong> ${escapeHtml(formatEva(spec.evaMov))} &nbsp;|&nbsp; <strong>EVA Repouso:</strong> ${escapeHtml(formatEva(spec.evaRep))}</p>
                  ${(spec.pain?.localDor || []).length ? `<p><strong>Regiões de Dor:</strong> ${escapeHtml(safeList(spec.pain.localDor))}</p>` : ""}
                  ${scales.length > 0 ? `<p><strong>Escalas Aplicadas:</strong> ${escapeHtml(scales.map((s) => typeof s === "string" ? s : `${safeText(s.name || s.shortName)}: ${safeText(s.score ?? s.pct)}`).join(" ; "))}</p>` : ""}
                  ${logs.length > 0 ? `
                    <div class="logs-sub">
                      <strong>Evoluções Registradas (${logs.length}):</strong>
                      <ul>
                        ${logs.map((l) => `
                          <li>
                            <strong>${escapeHtml(safeText(l.data || l.date))}</strong>
                            (EVA ${escapeHtml(formatEva(l.eva))})
                            ${l.recordedAt ? ` · <em>Registrado em ${escapeHtml(formatTimestampPtBr(l.recordedAt))}</em>` : ""}
                            ${l.recordedBy?.nome ? ` · <em>Por ${escapeHtml(l.recordedBy.nome)}${l.recordedBy.crefito ? ` (${escapeHtml(l.recordedBy.crefito)})` : ""}</em>` : ""}
                            ${l.evolucao ? ` — ${escapeHtml(l.evolucao)}` : ""}
                          </li>`).join("")}
                      </ul>
                    </div>` : `<p><em>Sem evoluções registradas neste módulo.</em></p>`}
                </div>`;
            }).join("")
          : `<p><em>Sem registros clínicos por especialidade para este paciente (${orthoAssessments.length} avaliação(ões), ${orthoLogs.length} evolução(ões)).</em></p>`;

        const aiNotes = orthoAssessments
          .map((a) => sanitizeAiForReport(a?.aiRes || a?.impressaoClinica || ""))
          .filter(Boolean);

        return `
          <section class="patient-section report-block">
            <h2>${idx + 1}. Paciente: ${escapeHtml(safeText(pt.nome))}</h2>
            <p class="meta">
              <strong>Nasc.:</strong> ${escapeHtml(safeText(pt.dataNasc))} &nbsp;|&nbsp;
              <strong>Sexo:</strong> ${escapeHtml(safeText(pt.sexo))} &nbsp;|&nbsp;
              <strong>Convênio:</strong> ${escapeHtml(safeText(pt.convenio))} &nbsp;|&nbsp;
              <strong>Telefone:</strong> ${escapeHtml(safeText(pt.telefone))}
            </p>
            ${specsHtml}
            ${aiNotes.length > 0 ? `<div class="ai-note"><strong>Registros com apoio de IA:</strong><br/>${escapeHtml(aiNotes[0])}<div class="ai-disclaimer">${escapeHtml(AI_CLINICAL_DISCLAIMER_PT)}</div></div>` : ""}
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
.logs-sub ul{margin:4px 0 0 18px;padding:0}
.logs-sub li{margin:3px 0}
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
    <div><strong>Total de Pacientes:</strong> ${records.length} &nbsp;|&nbsp; <strong>Exportado em:</strong> ${escapeHtml(exportedStr)}</div>
  </div>
</div>
<div class="ai-disclaimer report-block" style="margin-bottom:14px">
  <strong>Guarda Legal (Resolução COFFITO nº 414/2012):</strong> Documento integral exportado sem restrições pelo titular da conta Controladora para guarda mínima de 5 anos. ${escapeHtml(AI_CLINICAL_DISCLAIMER_PT)}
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
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

export function downloadCompleteDossierHTML(professional = null, extraData = {}) {
  const bundle = collectAllClinicalRecords({ professional, ...extraData });
  const html = buildCompleteDossierHTML(bundle);
  const dateSlug = new Date().toISOString().slice(0, 10);
  triggerFileDownload(html, `SASYRA_Dossie_Completo_Prontuarios_${dateSlug}.html`, "text/html;charset=utf-8");
  return bundle;
}

export function downloadCompleteBackupJSON(professional = null, extraData = {}) {
  const bundle = collectAllClinicalRecords({ professional, ...extraData });
  const dateSlug = new Date().toISOString().slice(0, 10);
  triggerFileDownload(JSON.stringify(bundle, null, 2), `SASYRA_Backup_LGPD_${dateSlug}.json`, "application/json;charset=utf-8");
  return bundle;
}
