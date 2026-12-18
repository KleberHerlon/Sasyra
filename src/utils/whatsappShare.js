import { groupCifByDomain } from "../data/cifEngine.js";
import { AI_CLINICAL_DISCLAIMER_PT } from "../config/site.js";
import { extractSpecialTestsRows, formatEva, safeList, safeText, sanitizeAiForReport } from "../core/reports/reportSanitizer.js";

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
  const profCrefito = professional?.crefito ? ` · ${professional.crefito}` : "";
  const procs = safeList(log?.procedimentos, "");
  const recordedLabel = log?.recordedAt && !Number.isNaN(new Date(log.recordedAt).getTime())
    ? new Date(log.recordedAt).toLocaleString("pt-BR")
    : null;

  const lines = [
    `*SASYRA — Evolução Clínica (${safeText(moduleLabel)})*`,
    `*Paciente:* ${safeText(patientName)}`,
    `*Sessão:* ${log?.sessaoNum ? `#${log.sessaoNum}` : "Registro"} · *Data:* ${safeText(log?.data || log?.date)}`,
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
  if (log?.evolucao) lines.push(`*Evolução:* ${log.evolucao}`);
  if (log?.metas) lines.push(`*Meta para próxima sessão:* ${log.metas}`);
  lines.push("");
  lines.push(`*Profissional:* ${profName}${profCrefito}`);
  if (recordedLabel) lines.push(`_Registro eletrônico em ${recordedLabel}_`);
  return lines.join("\n");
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
} = {}) {
  const cd = clinicalData || {};
  const profName = safeText(professional?.nome, "Fisioterapeuta Responsável");
  const profCrefito = professional?.crefito
    ? ` · ${professional.crefito}`
    : " · CREFITO não informado";

  const lines = [
    `*SASYRA — Relatório Fisioterapêutico (${safeText(moduleLabel)})*`,
    `*Paciente:* ${safeText(patientName)}`,
    `*Data:* ${new Date().toLocaleDateString("pt-BR")}`,
  ];

  if (cd.queixa) lines.push(`*Queixa Principal:* ${cd.queixa}`);
  if (cd.diagnosticoCinesio) lines.push(`*Diagnóstico Cinesioterapêutico:* ${cd.diagnosticoCinesio}`);
  lines.push(`*Dor (EVA):* Movimento ${formatEva(pain?.evaMov)} | Repouso ${formatEva(pain?.evaRep)}`);

  if ((pain?.localDor || []).length > 0) {
    lines.push(`*Localização:* ${safeList(pain.localDor)}`);
  }

  const testRows = extractSpecialTestsRows(cd.tests);
  if (testRows.length > 0) {
    lines.push(`*Testes Especiais:* ${testRows.slice(0, 6).map((t) => `${t.name}: ${t.result}`).join("; ")}`);
  }

  const safeScales = Array.isArray(scales) ? scales.filter(Boolean) : [];
  if (safeScales.length > 0) {
    const scaleLines = safeScales.map((s) => {
      const name = safeText(s.name || s.scaleName || s.shortName);
      const score = s.scoreDisplay || (s.max ? `${s.score ?? "—"}/${s.max}${s.pct !== undefined ? ` (${s.pct}%)` : ""}` : (s.pct !== undefined ? `${s.pct}%` : safeText(s.score)));
      const cls = s.classification || s.interpretation || s.level;
      return `• ${name}: ${score}${cls ? ` (${cls})` : ""}`;
    });
    lines.push("", "*Escalas Clínicas Aplicadas:*", ...scaleLines);
  }

  const cifGroups = groupCifByDomain(Array.isArray(cifList) ? cifList : [], { maxTotal: 10 });
  if (cifGroups.length > 0) {
    lines.push("", "*Classificação CIF (OMS):*");
    for (const grp of cifGroups) {
      lines.push(`• *${grp.heading}:* ${grp.items.map((c) => `${c.formatted || c.code} (${safeText(c.label || c.desc)})`).join("; ")}`);
    }
  }

  const safeLogs = Array.isArray(logs) ? logs : [];
  if (safeLogs.length > 0) {
    const last = safeLogs[0];
    lines.push(
      "",
      `*Última Evolução (${safeLogs.length} sessão(ões)):* ${safeText(last.data || last.date)} — EVA ${formatEva(last.eva)}${last.evolucao ? ` · ${last.evolucao.slice(0, 220)}` : ""}`
    );
  }

  const cleanAi = sanitizeAiForReport(aiRes);
  if (cleanAi) {
    lines.push("", `_${AI_CLINICAL_DISCLAIMER_PT}_`);
  }

  lines.push(
    "",
    `*Fisioterapeuta Responsável:* ${profName}${profCrefito}`,
    "_Caso necessário, encaminhe também o arquivo PDF completo gerado pelo SASYRA em anexo._"
  );

  return lines.join("\n");
}
