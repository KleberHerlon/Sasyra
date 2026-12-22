import { useState } from "react";
import { todayBR } from "./core/reports/reportSanitizer";

const F = "'Inter',-apple-system,BlinkMacSystemFont,sans-serif";

function calcScale(scale, answers) {
  if (scale.calculate) {
    const res = scale.calculate(answers) || {};
    const max = res.max ?? (scale.maxPerSection ? scale.questions.length * scale.maxPerSection : null);
    return { ...res, max };
  }
  const maxItems = scale.questions.length;
  const sum = scale.questions.reduce((t, q) => t + (answers[q.id] ?? 0), 0);
  const maxRaw = maxItems * scale.maxPerSection;
  const pct = maxRaw > 0 ? Math.round((sum / maxRaw) * 100) : 0;
  return { raw: sum, max: maxRaw, pct };
}

// Opções em string carregam o escore no próprio texto (ex.: "4 — Abertura espontânea").
// Extrai o valor numérico para que a resposta armazenada seja o ESCORE, não o índice.
// Exige fim de string, dois-pontos, travessão ou espaço antes de hífen para não confundir faixas ("15-30 min", "1-2x/mês").
function parseOptionScore(opt) {
  if (typeof opt !== "string") return null;
  const m = opt.match(/^\s*(\d+(?:[.,]\d+)?)(?:\s*$|\s*[:—–]|\s+-)/);
  return m ? parseFloat(m[1].replace(",", ".")) : null;
}

function maxOptionScore(opts) {
  let m = null;
  for (const o of opts || []) {
    const s = parseOptionScore(o);
    if (s != null && (m == null || s > m)) m = s;
  }
  return m;
}

function formatMcidUnit(scale) {
  if (scale?.unit) return ` ${scale.unit}`;
  if (scale?.simple) return " pts";
  return scale?.maxPerSection ? " ppt" : " pts";
}

export default function ScaleModal({ scale, open, onClose, onSave, initial }) {
  const scaleKey = open && scale ? `${scale.id}::${JSON.stringify(initial ?? null)}` : null;
  const [prevKey, setPrevKey] = useState(scaleKey);
  const [answers, setAnswers] = useState(initial && typeof initial === "object" && !Array.isArray(initial) ? initial : {});
  const [simpleVal, setSimpleVal] = useState(() => {
    if (!scale?.simple) return "";
    const [minR, maxR] = scale.range || [0, 100];
    const initRaw = initial?.raw ?? initial?.value;
    return initRaw !== undefined && initRaw !== null && initRaw !== "" && Number.isFinite(Number(initRaw))
      ? Math.max(minR, Math.min(maxR, Number(initRaw)))
      : "";
  });
  const [saved, setSaved] = useState(false);

  if (scaleKey !== prevKey) {
    setPrevKey(scaleKey);
    setSaved(false);
    if (scale?.simple) {
      const [minR, maxR] = scale.range || [0, 100];
      const initRaw = initial?.raw ?? initial?.value;
      if (initRaw !== undefined && initRaw !== null && initRaw !== "" && Number.isFinite(Number(initRaw))) {
        setSimpleVal(Math.max(minR, Math.min(maxR, Number(initRaw))));
      } else {
        setSimpleVal("");
      }
      setAnswers({});
    } else {
      setAnswers(initial && typeof initial === "object" && !Array.isArray(initial) ? initial : {});
      setSimpleVal("");
    }
  }

  if (!open || !scale) return null;

  // ── Simple mode (numeric input) ──────────────────────────────────────
  if (scale.simple) {
    const [minR, maxR] = scale.range || [0, 100];
    const range = maxR - minR;
    const isHighGood = scale.goodDirection === "highIsGood";
    const numVal = Number(simpleVal);
    const hasValue = simpleVal !== "" && simpleVal !== null && Number.isFinite(numVal);
    const raw = hasValue ? Math.max(minR, Math.min(maxR, numVal)) : null;
    const pct = hasValue ? Math.round(((raw - minR) / range) * 100) : 0;
    const displayScore = pct;
    const interpretation = hasValue ? scale.interpret(raw) : null;
    const interp = interpretation?.pct || interpretation;
    const barColor = interp?.color || "var(--border)";

    return (
      <div style={{ position:"fixed", inset:0, zIndex:9999, background:"rgba(0,0,0,0.6)", display:"flex", alignItems:"center", justifyContent:"center", padding:16, fontFamily:F }}>
        <div style={{ background:"var(--bg)", border:"1px solid var(--border)", borderRadius:16, maxWidth:480, width:"100%", padding:"24px 28px" }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:20 }}>
            <div>
              <div style={{ fontSize:13, fontWeight:800, color:"var(--green)", letterSpacing:"0.05em" }}>ESCALA FUNCIONAL</div>
              <div style={{ fontSize:20, fontWeight:800, color:"var(--text)", marginTop:2 }}>{scale.name || scale.shortName}</div> {saved && <div style={{ fontSize:12, color:"var(--green)", marginTop:4 }}>Resultado salvo</div>}
            </div>
            <button onClick={onClose} style={{ background:"var(--card)", border:"1px solid var(--border)", borderRadius:8, color:"var(--textMuted)", width:32, height:32, fontSize:16, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center" }}>×</button>
          </div>

          <div style={{ background:"var(--card)", borderRadius:10, padding:"16px 20px", marginBottom:18, textAlign:"center" }}>
            <div style={{ fontSize:11, color:"var(--textMuted)", marginBottom:8 }}> Informe o valor obtido na escala {scale.shortName} ({minR}–{maxR})
              {isHighGood ? " · Maior = melhor" : " · Maior = pior"}
            </div>

            <div style={{ marginBottom:12 }}>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:14 }}>
                <span style={{ fontSize:12, color:"var(--textMuted)", minWidth:30, textAlign:"right" }}>{minR}</span>
                <input type="range" min={minR} max={maxR} step={range <= 10 ? 0.1 : 1}
                  value={hasValue ? raw : minR}
                  onChange={e => setSimpleVal(Number(e.target.value))}
                  style={{ flex:1, accentColor:"var(--green)" }} />
                <span style={{ fontSize:12, color:"var(--textMuted)", minWidth:30 }}>{maxR}</span>
              </div>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:10, marginTop:10 }}>
                <input type="number" min={minR} max={maxR} step={range <= 10 ? 0.1 : 1}
                  value={simpleVal}
                  onChange={e => {
                    const v = e.target.value;
                    if (v === "") { setSimpleVal(""); return; }
                    const n = Number(v);
                    if (!Number.isFinite(n)) return;
                    setSimpleVal(Math.max(minR, Math.min(maxR, n)));
                  }}
                  placeholder="—"
                  style={{ width:100, textAlign:"center", fontSize:28, fontWeight:800, color:"var(--text)", background:"transparent", border:"none", outline:"none", fontFamily:F }} />
                {hasValue && <span style={{ fontSize:13, fontWeight:700, color:"var(--textMuted)" }}>{scale.unit ? scale.unit : `/ ${maxR}`}</span>}
              </div>
            </div>

            {hasValue && (
              <div style={{ fontSize:12, color:"var(--textMuted)", fontWeight:700, marginBottom:8 }}>{scale.unit ? `${raw} ${scale.unit}` : `${raw}/${maxR}`}</div>
            )}
            <div style={{ height:8, background:"var(--border)", borderRadius:4, overflow:"hidden", marginBottom:8 }}>
              <div style={{ height:"100%", width:`${displayScore}%`, background:barColor, borderRadius:4, transition:"width 0.3s" }} />
            </div> {interp && (
              <div style={{ fontSize:12, color:interp.color, fontWeight:700 }}> {interp.level} — {interp.desc}
              </div>
            )}
            {scale.mcid !== undefined && (
              <div style={{ marginTop:6, fontSize:10, color:"var(--textMuted)", lineHeight:1.5 }}> MCID: ±{scale.mcid}{formatMcidUnit(scale)} &middot; MDC: ±{scale.mdc ?? Math.round(scale.mcid * 0.6)}{formatMcidUnit(scale)}
              </div>
            )}
          </div>

          <div style={{ display:"flex", gap:10, justifyContent:"flex-end", borderTop:"1px solid var(--border)", paddingTop:16 }}>
            <button onClick={onClose} style={{ background:"transparent", border:"1px solid var(--border)", borderRadius:8, padding:"8px 18px", fontSize:12, color:"var(--textMuted)", cursor:"pointer" }}>Fechar</button>
            <button disabled={!hasValue} onClick={() => {
              onSave({
                scale: scale.id,
                shortName: scale.shortName,
                scaleName: scale.name || scale.shortName,
                raw,
                max: maxR,
                pct: null,
                interpretation: interp?.level || "",
                mcid: scale.mcid,
                mdc: scale.mdc ?? (scale.mcid ? Math.round(scale.mcid * 0.6) : undefined),
                answers: { value: raw },
                date: todayBR(),
              });
              setSaved(true);
            }} style={{ background:hasValue?"var(--green)":"var(--border)", border:"none", borderRadius:8, padding:"8px 18px", fontSize:12, fontWeight:700, color:hasValue?"var(--primaryText)":"var(--textMuted)", cursor:hasValue?"pointer":"not-allowed" }}> {saved ? "Salvo " : "Salvar resultado"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Full mode (questions) ────────────────────────────────────────────
  const allAnswered = scale.questions.every(q => answers[q.id] !== undefined);
  const result = calcScale(scale, answers);
  const pct = result.pct;
  const hasComputedResult = result.raw != null && pct != null;
  const interpretation = hasComputedResult ? scale.interpret(pct, result.raw) : null;

  const handleAnswer = (qId, val) => {
    setAnswers(p => ({ ...p, [qId]: val }));
    setSaved(false);
  };

  const handleSave = () => {
    onSave({
      scale: scale.id,
      shortName: scale.shortName,
      scaleName: scale.name || scale.shortName,
      raw: result.raw,
      max: result.max ?? null,
      maxRaw: result.maxRaw ?? null,
      pct: scale.hidePercentage ? null : (result.pct ?? null),
      ...(result.formulaVersion != null ? { formulaVersion: result.formulaVersion } : {}),
      interpretation: interpretation?.level || "",
      mcid: scale.mcid,
      mdc: scale.mdc ?? (scale.mcid ? Math.round(scale.mcid * 0.6) : undefined),
      answers,
      date: todayBR(),
    });
    setSaved(true);
  };

  const barColor = allAnswered && interpretation ? interpretation.color : "var(--border)";
  const fullMax = result.max ?? result.maxRaw ?? (scale.questions.length * scale.maxPerSection);
  const fullSummaryText = !hasComputedResult
    ? `${scale.shortName}: —/${fullMax} pts`
    : scale.hidePercentage
      ? `${scale.shortName}: ${result.raw}/${fullMax} pts`
      : result.raw !== undefined
        ? `${scale.shortName}: ${result.raw}/${fullMax} pts (${pct}%)`
        : `${pct}%`;

  return (
    <div style={{ position:"fixed", inset:0, zIndex:9999, background:"rgba(0,0,0,0.6)", display:"flex", alignItems:"center", justifyContent:"center", padding:16, fontFamily:F }}>
      <div style={{ background:"var(--bg)", border:"1px solid var(--border)", borderRadius:16, maxWidth:700, width:"100%", maxHeight:"90vh", overflow:"auto", padding:"24px 28px" }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:20 }}>
          <div>
            <div style={{ fontSize:13, fontWeight:800, color:"var(--green)", letterSpacing:"0.05em" }}>ESCALA FUNCIONAL</div>
            <div style={{ fontSize:20, fontWeight:800, color:"var(--text)", marginTop:2 }}>{scale.name || scale.shortName}</div> {saved && <div style={{ fontSize:12, color:"var(--green)", marginTop:4 }}>Resultado salvo</div>}
          </div>
          <button onClick={onClose} style={{ background:"var(--card)", border:"1px solid var(--border)", borderRadius:8, color:"var(--textMuted)", width:32, height:32, fontSize:16, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center" }}>×</button>
        </div>

        <div style={{ background:"var(--card)", borderRadius:10, padding:"12px 16px", marginBottom:18 }}>
          <div style={{ fontSize:11, color:"var(--textMuted)", marginBottom:8 }}> {fullSummaryText}
          </div>
          <div style={{ height:8, background:"var(--border)", borderRadius:4, overflow:"hidden" }}>
            <div style={{ height:"100%", width:`${hasComputedResult ? pct : 0}%`, background:barColor, borderRadius:4, transition:"width 0.3s" }} />
          </div> {allAnswered && interpretation && (
            <div style={{ marginTop:8, fontSize:12, color:interpretation.color, fontWeight:700 }}> {interpretation.level} — {interpretation.desc}
            </div>
          )}
          {allAnswered && scale.mcid !== undefined && (
            <div style={{ marginTop:6, fontSize:10, color:"var(--textMuted)", lineHeight:1.5 }}> MCID: ±{scale.mcid}{formatMcidUnit(scale)} &middot; MDC: ±{scale.mdc ?? Math.round(scale.mcid * 0.6)}{formatMcidUnit(scale)}
            </div>
          )}
        </div>

        <div style={{ display:"flex", flexDirection:"column", gap:12 }}> {scale.questions.map((q, qi) => {
            const opts = q.o || [];
            return (
              <div key={q.id} style={{ background:"var(--card)", border:"1px solid var(--border)", borderRadius:10, padding:"10px 14px" }}>
                <div style={{ fontSize:11, fontWeight:700, color:"var(--text)", marginBottom:8 }}> {qi + 1}. {q.label}
                  {answers[q.id] !== undefined && (
                    <span style={{ color:"var(--green)", marginLeft:6, fontSize:10 }}>
                      ({typeof answers[q.id] === "number" ? `${answers[q.id]}/${q.max ?? maxOptionScore(opts) ?? (opts.length - 1)}` : ""})
                    </span>
                  )}
                </div>
                <div style={{ display:"flex", flexDirection:"column", gap:4 }}> {opts.length > 0 && typeof opts[0] === "string" ? (
                    opts.map((opt, oi) => {
                      const score = parseOptionScore(opt);
                      const val = score != null ? score : oi;
                      return (
                        <label key={oi} style={{ display:"flex", alignItems:"center", gap:8, padding:"4px 0", cursor:"pointer", fontSize:11, color:"var(--textSub)", lineHeight:1.4 }}>
                          <input type="radio" name={q.id} checked={answers[q.id] === val} onChange={() => handleAnswer(q.id, val)}
                            style={{ accentColor:"var(--green)", flexShrink:0 }} />
                          <span>{opt}</span>
                        </label>
                      );
                    })
                  ) : (
                    opts.map((opt, oi) => (
                      <label key={oi} style={{ display:"flex", alignItems:"center", gap:8, padding:"4px 0", cursor:"pointer", fontSize:11, color:"var(--textSub)", lineHeight:1.4 }}>
                        <input type="radio" name={q.id} checked={answers[q.id] === opt.s} onChange={() => handleAnswer(q.id, opt.s)}
                          style={{ accentColor:"var(--green)", flexShrink:0 }} />
                        <span>{opt.t}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ display:"flex", gap:10, marginTop:18, justifyContent:"flex-end", borderTop:"1px solid var(--border)", paddingTop:16 }}>
          <button onClick={onClose} style={{ background:"transparent", border:"1px solid var(--border)", borderRadius:8, padding:"8px 18px", fontSize:12, color:"var(--textMuted)", cursor:"pointer" }}>Fechar</button>
          <button onClick={handleSave} disabled={!allAnswered}
            style={{ background:allAnswered?"var(--green)":"var(--border)", border:"none", borderRadius:8, padding:"8px 18px", fontSize:12, fontWeight:700, color:allAnswered?"#0E141B":"var(--textMuted)", cursor:allAnswered?"pointer":"not-allowed" }}> {saved ? "Salvo " : "Salvar resultado"}
          </button>
        </div>
      </div>
    </div>
  );
}
