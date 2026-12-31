import { groupCifByDomain } from "../data/cifEngine.js";
import { AI_CLINICAL_DISCLAIMER_EN, AI_CLINICAL_DISCLAIMER_PT } from "../config/site.js";
import { buildSessionFieldRows, extractSpecialTestsRows, escapeHtml, formatDateBR, formatEva, formatScaleScore, isEnglishLang, resolveScaleInterpretation, safeList, safeText, sanitizeAiForReport, sanitizeCrefitoDisplay, sanitizeGlasgowInText, sessaoLabel, stripInternalAiMarkersFromClinicalOutput, translateCifHeading, translateClinicalTerm } from "../core/reports/reportSanitizer.js";

/**
 * Formata telefone brasileiro para link oficial `wa.me/` (apenas dígitos com DDI 55).
 * Retorna string vazia se possuir menos de 10 dígitos válidos.
 */
export function formatBrazilWhatsAppPhone(phone = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 10) return "";
  if (digits.startsWith("55") && digits.length >= 12) return digits;
  return `55${digits}`;
}

/**
 * Monta URL oficial de compartilhamento pelo WhatsApp do profissional.
 * Se houver número válido, abre conversa direta (`wa.me/55...`);
 * se ficar vazio, abre o seletor de contatos do próprio WhatsApp (`api.whatsapp.com/send?text=...`).
 */
export function buildWhatsAppShareUrl({ phone = "", text = "" } = {}) {
  const encodedText = encodeURIComponent(String(text || "").trim());
  const formattedPhone = formatBrazilWhatsAppPhone(phone);
  if (formattedPhone) {
    return `https://wa.me/${formattedPhone}?text=${encodedText}`;
  }
  return `https://api.whatsapp.com/send?text=${encodedText}`;
}

/**
 * Gera resumo estruturado de uma evolução de sessão para envio ao paciente ou médico indicador.
 */
export function buildEvolutionWhatsAppText({
  patientName = "—",
  moduleLabel = "Fisioterapia",
  log = {},
  professional = null,
} = {}) {
  const profName = safeText(professional?.nome, "Fisioterapeuta Responsável");
  const profCrefito = sanitizeCrefitoDisplay(professional?.crefito) ? ` · ${sanitizeCrefitoDisplay(professional.crefito)}` : "";
  const procs = safeList(log?.procedimentos, "");
  const recordedLabel = log?.recordedAt && !Number.isNaN(new Date(log.recordedAt).getTime())
    ? new Date(log.recordedAt).toLocaleString("pt-BR")
    : null;

  const lines = [
    `*SASYRA — Evolução Clínica (${safeText(moduleLabel)})*`,
    `*Paciente:* ${safeText(patientName)}`,
    `*Sessão:* ${log?.sessaoNum ? `#${log.sessaoNum}` : "Registro"} · *Data:* ${formatDateBR(log?.data || log?.date)}`,
    `*EVA:* ${formatEva(log?.eva)}${log?.resposta ? ` · *Resposta:* ${log.resposta}` : ""}`,
  ];

  if (procs) lines.push(`*Condutas / Procedimentos:* ${procs}`);
  if (log?.pa || log?.heartRate || log?.spo2) {
    const vitals = [
      log.pa ? `PA ${log.pa}` : null,
      log.heartRate ? `FC ${log.heartRate} bpm` : null,
      log.spo2 ? `SpO2 ${log.spo2}%` : null,
    ].filter(Boolean);
    if (vitals.length) lines.push(`*Sinais Vitais:* ${vitals.join(" | ")}`);
  }
  const adms = (Array.isArray(log?.adms) ? log.adms : []).filter(a => a?.value);
  if (adms.length) lines.push(`*Goniometria:* ${adms.map(a => `${a.joint} ${a.movement}: ${a.value}°`).join(" · ")}`);
  const mrcs = (Array.isArray(log?.mrcs) ? log.mrcs : []).filter(m => m?.value);
  if (mrcs.length) lines.push(`*Força (MRC):* ${mrcs.map(m => `${m.muscle}: ${m.value}/5`).join(" · ")}`);
  const scales = (Array.isArray(log?.sessionScales) && log.sessionScales.length > 0) ? log.sessionScales : (log?.escalaData ? [log.escalaData] : []);
  if (scales.length) lines.push(`*Escalas:* ${scales.map(s => {
    const cls = resolveScaleInterpretation(s, "pt-BR");
    return `${s.shortName || s.scaleName || s.scale}: ${formatScaleScore(s)}${cls ? ` (${cls})` : ""}`;
  }).join(" · ")}`);
  if (log?.fadiga) lines.push(`*Fadiga:* ${log.fadiga}/10`);
  if (log?.tonusHoje) lines.push(`*Tônus:* ${log.tonusHoje}`);
  if (log?.toleranciaOrtostatica) lines.push(`*Tolerância ortostática:* ${log.toleranciaOrtostatica}`);
  const fadigaCentral = (Array.isArray(log?.fadigaCentral) ? log.fadigaCentral : []).filter(f => f && f !== "Nenhum");
  if (fadigaCentral.length) lines.push(`*Fadiga central:* ${fadigaCentral.join(", ")}`);
  if (log?.masSession && Object.values(log.masSession).some(v => v)) {
    lines.push(`*MAS (espasticidade):* ${Object.values(log.masSession).filter(v => v).reduce((a, b) => a + Number(b), 0)}`);
  }
  if (log?.evolucao) lines.push(`*Evolução:* ${stripInternalAiMarkersFromClinicalOutput(log.evolucao)}`);
  const sd = log?.structuredDetails || {};
  const doseParts = [
    sd.exercicio ? stripInternalAiMarkersFromClinicalOutput(sd.exercicio) : "",
    sd.series ? `${sd.series} séries` : "",
    sd.repeticoes ? `${sd.repeticoes} reps` : "",
    sd.carga || "",
    sd.tempo || "",
    sd.borgRealizado ? `Borg ${sd.borgRealizado}` : (sd.borgAlvo ? `Borg ${sd.borgAlvo}` : ""),
  ].filter(Boolean);
  if (doseParts.length) lines.push(`*Dose realizada:* ${doseParts.join(" · ")}`);
  if (sd.dorDurante !== undefined && sd.dorDurante !== null && String(sd.dorDurante).trim() !== "") {
    lines.push(`*Dor durante a sessão:* ${stripInternalAiMarkersFromClinicalOutput(sd.dorDurante)}`);
  }
  if (sd.progressaoRegressao) lines.push(`*Progressão / Regressão:* ${stripInternalAiMarkersFromClinicalOutput(sd.progressaoRegressao)}`);
  if (sd.adesaoDomiciliar) lines.push(`*Adesão domiciliar:* ${stripInternalAiMarkersFromClinicalOutput(sd.adesaoDomiciliar)}`);
  if (sd.funcaoAvd) lines.push(`*Função / AVD / Trabalho:* ${stripInternalAiMarkersFromClinicalOutput(sd.funcaoAvd)}`);
  if (sd.sono) lines.push(`*Sono:* ${stripInternalAiMarkersFromClinicalOutput(sd.sono)}`);
  if (sd.educacaoIntercorrencias) lines.push(`*Orientações e Intercorrências:* ${stripInternalAiMarkersFromClinicalOutput(sd.educacaoIntercorrencias)}`);
  if (sd.proximosPassos) lines.push(`*Próximos passos e Critérios:* ${stripInternalAiMarkersFromClinicalOutput(sd.proximosPassos)}`);
  if (sd.proximaReavaliacao) lines.push(`*Próxima reavaliação:* ${stripInternalAiMarkersFromClinicalOutput(sd.proximaReavaliacao)}`);
  if (log?.metas) lines.push(`*Meta para próxima sessão:* ${stripInternalAiMarkersFromClinicalOutput(log.metas)}`);
  lines.push("");
  lines.push(`*Profissional:* ${profName}${profCrefito}`);
  if (recordedLabel) lines.push(`_Registro eletrônico em ${recordedLabel}_`);
  return lines.join("\n");
}

/**
 * Gera HTML timbrado (papel branco, padrão do RELATÓRIO DE AVALIAÇÃO FISIOTERAPÊUTICA)
 * para uma sessão de evolução — pronto para imprimir em PDF ou anexar ao compartilhamento.
 */
export function buildEvolutionReportHtml({
  patientName = "—",
  patient = null,
  moduleLabel = "Fisioterapia Ortopédica",
  log = {},
  professional = null,
  generatedAt = new Date(),
} = {}) {
  const profName = safeText(professional?.nome, "Fisioterapeuta Responsável");
  const profCrefito = sanitizeCrefitoDisplay(professional?.crefito) ? ` · CREFITO ${sanitizeCrefitoDisplay(professional.crefito)}` : " · CREFITO pendente";
  const procs = Array.isArray(log?.procedimentos) ? log.procedimentos.filter(Boolean) : [];
  const scales = (Array.isArray(log?.sessionScales) && log.sessionScales.length > 0) ? log.sessionScales : (log?.escalaData ? [log.escalaData] : []);
  const adms = Array.isArray(log?.adms) ? log.adms.filter(a => a?.value) : [];
  const mrcs = Array.isArray(log?.mrcs) ? log.mrcs.filter(m => m?.value) : [];
  const retifs = Array.isArray(log?.retificacoes) ? log.retificacoes : [];

  const vitals = [];
  if (log?.pa) vitals.push(`P.A. ${log.pa}`);
  if (log?.heartRate) vitals.push(`FC ${log.heartRate} bpm`);
  if (log?.spo2) vitals.push(`SpO2 ${log.spo2}%`);

  const scalesHtml = scales.length > 0
    ? scales.map(s => `<tr><td><strong>${escapeHtml(safeText(s.shortName || s.scaleName))}</strong></td><td>${escapeHtml(formatScaleScore(s))}</td><td>${escapeHtml(safeText(resolveScaleInterpretation(s, "pt-BR")))}</td></tr>`).join("")
    : "";

  const retifHtml = retifs.map((r, i) => `
    <div class="retif">
      <div class="retif-head">Retificado em ${escapeHtml(formatDateBR(r.at))}${r.at && !Number.isNaN(new Date(r.at).getTime()) ? ` às ${escapeHtml(new Date(r.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }))}` : ""}${sanitizeCrefitoDisplay(r.crefito) ? ` · ${escapeHtml(sanitizeCrefitoDisplay(r.crefito))}` : ""}</div>
      ${r.justificativa ? `<div><strong>Justificativa:</strong> ${escapeHtml(r.justificativa)}</div>` : ""}
      <div>${escapeHtml(r.texto)}</div>
    </div>`).join("");

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatório de Evolução — SASYRA</title>
<style>
@page{margin:15mm}
body{font-family:Inter,'Segoe UI',sans-serif;color:#0F172A;line-height:1.65;font-size:13px;padding:36px;max-width:820px;margin:0 auto;background:#fff}
.letterhead{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:2px solid #0F766E;padding-bottom:14px;margin-bottom:22px}
.doc-title{font-size:15px;font-weight:800;color:#0F766E;text-transform:uppercase;letter-spacing:.04em}
.doc-sub{font-size:11px;color:#64748B;margin-top:2px}
h2{color:#0F6E56;font-size:12px;text-transform:uppercase;letter-spacing:.06em;margin:18px 0 8px;border-bottom:1px solid #E2E8F0;padding-bottom:4px}
p{margin:4px 0;text-align:justify;hyphens:auto}
th,td{text-align:left}
.chip{text-align:left;hyphens:none}
table{width:100%;border-collapse:collapse;font-size:12px;margin-top:6px}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #E2E8F0;vertical-align:top}
th{background:#F8FAFC;color:#475569;font-weight:700}
.chip{display:inline-block;background:#F0FDF4;color:#166534;padding:2px 10px;border-radius:999px;font-size:11px;margin:2px 4px 2px 0}
.retif{margin-top:8px;background:#FFF7ED;border:1px solid #FDBA74;border-radius:6px;padding:8px 10px;font-size:11.5px}
.retif-head{font-weight:800;color:#C2410C;margin-bottom:4px}
.footer{margin-top:28px;padding-top:14px;border-top:1px solid #E2E8F0;text-align:center;font-size:10.5px;color:#64748B}
@media print{body{padding:0}}
</style></head><body>
<div class="letterhead">
  <div>
    <div style="font-size:24px;font-weight:900;color:#033D47">SASYRA</div>
    <div style="font-size:11px;color:#9E762A;font-weight:600">Padrão Ouro em Reabilitação &amp; Evidência</div>
  </div>
  <div style="text-align:right">
    <div class="doc-title">Relatório de Evolução Fisioterapêutica</div>
    <div class="doc-sub">${escapeHtml(formatDateBR(generatedAt.toISOString()))} · ${escapeHtml(safeText(moduleLabel))}</div>
    <div class="doc-sub"><strong>${escapeHtml(profName)}</strong>${escapeHtml(profCrefito)}</div>
  </div>
</div>

<h2>Identificação do Paciente</h2>
<p><strong>Nome:</strong> ${escapeHtml(safeText(patientName))}${patient?.dataNasc ? ` &nbsp;·&nbsp; <strong>Nasc.:</strong> ${escapeHtml(formatDateBR(patient.dataNasc))}` : ""}${patient?.sexo ? ` &nbsp;·&nbsp; <strong>Sexo:</strong> ${escapeHtml(safeText(patient.sexo))}` : ""}</p>

<h2>Resumo da Sessão</h2>
<p><strong>Sessão:</strong> ${log?.sessaoNum ? `#${log.sessaoNum}` : "Registro"} &nbsp;·&nbsp; <strong>Data:</strong> ${escapeHtml(formatDateBR(log?.data || log?.date))} &nbsp;·&nbsp; <strong>EVA:</strong> ${escapeHtml(formatEva(log?.eva))}${log?.resposta ? ` &nbsp;·&nbsp; <strong>Resposta:</strong> ${escapeHtml(log.resposta)}` : ""}</p>
${vitals.length ? `<p><strong>Sinais vitais:</strong> ${escapeHtml(vitals.join(" · "))}</p>` : ""}

${procs.length ? `<h2>Condutas e Procedimentos Realizados</h2><p>${procs.map(p => `<span class="chip">${escapeHtml(p)}</span>`).join("")}</p>` : ""}

${adms.length ? `<h2>Goniometria</h2><p>${escapeHtml(adms.map(a => `${a.joint} ${a.movement}: ${a.value}°`).join(" · "))}</p>` : ""}
${mrcs.length ? `<h2>Força Muscular (MRC)</h2><p>${escapeHtml(mrcs.map(m => `${m.muscle}: ${m.value}/5`).join(" · "))}</p>` : ""}

${scalesHtml ? `<h2>Escalas Aplicadas na Sessão</h2><table><thead><tr><th>Escala</th><th>Pontuação</th><th>Interpretação</th></tr></thead><tbody>${scalesHtml}</tbody></table>` : ""}

${log?.evolucao ? `<h2>Evolução Clínica</h2><p>${escapeHtml(stripInternalAiMarkersFromClinicalOutput(log.evolucao))}</p>` : ""}

${retifHtml ? `<h2>Retificações / Adendos</h2>${retifHtml}` : ""}

${log?.metas ? `<h2>Meta para Próxima Sessão</h2><p>${escapeHtml(stripInternalAiMarkersFromClinicalOutput(log.metas))}</p>` : ""}

<div class="footer">
  <strong>${escapeHtml(profName)}</strong>${escapeHtml(profCrefito)} · SASYRA — Sistema de Assistência e Análise em Saúde<br/>
  Documento gerado em ${escapeHtml(generatedAt.toLocaleString("pt-BR"))}
</div>
</body></html>`;
}

/**
 * Gera síntese completa do relatório clínico pronta para envio via WhatsApp ao médico ou paciente.
 */
export function buildReportWhatsAppText({
  patientName = "—",
  moduleLabel = "Fisioterapia",
  clinicalData = null,
  pain = {},
  scales = [],
  cifList = [],
  logs = [],
  aiRes = "",
  professional = null,
  canExportFullReport = true,
  language = "pt-BR",
  gcsScore = null,
} = {}) {
  const en = isEnglishLang(language);
  const locale = en ? "en-US" : "pt-BR";
  const cd = clinicalData || {};
  const profName = safeText(professional?.nome, en ? "Responsible Physical Therapist" : "Fisioterapeuta Responsável");
  const profCrefito = sanitizeCrefitoDisplay(professional?.crefito)
    ? ` · ${sanitizeCrefitoDisplay(professional.crefito)}`
    : (en ? " · License not provided" : " · CREFITO não informado");

  const safeScales = Array.isArray(scales) ? scales.filter(Boolean) : [];
  const resolvedGcs = gcsScore != null
    ? gcsScore
    : (() => {
        const gcsEntry = safeScales.find(s => s?.scale === "gcs" || s?.shortName === "GCS" || /glasgow/i.test(s?.name || s?.scaleName || ""));
        return gcsEntry ? (gcsEntry.score ?? gcsEntry.raw ?? null) : null;
      })();

  const lines = [
    `*SASYRA — ${en ? "Physical Therapy Report" : "Relatório Fisioterapêutico"} (${safeText(moduleLabel)})*`,
    `*${en ? "Patient" : "Paciente"}:* ${safeText(patientName)}`,
    `*${en ? "Date" : "Data"}:* ${new Date().toLocaleDateString(locale)}`,
  ];

  if (cd.queixa) lines.push(`*${en ? "Chief Complaint" : "Queixa Principal"}:* ${sanitizeGlasgowInText(cd.queixa, resolvedGcs)}`);
  if (cd.diagnosticoCinesio) lines.push(`*${en ? "Physical Therapy Diagnosis" : "Diagnóstico Cinesioterapêutico"}:* ${sanitizeGlasgowInText(cd.diagnosticoCinesio, resolvedGcs)}`);
  lines.push(`*${en ? "Pain (VAS/NPRS)" : "Dor (EVA)"}:* ${en ? "Movement" : "Movimento"} ${formatEva(pain?.evaMov)} | ${en ? "Rest" : "Repouso"} ${formatEva(pain?.evaRep)}`);

  if ((pain?.localDor || []).length > 0) {
    const locs = (pain.localDor || []).map((l) => translateClinicalTerm(l, language));
    lines.push(`*${en ? "Location" : "Localização"}:* ${safeList(locs)}`);
  }

  const testRows = extractSpecialTestsRows(cd.tests, language);
  if (testRows.length > 0) {
    lines.push(`*${en ? "Special Tests" : "Testes Especiais"}:* ${testRows.slice(0, 6).map((t) => `${t.name}: ${t.result}`).join("; ")}`);
  }

  if (safeScales.length > 0) {
    const scaleLines = safeScales.map((s) => {
      const name = safeText(s.name || s.scaleName || s.shortName);
      const score = formatScaleScore(s);
      const cls = resolveScaleInterpretation(s, language);
      return `• ${name}: ${score}${cls ? ` (${cls})` : ""}`;
    });
    lines.push("", `*${en ? "Applied Clinical Scales" : "Escalas Clínicas Aplicadas"}:*`, ...scaleLines);
  }

  const cifGroups = groupCifByDomain(Array.isArray(cifList) ? cifList : [], { maxTotal: 10 });
  if (cifGroups.length > 0) {
    lines.push("", `*${en ? "ICF Classification (WHO)" : "Classificação CIF (OMS)"}:*`);
    for (const grp of cifGroups) {
      lines.push(`• *${translateCifHeading(grp.heading, language)}:* ${grp.items.map((c) => `${c.formatted || c.code} (${safeText(c.label || c.desc)})`).join("; ")}`);
    }
  }

  const safeLogs = Array.isArray(logs) ? logs : [];
  if (safeLogs.length > 0) {
    const last = safeLogs[0];
    const resp = last.resposta ? translateClinicalTerm(last.resposta, language) : "";
    lines.push(
      "",
      `*${en ? "Latest Progress" : "Última Evolução"} (${sessaoLabel(safeLogs.length, language)}):* ${formatDateBR(last.data || last.date, language)} — ${en ? "VAS/NPRS" : "EVA"} ${formatEva(last.eva)}${resp ? ` · ${resp}` : ""}`
    );
    const lastProcs = safeList(last?.procedimentos, "");
    if (lastProcs) lines.push(`*${en ? "Procedures" : "Procedimentos"}:* ${lastProcs}`);
    const excluded = en
      ? ["Procedures", "Response", "Progress", "Next session goal"]
      : ["Procedimentos", "Resposta", "Evolução", "Meta próxima sessão"];
    const lastRows = buildSessionFieldRows(last, language, resolvedGcs).filter(([k]) => !excluded.includes(k));
    for (const [k, v] of lastRows) lines.push(`*${k}:* ${safeText(v)}`);
    if (last.evolucao) lines.push(`*${en ? "Progress" : "Evolução"}:* ${stripInternalAiMarkersFromClinicalOutput(sanitizeGlasgowInText(last.evolucao, resolvedGcs)).slice(0, 220)}`);
  }

  lines.push(
    "",
    `*${en ? "Responsible Physical Therapist" : "Fisioterapeuta Responsável"}:* ${profName}${profCrefito}`
  );
  if (canExportFullReport) {
    lines.push(
      en
        ? "_If needed, please also attach the full PDF report generated by SASYRA._"
        : "_Caso necessário, encaminhe também o arquivo PDF completo gerado pelo SASYRA em anexo._"
    );
  }

  return lines.join("\n");
}
