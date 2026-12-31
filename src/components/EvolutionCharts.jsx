import { buildEvolutionChartsModel, computeClinicalDelta } from "../core/evolution/evolutionChartData";

const C_CHART = {
  card: "var(--card)",
  surface: "var(--surface)",
  border: "var(--border)",
  borderLight: "var(--borderLight)",
  text: "var(--text)",
  textSub: "var(--textSub)",
  textMuted: "var(--textMuted)",
  green: "var(--green)",
  greenBg: "var(--greenBg)",
  amber: "var(--amber)",
  amberBg: "var(--amberBg)",
  red: "var(--red)",
  redBg: "var(--redBg)",
  blue: "var(--blue)",
};

function DeltaPill({ first, last, direction, unit = "", isEn = false }) {
  const { diff, status } = computeClinicalDelta(first, last, direction);
  const sign = diff > 0 ? "+" : "";
  const formattedDiff = `${sign}${Number.isInteger(diff) ? diff : diff.toFixed(1).replace(".", ",")}${unit}`;
  const label = status === "improved"
    ? (isEn ? "Clinical improvement" : "Melhora clínica")
    : status === "worsened"
      ? (isEn ? "Attention" : "Piora")
      : (isEn ? "Stable" : "Estável");
  const color = status === "improved" ? C_CHART.green : status === "worsened" ? C_CHART.red : C_CHART.textMuted;
  const bg = status === "improved" ? C_CHART.greenBg : status === "worsened" ? C_CHART.redBg : C_CHART.surface;
  return (
    <span style={{
      fontSize: 10,
      fontWeight: 700,
      color,
      background: bg,
      border: `1px solid ${color}40`,
      borderRadius: 999,
      padding: "2px 8px",
      whiteSpace: "nowrap",
    }}>
      {formattedDiff} · {label}
    </span>
  );
}

function LineSvgChart({ title, subtitle, points, minY, maxY, unit = "", direction = "lower_better", strokeColor = "var(--green)", isEn = false }) {
  const W = 520;
  const H = 165;
  const padL = 34;
  const padR = 24;
  const padT = 24;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const vals = points.map((p) => p.value);
  const lo = minY != null ? minY : Math.min(...vals);
  const hi = maxY != null ? maxY : Math.max(...vals);
  const span = Math.max(hi - lo, 1);

  const coords = points.map((p, i) => {
    const x = points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
    const y = padT + plotH - ((p.value - lo) / span) * plotH;
    return { ...p, x, y };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const first = points[0].value;
  const last = points[points.length - 1].value;
  const dirLabel = direction === "lower_better"
    ? (isEn ? "Lower is better" : "Menor = melhor")
    : (isEn ? "Higher is better" : "Maior = melhor");

  return (
    <div style={{ background: C_CHART.surface, border: `1px solid ${C_CHART.borderLight}`, borderRadius: 10, padding: "12px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: C_CHART.text }}>{title}</div>
          <div style={{ fontSize: 10, color: C_CHART.textMuted }}>{subtitle || dirLabel}</div>
        </div>
        <DeltaPill first={first} last={last} direction={direction} unit={unit} isEn={isEn} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block", overflow: "visible" }} role="img" aria-label={title}>
        {[0, 0.5, 1].map((ratio, idx) => {
          const y = padT + plotH * (1 - ratio);
          const tickVal = Math.round((lo + span * ratio) * 10) / 10;
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--border)" strokeDasharray="3 3" strokeWidth="1" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="var(--textMuted)">{tickVal}</text>
            </g>
          );
        })}
        <polyline fill="none" stroke={strokeColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={polyline} />
        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="4.5" fill={strokeColor} stroke="var(--card)" strokeWidth="1.5" />
            <text x={c.x} y={Math.max(12, c.y - 9)} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="var(--text)">
              {c.value}{unit}
            </text>
            <text x={c.x} y={H - 8} textAnchor="middle" fontSize="9" fill="var(--textMuted)">
              {c.axisLabel}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function BarSvgChart({ title, points, unit = "", direction = "higher_better", barColor = "var(--blue)", isEn = false }) {
  const W = 520;
  const H = 155;
  const padL = 34;
  const padR = 16;
  const padT = 24;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const vals = points.map((p) => p.value);
  const maxV = Math.max(...vals, 1);
  const first = points[0].value;
  const last = points[points.length - 1].value;
  const dirLabel = direction === "lower_better"
    ? (isEn ? "Lower score = clinical improvement" : "Menor escore = melhora clínica")
    : (isEn ? "Higher score = clinical improvement" : "Maior escore = melhora clínica");
  const slotW = plotW / points.length;
  const barW = Math.min(44, Math.max(18, slotW * 0.52));

  return (
    <div style={{ background: C_CHART.surface, border: `1px solid ${C_CHART.borderLight}`, borderRadius: 10, padding: "12px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: C_CHART.text }}>{title}</div>
          <div style={{ fontSize: 10, color: C_CHART.textMuted }}>{dirLabel}</div>
        </div>
        <DeltaPill first={first} last={last} direction={direction} unit={unit} isEn={isEn} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block", overflow: "visible" }} role="img" aria-label={title}>
        <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="var(--border)" strokeWidth="1" />
        {points.map((p, idx) => {
          const cx = padL + slotW * idx + slotW / 2;
          const barH = Math.max(4, (p.value / maxV) * plotH);
          const y = padT + plotH - barH;
          return (
            <g key={idx}>
              <rect x={cx - barW / 2} y={y} width={barW} height={barH} rx="4" fill={barColor} opacity="0.88" />
              <text x={cx} y={Math.max(12, y - 6)} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="var(--text)">
                {p.value}{unit}
              </text>
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="9" fill="var(--textMuted)">
                {p.axisLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function EvolutionCharts({ logs = [], assessments = [], language = "pt-BR", title = null }) {
  const isEn = String(language || "").toLowerCase().startsWith("en");
  let model;
  try {
    model = buildEvolutionChartsModel({
      logs: Array.isArray(logs) ? logs : [],
      assessments: Array.isArray(assessments) ? assessments : [],
      language,
    });
  } catch {
    return null;
  }

  if (!model || model.sessionCount === 0 || (!model.hasAnyChart && !model.hasSingleEvaSummary)) {
    return null;
  }

  return (
    <div style={{
      background: C_CHART.card,
      border: `1px solid ${C_CHART.border}`,
      borderRadius: 12,
      padding: "14px 16px",
      marginBottom: 14,
    }}>
      <div style={{ fontSize: 10, fontWeight: 800, color: C_CHART.green, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 10 }}>
        {title || (isEn ? "Clinical Evolution Overview" : "Evolução Gráfica")}
      </div>

      {model.hasSingleEvaSummary && !model.hasEvaChart && (
        <div style={{ fontSize: 12, color: C_CHART.textSub, background: C_CHART.surface, border: `1px solid ${C_CHART.borderLight}`, borderRadius: 8, padding: "8px 12px", marginBottom: model.hasAnyChart ? 10 : 0 }}>
          <strong>{isEn ? "Pain (VAS/NPRS)" : "Dor (EVA)"}:</strong> {model.evaSeries[0].axisLabel} — <strong>{model.evaSeries[0].value}/10</strong>
          <span style={{ color: C_CHART.textMuted, marginLeft: 8, fontSize: 11 }}>
            {isEn ? "(Chart available from 2+ sessions)" : "(Gráfico comparativo disponível a partir de 2 sessões)"}
          </span>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 10 }}>
        {model.hasEvaChart && (() => {
          const latestAssess = Array.isArray(assessments) && assessments.length > 0 ? assessments[0] : null;
          const evalMov = latestAssess?.evaMov ?? null;
          const evalRep = latestAssess?.evaRep ?? null;
          const firstSess = model.evaSeries[0];
          const originNote = (evalMov != null || evalRep != null)
            ? (isEn
              ? `Eval: Mov ${evalMov ?? "—"}/10 · Rest ${evalRep ?? "—"}/10 · First plotted point = Session 1 (${firstSess?.value}/10)`
              : `Avaliação: Mov ${evalMov ?? "—"}/10 · Rep ${evalRep ?? "—"}/10 · 1º ponto = Sessão 1 (${firstSess?.value}/10)`)
            : null;
          return (
            <LineSvgChart
              title={isEn ? "Pain Progression (VAS 0–10)" : "Evolução da Dor (EVA 0–10)"}
              subtitle={originNote}
              points={model.evaSeries}
              minY={0}
              maxY={10}
              unit="/10"
              direction="lower_better"
              strokeColor="var(--green)"
              isEn={isEn}
            />
          );
        })()}
        {model.scaleSeries.map((sc) => (
          <BarSvgChart
            key={sc.key}
            title={sc.name}
            points={sc.points}
            unit={sc.unit}
            direction={sc.direction}
            barColor="var(--blue)"
            isEn={isEn}
          />
        ))}
        {model.gonioSeries.map((g) => (
          <BarSvgChart
            key={g.key}
            title={isEn ? `ROM — ${g.name}` : `Goniometria (ADM) — ${g.name}`}
            points={g.points}
            unit="°"
            direction="higher_better"
            barColor="var(--green)"
            isEn={isEn}
          />
        ))}
        {model.forceSeries.map((f) => (
          <BarSvgChart
            key={f.key}
            title={isEn ? `Muscle Strength (MRC) — ${f.name}` : `Força Muscular (MRC) — ${f.name}`}
            points={f.points}
            unit="/5"
            direction="higher_better"
            barColor="var(--purple)"
            isEn={isEn}
          />
        ))}
      </div>
    </div>
  );
}
