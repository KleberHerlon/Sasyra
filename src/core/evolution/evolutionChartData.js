/**
 * Extrai e normaliza séries temporais clínicas (EVA, escalas repetidas, ADM/goniometria e força MRC)
 * para exibição gráfica no histórico de sessões e no relatório final neutro.
 * Nunca altera os dados clínicos salvos e nunca expõe qualquer referência a IA/roteiro.
 */

const LOWER_IS_BETTER_RE = /\b(eva|nprs|vas|odi|oswestry|ndi|dash|quickdash|spadi|prwe|fes-?i|tug|timed up|mas|ashworth|borg|mmrc|mlhfq|minnesota|bode|cat|stop-?bang|epworth|psqi|isi|gad-?7|phq-?9|fiq|haq|womac|koos-?ps|hoos-?ps|roland|rmdq|tampa|tsk|pcs|visa|dn4|s-?lanss|pedro)\b/i;

export function getMetricDirection(nameOrId = "", explicitDirection = null) {
  if (explicitDirection === "lower_better" || explicitDirection === "higher_better") {
    return explicitDirection;
  }
  if (LOWER_IS_BETTER_RE.test(String(nameOrId || ""))) {
    return "lower_better";
  }
  return "higher_better";
}

function toShortDateLabel(rawDate, fallbackIdx) {
  const s = String(rawDate || "").trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}`;
  const br = s.match(/^(\d{2})\/(\d{2})(?:\/\d{2,4})?/);
  if (br) return `${br[1]}/${br[2]}`;
  return `S${fallbackIdx + 1}`;
}

function toNum(v) {
  if (v === "" || v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const cleaned = String(v).trim().replace(",", ".");
  const m = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

export function computeClinicalDelta(firstVal, lastVal, direction = "higher_better") {
  if (!Number.isFinite(firstVal) || !Number.isFinite(lastVal)) {
    return { diff: 0, status: "stable" };
  }
  const diff = Math.round((lastVal - firstVal) * 100) / 100;
  if (Math.abs(diff) < 0.01) return { diff: 0, status: "stable" };
  const improved = direction === "lower_better" ? diff < 0 : diff > 0;
  return { diff, status: improved ? "improved" : "worsened" };
}

function extractScalesFromRecord(record) {
  const out = [];
  const pushScale = (name, rawScore, extra = {}) => {
    const label = String(name || "").trim();
    const num = toNum(rawScore);
    if (!label || num == null) return;
    const key = label.toLowerCase().replace(/\s+/g, " ");
    const direction = getMetricDirection(label, extra.direction || (extra.inverted ? "lower_better" : null));
    out.push({ key, name: label, value: num, unit: extra.unit || "", direction });
  };

  if (Array.isArray(record?.sessionScales)) {
    record.sessionScales.forEach((sc) => {
      if (!sc) return;
      pushScale(sc.name || sc.scaleName || sc.id || sc.scaleId, sc.score ?? sc.value ?? sc.total, {
        unit: sc.unit || "",
        direction: sc.direction,
        inverted: sc.inverted,
      });
    });
  }
  if (Array.isArray(record?.scales)) {
    record.scales.forEach((sc) => {
      if (!sc) return;
      pushScale(sc.name || sc.scaleName || sc.id || sc.scaleId, sc.score ?? sc.value ?? sc.total, {
        unit: sc.unit || "",
        direction: sc.direction,
        inverted: sc.inverted,
      });
    });
  }
  if (record?.escalaData && typeof record.escalaData === "object") {
    const ed = record.escalaData;
    if (ed.name || ed.scaleName || ed.id) {
      pushScale(ed.name || ed.scaleName || ed.id, ed.score ?? ed.value ?? ed.total, {
        unit: ed.unit || "",
        direction: ed.direction,
        inverted: ed.inverted,
      });
    }
  }
  return out;
}

export function buildEvolutionChartsModel({ logs = [], assessments = [], language = "pt-BR" } = {}) {
  const isEn = String(language || "").toLowerCase().startsWith("en");
  const sortedLogs = [...(Array.isArray(logs) ? logs : [])]
    .filter((l) => l && typeof l === "object")
    .sort((a, b) => {
      const ta = String(a.recordedAt || a.data || a.date || "");
      const tb = String(b.recordedAt || b.data || b.date || "");
      return ta.localeCompare(tb);
    });

  const sortedAssessments = [...(Array.isArray(assessments) ? assessments : [])]
    .filter((a) => a && typeof a === "object")
    .sort((a, b) => {
      const ta = String(a.createdAt || a.data || a.date || "");
      const tb = String(b.createdAt || b.data || b.date || "");
      return ta.localeCompare(tb);
    });

  const evaSeries = [];
  sortedLogs.forEach((log, idx) => {
    const v = toNum(log.eva);
    if (v == null || v < 0 || v > 10) return;
    const rawDate = log.data || log.date || log.recordedAt || "";
    evaSeries.push({
      sessionIndex: idx + 1,
      axisLabel: `S${idx + 1} · ${toShortDateLabel(rawDate, idx)}`,
      dateLabel: toShortDateLabel(rawDate, idx),
      value: v,
    });
  });

  const scaleMap = new Map();
  const gonioMap = new Map();
  const forceMap = new Map();

  const appendScalePoint = (sc, axisLabel, dateLabel) => {
    if (!scaleMap.has(sc.key)) {
      scaleMap.set(sc.key, {
        key: sc.key,
        name: sc.name,
        unit: sc.unit || "",
        direction: sc.direction,
        points: [],
      });
    }
    scaleMap.get(sc.key).points.push({ axisLabel, dateLabel, value: sc.value });
  };

  const appendGonio = (rows, axisLabel, dateLabel) => {
    (Array.isArray(rows) ? rows : []).forEach((g) => {
      const joint = String(g?.joint || "").trim();
      const mov = String(g?.movement || "").trim();
      const val = toNum(g?.value);
      if (!joint || !mov || val == null || val <= 0) return;
      const label = `${joint} — ${mov}`;
      const key = label.toLowerCase();
      if (!gonioMap.has(key)) gonioMap.set(key, { key, name: label, unit: "°", direction: "higher_better", points: [] });
      gonioMap.get(key).points.push({ axisLabel, dateLabel, value: val });
    });
  };

  const appendForce = (rows, axisLabel, dateLabel) => {
    (Array.isArray(rows) ? rows : []).forEach((f) => {
      const muscle = String(f?.muscle || "").trim();
      const val = toNum(f?.value);
      if (!muscle || val == null || val < 0 || val > 5) return;
      const key = muscle.toLowerCase();
      if (!forceMap.has(key)) forceMap.set(key, { key, name: muscle, unit: "/5", direction: "higher_better", points: [] });
      forceMap.get(key).points.push({ axisLabel, dateLabel, value: val });
    });
  };

  if (sortedAssessments.length > 0) {
    const base = sortedAssessments[sortedAssessments.length - 1];
    const baseDate = toShortDateLabel(base.data || base.date || base.createdAt, 0);
    const baseAxis = isEn ? `Eval · ${baseDate}` : `Aval · ${baseDate}`;
    extractScalesFromRecord(base).forEach((sc) => appendScalePoint(sc, baseAxis, baseDate));
    appendGonio(base.gonio, baseAxis, baseDate);
    appendForce(base.forca, baseAxis, baseDate);
  }

  sortedLogs.forEach((log, idx) => {
    const rawDate = log.data || log.date || log.recordedAt || "";
    const shortDate = toShortDateLabel(rawDate, idx);
    const axisLabel = `S${idx + 1} · ${shortDate}`;
    extractScalesFromRecord(log).forEach((sc) => appendScalePoint(sc, axisLabel, shortDate));
    appendGonio(log.adms || log.structuredDetails?.adms, axisLabel, shortDate);
    appendForce(log.mrcs || log.structuredDetails?.mrcs, axisLabel, shortDate);
  });

  const scaleSeries = Array.from(scaleMap.values()).filter((s) => s.points.length >= 2);
  const gonioSeries = Array.from(gonioMap.values()).filter((s) => s.points.length >= 2);
  const forceSeries = Array.from(forceMap.values()).filter((s) => s.points.length >= 2);

  const hasEvaChart = evaSeries.length >= 2;
  const hasSingleEvaSummary = sortedLogs.length <= 2 && evaSeries.length === 1;
  const hasAnyChart = hasEvaChart || scaleSeries.length > 0 || gonioSeries.length > 0 || forceSeries.length > 0;

  return {
    sessionCount: sortedLogs.length,
    evaSeries,
    scaleSeries,
    gonioSeries,
    forceSeries,
    hasEvaChart,
    hasSingleEvaSummary,
    hasAnyChart,
  };
}
