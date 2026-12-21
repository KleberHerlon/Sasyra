import { SASYRA_LOGO_PRINT_SVG } from "../../components/SasyraLogo";
import { groupCifByDomain } from "../../data/cifEngine.js";
import { AI_CLINICAL_DISCLAIMER_PT } from "../../config/site.js";
import { NEURO_TESTES } from "../../data/clinicalVideos.js";
import SCALES from "../../scales.js";

const NEURO_TEST_NAME_PT = {
  minimental: "Mini Exame do Estado Mental (MEEM)",
  tinel: "Teste de Tinel",
  phalen: "Teste de Phalen",
  gowers: "Sinal de Gowers",
};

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

// Pontuação de escala: exibe unidade do instrumento (m, s, pontos/máx ou %),
// nunca "null%", "undefined" ou "NaN".
const PERCENT_SCALE_IDS = new Set([
  "odi", "ndi", "womac", "faam", "quickdash", "koos", "ikdc", "acl-rsi",
  "worc", "ases", "prtee", "ffi", "visa-a", "visa-p", "akps", "visa-g",
  "ihot12", "hos", "hoos", "prwe", "auscan", "hagos", "fiq", "haq",
  "spadi", "wosi", "aos", "lcadl", "basfi", "lsi", "ybalance", "kps",
  "pedi", "rts", "gmfm", "mabc2", "denver2", "oabq", "udi6", "pisq12",
  "srs22",
]);

function lookupScaleDef(s) {
  if (!s) return null;
  const byName = SCALES[s.scaleName || s.name];
  if (byName) return byName;
  if (s.scale || s.shortName) {
    const targetId = String(s.scale || "").toLowerCase();
    const targetShort = String(s.shortName || "").toLowerCase();
    for (const def of Object.values(SCALES)) {
      if (
        (targetId && String(def.id || "").toLowerCase() === targetId) ||
        (targetShort && String(def.shortName || "").toLowerCase() === targetShort) ||
        (Array.isArray(def.aliases) && def.aliases.some(a => String(a).toLowerCase() === targetShort))
      ) {
        return def;
      }
    }
  }
  return null;
}

const LEGACY_MAX_BY_ID = {
  gcs: 15,
  tis: 23,
  barthel: 100,
  scim: 82,
  edss: 10,
  nihss: 42,
  dasi: 58.2,
  katz: 6,
  tinetti: 29,
  mna: 30,
  sppb: 12,
  sledai: 105,
  bpi: 110,
  akps: 32,
  cait: 37,
  "visa-g": 38,
};

function lookupScaleMax(s) {
  const def = lookupScaleDef(s);
  if (def) {
    if (Array.isArray(def.range)) return def.range[1];
    if (def.maxScore != null) return def.maxScore;
    if (typeof def.sections === "number" && typeof def.maxPerSection === "number") {
      return def.sections * def.maxPerSection;
    }
    if (def.id && LEGACY_MAX_BY_ID[def.id] != null) return LEGACY_MAX_BY_ID[def.id];
  }
  const idKey = String(s?.scale || s?.shortName || "").toLowerCase();
  return LEGACY_MAX_BY_ID[idKey] ?? null;
}

export function formatScaleScore(s) {
  if (!s) return "—";
  if (s.scoreDisplay && !/null|undefined|NaN/i.test(String(s.scoreDisplay))) return String(s.scoreDisplay);
  const def = lookupScaleDef(s);
  const score = s.score ?? s.raw;
  const hasScore = score !== null && score !== undefined && score !== "" && !Number.isNaN(Number(score));
  const max = s.max != null ? s.max : lookupScaleMax(s);
  const pctVal = s.pct !== null && s.pct !== undefined && s.pct !== "" && !Number.isNaN(Number(s.pct)) ? Number(s.pct) : null;

  if (def?.id === "mwt6" && hasScore) return `${score} m`;
  if ((def?.id === "tug" || def?.id === "tug_ped") && hasScore) return `${score} s`;

  const isPercent = def ? PERCENT_SCALE_IDS.has(def.id) : false;
  if (isPercent && pctVal !== null) return `${pctVal}%`;
  if (max != null && hasScore) return `${score}/${max}`;
  if (pctVal !== null) return `${pctVal}%`;
  return safeText(score);
}

export function sessaoLabel(n) {
  const v = Number(n) || 0;
  return `${v} ${v === 1 ? "sessão" : "sessões"}`;
}

export function formatDateBR(value) {
  if (value === null || value === undefined || value === "") return "—";
  const s = String(value).trim();
  if (!s || s === "undefined" || s === "NaN") return "—";
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toLocaleDateString("pt-BR");
  return s;
}

// Data local (YYYY-MM-DD) no fuso do usuário — evita "sessão futura" gerada por
// `toISOString()` (UTC), que em fusos negativos (Brasil) pode adiantar a data.
export function todayBR() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatDecimalBR(value, digits = 1) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(String(value).replace(",", "."));
  if (Number.isNaN(n)) return "—";
  return n.toFixed(digits).replace(".", ",");
}

export function imcFromPatient(pt = {}) {
  const p = parseFloat(String(pt.peso ?? "").replace(",", "."));
  const h = parseFloat(String(pt.altura ?? "").replace(",", ".")) / 100;
  if (!p || !h || h <= 0) return null;
  return (p / (h * h)).toFixed(1).replace(".", ",");
}

export function replaceLatexSymbols(text = "") {
  if (!text) return "";
  let s = String(text);
  const replacements = [
    [/\\leq\b|\\le\b/g, "≤"],
    [/\\geq\b|\\ge\b/g, "≥"],
    [/\\neq\b|\\ne\b/g, "≠"],
    [/\\approx\b/g, "≈"],
    [/\\pm\b/g, "±"],
    [/\\times\b/g, "×"],
    [/\\cdot\b/g, "·"],
    [/\\rightarrow\b|\\to\b/g, "→"],
    [/\\leftarrow\b/g, "←"],
    [/\\leftrightarrow\b/g, "↔"],
    [/\\mu\b/g, "μ"],
    [/\\alpha\b/g, "α"],
    [/\\beta\b/g, "β"],
    [/\\gamma\b/g, "γ"],
    [/\\delta\b/g, "δ"],
    [/\\Delta\b/g, "Δ"],
    [/\\theta\b/g, "θ"],
    [/\\sigma\b/g, "σ"],
    [/\\Omega\b/g, "Ω"],
    [/\^?\\circ\b|\\deg\b/g, "°"],
    [/\\%/g, "%"],
  ];
  for (const [pat, rep] of replacements) {
    s = s.replace(pat, rep);
  }
  // Unwrap inline LaTeX math like $≤ 4/10$ or $200 μs$ without touching currency like R$ 150
  s = s.replace(/(?<![RU])\$([^$\n]{1,120})\$/g, (full, inner) => {
    const trimmed = inner.trim();
    if (!trimmed) return full;
    if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) return full;
    return trimmed;
  });
  s = s.replace(/μ\s+s\b/g, "μs");
  return s;
}

export function cleanMarkdownAndLatex(text = "") {
  if (!text) return "";
  const latexCleaned = replaceLatexSymbols(text);
  return latexCleaned
    .split(/\r?\n/)
    .filter((line) => !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line))
    .map((line) => {
      // Remove caracteres invisíveis (BOM/zero-width) e negrito ANTES de remover '#'.
      let l = line.replace(/[\u200B-\u200D\uFEFF]/g, "");
      l = l.replace(/\*\*([^*\n]+)\*\*/g, "$1");
      l = l.replace(/^\s*(?:>\s*)+/, "");
      l = l.replace(/^\s*(?:#{1,6}\s*)+/, "");
      l = l.replace(/^\s*([-*•]|\d+[.)])\s+(?:#{1,6}\s*)+/, "$1 ");
      l = l.replace(/^\s*[-*]\s+/, "• ");
      l = l.replace(/__([^_\n]+)__/g, "$1");
      l = l.replace(/`([^`\n]+)`/g, "$1");
      return l;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripContingencyLines(aiRes = "") {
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

export function sanitizeAiForReport(aiRes = "") {
  const stripped = stripContingencyLines(aiRes);
  return stripped ? cleanMarkdownAndLatex(stripped) : "";
}

function splitInlineBoldRuns(line = "") {
  const cleaned = line.replace(/`([^`\n]+)`/g, "$1");
  const runs = [];
  const regex = /\*\*([^*\n]+)\*\*/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(cleaned)) !== null) {
    if (match.index > lastIdx) {
      runs.push({ text: cleaned.slice(lastIdx, match.index), bold: false });
    }
    runs.push({ text: match[1], bold: true });
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < cleaned.length) {
    runs.push({ text: cleaned.slice(lastIdx), bold: false });
  }
  return runs.length > 0 ? runs : [{ text: cleaned, bold: false }];
}

export function parseClinicalAiBlocks(aiRes = "") {
  const stripped = stripContingencyLines(aiRes);
  if (!stripped) return [];
  const normalized = replaceLatexSymbols(stripped);
  const lines = normalized.split(/\r?\n/);
  const blocks = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
    if (!trimmed) continue;
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) continue;

    // Títulos podem vir como "# Título", "**# Título**", "> # Título" ou "### # Título".
    const headingLine = trimmed
      .replace(/^(?:>\s*)+/, "")
      .replace(/^(?:\*{1,2}|_{1,2})(?=\s*#)/, "")
      .replace(/(?:\*{1,2}|_{1,2})$/, "")
      .trim();
    const hMatch = headingLine.match(/^(#{1,6})\s*(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const headingText = hMatch[2]
        .replace(/^(?:#{1,6}\s*)+/, "")
        .replace(/\*\*([^*\n]+)\*\*/g, "$1")
        .trim();
      if (headingText) {
        blocks.push({ type: level <= 2 ? "h3" : "h4", runs: [{ text: headingText, bold: true }] });
      }
      continue;
    }

    if (/^(?:\d+[.)]\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÜÇ]{3,}|[A-ZÁÀÂÃÉÊÍÓÔÕÚÜÇ0-9 .—-]{6,}:)$/.test(trimmed)) {
      blocks.push({ type: "h3", runs: [{ text: trimmed.replace(/\*\*([^*\n]+)\*\*/g, "$1"), bold: true }] });
      continue;
    }

    const liMatch = trimmed.match(/^(?:[-*•])\s+(.+)$/);
    if (liMatch) {
      const cleanLi = liMatch[1].replace(/^(?:#{1,6}\s*)+/, "").trim();
      blocks.push({ type: "li", runs: splitInlineBoldRuns(cleanLi) });
      continue;
    }

    const cleanParagraph = trimmed.replace(/^(?:\d+[.)]\s+)?(?:#{1,6}\s*)+/, (m) => {
      const numPrefix = m.match(/^\d+[.)]\s+/);
      return numPrefix ? numPrefix[0] : "";
    });
    blocks.push({ type: "p", runs: splitInlineBoldRuns(cleanParagraph) });
  }

  return blocks;
}

export function renderClinicalAiToHtml(aiRes = "") {
  const blocks = parseClinicalAiBlocks(aiRes);
  if (blocks.length === 0) return "";
  const out = [];
  let inList = false;

  const renderRuns = (runs) =>
    runs.map((r) => (r.bold ? `<strong>${escapeHtml(r.text)}</strong>` : escapeHtml(r.text))).join("");

  for (const b of blocks) {
    if (b.type === "li") {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${renderRuns(b.runs)}</li>`);
    } else {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      if (b.type === "h3") out.push(`<h3>${renderRuns(b.runs)}</h3>`);
      else if (b.type === "h4") out.push(`<h4>${renderRuns(b.runs)}</h4>`);
      else out.push(`<p>${renderRuns(b.runs)}</p>`);
    }
  }
  if (inList) out.push("</ul>");
  return out.join("\n");
}

export function extractSpecialTestsRows(tests) {
  if (!tests) return [];
  if (Array.isArray(tests)) {
    return tests
      .filter((t) => t && (t.name || t.nome) && (t.result || t.resultado))
      .map((t) => ({
        name: String(t.name || t.nome).trim(),
        result: String(t.result || t.resultado).trim(),
      }));
  }
  if (typeof tests !== "object") return [];
  return Object.entries(tests)
    .filter(([, result]) => Boolean(result && String(result).trim()))
    .map(([key, result]) => {
      const parts = key.includes("|") ? key.split("|") : [key];
      const testKey = parts[parts.length - 1];
      const rawName = parts.length > 1 ? parts.slice(1).join(" — ") : key;
      const name = NEURO_TESTES[testKey]?.nome || NEURO_TEST_NAME_PT[testKey] || rawName;
      return {
        name: String(name).trim(),
        result: String(result).trim(),
      };
    });
}

/**
 * Lista TODOS os campos preenchidos de uma evolução/sessão (ocultando os vazios),
 * em ordem clínica estável. Retorna pares [rótulo, valor] prontos para exibição
 * em tela, HTML/PDF e compartilhamento. Inclui os campos neurológicos
 * (fadiga, tônus, tolerância ortostática, MAS, fadiga central, vitais, etc.).
 */
export function buildSessionFieldRows(log = {}) {
  const rows = [];
  const procs = (Array.isArray(log.procedimentos) ? log.procedimentos : []).filter(Boolean);
  if (procs.length) rows.push(["Procedimentos", procs.join(", ")]);
  if (log.resposta) rows.push(["Resposta", log.resposta]);
  const scales = (Array.isArray(log.sessionScales) && log.sessionScales.length > 0)
    ? log.sessionScales
    : (log.escalaData ? [log.escalaData] : []);
  if (scales.length) {
    rows.push(["Escalas", scales.map(s => `${s.shortName || s.scaleName || s.scale || ""}: ${formatScaleScore(s)}${s.interpretation ? ` (${s.interpretation})` : ""}`).join(" · ")]);
  }
  const vitals = [];
  if (log.pa) vitals.push(`PA ${log.pa}`);
  if (log.heartRate) vitals.push(`FC ${log.heartRate} bpm`);
  if (log.spo2) vitals.push(`SpO₂ ${log.spo2}%`);
  if (vitals.length) rows.push(["Sinais vitais", vitals.join(" · ")]);
  const adms = (Array.isArray(log.adms) ? log.adms : []).filter(a => a?.value);
  if (adms.length) rows.push(["Goniometria", adms.map(a => `${a.joint} ${a.movement}: ${a.value}°`).join(" · ")]);
  const mrcs = (Array.isArray(log.mrcs) ? log.mrcs : []).filter(m => m?.value);
  if (mrcs.length) rows.push(["Força (MRC)", mrcs.map(m => `${m.muscle}: ${m.value}/5`).join(" · ")]);
  if (log.fadiga) rows.push(["Fadiga", `${log.fadiga}/10`]);
  if (log.tonusHoje) rows.push(["Tônus", log.tonusHoje]);
  if (log.toleranciaOrtostatica) rows.push(["Tolerância ortostática", log.toleranciaOrtostatica]);
  if (log.queixaDia) rows.push(["Queixa do dia", log.queixaDia]);
  const fadigaCentral = (Array.isArray(log.fadigaCentral) ? log.fadigaCentral : []).filter(f => f && f !== "Nenhum");
  if (fadigaCentral.length) rows.push(["Fadiga central", fadigaCentral.join(", ")]);
  if (log.masSession && Object.values(log.masSession).some(v => v)) {
    const masTotal = Object.values(log.masSession).filter(v => v).reduce((a, b) => a + Number(b), 0);
    rows.push(["MAS (espasticidade)", String(masTotal)]);
  }
  if (log.evolucao) rows.push(["Evolução", log.evolucao]);
  if (log.metas) rows.push(["Meta próxima sessão", log.metas]);
  return rows;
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
  const validAiRaw = stripContingencyLines(aiRes);
  const validAiHtml = validAiRaw ? renderClinicalAiToHtml(validAiRaw) : "";
  const pt = patient || {};
  const prof = professional || {};
  const cd = clinicalData || {};

  const logsHtml = safeLogs.length > 0
    ? safeLogs.map((l, i) => {
        const evaLabel = formatEva(l?.eva);
        const color = evaColorHex(l?.eva);
        const dateStr = formatDateBR(l?.data || l?.date);
        const recordedAtLabel = l?.recordedAt && !Number.isNaN(new Date(l.recordedAt).getTime())
          ? new Date(l.recordedAt).toLocaleString("pt-BR")
          : null;
        const authorLabel = l?.recordedBy?.nome
          ? `${l.recordedBy.nome}${l.recordedBy.crefito ? ` (${l.recordedBy.crefito})` : ""}`
          : null;
        const fieldRows = buildSessionFieldRows(l);
        return `
        <div class="report-block" style="border-left:3px solid ${color};padding-left:12px;margin-bottom:12px">
          <p><strong>Sessão ${safeLogs.length - i}</strong> — ${escapeHtml(dateStr)} — EVA <strong style="color:${color}">${escapeHtml(evaLabel)}</strong></p>
          ${(recordedAtLabel || authorLabel) ? `<p style="font-size:10.5px;color:#64748b">Registro eletrônico: ${recordedAtLabel ? escapeHtml(recordedAtLabel) : "—"}${authorLabel ? ` · ${escapeHtml(authorLabel)}` : ""}</p>` : ""}
          ${fieldRows.map(([k, v]) => `<p style="margin:3px 0"><strong>${escapeHtml(k)}:</strong> ${escapeHtml(safeText(v))}</p>`).join("")}
        </div>`;
      }).join("")
    : "<p>Nenhuma sessão registrada.</p>";

  const imcValue = imcFromPatient(pt);
  const patientDetails = [
    ["Nome", safeText(pt.nome || patientName)],
    pt.dataNasc ? ["Nascimento", formatDateBR(pt.dataNasc)] : null,
    pt.sexo ? ["Sexo", safeText(pt.sexo)] : null,
    pt.profissao ? ["Profissão", safeText(pt.profissao)] : null,
    pt.convenio ? ["Convênio", safeText(pt.convenio)] : null,
    pt.peso ? ["Peso", `${safeText(pt.peso)} kg`] : null,
    pt.altura ? ["Altura", `${safeText(pt.altura)} cm`] : null,
    imcValue ? ["IMC", imcValue] : null,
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

  const examTableRows = [
    cd.tono ? ["Tônus", cd.tono] : null,
    cd.marchaIndependente ? ["Independência na Marcha", cd.marchaIndependente] : null,
    Array.isArray(cd.tipoMarcha) && cd.tipoMarcha.length ? ["Padrão de Marcha", safeList(cd.tipoMarcha)] : (typeof cd.marcha === "string" && cd.marcha ? ["Padrão de Marcha", cd.marcha] : null),
    Array.isArray(cd.orteses) && cd.orteses.length ? ["Órteses / Dispositivos", safeList(cd.orteses)] : null,
    Array.isArray(cd.postura) && cd.postura.length ? ["Postura", safeList(cd.postura)] : null,
    Array.isArray(cd.coordenacao) && cd.coordenacao.length ? ["Coordenação", safeList(cd.coordenacao)] : null,
    cd.edema ? ["Edema", cd.edema] : null,
    cd.palpacao ? ["Palpação", cd.palpacao] : null,
    cd.sensib ? ["Sensibilidade", cd.sensib] : null,
    cd.reflexos ? ["Reflexos", cd.reflexos] : null,
    Array.isArray(cd.forcaRows) && cd.forcaRows.some(r => r?.value)
      ? ["Força Muscular (MRC)", cd.forcaRows.filter(r => r?.value).map(r => `${r.muscle || "Músculo"}: ${r.value}/5`).join(" · ")]
      : null,
    Array.isArray(cd.gonioRows) && cd.gonioRows.some(g => g?.value)
      ? ["Goniometria", cd.gonioRows.filter(g => g?.value).map(g => `${g.joint || ""} ${g.movement || ""}: ${g.value}°`).join(" · ")]
      : null,
    cd.obs ? ["Observações Clínicas", cd.obs] : null,
  ].filter(Boolean);

  const specialTestRows = extractSpecialTestsRows(cd.tests);

  const examFindingsHtml = Array.isArray(cd.examFindings) && cd.examFindings.length > 0
    ? `<div class="report-block"><h2>Sinais Vitais e Medidas</h2><table><tbody>${cd.examFindings.map(([k, v]) => `<tr><td><strong>${escapeHtml(k)}</strong></td><td>${escapeHtml(safeText(v))}</td></tr>`).join("")}</tbody></table></div>`
    : "";

  const gasometriaHtml = Array.isArray(cd.gasometria) && cd.gasometria.length > 0
    ? `<div class="report-block"><h2>Gasometria</h2><table><tbody>${cd.gasometria.map(([k, v]) => `<tr><td><strong>${escapeHtml(k)}</strong></td><td>${escapeHtml(safeText(v))}</td></tr>`).join("")}</tbody></table></div>`
    : "";

  const ventilacaoHtml = Array.isArray(cd.ventilacao) && cd.ventilacao.length > 0
    ? `<div class="report-block"><h2>Ventilação Mecânica</h2><table><tbody>${cd.ventilacao.map(([k, v]) => `<tr><td><strong>${escapeHtml(k)}</strong></td><td>${escapeHtml(safeText(v))}</td></tr>`).join("")}</tbody></table></div>`
    : "";

  const examHtml = (examTableRows.length > 0 || specialTestRows.length > 0)
    ? `<div class="report-block">
        <h2>Exame Físico e Testes Especiais</h2>
        ${examTableRows.length > 0 ? `<table><thead><tr><th>Parâmetro</th><th>Achado Clínico</th></tr></thead><tbody>${examTableRows.map(([k, v]) => `<tr><td><strong>${escapeHtml(k)}</strong></td><td>${escapeHtml(safeText(v))}</td></tr>`).join("")}</tbody></table>` : ""}
        ${specialTestRows.length > 0 ? `<table style="margin-top:10px"><thead><tr><th>Teste Especial</th><th>Resultado</th></tr></thead><tbody>${specialTestRows.map(t => {
          const color = /positivo/i.test(t.result) ? "#dc2626" : (/negativo/i.test(t.result) ? "#16a34a" : "#64748b");
          return `<tr><td><strong>${escapeHtml(t.name)}</strong></td><td style="color:${color};font-weight:700">${escapeHtml(t.result)}</td></tr>`;
        }).join("")}</tbody></table>` : ""}
      </div>`
    : "";

  const scalesHtml = safeScales.length > 0
    ? `<div class="report-block">
        <h2>Escalas Clínicas Aplicadas</h2>
        <table>
          <thead><tr><th>Escala</th><th>Pontuação</th><th>Classificação / Interpretação</th></tr></thead>
          <tbody>
            ${safeScales.map((s) => {
              const scoreText = formatScaleScore(s);
              return `<tr><td><strong>${escapeHtml(safeText(s.name || s.scaleName || s.shortName))}</strong></td><td>${escapeHtml(scoreText)}</td><td>${escapeHtml(safeText(s.classification || s.interpretation || s.level))}</td></tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`
    : "";

  const cifGroups = groupCifByDomain(safeCif, { maxTotal: 10 });
  const cifHtml = cifGroups.length > 0
    ? `<div class="report-block">
        <h2>Classificação CIF (OMS / COFFITO)</h2>
        <div class="cif-grid">
          ${cifGroups.map((group) => `
            <div class="cif-domain">
              <h4>${escapeHtml(group.heading)}</h4>
              <ul>
                ${group.items.map(c => `<li><strong>${escapeHtml(safeText(c.formatted || `${c.code}.${c.qualifier}`))}</strong> — ${escapeHtml(safeText(c.label || c.desc))}</li>`).join("")}
              </ul>
            </div>`).join("")}
        </div>
      </div>`
    : "";

  const profName = safeText(prof.nome, "Fisioterapeuta Responsável");
  const profCrefito = prof.crefito
    ? ` · ${escapeHtml(prof.crefito)}`
    : " · CREFITO não informado — preencher no perfil profissional (Resolução COFFITO nº 414/2012)";

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatório SASYRA — ${escapeHtml(safeText(moduleLabel))}</title>
<style>
@page { margin: 15mm; }
body{font-family:Inter,'Segoe UI',sans-serif;padding:32px;color:#0f172a;line-height:1.65;font-size:13px;max-width:860px;margin:0 auto;background:#fff}
pre{white-space:pre-wrap;margin:0;font-family:inherit}hr{margin:16px 0;border:none;border-top:1px solid #e2e8f0}
h1{color:#0e141b;font-size:20px;margin:0}h2{color:#0f6e56;font-size:13px;text-transform:uppercase;letter-spacing:.06em;margin:18px 0 8px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}
p{margin:4px 0;text-align:justify;hyphens:auto}
.tag{display:inline-block;background:#f0fdf4;color:#166534;padding:2px 10px;border-radius:6px;font-size:12px;hyphens:none;text-align:left}
.meta-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px 14px;font-size:12px}
table{width:100%;border-collapse:collapse;font-size:12px;margin-top:6px}
th,td{text-align:left;padding:7px 9px;border-bottom:1px solid #e2e8f0;vertical-align:top}
th{background:#f8fafc;color:#475569;font-weight:700}
ul{margin:4px 0 0 18px;padding:0;font-size:12px}
.cif-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px}
.cif-domain{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:8px 10px;break-inside:avoid;page-break-inside:avoid}
.cif-domain h4{margin:0 0 4px;font-size:11px;font-weight:800;color:#0f6e56;text-transform:uppercase;letter-spacing:.03em}
.cif-domain ul{margin:0 0 0 15px;font-size:11.5px}
.report-block{break-inside:avoid;page-break-inside:avoid;margin-bottom:14px}
.ai-editorial{background:#f8fafc;padding:14px 16px;border-radius:8px;font-size:12px;border:1px solid #e2e8f0;line-height:1.65}
.ai-editorial h3{color:#0f6e56;font-size:12.5px;text-transform:uppercase;letter-spacing:.04em;margin:12px 0 5px}
.ai-editorial h3:first-child{margin-top:0}
.ai-editorial h4{color:#0f172a;font-size:12px;font-weight:700;margin:9px 0 4px}
.ai-editorial p{margin:4px 0;color:#1e293b}
.ai-editorial ul{margin:4px 0 6px 18px;padding:0}
.ai-editorial li{margin:2px 0;color:#1e293b}
.ai-disclaimer{margin-top:10px;padding:8px 10px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;font-size:11px;color:#92400e;line-height:1.5}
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
  &nbsp; <strong>EVA Repouso:</strong> <span class="tag" style="background:${evaColorHex(safePain.evaRep)}18;color:${evaColorHex(safePain.evaRep)};font-weight:700">${escapeHtml(formatEva(safePain.evaRep))}</span>${safePain.evaNoturna !== null && safePain.evaNoturna !== undefined && safePain.evaNoturna !== "" ? `&nbsp; <strong>EVA Noturna:</strong> <span class="tag" style="background:${evaColorHex(safePain.evaNoturna)}18;color:${evaColorHex(safePain.evaNoturna)};font-weight:700">${escapeHtml(formatEva(safePain.evaNoturna))}</span>` : ""}</p>
  ${(safePain.localDor || []).length ? `<p><strong>Localização (mapa de dor):</strong> ${escapeHtml(safeList(safePain.localDor))}</p>` : ""}
  ${(safePain.caraterDor || []).length ? `<p><strong>Caráter:</strong> ${escapeHtml(safeList(safePain.caraterDor))}</p>` : ""}
  ${(safePain.melhora || []).length ? `<p><strong>Melhora com:</strong> ${escapeHtml(safeList(safePain.melhora))}</p>` : ""}
  ${(safePain.piora || []).length ? `<p><strong>Piora com:</strong> ${escapeHtml(safeList(safePain.piora))}</p>` : ""}
</div>
${examFindingsHtml}
${gasometriaHtml}
${ventilacaoHtml}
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
${validAiHtml ? `<div class="report-block"><h2>Análise Clínica Baseada em Evidências (Apoio IA)</h2><div class="ai-editorial">${validAiHtml}<div class="ai-disclaimer">${escapeHtml(AI_CLINICAL_DISCLAIMER_PT)}</div></div></div>` : ""}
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
  const specs = (unifiedRecord?.specialties || []).map(s => `${s.title}: ${sessaoLabel(s.logs?.length || 0)}, EVA ${formatEva(s.evaMov)}`);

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
