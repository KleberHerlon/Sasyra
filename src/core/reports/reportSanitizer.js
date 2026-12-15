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

function evaColorHex(v) {
  const n = Number(v);
  if (Number.isNaN(n)) return "#64748b";
  return n <= 3 ? "#22c55e" : n <= 6 ? "#eab308" : "#ef4444";
}

export function buildModuleReportHTML({
  moduleLabel = "Clínico",
  patientName = "—",
  pain = {},
  logs = [],
  redFlags = [],
  aiRes = "",
  generatedAt = new Date(),
} = {}) {
  const safePain = pain || {};
  const safeLogs = Array.isArray(logs) ? logs : [];
  const safeFlags = Array.isArray(redFlags) ? redFlags.filter(Boolean) : [];
  const validAi = aiRes && aiRes !== "Carregando..." ? String(aiRes) : "";

  const logsHtml = safeLogs.length > 0
    ? safeLogs.map((l, i) => {
        const evaLabel = formatEva(l?.eva);
        const color = evaColorHex(l?.eva);
        const dateStr = safeText(l?.data || l?.date);
        const procs = safeList(l?.procedimentos, "");
        return `
        <div style="border-left:3px solid ${color};padding-left:12px;margin-bottom:12px">
          <p><strong>Sessão ${safeLogs.length - i}</strong> — ${escapeHtml(dateStr)} — EVA <strong style="color:${color}">${escapeHtml(evaLabel)}</strong></p>
          ${procs ? `<p>Procedimentos: ${escapeHtml(procs)}</p>` : ""}
          ${l?.evolucao ? `<p>${escapeHtml(l.evolucao)}</p>` : ""}
          ${l?.metas ? `<p style="color:#7c8fa6">→ ${escapeHtml(l.metas)}</p>` : ""}
        </div>`;
      }).join("")
    : "<p>Nenhuma sessão registrada.</p>";

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatório SASYRA — ${escapeHtml(safeText(moduleLabel))}</title>
<style>body{font-family:Inter,sans-serif;padding:40px;color:#1a202c;line-height:1.7;font-size:14px}
pre{white-space:pre-wrap;margin:0}hr{margin:20px 0;border:none;border-top:1px solid #e2e8f0}
h1{color:#0e141b;font-size:20px}h2{color:#0f6e56;font-size:14px;margin-top:24px}
.tag{display:inline-block;background:#f0fdf4;color:#166534;padding:2px 10px;border-radius:6px;font-size:12px}
</style></head><body>
<h1>${SASYRA_LOGO_PRINT_SVG}</h1>
<div style="font-size:15px;font-weight:700;color:#0F766E;margin:10px 0 4px;text-transform:uppercase;letter-spacing:.04em">Relatório Clínico — ${escapeHtml(safeText(moduleLabel, "Fisioterapia"))}</div>
<p><strong>Paciente:</strong> ${escapeHtml(safeText(patientName))} &nbsp;|&nbsp; <strong>Data:</strong> ${escapeHtml(generatedAt.toLocaleDateString("pt-BR"))}</p>
<hr/>
<h2>Avaliação da Dor (EVA)</h2>
<p><strong>EVA Movimento:</strong><span class="tag" style="background:${evaColorHex(safePain.evaMov)}18;color:${evaColorHex(safePain.evaMov)};font-weight:700">${escapeHtml(formatEva(safePain.evaMov))}</span>
&nbsp; <strong>EVA Repouso:</strong><span class="tag" style="background:${evaColorHex(safePain.evaRep)}18;color:${evaColorHex(safePain.evaRep)};font-weight:700">${escapeHtml(formatEva(safePain.evaRep))}</span></p>
<p><strong>Localização:</strong> ${escapeHtml(safeList(safePain.localDor))}<br/>
<strong>Caráter:</strong> ${escapeHtml(safeList(safePain.caraterDor))}<br/>
<strong>Melhora com:</strong> ${escapeHtml(safeList(safePain.melhora))}<br/>
<strong>Piora com:</strong> ${escapeHtml(safeList(safePain.piora))}</p>
<h2>Sinais de Alerta (Red Flags)</h2>
<p>${safeFlags.length > 0 ? escapeHtml(safeFlags.join(" • ")) : "Nenhum sinal de alerta registrado."}</p>
<h2>Histórico de Sessões (${safeLogs.length})</h2>
${logsHtml}
${validAi ? `<h2>Análise Clínica Baseada em Evidências</h2><pre style="background:#f8fafc;padding:14px;border-radius:8px;font-size:13px">${escapeHtml(validAi)}</pre>` : ""}
<hr/><p style="text-align:center;color:#7c8fa6;font-size:11px">
SASYRA — Sistema de Assistência e Análise em ${escapeHtml(safeText(moduleLabel, "Saúde"))}<br/>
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
