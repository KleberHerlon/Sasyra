import { SASYRA_LOGO_PRINT_SVG } from "../../components/SasyraLogo";

/**
 * Motor seguro de geração e sanitização de relatórios clínicos do Sasyra.
 * Garante ausência de `undefined`, `null/10`, arrays nulos e previne XSS em HTML exportado.
 * Cobre os 4 relatórios: avaliação inicial, evolução por sessão, relatório integrado
 * multiespecialidade e resumo estruturado para encaminhamento.
 */

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeText(val, fallback = "—") {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  if (!s || s === "undefined" || s === "null" || s === "NaN") return fallback;
  return s;
}

export function safeList(arr, fallback = "—") {
  if (!Array.isArray(arr) || arr.length === 0) return fallback;
  const cleaned = arr.map(v => (v == null ? "" : String(v).trim())).filter(Boolean);
  return cleaned.length > 0 ? cleaned.join(", ") : fallback;
}

export function formatEva(eva) {
  if (eva === null || eva === undefined || eva === "" || Number.isNaN(Number(eva))) return "—";
  return `${Number(eva)}/10`;
}

export function sanitizeAiForReport(aiRes = "") {
  if (!aiRes || aiRes === "Carregando...") return "";
  const cleanedLines = String(aiRes)
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (/^\[?(MODO DE CONTINGÊNCIA CLÍNICA LOCAL|LOCAL CLINICAL CONTINGENCY MODE)/i.test(trimmed)) return false;
      if (/\/api\/anthropic|servidor proxy|chave de api|provedor externo de ia|instabilidade temporária no servidor de análise clínica|external ai provider|configure o servidor/i.test(trimmed)) {
        return false;
      }
      return true;
    });
  return cleanedLines.join("\n").replace(/^\s*\n+/, "").replace(/\n{3,}/g, "\n\n").trim();
}

function evaColorHex(v) {
  const n = Number(v);
  if (Number.isNaN(n)) return "#64748b";
  return n <= 3 ? "#22c55e" : n <= 6 ? "#eab308" : "#ef4444";
}

export function buildModuleReportHTML({
  moduleLabel = "Clínico",
  patientName = "—",
  patient = null,
  professional = null,
  clinicalData = null,
  scales = [],
  cifList = [],
  pain = {},
  logs = [],
  redFlags = [],
  aiRes = "",
  generatedAt = new Date(),
} = {}) {
  const safePain = pain || {};
  const safeLogs = Array.isArray(logs) ? logs : [];
  const safeFlags = Array.isArray(redFlags) ? redFlags.filter(Boolean) : [];
  const safeScales = Array.isArray(scales) ? scales.filter(Boolean) : [];
  const safeCif = Array.isArray(cifList) ? cifList.filter(Boolean) : [];
  const validAi = sanitizeAiForReport(aiRes);
  const pt = patient || {};
  const prof = professional || {};
  const cd = clinicalData || {};

  const logsHtml = safeLogs.length > 0
    ? safeLogs.map((l, i) => {
        const evaLabel = formatEva(l?.eva);
        const color = evaColorHex(l?.eva);
        const dateStr = safeText(l?.data || l?.date);
        const procs = safeList(l?.procedimentos, "");
        return `
        <div class="report-block" style="border-left:3px solid ${color};padding-left:12px;margin-bottom:12px">
          <p><strong>Sessão ${safeLogs.length - i}</strong> — ${escapeHtml(dateStr)} — EVA <strong style="color:${color}">${escapeHtml(evaLabel)}</strong></p>
          ${procs ? `<p>Procedimentos: ${escapeHtml(procs)}</p>` : ""}
          ${l?.evolucao ? `<p>${escapeHtml(l.evolucao)}</p>` : ""}
          ${l?.metas ? `<p style="color:#7c8fa6">→ ${escapeHtml(l.metas)}</p>` : ""}
        </div>`;
      }).join("")
    : "<p>Nenhuma sessão registrada.</p>";

  const patientDetails = [
    ["Nome", safeText(pt.nome || patientName)],
    pt.dataNasc ? ["Nascimento", safeText(pt.dataNasc)] : null,
    pt.sexo ? ["Sexo", safeText(pt.sexo)] : null,
    pt.profissao ? ["Profissão", safeText(pt.profissao)] : null,
    pt.convenio ? ["Convênio", safeText(pt.convenio)] : null,
    pt.peso ? ["Peso", `${safeText(pt.peso)} kg`] : null,
    pt.altura ? ["Altura", `${safeText(pt.altura)} cm`] : null,
  ].filter(Boolean);

  const patientHtml = `
    <div class="report-block">
      <h2>Dados do Paciente</h2>
      <div class="meta-grid">
        ${patientDetails.map(([k, v]) => `<div><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</div>`).join("")}
      </div>
    </div>`;

  const anamneseItems = [
    cd.queixa ? `<p><strong>Queixa Principal:</strong> ${escapeHtml(cd.queixa)}</p>` : "",
    cd.hda ? `<p><strong>História da Doença Atual (HDA):</strong> ${escapeHtml(cd.hda)}</p>` : "",
    cd.diagnosticoMedico ? `<p><strong>Diagnóstico Médico:</strong> ${escapeHtml(cd.diagnosticoMedico)}</p>` : "",
    cd.diagnosticoCinesio ? `<p><strong>Diagnóstico Cinesioterapêutico (DCT):</strong> ${escapeHtml(cd.diagnosticoCinesio)}</p>` : "",
    cd.tempoLesao ? `<p><strong>Tempo de Lesão:</strong> ${escapeHtml(cd.tempoLesao)}</p>` : "",
    cd.ladoAfetado ? `<p><strong>Lado Afetado:</strong> ${escapeHtml(cd.ladoAfetado)}</p>` : "",
  ].filter(Boolean).join("");

  const anamneseHtml = anamneseItems
    ? `<div class="report-block"><h2>Anamnese e História Clínica</h2>${anamneseItems}</div>`
    : "";

  const examItems = [
    cd.tono ? `<p><strong>Tônus:</strong> ${escapeHtml(cd.tono)}</p>` : "",
    cd.marchaIndependente ? `<p><strong>Independência na Marcha:</strong> ${escapeHtml(cd.marchaIndependente)}</p>` : "",
    Array.isArray(cd.tipoMarcha) && cd.tipoMarcha.length ? `<p><strong>Padrão de Marcha:</strong> ${escapeHtml(safeList(cd.tipoMarcha))}</p>` : "",
    Array.isArray(cd.orteses) && cd.orteses.length ? `<p><strong>Órteses / Dispositivos:</strong> ${escapeHtml(safeList(cd.orteses))}</p>` : "",
    Array.isArray(cd.postura) && cd.postura.length ? `<p><strong>Postura:</strong> ${escapeHtml(safeList(cd.postura))}</p>` : "",
    Array.isArray(cd.coordenacao) && cd.coordenacao.length ? `<p><strong>Coordenação:</strong> ${escapeHtml(safeList(cd.coordenacao))}</p>` : "",
    cd.edema ? `<p><strong>Edema:</strong> ${escapeHtml(cd.edema)}</p>` : "",
    cd.palpacao ? `<p><strong>Palpação:</strong> ${escapeHtml(cd.palpacao)}</p>` : "",
    Array.isArray(cd.forcaRows) && cd.forcaRows.some(r => r?.value)
      ? `<p><strong>Força Muscular (MRC):</strong> ${escapeHtml(cd.forcaRows.filter(r => r?.value).map(r => `${r.muscle || "Músculo"}: ${r.value}/5`).join(" · "))}</p>`
      : "",
    Array.isArray(cd.gonioRows) && cd.gonioRows.some(g => g?.value)
      ? `<p><strong>Goniometria:</strong> ${escapeHtml(cd.gonioRows.filter(g => g?.value).map(g => `${g.joint || ""} ${g.movement || ""}: ${g.value}°`).join(" · "))}</p>`
      : "",
    cd.obs ? `<p><strong>Observações Clínicas:</strong> ${escapeHtml(cd.obs)}</p>` : "",
  ].filter(Boolean).join("");

  const examHtml = examItems
    ? `<div class="report-block"><h2>Exame Físico</h2>${examItems}</div>`
    : "";

  const scalesHtml = safeScales.length > 0
    ? `<div class="report-block">
        <h2>Escalas Clínicas Aplicadas</h2>
        <table>
          <thead><tr><th>Escala</th><th>Pontuação</th><th>Classificação / Interpretação</th></tr></thead>
          <tbody>
            ${safeScales.map((s) => {
              const scoreText = s.scoreDisplay || (s.max ? `${s.score ?? s.raw ?? "—"}/${s.max}${s.pct !== undefined ? ` (${s.pct}%)` : ""}` : (s.pct !== undefined ? `${s.pct}%` : safeText(s.score ?? s.raw)));
              return `<tr><td><strong>${escapeHtml(safeText(s.name || s.scaleName || s.shortName))}</strong></td><td>${escapeHtml(scoreText)}</td><td>${escapeHtml(safeText(s.classification || s.interpretation || s.level))}</td></tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`
    : "";

  const cifHtml = safeCif.length > 0
    ? `<div class="report-block">
        <h2>Classificação CIF (OMS / COFFITO)</h2>
        <ul>
          ${safeCif.map(c => `<li><strong>${escapeHtml(safeText(c.formatted || `${c.code}.${c.qualifier}`))}</strong> — ${escapeHtml(safeText(c.label || c.desc))}</li>`).join("")}
        </ul>
      </div>`
    : "";

  const profName = safeText(prof.nome, "Fisioterapeuta Responsável");
  const profCrefito = prof.crefito ? ` · ${escapeHtml(prof.crefito)}` : "";

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatório SASYRA — ${escapeHtml(safeText(moduleLabel))}</title>
<style>
@page { margin: 15mm; }
body{font-family:Inter,'Segoe UI',sans-serif;padding:32px;color:#0f172a;line-height:1.65;font-size:13px;max-width:860px;margin:0 auto;background:#fff}
pre{white-space:pre-wrap;margin:0;font-family:inherit}hr{margin:16px 0;border:none;border-top:1px solid #e2e8f0}
h1{color:#0e141b;font-size:20px;margin:0}h2{color:#0f6e56;font-size:13px;text-transform:uppercase;letter-spacing:.06em;margin:18px 0 8px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}
p{margin:4px 0}
.tag{display:inline-block;background:#f0fdf4;color:#166534;padding:2px 10px;border-radius:6px;font-size:12px}
.meta-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px 14px;font-size:12px}
table{width:100%;border-collapse:collapse;font-size:12px;margin-top:6px}
th,td{text-align:left;padding:7px 9px;border-bottom:1px solid #e2e8f0;vertical-align:top}
th{background:#f8fafc;color:#475569;font-weight:700}
ul{margin:4px 0 0 18px;padding:0;font-size:12px}
.report-block{break-inside:avoid;page-break-inside:avoid;margin-bottom:14px}
@media print{body{padding:0}.no-print{display:none!important}}
</style></head><body>
<div class="report-block" style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:2px solid #0F766E;padding-bottom:12px;margin-bottom:16px">
  <div>${SASYRA_LOGO_PRINT_SVG}</div>
  <div style="text-align:right;font-size:12px;color:#475569">
    <div style="font-size:14px;font-weight:800;color:#0F766E;text-transform:uppercase;letter-spacing:.04em">Relatório Clínico — ${escapeHtml(safeText(moduleLabel, "Fisioterapia"))}</div>
    <div><strong>Fisioterapeuta:</strong> ${escapeHtml(profName)}${profCrefito}</div>
    <div><strong>Data:</strong> ${escapeHtml(generatedAt.toLocaleDateString("pt-BR"))}</div>
  </div>
</div>
${patientHtml}
${anamneseHtml}
<div class="report-block">
  <h2>Avaliação da Dor (EVA)</h2>
  <p><strong>EVA Movimento:</strong> <span class="tag" style="background:${evaColorHex(safePain.evaMov)}18;color:${evaColorHex(safePain.evaMov)};font-weight:700">${escapeHtml(formatEva(safePain.evaMov))}</span>
  &nbsp; <strong>EVA Repouso:</strong> <span class="tag" style="background:${evaColorHex(safePain.evaRep)}18;color:${evaColorHex(safePain.evaRep)};font-weight:700">${escapeHtml(formatEva(safePain.evaRep))}</span></p>
  ${(safePain.localDor || []).length ? `<p><strong>Localização:</strong> ${escapeHtml(safeList(safePain.localDor))}</p>` : ""}
  ${(safePain.caraterDor || []).length ? `<p><strong>Caráter:</strong> ${escapeHtml(safeList(safePain.caraterDor))}</p>` : ""}
  ${(safePain.melhora || []).length ? `<p><strong>Melhora com:</strong> ${escapeHtml(safeList(safePain.melhora))}</p>` : ""}
  ${(safePain.piora || []).length ? `<p><strong>Piora com:</strong> ${escapeHtml(safeList(safePain.piora))}</p>` : ""}
</div>
${examHtml}
${scalesHtml}
${cifHtml}
<div class="report-block">
  <h2>Sinais de Alerta (Red Flags)</h2>
  <p>${safeFlags.length > 0 ? escapeHtml(safeFlags.join(" • ")) : "Nenhum sinal de alerta registrado."}</p>
</div>
<div class="report-block">
  <h2>Histórico de Sessões (${safeLogs.length})</h2>
  ${logsHtml}
</div>
${validAi ? `<div class="report-block"><h2>Análise Clínica Baseada em Evidências</h2><pre style="background:#f8fafc;padding:14px;border-radius:8px;font-size:12px;border:1px solid #e2e8f0">${escapeHtml(validAi)}</pre></div>` : ""}
<hr/><p class="report-block" style="text-align:center;color:#64748b;font-size:11px">
<strong>${escapeHtml(profName)}</strong>${profCrefito} · SASYRA — Sistema de Assistência e Análise em ${escapeHtml(safeText(moduleLabel, "Saúde"))}<br/>
Documento gerado em ${escapeHtml(generatedAt.toLocaleString("pt-BR"))}
</p></body></html>`;
}

export function buildIntegratedMultispecialtyReportHTML(unifiedRecord, professional = {}, generatedAt = new Date()) {
  const pt = unifiedRecord?.patient || {};
  const specs = unifiedRecord?.specialties || [];
  const conditions = unifiedRecord?.conditions || [];
  const flags = unifiedRecord?.activeRedFlags || [];
  const timeline = unifiedRecord?.timeline || [];

  const specsHtml = specs.length > 0
    ? specs.map(s => `
      <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;margin-bottom:10px">
        <div style="font-weight:800;color:#0f6e56;font-size:14px">${escapeHtml(safeText(s.title))}</div>
        <div style="font-size:12px;color:#475569;margin-top:4px">
          <strong>Queixa:</strong> ${escapeHtml(safeText(s.assessment?.queixa))} &nbsp;|&nbsp;
          <strong>EVA Mov:</strong> ${escapeHtml(formatEva(s.evaMov))} &nbsp;|&nbsp;
          <strong>Sessões:</strong> ${s.logs?.length || 0}
        </div>
        ${s.redFlags?.length ? `<div style="font-size:12px;color:#be123c;margin-top:4px"><strong>Red Flags:</strong> ${escapeHtml(s.redFlags.join(", "))}</div>` : ""}
      </div>`).join("")
    : "<p>Nenhuma especialidade com registros.</p>";

  const timelineHtml = timeline.slice(0, 15).map(ev => `
    <tr>
      <td style="padding:5px 8px;border-bottom:1px solid #e2e8f0">${escapeHtml(safeText(ev.date))}</td>
      <td style="padding:5px 8px;border-bottom:1px solid #e2e8f0">${escapeHtml(safeText(ev.moduleTitle || ev.moduleId))}</td>
      <td style="padding:5px 8px;border-bottom:1px solid #e2e8f0">${escapeHtml(safeText(ev.summary))}</td>
      <td style="padding:5px 8px;border-bottom:1px solid #e2e8f0">${escapeHtml(formatEva(ev.eva))}</td>
    </tr>`).join("");

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatório Integrado Multiespecialidade — SASYRA</title>
<style>body{font-family:Inter,sans-serif;padding:40px;color:#1a202c;line-height:1.65;font-size:13px;max-width:860px;margin:0 auto}
h1{font-size:20px;color:#0f6e56;border-bottom:3px solid #0f6e56;padding-bottom:10px}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#0f6e56;margin-top:22px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}
table{width:100%;border-collapse:collapse;font-size:12px}th{text-align:left;background:#f8fafc;padding:6px 8px;color:#64748b}
</style></head><body>
<div style="margin-bottom:14px;padding-bottom:12px;border-bottom:2px solid #0F766E">${SASYRA_LOGO_PRINT_SVG}</div>
<h1>RELATÓRIO INTEGRADO MULTIESPECIALIDADE — SASYRA</h1>
<p><strong>Paciente:</strong> ${escapeHtml(safeText(pt.nome))} | <strong>Sexo:</strong> ${escapeHtml(safeText(pt.sexo))} | <strong>Nasc.:</strong> ${escapeHtml(safeText(pt.dataNasc))}<br/>
<strong>Profissional:</strong> ${escapeHtml(safeText(professional?.nome, "Fisioterapeuta Responsável"))}${professional?.crefito ? ` · CREFITO ${escapeHtml(professional.crefito)}` : ""} | <strong>Data:</strong> ${escapeHtml(generatedAt.toLocaleDateString("pt-BR"))}</p>
<h2>Indicadores Consolidados</h2>
<p><strong>Especialidades ativas:</strong> ${unifiedRecord?.metrics?.totalModules || 0} | <strong>Sessões totais:</strong> ${unifiedRecord?.metrics?.totalSessions || 0} | <strong>Média EVA:</strong> ${escapeHtml(formatEva(unifiedRecord?.metrics?.avgEvaMov))} | <strong>Red Flags:</strong> ${flags.length}</p>
${conditions.length > 0 ? `<h2>Condições e Comorbidades</h2><p>${escapeHtml(conditions.map(c => `${c.label} (${c.sourceTitle})`).join(" · "))}</p>` : ""}
${flags.length > 0 ? `<h2 style="color:#be123c">Alertas de Segurança (Red Flags)</h2><p style="color:#be123c">${escapeHtml(flags.map(f => `${f.flag} [${f.sourceTitle}]`).join(" · "))}</p>` : ""}
<h2>Registros por Especialidade</h2>
${specsHtml}
${timeline.length > 0 ? `<h2>Linha do Tempo Unificada</h2><table><thead><tr><th>Data</th><th>Especialidade</th><th>Evento / Evolução</th><th>EVA</th></tr></thead><tbody>${timelineHtml}</tbody></table>` : ""}
<p style="margin-top:32px;text-align:center;font-size:11px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:12px">SASYRA — Prontuário Central Multiespecialidade · ${escapeHtml(generatedAt.toLocaleString("pt-BR"))}</p>
</body></html>`;
}

export function buildReferralSummary(unifiedRecord, targetSpecialty = "Equipe Médica / Multidisciplinar") {
  const pt = unifiedRecord?.patient || {};
  const conditions = (unifiedRecord?.conditions || []).map(c => `${c.label} (${c.sourceTitle})`);
  const flags = (unifiedRecord?.activeRedFlags || []).map(f => `${f.flag} [${f.sourceTitle}]`);
  const specs = (unifiedRecord?.specialties || []).map(s => `${s.title}: ${s.logs?.length || 0} sessão(ões), EVA ${formatEva(s.evaMov)}`);

  return [
    `RESUMO CLÍNICO PARA ENCAMINHAMENTO — SASYRA`,
    `Destino: ${safeText(targetSpecialty)}`,
    `Paciente: ${safeText(pt.nome)} | Nasc.: ${safeText(pt.dataNasc)} | Sexo: ${safeText(pt.sexo)}`,
    `Especialidades acompanhadas: ${specs.length > 0 ? specs.join(" ; ") : "Sem registros"}`,
    `Condições / Achados: ${conditions.length > 0 ? conditions.join(" ; ") : "Não informado"}`,
    `Red Flags ativas: ${flags.length > 0 ? flags.join(" ; ") : "Nenhuma red flag registrada"}`,
    `Média de Dor (EVA): ${formatEva(unifiedRecord?.metrics?.avgEvaMov)}`,
    `Solicita-se avaliação e conduta complementar conforme achados descritos.`,
  ].join("\n");
}
