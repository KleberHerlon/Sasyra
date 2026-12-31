import { useState, useRef, useEffect, useMemo, useLayoutEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { isTrialReadOnly, notifyTrialReadOnlyBlocked } from "./core/licensing/trialWriteGuard";
import { classifyEvaPain } from "./core/scales/evaStandard";
import {
  AlertTriangle,
  ArrowRight,
  Baby,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Layers,
  Lightbulb,
  Lock,
  Mic,
  Play,
  Search,
  Sparkles,
  Square,
  Unlock,
  Wallet,
  X,
} from "lucide-react";
import ClinicalVideoModal from "./components/ClinicalVideoModal";
import { extractYouTubeVideoId } from "./data/clinicalVideos";

export function useMediaQuery(query) {
  const [match, setMatch] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(query).matches : false
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(query);
    const fn = (e) => setMatch(e.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [query]);
  return match;
}
const C = {
  bg:          "var(--bg)",
  surface:     "var(--surface)",
  card:        "var(--card)",
  cardAlt:     "var(--cardAlt)",
  border:      "var(--border)",
  borderLight: "var(--borderLight)",
  green:       "var(--green)",
  greenDim:    "var(--greenDim)",
  greenDeep:   "var(--greenDeep)",
  greenBg:     "var(--greenBg)",
  greenBgHov:  "var(--greenBgHov)",
  amber:       "var(--amber)",
  amberBg:     "var(--amberBg)",
  red:         "var(--red)",
  redBg:       "var(--redBg)",
  blue:        "var(--blue)",
  blueBg:      "var(--blueBg)",
  purple:      "var(--purple)",
  purpleBg:    "var(--purpleBg)",
  text:        "var(--text)",
  textSub:     "var(--textSub)",
  textMuted:   "var(--textMuted)",
  textDim:     "var(--textDim)",
  white:       "var(--white)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";

const inp = (extra={}) => ({ width:"100%", boxSizing:"border-box", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:13, padding:"9px 12px", outline:"none", fontFamily:F, ...extra });
const sel = (extra={}) => ({...inp(), cursor:"pointer", ...extra});
const lbl = (extra={}) => ({ display:"block", fontSize:10, fontWeight:700, letterSpacing:"0.1em", textTransform:"uppercase", color:C.textMuted, marginBottom:5, ...extra });
const cardStyle = (extra={}) => ({ background:C.card, border:`1px solid ${C.border}`, borderRadius:14, padding:"20px 22px", marginBottom:14, ...extra });

const iconBtn = (active=false, activeColor=C.green, extra={}) => ({ background: active ? `${activeColor}18` : C.surface, border:`1px solid ${active ? activeColor+"50" : C.border}`, color: active ? activeColor : C.textMuted, borderRadius:8, padding:"6px 14px", fontSize:12, fontWeight: active ? 700 : 400, cursor:"pointer", fontFamily:F, transition:"all 0.12s", ...extra });
export const JOINTS = ["Coluna Cervical","Coluna Torácica","Coluna Lombar","Ombro D","Ombro E","Cotovelo D","Cotovelo E","Punho D","Punho E","Quadril D","Quadril E","Joelho D","Joelho E","Tornozelo D","Tornozelo E","ATM D","ATM E"];

export const MVMT = {
  "Coluna Cervical":["Flexão","Extensão","Inclinação D","Inclinação E","Rotação D","Rotação E"],
  "Coluna Torácica":["Flexão","Extensão","Rotação D","Rotação E"],
  "Coluna Lombar":["Flexão","Extensão","Inclinação D","Inclinação E","Rotação D","Rotação E"],
  "Ombro D":["Flexão","Extensão","Abdução","Adução","RI","RE","Abdução Horiz."],
  "Ombro E":["Flexão","Extensão","Abdução","Adução","RI","RE","Abdução Horiz."],
  "Cotovelo D":["Flexão","Extensão","Pronação","Supinação"],
  "Cotovelo E":["Flexão","Extensão","Pronação","Supinação"],
  "Punho D":["Flexão","Extensão","Desvio Radial","Desvio Ulnar"],
  "Punho E":["Flexão","Extensão","Desvio Radial","Desvio Ulnar"],
  "Quadril D":["Flexão","Extensão","Abdução","Adução","RI","RE"],
  "Quadril E":["Flexão","Extensão","Abdução","Adução","RI","RE"],
  "Joelho D":["Flexão","Extensão"],"Joelho E":["Flexão","Extensão"],
  "Tornozelo D":["Dorsiflexão","Plantarflexão","Inversão","Eversão"],
  "Tornozelo E":["Dorsiflexão","Plantarflexão","Inversão","Eversão"],
  "ATM D":["Abertura","Protrusão","Desvio"],"ATM E":["Abertura","Protrusão","Desvio"],
};
const REF = {
  "Flexão|Coluna Cervical":"0–45","Extensão|Coluna Cervical":"0–45","Inclinação D|Coluna Cervical":"0–45","Inclinação E|Coluna Cervical":"0–45","Rotação D|Coluna Cervical":"0–60","Rotação E|Coluna Cervical":"0–60",
  "Flexão|Coluna Lombar":"0–60","Extensão|Coluna Lombar":"0–25","Inclinação D|Coluna Lombar":"0–25","Inclinação E|Coluna Lombar":"0–25",
  "Flexão|Ombro D":"0–180","Abdução|Ombro D":"0–180","RE|Ombro D":"0–90","RI|Ombro D":"0–70","Extensão|Ombro D":"0–60",
  "Flexão|Ombro E":"0–180","Abdução|Ombro E":"0–180","RE|Ombro E":"0–90","RI|Ombro E":"0–70","Extensão|Ombro E":"0–60",
  "Flexão|Cotovelo D":"0–145","Pronação|Cotovelo D":"0–80","Supinação|Cotovelo D":"0–80",
  "Flexão|Cotovelo E":"0–145","Pronação|Cotovelo E":"0–80","Supinação|Cotovelo E":"0–80",
  "Flexão|Quadril D":"0–120","Extensão|Quadril D":"0–30","Abdução|Quadril D":"0–45","RI|Quadril D":"0–45","RE|Quadril D":"0–45",
  "Flexão|Quadril E":"0–120","Extensão|Quadril E":"0–30","Abdução|Quadril E":"0–45","RI|Quadril E":"0–45","RE|Quadril E":"0–45",
  "Flexão|Joelho D":"0–135","Flexão|Joelho E":"0–135",
  "Dorsiflexão|Tornozelo D":"0–20","Plantarflexão|Tornozelo D":"0–50","Inversão|Tornozelo D":"0–35","Eversão|Tornozelo D":"0–15",
  "Dorsiflexão|Tornozelo E":"0–20","Plantarflexão|Tornozelo E":"0–50","Inversão|Tornozelo E":"0–35","Eversão|Tornozelo E":"0–15",
};
export function getRef(mv, jt) { return REF[`${mv}|${jt}`] || ""; }
export function isOutOfRange(val, refStr) {
  if (!refStr || val === "" || val === null || val === undefined) return false;
  const m = refStr.match(/(\d+)[–-](\d+)/);
  if (!m) return false;
  const v = Number(val);
  if (!Number.isFinite(v)) return false;
  const min = Number(m[1]);
  const max = Number(m[2]);
  return v < min || v > max;
}

export function NumericDrum({ value, onChange, min, max, step=1, unit, label: lbl2 }) {
  const inc = () => onChange(Math.min(max, (parseFloat(value)||min)+step));
  const dec = () => onChange(Math.max(min, (parseFloat(value)||min)-step));
  return (
    <div>
      <span style={lbl()}>{lbl2}</span>
      <div style={{ display:"flex", alignItems:"center", background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, overflow:"hidden" }}>
        <button onClick={dec} style={{ background:"none", border:"none", color:C.textMuted, fontSize:18, padding:"0 14px", cursor:"pointer", height:44, display:"flex", alignItems:"center", borderRight:`1px solid ${C.border}` }}>−</button>
        <div style={{ flex:1, textAlign:"center" }}>
          <input type="number" value={value} min={min} max={max} step={step} onChange={e=>onChange(e.target.value)}
            style={{ ...inp(), border:"none", background:"transparent", textAlign:"center", fontSize:18, fontWeight:800, color:C.text, padding:"10px 4px" }}/>
        </div>
        <span style={{ fontSize:12, color:C.textMuted, paddingRight:10, paddingLeft:4 }}>{unit}</span>
        <button onClick={inc} style={{ background:"none", border:"none", color:C.green, fontSize:18, padding:"0 14px", cursor:"pointer", height:44, display:"flex", alignItems:"center", borderLeft:`1px solid ${C.border}` }}>+</button>
      </div>
    </div>
  );
}

function EvaFace({ value, size = 20 }) {
  // Expressão em traço fino que muda conforme a nota: 0-2 sorriso leve, 3-4 neutro,
  // 5-7 desconforto, 8-10 dor intensa.
  const v = Number(value);
  const isDefined = value !== null && value !== "" && !Number.isNaN(v);
  const color = !isDefined ? C.textDim : v <= 2 ? C.green : v <= 4 ? "#a3b18a" : v <= 7 ? C.amber : C.red;
  let mouth;
  if (!isDefined) {
    mouth = <line x1="7" y1="13" x2="13" y2="13" />;
  } else if (v <= 2) {
    mouth = <path d="M7 12.5 Q10 16 13 12.5" />;
  } else if (v <= 4) {
    mouth = <line x1="7" y1="13" x2="13" y2="13" />;
  } else if (v <= 7) {
    mouth = <path d="M7 12 Q10 10.5 13 12" />;
  } else {
    mouth = <path d="M7 10.5 Q10 13 13 10.5" />;
  }
  const eyeOpen = !isDefined || v <= 7;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden="true">
      <circle cx="10" cy="10" r="8.2" opacity="0.5" />
      {eyeOpen ? (
        <>
          <circle cx="7.1" cy="8.6" r="1.05" fill={color} stroke="none" />
          <circle cx="12.9" cy="8.6" r="1.05" fill={color} stroke="none" />
        </>
      ) : (
        <>
          <line x1="6" y1="8.6" x2="8.2" y2="8.6" />
          <line x1="11.8" y1="8.6" x2="14" y2="8.6" />
        </>
      )}
      {mouth}
    </svg>
  );
}

export function EvaSlider({ label: lbl2, value, onChange }) {
  const isDefined = value !== null && value !== "" && value !== undefined;
  const currentVal = isDefined ? Number(value) : null;
  const safeVal = isDefined && !Number.isNaN(currentVal) ? currentVal : 0;
  const evaStd = isDefined ? classifyEvaPain(safeVal, "pt-BR") : null;
  const color = !isDefined ? C.textDim : (evaStd?.color || C.amber);
  const desc = !isDefined ? "Não avaliado" : (evaStd?.level || "Sem dor");
  const segmentColor = (n) => (classifyEvaPain(n)?.color || C.amber);
  const trackBg = isDefined
    ? `linear-gradient(90deg, ${C.green} 0%, ${C.green} 20%, ${C.amber} 50%, ${C.red} 80%, ${C.red} 100%)`
    : (C.borderLight || "#e2e8f0");
  return (
    <div style={{ opacity: isDefined ? 1 : 0.7, transition: "opacity 0.2s" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8 }}>
        <span style={lbl()}>{lbl2}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <EvaFace value={isDefined ? safeVal : null} size={22} />
          <span style={{ fontSize: 22, fontWeight: 800, color, lineHeight: 1 }}>{isDefined ? safeVal : "—"}</span>
          <span style={{ fontSize: 11, color: C.textMuted, whiteSpace: "nowrap" }}>{isDefined ? `/10 · ${desc}` : desc}</span>
        </div>
      </div>
      {/* Trilha com gradiente suave por faixa de dor (neutra quando não avaliado) */}
      <div style={{ position: "relative", height: 12, borderRadius: 99, background: trackBg, opacity: 0.35, marginBottom: 4, overflow: "hidden" }} />
      <input
        key={isDefined ? "eva-defined" : "eva-empty"}
        type="range"
        min="0"
        max="10"
        step="1"
        value={isDefined ? safeVal : 0}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={lbl2}
        style={{
          width: "100%",
          accentColor: isDefined ? color : C.border,
          cursor: "pointer",
          height: 34,
          margin: "-26px 0 0 0",
          background: "transparent",
        }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: C.textDim, marginTop: -4, padding: "0 1px" }}>
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-label={`Nota ${n}`}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              fontSize: 10,
              lineHeight: 1,
              fontWeight: safeVal === n ? 800 : 500,
              color: safeVal === n ? segmentColor(n) : C.textDim,
              cursor: "pointer",
              fontFamily: F,
              width: "auto",
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 10, color: C.textMuted, marginTop: 5, opacity: 0.85 }}>
        Deslize ou toque na barra para indicar a dor
      </div>
    </div>
  );
}

export function TagSelect({ options, value, onChange, activeColor=C.green }) {
  const toggle = v => onChange(value.includes(v) ? value.filter(x=>x!==v) : [...value,v]);
  return (
    <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}> {options.map(o => {
        const v=o.value??o, l=o.label??o, active=value.includes(v);
        return <button key={v} onClick={()=>toggle(v)} style={{ ...iconBtn(active,activeColor), display:"inline-flex", alignItems:"center", gap:5 }}>{active && <Check size={12} strokeWidth={2} />}{l}</button>;
      })}
    </div>
  );
}

export function SingleSelect({ options, value, onChange, activeColor=C.green }) {
  return (
    <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}> {options.map(o => {
        const v=o.value??o, l=o.label??o, active=value===v;
        return <button key={v} onClick={()=>onChange(active?"":v)} style={iconBtn(active,activeColor)}>{l}</button>;
      })}
    </div>
  );
}

export function SessionCounter({ value, onChange }) {
  const { t } = useTranslation();
  return (
    <div>
      <span style={lbl()}>{t("moduleData.ortopedica.fields.authorizedSessions")}</span>
      <input
        type="number"
        min="1"
        max="120"
        value={value}
        onChange={e => onChange(e.target.value)}
        className="sasyra-subtle-input"
        style={{
          ...inp({
            width: "100%",
            textAlign: "left",
            fontSize: 14,
            fontWeight: value ? 600 : 400,
            padding: "9px 12px",
          }),
        }}
        placeholder={t("moduleData.ortopedica.fields.authorizedSessionsPlaceholder")}
      />
    </div>
  );
}

const SILENCE_STOP_MS = 4000;
const SILENCE_WARN_MS = 2500;

export function AudioField({ value, onChange, placeholder, rows=3 }) {
  const [rec, setRec] = useState(false);
  const [silent, setSilent] = useState(false);
  const [warnStop, setWarnStop] = useState(false);
  const rRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const lastSpeechAtRef = useRef(0);
  useEffect(() => { onChangeRef.current = onChange; });
  const supported = typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);

  const markSpeech = () => {
    lastSpeechAtRef.current = Date.now();
    setSilent(false);
    setWarnStop(false);
  };

  useEffect(() => {
    if (!supported) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const r = new SR(); r.lang="pt-BR"; r.continuous=true; r.interimResults=false;
    r.onresult = e => {
      // resultIndex evita duplicar transcrições anteriores acumuladas
      let t = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        t += e.results[i][0].transcript;
      }
      if (t) onChangeRef.current(p => (p ? p + " " + t.trim() : t.trim()));
      markSpeech();
    };
    r.onspeechstart = markSpeech;
    r.onerror = () => { setRec(false); setSilent(false); setWarnStop(false); };
    r.onend = () => { setRec(false); setSilent(false); setWarnStop(false); };
    rRef.current = r;
    return () => { try { r.stop(); } catch { /* ignore */ } };
  }, [supported]);

  // Detecção de silêncio: para automaticamente após 4s sem voz.
  useEffect(() => {
    if (!rec) return;
    lastSpeechAtRef.current = Date.now();
    const iv = setInterval(() => {
      const idle = Date.now() - lastSpeechAtRef.current;
      if (idle >= SILENCE_STOP_MS) {
        clearInterval(iv);
        try { rRef.current?.stop(); } catch { /* ignore */ }
        setRec(false); setSilent(false); setWarnStop(false);
      } else if (idle >= SILENCE_WARN_MS) {
        setWarnStop(true); setSilent(true);
      } else if (idle >= 800) {
        setSilent(true);
      }
    }, 400);
    return () => clearInterval(iv);
  }, [rec]);

  const toggle = () => {
    if (!rRef.current) return;
    if (rec) {
      rRef.current.stop();
      setRec(false); setSilent(false); setWarnStop(false);
    } else {
      lastSpeechAtRef.current = Date.now();
      rRef.current.start();
      setRec(true); setSilent(false); setWarnStop(false);
    }
  };

  const statusLabel = !rec ? "Parado" : warnStop ? "Vai parar…" : silent ? "Ouvindo silêncio…" : "Gravando…";
  const statusColor = !rec ? C.textMuted : warnStop ? C.amber : silent ? C.amber : C.green;

  return (
    <div style={{ position:"relative" }}>
      <textarea rows={rows} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}
        style={{...inp({resize:"vertical",lineHeight:1.6}), paddingRight:supported?56:12}}/> {supported && (
        <button onClick={toggle} title={rec?"Parar":"Ditar por voz"} aria-label={rec?"Parar":"Ditar por voz"}
          style={{ position:"absolute", right:8, top:8, background:rec?C.redBg:C.greenBg, border:`1px solid ${rec?C.red:C.green}50`, borderRadius:8, padding:"6px 8px", cursor:"pointer", display:"flex", alignItems:"center", gap:4, fontSize:12, color:rec?C.red:C.green, fontFamily:F, fontWeight:700 }}> {rec ? <><Square size={11} strokeWidth={2} /> Parar</> : <Mic size={13} strokeWidth={1.75} />}
        </button>
      )}
      {supported && rec && (
        <div style={{ display:"flex", alignItems:"center", gap:6, marginTop:6, fontSize:11, color:statusColor, fontWeight:600 }}>
          <span style={{ width:8, height:8, borderRadius:999, background:statusColor, display:"inline-block", animation: warnStop ? "none" : "sasyraPulse 1.2s ease-in-out infinite", flexShrink:0 }} />
          {statusLabel}
          <span style={{ color:C.textDim, fontWeight:400 }}>— parada automática após 4s de silêncio</span>
        </div>
      )}
    </div>
  );
}

export const MUSCLES = [
  { id:"quadricepsD", label:"Quadríceps D" },
  { id:"quadricepsE", label:"Quadríceps E" },
  { id:"isquiotibialD", label:"Isquiotibiais D" },
  { id:"isquiotibialE", label:"Isquiotibiais E" },
  { id:"gluteoD", label:"Glúteo D" },
  { id:"gluteoE", label:"Glúteo E" },
  { id:"manguitoD", label:"Manguito Rotador D" },
  { id:"manguitoE", label:"Manguito Rotador E" },
  { id:"tibialAnterior", label:"Tibial Anterior" },
  { id:"gastrocnemio", label:"Gastrocnêmio" },
  { id:"bicepsD", label:"Bíceps Braquial D" },
  { id:"bicepsE", label:"Bíceps Braquial E" },
];

export function MRCSelect({ value, onChange }) {
  const grades = ["0 – Sem contração","1 – Frêmito","2 – Sem gravidade","3 – Contra gravidade","4 – Resistência parcial","5 – Normal"];
  return (
    <select value={value} onChange={e=>onChange(e.target.value)} style={sel()}>
      <option value="">MRC…</option> {grades.map((g,i)=><option key={i} value={String(i)}>{g}</option>)}
    </select>
  );
}

export function MRCRow({ row, onUpdate, onRemove, muscleOptions }) {
  const isMobile = useMediaQuery("(max-width:767px)");
  const options = (muscleOptions || MUSCLES).map((m) => {
    if (typeof m === "string") return { id: m, label: m };
    return { id: m.id ?? m.label, label: m.label ?? m.id };
  });
  return (
    <div style={{ display:"grid", gridTemplateColumns:isMobile ? "1fr 100px 28px" : "2fr 200px 28px", gap:8, alignItems:"center", padding:"9px 0", borderBottom:`1px solid ${C.border}` }}>
      <select value={row.muscle} onChange={e=>onUpdate({...row,muscle:e.target.value})} style={sel()}>
        <option value="">Músculo…</option> {options.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
      <MRCSelect value={row.value} onChange={v=>onUpdate({...row,value:v})} />
      <button onClick={onRemove} style={{ background:"none", border:"none", color:C.textDim, fontSize:18, cursor:"pointer", padding:0, justifySelf:"center" }}>×</button>
    </div>
  );
}

export function GonioRow({ row, onUpdate, onRemove }) {
  const mvts = MVMT[row.joint]||[];
  const ref = getRef(row.movement, row.joint);
  const oor = isOutOfRange(row.value, ref);
  const isMobile = useMediaQuery("(max-width:767px)");
  if (isMobile) {
    return (
      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <select value={row.joint} onChange={e=>onUpdate({...row,joint:e.target.value,movement:""})} style={{ ...sel(), flex: 1, minWidth: 0 }}>
            <option value="">Articulação…</option> {JOINTS.map(j=><option key={j} value={j}>{j}</option>)}
          </select>
          <button onClick={onRemove} aria-label="Remover medição" style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.textDim, fontSize: 18, cursor: "pointer", borderRadius: 8, width: 32, height: 32, flexShrink: 0, lineHeight: 1, padding: 0 }}>×</button>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <select value={row.movement} onChange={e=>onUpdate({...row,movement:e.target.value})} style={{ ...sel(), flex: 1.4, minWidth: 0 }} disabled={!row.joint}>
            <option value="">Movimento…</option> {mvts.map(m=><option key={m} value={m}>{m}</option>)}
          </select>
          <div style={{ display: "flex", alignItems: "center", gap: 4, flex: 1, minWidth: 0 }}>
            <input type="number" min="0" max="360" inputMode="numeric" value={row.value} onChange={e=>onUpdate({...row,value:e.target.value})}
              style={{ ...inp({ textAlign: "center", border: `1.5px solid ${oor ? C.red : C.border}`, fontWeight: 700 }), width: "100%", minWidth: 0 }} placeholder="°"/>
            <span style={{ fontSize: 13, color: C.textMuted, flexShrink: 0 }}>°</span>
          </div>
          <div style={{ fontSize: 11, color: oor ? C.red : C.textMuted, textAlign: "center", fontWeight: oor ? 700 : 400, flexShrink: 0, minWidth: 46 }}>{ref ? `${ref}°` : "—"}</div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ display:"grid", gridTemplateColumns:"1.8fr 1.8fr 76px 72px 28px", gap:8, alignItems:"center", padding:"9px 0", borderBottom:`1px solid ${C.border}` }}>
      <select value={row.joint} onChange={e=>onUpdate({...row,joint:e.target.value,movement:""})} style={sel()}>
        <option value="">Articulação…</option> {JOINTS.map(j=><option key={j} value={j}>{j}</option>)}
      </select>
      <select value={row.movement} onChange={e=>onUpdate({...row,movement:e.target.value})} style={sel()} disabled={!row.joint}>
        <option value="">Movimento…</option> {mvts.map(m=><option key={m} value={m}>{m}</option>)}
      </select>
      <input type="number" min="0" max="360" value={row.value} onChange={e=>onUpdate({...row,value:e.target.value})}
        style={{...inp({textAlign:"center",border:`1.5px solid ${oor?C.red:C.border}`,fontWeight:700})}} placeholder="°"/>
      <div style={{ fontSize:11, color:oor?C.red:C.textMuted, textAlign:"center", fontWeight:oor?700:400, display:"flex", alignItems:"center", justifyContent:"center", gap:3 }}>{ref?`${ref}°`:"—"}{oor && <AlertTriangle size={12} strokeWidth={2} />}</div>
      <button onClick={onRemove} style={{ background:"none", border:"none", color:C.textDim, fontSize:18, cursor:"pointer", padding:0 }}>×</button>
    </div>
  );
}

export function TestCard({ test, result, onResult, specialty = "ortopedica" }) {
  const [open, setOpen] = useState(false);
  const [videoModalMode, setVideoModalMode] = useState(null);
  const borderColor = result==="Positivo"?`${C.red}60`:result==="Negativo"?`${C.green}50`:C.border;
  const videoId = test.videoStatus === "broken" ? null : extractYouTubeVideoId(test.video || test.videoUrl);
  return (
    <div style={{ background:C.surface, border:`1px solid ${borderColor}`, borderRadius:10, padding:"12px 14px", marginBottom:8 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:8 }}>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ fontWeight:700, fontSize:14, color:C.text }}>{test.name || test.nome}</div>
          <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>{test.desc}</div>
        </div>
        <div style={{ display:"flex", gap:6, flexShrink:0, alignItems:"center" }}>
          {videoId ? (
            <button
              type="button"
              onClick={() => setVideoModalMode("video")}
              style={{ background:C.greenBg, border:`1px solid ${C.green}40`, borderRadius:6, padding:"4px 10px", fontSize:11, color:C.green, cursor:"pointer", fontWeight:600, display:"inline-flex", alignItems:"center", gap:5, fontFamily:F }}
            >
              <Play size={11} strokeWidth={2} /> Vídeo
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setVideoModalMode("suggest")}
              style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:6, padding:"4px 10px", fontSize:11, color:C.textSub, cursor:"pointer", fontWeight:600, display:"inline-flex", alignItems:"center", gap:5, fontFamily:F }}
            >
              <Search size={11} strokeWidth={2} /> Sugerir vídeo
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            aria-label={open ? "Ocultar passo a passo" : "Mostrar passo a passo"}
            style={{ background:"none", border:"none", color:C.textMuted, cursor:"pointer", padding:"2px 4px", display:"inline-flex", alignItems:"center" }}
          >
            {open ? <ChevronUp size={16} strokeWidth={1.75} /> : <ChevronDown size={16} strokeWidth={1.75} />}
          </button>
        </div>
      </div>
      {open && (
        <div style={{ marginTop:10, background:C.card, borderRadius:8, padding:"10px 12px", fontSize:12, color:C.text, lineHeight:1.7 }}>
          <span style={{ color:C.green, fontWeight:700 }}>Como executar: </span>{test.how}
        </div>
      )}
      <div style={{ display:"flex", gap:6, marginTop:10 }}>
        {["Positivo","Negativo","Não realizado"].map(r => {
          const ac = r==="Positivo"?C.red:r==="Negativo"?C.green:C.amber;
          return (
            <button
              key={r}
              type="button"
              onClick={() => onResult?.(r)}
              style={{ flex:1, background:result===r?`${ac}15`:C.card, border:`1px solid ${result===r?ac:C.border}`, borderRadius:8, padding:"6px 4px", fontSize:11, fontWeight:result===r?700:400, color:result===r?ac:C.textMuted, cursor:"pointer", fontFamily:F }}
            >
              {r}
            </button>
          );
        })}
      </div>
      <ClinicalVideoModal
        open={Boolean(videoModalMode)}
        onClose={() => setVideoModalMode(null)}
        item={test}
        specialty={specialty}
        initialMode={videoModalMode || "video"}
      />
    </div>
  );
}

const formatBRLMoney = (n) =>
  (Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function MoneyCell({ label, suggested, value, onChange, btnStyle }) {
  const current = value != null ? Number(value) : suggested;
  const adjust = (delta) => {
    const next = Math.round((current + delta) * 100) / 100;
    if (next < 0) return;
    onChange(String(next));
  };
  const bs = btnStyle || { background:"transparent", border:`1px solid ${C.purple}44`, borderRadius:6, padding:"6px 6px", flex:"0 0 auto", minWidth:32, fontSize:12, fontWeight:700, color:C.purple, cursor:"pointer", fontFamily:F, boxSizing:"border-box" };
  const displayVal = value == null ? "" : String(value).replace(".", ",");
  return (
    <div style={{ background:C.card, borderRadius:8, padding:"10px 10px", border:`1px solid ${C.border}`, minWidth:0, overflow:"hidden", boxSizing:"border-box" }}>
      <div style={{ fontSize:9, color:C.textMuted, fontWeight:700, textTransform:"uppercase", marginBottom:6, overflowWrap:"anywhere" }}>{label}</div>
      <div style={{ display:"flex", flexWrap:"wrap", alignItems:"center", gap:4, minWidth:0 }}>
        <button type="button" style={bs} onClick={() => adjust(-50)} title="-50">−50</button>
        <button type="button" style={bs} onClick={() => adjust(-10)} title="-10">−10</button>
        <div style={{ display:"flex", alignItems:"center", flex:"1 1 92px", minWidth:84, boxSizing:"border-box", background:"transparent", border:`1px solid ${C.purple}55`, borderRadius:8, padding:"0 6px" }}>
          <span style={{ fontSize:12, fontWeight:700, color:C.purple, flexShrink:0, marginRight:3 }}>R$</span>
          <input
            type="text"
            inputMode="decimal"
            aria-label={label}
            value={displayVal}
            onChange={(e) => {
              const raw = e.target.value.replace(/\s/g, "");
              if (raw === "") { onChange(null); return; }
              const normalized = raw.replace(",", ".");
              if (/^0$|^[1-9]\d*$|^0\.\d{0,2}$|^[1-9]\d*\.\d{0,2}$/.test(normalized)) {
                onChange(normalized);
              }
            }}
            onFocus={(e) => e.target.select()}
            style={{ width:"100%", minWidth:0, boxSizing:"border-box", background:"transparent", border:"none", padding:"7px 2px", color:C.purple, fontWeight:900, fontSize:14, outline:"none", textAlign:"center" }}
            placeholder={formatBRLMoney(suggested)}
          />
        </div>
        <button type="button" style={bs} onClick={() => adjust(10)} title="+10">+10</button>
        <button type="button" style={bs} onClick={() => adjust(50)} title="+50">+50</button>
      </div>
      {value == null && <div style={{ fontSize:10, marginTop:4, color:C.textMuted }}>Sugerido: <strong>R$ {formatBRLMoney(suggested)}</strong></div>}
    </div>
  );
}

export function useProgress(patient, queixa, evaMov, gonio, testResults, kb, fisicoDone = false) {
  const { t } = useTranslation();
  const isMeaningfulGonioRow = (g) => {
    const v = g?.value;
    const num = v === "" || v === null || v === undefined ? NaN : Number(v);
    return Boolean(g?.joint && g?.movement) && Number.isFinite(num) && num > 0;
  };

  // "ident" é exibido mas NÃO entra no percentual clínico (identificação ≠ clínica).
  const steps = [
    { key:"ident",  label: t("moduleData.ortopedica.progress.ident"),  done: !!(patient.nome && patient.dataNasc && patient.sexo), counted: false },
    { key:"queixa", label: t("moduleData.ortopedica.progress.queixa"), done: queixa.length > 5, counted: true },
    { key:"dor",    label: t("moduleData.ortopedica.progress.dor"),    done: evaMov !== null && evaMov !== "", counted: true },
    { key:"fisico", label: t("moduleData.ortopedica.progress.fisico"), done: Boolean(fisicoDone), counted: true },
    { key:"gonio",  label: t("moduleData.ortopedica.progress.gonio"),  done: gonio?.some(isMeaningfulGonioRow), counted: true },
    { key:"testes", label: t("moduleData.ortopedica.progress.testes"), done: kb ? Object.values(testResults||{}).some(v=>v && v!=="Não realizado") : false, counted: true },
  ];
  const clinicalSteps = steps.filter(s => s.counted !== false);
  const doneClinical = clinicalSteps.filter(s => s.done).length;
  const pct = clinicalSteps.length > 0 ? Math.round((doneClinical / clinicalSteps.length) * 100) : 0;
  return { steps, pct };
}

export function Section({ title, icon, badge, children, accent }) {
  const isMobile = useMediaQuery("(max-width:767px)");
  return (
    <div style={cardStyle({ padding: isMobile ? "14px 12px" : "20px 22px", borderLeft: accent ? `3px solid ${accent}` : undefined })}>
      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:isMobile?12:18, paddingBottom:isMobile?10:12, borderBottom:`1px solid ${C.border}` }}>
        <span style={{ fontSize:16 }}>{icon}</span>
        <h3 style={{ margin:0, fontSize:isMobile?10:11, fontWeight:800, letterSpacing:"0.11em", textTransform:"uppercase", color:C.green, flex:1 }}>{title}</h3> {badge && <span style={{ fontSize:11, background:C.amberBg, color:C.amber, border:`1px solid ${C.amber}40`, borderRadius:20, padding:"2px 10px" }}>{badge}</span>}
      </div> {children}
    </div>
  );
}

export function Row({ children, cols="1fr 1fr", gap=14, mobileCols }) {
  const isMobile = useMediaQuery("(max-width:767px)");
  const nc = isMobile ? (mobileCols || "1fr") : cols;
  return <div style={{ display:"grid", gridTemplateColumns:nc, gap, marginBottom:isMobile?10:14 }}>{children}</div>;
}

export function Field({ l, children, span }) {
  return <div style={span?{gridColumn:`span ${span}`}:{}}><span style={lbl()}>{l}</span>{children}</div>;
}

export function SubHeading({ children }) {
  return (
    <div style={{ fontSize:11, fontWeight:800, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", borderBottom:`1px solid ${C.border}`, paddingBottom:6, marginBottom:12, marginTop:18 }}> {children}
    </div>
  );
}

export const CREFITO_REGIOES = {
  "Sul (RS/SC/PR)":         { consulta: 180, sessao: 160, avaliacao: 250, relatorio: 120 },
  "Sudeste SP":             { consulta: 220, sessao: 200, avaliacao: 320, relatorio: 150 },
  "Sudeste RJ/ES/MG":       { consulta: 190, sessao: 170, avaliacao: 280, relatorio: 130 },
  "Centro-Oeste":           { consulta: 170, sessao: 150, avaliacao: 240, relatorio: 110 },
  "Nordeste":               { consulta: 150, sessao: 140, avaliacao: 220, relatorio: 100 },
  "Norte":                  { consulta: 140, sessao: 130, avaliacao: 210, relatorio: 95  },
};

export function HonorariosCard({ convenio, regiao, sessoesAuth, patientId = null }) {
  const isMobile = useMediaQuery("(max-width:767px)");
  const readSavedSessionPrice = (pid) => {
    if (pid == null || typeof localStorage === "undefined") return null;
    try {
      const map = JSON.parse(localStorage.getItem("sasyra_valores_paciente") || "{}");
      return map[pid] != null ? Number(map[pid]) : null;
    } catch { return null; }
  };
  const [custom, setCustom] = useState(() => ({
    avaliacao: null,
    sessao: readSavedSessionPrice(patientId),
    consulta: null,
    relatorio: null,
  }));
  useEffect(() => {
    const sync = () => setCustom((c) => ({ ...c, sessao: readSavedSessionPrice(patientId) }));
    sync();
    if (typeof window === "undefined") return undefined;
    window.addEventListener("sasyra-valores-paciente-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("sasyra-valores-paciente-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, [patientId]);
  const updateSessionPrice = (v) => {
    setCustom((c) => ({ ...c, sessao: v }));
    if (patientId != null && typeof localStorage !== "undefined") {
      try {
        const map = JSON.parse(localStorage.getItem("sasyra_valores_paciente") || "{}");
        if (v == null || v === "") delete map[patientId];
        else map[patientId] = Number(v);
        localStorage.setItem("sasyra_valores_paciente", JSON.stringify(map));
        if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("sasyra-valores-paciente-changed"));
      } catch { /* ignore */ }
    }
  };
  if (convenio !== "Particular") return null;
  const tabela = CREFITO_REGIOES[regiao] || CREFITO_REGIOES["Centro-Oeste"];
  const sessoes = parseInt(sessoesAuth) || 10;
  const eff = {
    avaliacao: custom.avaliacao != null ? Number(custom.avaliacao) : tabela.avaliacao,
    sessao: custom.sessao != null ? Number(custom.sessao) : tabela.sessao,
    consulta: custom.consulta != null ? Number(custom.consulta) : tabela.consulta,
    relatorio: custom.relatorio != null ? Number(custom.relatorio) : tabela.relatorio,
  };
  const totalSessoes = eff.sessao * sessoes;
  const totalEstimado = eff.avaliacao + totalSessoes + eff.relatorio + eff.consulta;
  const btnStyle = { background:"transparent", border:`1px solid ${C.purple}44`, borderRadius:6, padding:"6px 6px", flex:"0 0 auto", minWidth:32, fontSize:12, fontWeight:700, color:C.purple, cursor:"pointer", fontFamily:F, boxSizing:"border-box" };
  return (
    <div style={{ background:C.purpleBg, border:`1px solid ${C.purple}40`, borderRadius:12, padding: isMobile ? "12px 12px" : "16px 18px", marginTop:12, minWidth:0, overflow:"hidden", boxSizing:"border-box" }}>
      <div style={{ fontSize:10, fontWeight:700, color:C.purple, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:12, display:"flex", alignItems:"center", gap:6 }}><Wallet size={13} strokeWidth={1.75} /> HONORÁRIOS CREFITO — REFERÊNCIA PARA ATENDIMENTO PARTICULAR</div>
      <div style={{ fontSize:10, color:C.textMuted, marginBottom:10 }}>Baseado na Tabela de Honorários do COFFITO (Res. 424/2013) e reajustes regionais. O valor por sessão fica sincronizado com Financeiro &gt; Pacientes.</div>
      <div style={{ background:C.card, borderRadius:8, padding:"10px 14px", border:`1px solid ${C.purple}30`, marginBottom:10 }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:8, flexWrap:"wrap" }}>
          <span style={{ fontSize:10, color:C.textMuted, fontWeight:700, textTransform:"uppercase" }}>Valor por sessão</span>
          <span style={{ fontSize:18, fontWeight:900, color:C.purple }}>R$ {formatBRLMoney(eff.sessao)}</span>
        </div>
      </div>
      <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fit, minmax(230px, 1fr))", gap:8, marginBottom:10, minWidth:0 }}>
        <MoneyCell label="Avaliação / Triagem" suggested={tabela.avaliacao} value={custom.avaliacao} onChange={(v)=>setCustom(c=>({...c, avaliacao:v}))} btnStyle={btnStyle}/>
        <MoneyCell label="Sessão de Fisioterapia" suggested={tabela.sessao} value={custom.sessao} onChange={updateSessionPrice} btnStyle={btnStyle}/>
        <MoneyCell label="Consulta de Retorno" suggested={tabela.consulta} value={custom.consulta} onChange={(v)=>setCustom(c=>({...c, consulta:v}))} btnStyle={btnStyle}/>
        <MoneyCell label="Relatório / Laudo" suggested={tabela.relatorio} value={custom.relatorio} onChange={(v)=>setCustom(c=>({...c, relatorio:v}))} btnStyle={btnStyle}/>
      </div>
      <div style={{ background:C.card, borderRadius:8, padding:"10px 14px", border:`1px solid ${C.purple}30` }}>
        <div style={{ fontSize:10, color:C.textMuted, lineHeight:1.6, marginBottom:8 }}>
          <div>Avaliação / Triagem: R$ {formatBRLMoney(eff.avaliacao)}</div>
          <div>{sessoes} sessões × R$ {formatBRLMoney(eff.sessao)}: R$ {formatBRLMoney(totalSessoes)}</div>
          <div>Consulta de Retorno: R$ {formatBRLMoney(eff.consulta)}</div>
          <div>Relatório / Laudo: R$ {formatBRLMoney(eff.relatorio)}</div>
        </div>
        <div style={{ height:1, background:`${C.purple}20`, marginBottom:8 }} />
        <div style={{ fontSize:10, color:C.textMuted, fontWeight:700, textTransform:"uppercase", marginBottom:4 }}>Valor total</div>
        <div style={{ fontSize:22, fontWeight:900, color:C.purple }}>R$ {formatBRLMoney(totalEstimado)}</div>
      </div>
      <div style={{ fontSize:10, color:C.textMuted, marginTop:8, lineHeight:1.5, display:"flex", alignItems:"flex-start", gap:6 }}>
        <AlertTriangle size={13} strokeWidth={1.75} style={{ color:C.amber, flexShrink:0, marginTop:2 }} />
        <span>Estes valores são <strong>referências mínimas</strong> sugeridas pelo CREFITO. O profissional pode definir seus honorários acima destes valores com base em especialização, experiência e localidade. Consulte sempre a tabela vigente do seu CREFITO regional.</span>
      </div>
    </div>
  );
}

// ── BodyMap ─────────────────────────────────────────────────────────────────
import Body from "react-muscle-highlighter";

const C_BODY = {
  green: "var(--green)",
  surface: "var(--surface)",
  card: "var(--card)",
  border: "var(--border)",
  textMuted: "var(--textMuted)",
};

const SVG_W = 724;
const SVG_H = 1448;

export const PART_SLUG = {
  "Cabeça":      { F:"head",        B:"head" },
  "Cervical":    { F:"neck",        B:"neck" },
  "Trapézio":    { F:"trapezius",   B:"trapezius" },
  "Trapézio D":  { F:"trapezius",   B:"trapezius",   side:"right" },
  "Trapézio E":  { F:"trapezius",   B:"trapezius",   side:"left" },
  "Torácica":    { B:"upper-back" },
  "Peitoral":    { F:"chest" },
  "Peitoral D":  { F:"chest",       side:"right" },
  "Peitoral E":  { F:"chest",       side:"left" },
  "Abdômen":     { F:"abs" },
  "Lombar":      { B:"lower-back" },
  "Sacroilíaca": { B:"sacral-overlay" },
  "Glúteos":     { B:"gluteal" },
  "Glúteo D":    { B:"gluteal",     side:"right" },
  "Glúteo E":    { B:"gluteal",     side:"left" },
  "Ombro D":     { F:"deltoids",    B:"deltoids",    side:"right" },
  "Ombro E":     { F:"deltoids",    B:"deltoids",    side:"left" },
  "Braço D":     { F:"biceps",      B:"triceps",     side:"right" },
  "Braço E":     { F:"biceps",      B:"triceps",     side:"left" },
  "Cotovelo D":  { F:"elbow-overlay", B:"elbow-overlay", side:"right" },
  "Cotovelo E":  { F:"elbow-overlay", B:"elbow-overlay", side:"left" },
  "Antebraço D": { F:"forearm",     B:"forearm",     side:"right" },
  "Antebraço E": { F:"forearm",     B:"forearm",     side:"left" },
  "Punho D":     { F:"wrist-overlay", B:"wrist-overlay", side:"right" },
  "Punho E":     { F:"wrist-overlay", B:"wrist-overlay", side:"left" },
  "Mão D":       { F:"hands",       B:"hands",       side:"right" },
  "Mão E":       { F:"hands",       B:"hands",       side:"left" },
  "Quadril D":   { F:"hip-overlay", B:"hip-overlay", side:"right" },
  "Quadril E":   { F:"hip-overlay", B:"hip-overlay", side:"left" },
  "Coxa D":      { F:"quadriceps",  B:"hamstring",   side:"right" },
  "Coxa E":      { F:"quadriceps",  B:"hamstring",   side:"left" },
  "Adutores D":  { F:"adductors",   B:"adductors",   side:"right" },
  "Adutores E":  { F:"adductors",   B:"adductors",   side:"left" },
  "Joelho D":    { F:"knees",       B:"knee-back-overlay", side:"right" },
  "Joelho E":    { F:"knees",       B:"knee-back-overlay", side:"left" },
  "Perna D":     { F:"tibialis",    B:"calves",      side:"right" },
  "Perna E":     { F:"tibialis",    B:"calves",      side:"left" },
  "Tornozelo D": { F:"ankles",      B:"ankles",      side:"right" },
  "Tornozelo E": { F:"ankles",      B:"ankles",      side:"left" },
  "Pé D":        { F:"feet",        B:"feet",        side:"right" },
  "Pé E":        { F:"feet",        B:"feet",        side:"left" },
};

export const BODYMAP_OVERLAY_ZONES = {
  front: [
    { id: "Trapézio D", left: 43, top: 21 },
    { id: "Trapézio E", left: 57, top: 21 },
    { id: "Cotovelo D", left: 25, top: 38 },
    { id: "Cotovelo E", left: 75, top: 38 },
    { id: "Antebraço D", left: 20, top: 43 },
    { id: "Antebraço E", left: 80, top: 43 },
    { id: "Punho D", left: 15, top: 47 },
    { id: "Punho E", left: 85, top: 47 },
    { id: "Quadril D", left: 35, top: 47 },
    { id: "Quadril E", left: 65, top: 47 },
    { id: "Tornozelo D", left: 41, top: 86 },
    { id: "Tornozelo E", left: 59, top: 86 },
    { id: "Pé D", left: 39, top: 93 },
    { id: "Pé E", left: 61, top: 93 },
  ],
  back: [
    { id: "Trapézio D", left: 57, top: 21 },
    { id: "Trapézio E", left: 43, top: 21 },
    { id: "Cotovelo D", left: 75, top: 38 },
    { id: "Cotovelo E", left: 25, top: 38 },
    { id: "Antebraço D", left: 80, top: 43 },
    { id: "Antebraço E", left: 20, top: 43 },
    { id: "Punho D", left: 85, top: 47 },
    { id: "Punho E", left: 15, top: 47 },
    { id: "Sacroilíaca", left: 50, top: 45 },
    { id: "Quadril D", left: 65, top: 47 },
    { id: "Quadril E", left: 35, top: 47 },
    { id: "Glúteo D", left: 56, top: 50 },
    { id: "Glúteo E", left: 44, top: 50 },
    { id: "Joelho D", left: 60, top: 70 },
    { id: "Joelho E", left: 40, top: 70 },
    { id: "Tornozelo D", left: 59, top: 86 },
    { id: "Tornozelo E", left: 41, top: 86 },
    { id: "Pé D", left: 61, top: 93 },
    { id: "Pé E", left: 39, top: 93 },
  ],
};

export function resolveBodyMapPartPress(slug, side, view = "front", activeSlug = PART_SLUG) {
  if (!slug) return null;
  const kv = view === "front" ? "F" : "B";
  const adjustedSide = kv === "F"
    ? (side === "left" ? "right" : side === "right" ? "left" : side)
    : side;
  const rev = {};
  Object.entries(activeSlug).forEach(([id, m]) => {
    ["F", "B"].forEach((v2) => {
      if (!m[v2]) return;
      rev[`${m[v2]}|${m.side || ""}|${v2}`] = id;
    });
  });
  if (slug === "hair") return "Cabeça";
  // Panturrilha vista frontal (calves em F) também resolve para Perna D/E
  if (slug === "calves" && kv === "F") {
    return adjustedSide === "right" ? "Perna D" : adjustedSide === "left" ? "Perna E" : null;
  }
  return rev[`${slug}|${adjustedSide || ""}|${kv}`] || rev[`${slug}||${kv}`] || null;
}

// Coordenadas SVG aproximadas (centro da região) para cada parte
const LABEL_POS = {
  "Cabeça":      { F:[362,180], B:[1086,180] },
  "Cervical":    { F:[362,270], B:[1086,270] },
  "Trapézio":    { F:[362,305], B:[1086,305] },
  "Torácica":    { B:[1086,420] },
  "Peitoral":    { F:[362,355] },
  "Abdômen":     { F:[362,510] },
  "Lombar":      { B:[1086,550] },
  "Sacroilíaca": { B:[1086,635] },
  "Glúteos":     { B:[1086,720] },
  // Front view (F) x-coordinates are mirrored from visual to anatomical:
  // visual left = anatomical right, visual right = anatomical left.
  // y-coordinates and back view (B) are unchanged.
  "Ombro D":     { F:[275,340], B:[1228,340] },
  "Ombro E":     { F:[450,340], B:[980,340] },
  "Braço D":     { F:[200,490], B:[1210,500] },
  "Braço E":     { F:[525,490], B:[930,500] },
  "Antebraço D": { F:[130,680], B:[1318,650] },
  "Antebraço E": { F:[595,680], B:[878,650] },
  "Mão D":       { F:[55,720],  B:[1400,690] },
  "Mão E":       { F:[670,720],  B:[790,690]  },
  "Coxa D":      { F:[300,840], B:[1160,850] },
  "Coxa E":      { F:[425,840], B:[1000,850] },
  "Quadril D":   { F:[300,760], B:[1160,760] },
  "Quadril E":   { F:[425,760], B:[1000,760] },
  "Adutores D":  { F:[300,920], B:[1160,950] },
  "Adutores E":  { F:[425,920], B:[1000,950] },
  "Joelho D":    { F:[290,1008] },
  "Joelho E":    { F:[435,1008] },
  "Perna D":     { F:[290,1130], B:[1170,1100] },
  "Perna E":     { F:[435,1130], B:[990,1100] },
  "Tornozelo D": { F:[295,1250], B:[1150,1260] },
  "Tornozelo E": { F:[430,1250], B:[998,1260] },
  "Pé D":        { F:[275,1340], B:[1155,1340] },
  "Pé E":        { F:[450,1340], B:[970,1340] },
};

const SLUG_REV = {};
Object.entries(PART_SLUG).forEach(([id, m]) => {
  ["F","B"].forEach(v => {
    if (!m[v]) return;
    SLUG_REV[`${m[v]}|${m.side||""}|${v}`] = id;
  });
});

const BODY_DETAILS = {
  "Cabeça":      { joint:"Crânio, Articulação Temporomandibular (ATM)", muscles:"Músculos da mastigação (Masseter, Temporal, Pterigóideos), Músculos da face, Músculos do crânio" },
  "Cervical":    { joint:"Coluna Cervical (C1-C7)", muscles:"Esternocleidomastóideo, Trapézio descendente, Escalenos, Esplênios, Paravertebrais cervicais" },
  "Trapézio":    { joint:"Cintura escapular (escápula e clavícula)", muscles:"Trapézio (descendente, transverso e ascendente)" },
  "Trapézio D":  { joint:"Cintura escapular direita", muscles:"Trapézio superior/médio direito" },
  "Trapézio E":  { joint:"Cintura escapular esquerda", muscles:"Trapézio superior/médio esquerdo" },
  "Torácica":    { joint:"Coluna Torácica (T1-T12)", muscles:"Paravertebrais torácicos, Romboides, Latíssimo do dorso, Intercostais" },
  "Peitoral":    { joint:"Articulação Esternocostal, Costovertebral", muscles:"Peitoral maior, Peitoral menor, Serrátil anterior" },
  "Peitoral D":  { joint:"Cintura escapular / esternocostal direita", muscles:"Peitoral maior e menor direito" },
  "Peitoral E":  { joint:"Cintura escapular / esternocostal esquerda", muscles:"Peitoral maior e menor esquerdo" },
  "Abdômen":     { joint:"Parede abdominal", muscles:"Reto abdominal, Oblíquo externo, Oblíquo interno, Transverso abdominal" },
  "Lombar":      { joint:"Coluna Lombar (L1-L5)", muscles:"Paravertebrais lombares, Quadrado lombar, Multífidos, Iliopsoas" },
  "Sacroilíaca": { joint:"Articulação Sacroilíaca", muscles:"Glúteo máximo, Piriforme, Iliopsoas, Obturadores, Gêmeos" },
  "Glúteos":     { joint:"Articulação Coxofemoral (posterior)", muscles:"Glúteo máximo, Glúteo médio, Glúteo mínimo, Piriforme" },
  "Glúteo D":    { joint:"Articulação Coxofemoral direita (posterior)", muscles:"Glúteo máximo, médio e mínimo direito" },
  "Glúteo E":    { joint:"Articulação Coxofemoral esquerda (posterior)", muscles:"Glúteo máximo, médio e mínimo esquerdo" },
  "Ombro D":     { joint:"Glenoumeral, Acromioclavicular, Esternoclavicular", muscles:"Supraespinhal, Infraespinhal, Subescapular, Redondo menor (Manguito Rotador), Deltoide, Bíceps braquial" },
  "Ombro E":     { joint:"Glenoumeral, Acromioclavicular, Esternoclavicular", muscles:"Supraespinhal, Infraespinhal, Subescapular, Redondo menor (Manguito Rotador), Deltoide, Bíceps braquial" },
  "Braço D":     { joint:"Articulação Úmero-Ulnar, Úmero-Radial (Cotovelo)", muscles:"Bíceps braquial, Tríceps braquial, Braquial, Braquiorradial" },
  "Braço E":     { joint:"Articulação Úmero-Ulnar, Úmero-Radial (Cotovelo)", muscles:"Bíceps braquial, Tríceps braquial, Braquial, Braquiorradial" },
  "Cotovelo D":  { joint:"Cotovelo direito (Úmero-ulnar / Úmero-radial)", muscles:"Bíceps, Tríceps, Braquiorradial, Epicôndilos" },
  "Cotovelo E":  { joint:"Cotovelo esquerdo (Úmero-ulnar / Úmero-radial)", muscles:"Bíceps, Tríceps, Braquiorradial, Epicôndilos" },
  "Antebraço D": { joint:"Articulação Radiocárpica, Médio-cárpica (Punho)", muscles:"Flexores radial/ulnar do carpo, Extensores radial/ulnar do carpo, Palmar longo, Pronadores, Supinadores" },
  "Antebraço E": { joint:"Articulação Radiocárpica, Médio-cárpica (Punho)", muscles:"Flexores radial/ulnar do carpo, Extensores radial/ulnar do carpo, Palmar longo, Pronadores, Supinadores" },
  "Punho D":     { joint:"Punho direito (Radiocárpica / Radioulnar distal)", muscles:"Flexores e extensores do carpo direitos" },
  "Punho E":     { joint:"Punho esquerdo (Radiocárpica / Radioulnar distal)", muscles:"Flexores e extensores do carpo esquerdos" },
  "Mão D":       { joint:"Articulações Carpometacárpicas, Metacarpo-falângicas, Interfalângicas", muscles:"Tenares, Hipotenares, Interósseos, Lombricais, Flexores/extensores dos dedos" },
  "Mão E":       { joint:"Articulações Carpometacárpicas, Metacarpo-falângicas, Interfalângicas", muscles:"Tenares, Hipotenares, Interósseos, Lombricais, Flexores/extensores dos dedos" },
  "Coxa D":      { joint:"Articulação Coxofemoral / Tibiofemoral (Segmento Femoral)", muscles:"Quadríceps femoral, Isquiotibiais, Tensor da fáscia lata" },
  "Coxa E":      { joint:"Articulação Coxofemoral / Tibiofemoral (Segmento Femoral)", muscles:"Quadríceps femoral, Isquiotibiais, Tensor da fáscia lata" },
  "Quadril D":   { joint:"Articulação Coxofemoral", muscles:"Iliopsoas, Glúteo máximo, Glúteo médio, Glúteo mínimo, Piriforme, Obturadores, Quadrado femoral, Tensor da fáscia lata" },
  "Quadril E":   { joint:"Articulação Coxofemoral", muscles:"Iliopsoas, Glúteo máximo, Glúteo médio, Glúteo mínimo, Piriforme, Obturadores, Quadrado femoral, Tensor da fáscia lata" },
  "Adutores D":  { joint:"Articulação Coxofemoral (compartimento medial)", muscles:"Adutor longo, Adutor curto, Adutor magno, Pectíneo, Grácil" },
  "Adutores E":  { joint:"Articulação Coxofemoral (compartimento medial)", muscles:"Adutor longo, Adutor curto, Adutor magno, Pectíneo, Grácil" },
  "Joelho D":    { joint:"Articulação Tibiofemoral, Patelofemoral", muscles:"Quadríceps femoral, Isquiotibiais (Semitendíneo, Semimembranáceo, Bíceps femoral), Pata de Ganso, Gastrocnêmio, Poplíteo" },
  "Joelho E":    { joint:"Articulação Tibiofemoral, Patelofemoral", muscles:"Quadríceps femoral, Isquiotibiais (Semitendíneo, Semimembranáceo, Bíceps femoral), Pata de Ganso, Gastrocnêmio, Poplíteo" },
  "Perna D":     { joint:"Articulação Talocrural, Tibiofibular", muscles:"Tibial anterior, Extensor longo dos dedos, Fibular longo, Fibular curto, Sóleo" },
  "Perna E":     { joint:"Articulação Talocrural, Tibiofibular", muscles:"Tibial anterior, Extensor longo dos dedos, Fibular longo, Fibular curto, Sóleo" },
  "Tornozelo D": { joint:"Articulação Talocrural, Subtalar", muscles:"Tibial anterior, Fibulares, Gastrocnêmio, Sóleo, Tibial posterior, Flexor longo dos dedos" },
  "Tornozelo E": { joint:"Articulação Talocrural, Subtalar", muscles:"Tibial anterior, Fibulares, Gastrocnêmio, Sóleo, Tibial posterior, Flexor longo dos dedos" },
  "Pé D":        { joint:"Subtalar, Mediotársicas, Metatarsofalângicas, Interfalângicas", muscles:"Flexor curto dos dedos, Extensor curto dos dedos, Abdutor do hálux, Adutor do hálux, Interósseos, Lombricais, Quadrado plantar" },
  "Pé E":        { joint:"Subtalar, Mediotársicas, Metatarsofalângicas, Interfalângicas", muscles:"Flexor curto dos dedos, Extensor curto dos dedos, Abdutor do hálux, Adutor do hálux, Interósseos, Lombricais, Quadrado plantar" },
};

const PEDIATRIC_PARTS = [
  "Cabeça","Cervical","Ombro D","Ombro E","Braço D","Braço E",
  "Mão D","Mão E","Torácica","Lombar","Quadril D","Quadril E",
  "Joelho D","Joelho E","Pé D","Pé E","Abdômen",
];

const PEDIATRIC_BODY_DETAILS = {
  "Cabeça":      { joint:"Crânio", muscles:"Músculos da face e pescoço" },
  "Cervical":    { joint:"Coluna Cervical", muscles:"Músculos do pescoço" },
  "Torácica":    { joint:"Coluna Torácica", muscles:"Costas" },
  "Lombar":      { joint:"Coluna Lombar", muscles:"Músculos da lombar" },
  "Abdômen":     { joint:"Abdômen", muscles:"Barriga" },
  "Ombro D":     { joint:"Ombro Direito", muscles:"Músculos do ombro" },
  "Ombro E":     { joint:"Ombro Esquerdo", muscles:"Músculos do ombro" },
  "Braço D":     { joint:"Cotovelo Direito", muscles:"Músculos do braço" },
  "Braço E":     { joint:"Cotovelo Esquerdo", muscles:"Músculos do braço" },
  "Mão D":       { joint:"Punho e Mão Direitos", muscles:"Músculos da mão" },
  "Mão E":       { joint:"Punho e Mão Esquerdos", muscles:"Músculos da mão" },
  "Quadril D":   { joint:"Quadril Direito", muscles:"Músculos do quadril" },
  "Quadril E":   { joint:"Quadril Esquerdo", muscles:"Músculos do quadril" },
  "Joelho D":    { joint:"Joelho Direito", muscles:"Músculos da perna" },
  "Joelho E":    { joint:"Joelho Esquerdo", muscles:"Músculos da perna" },
  "Pé D":        { joint:"Tornozelo e Pé Direitos", muscles:"Músculos do pé" },
  "Pé E":        { joint:"Tornozelo e Pé Esquerdos", muscles:"Músculos do pé" },
};

const PEDIATRIC_LABEL_POS = {
  "Cabeça":      { F:[362,160], B:[1086,160] },
  "Cervical":    { F:[362,245], B:[1086,245] },
  "Torácica":    { B:[1086,400] },
  "Lombar":      { B:[1086,530] },
  "Abdômen":     { F:[362,480] },
  "Ombro D":     { F:[275,320], B:[1228,320] },
  "Ombro E":     { F:[450,320], B:[980,320] },
  "Braço D":     { F:[200,470], B:[1210,480] },
  "Braço E":     { F:[525,470], B:[930,480] },
  "Mão D":       { F:[55,700],  B:[1400,670] },
  "Mão E":       { F:[670,700],  B:[790,670]  },
  "Quadril D":   { F:[300,820], B:[1160,830] },
  "Quadril E":   { F:[425,820], B:[1000,830] },
  "Joelho D":    { F:[290,980], B:[1170,1070] },
  "Joelho E":    { F:[435,980], B:[990,1070] },
  "Pé D":        { F:[275,1310], B:[1155,1310] },
  "Pé E":        { F:[450,1310], B:[970,1310] },
};

export const BODYMAP_ACCESSIBLE_REGIONS = [
  "Cabeça", "Cervical", "Torácica", "Lombar", "Sacroilíaca",
  "Ombro D", "Ombro E", "Cotovelo D", "Cotovelo E", "Punho D", "Punho E", "Mão D", "Mão E",
  "Peitoral D", "Peitoral E", "Abdômen",
  "Quadril D", "Quadril E", "Glúteo D", "Glúteo E",
  "Coxa D", "Coxa E", "Joelho D", "Joelho E", "Perna D", "Perna E",
  "Tornozelo D", "Tornozelo E", "Pé D", "Pé E",
];

function initialBodyMapView(value, slugMap = PART_SLUG) {
  const list = Array.isArray(value) ? value : [];
  let backOnly = 0;
  let frontOnly = 0;
  for (const id of list) {
    const m = slugMap[id];
    if (!m) continue;
    if (m.B && !m.F) backOnly++;
    else if (m.F && !m.B) frontOnly++;
  }
  return backOnly > frontOnly ? "back" : "front";
}

export function BodyMap({ value, onChange, sex, pediatric, colors }) {
  const [view, setView] = useState(() => initialBodyMapView(value));
  const viewSeededRef = useRef((value || []).length > 0);
  useEffect(() => {
    if (viewSeededRef.current) return;
    if ((value || []).length > 0) {
      setView(initialBodyMapView(value));
      viewSeededRef.current = true;
    }
  }, [value]);
  const kv = view === "front" ? "F" : "B";
  const isMobile = useMediaQuery("(max-width:767px)");
  const [showAccessibleRegions, setShowAccessibleRegions] = useState(false);
  const isTiny = useMediaQuery("(max-width:400px)");
  const bodyScale = pediatric
    ? (isTiny ? 0.75 : isMobile ? 0.95 : 1.5)
    : (isTiny ? 0.65 : isMobile ? 0.85 : 1.4);
  const activeSlug = pediatric ? (() => {
    const map = {};
    PEDIATRIC_PARTS.forEach(id => { if (PART_SLUG[id]) map[id] = PART_SLUG[id]; });
    return map;
  })() : PART_SLUG;
  const activeLabelPos = pediatric ? PEDIATRIC_LABEL_POS : LABEL_POS;
  const activeDetails = pediatric ? PEDIATRIC_BODY_DETAILS : BODY_DETAILS;

  const activeSlugRev = useMemo(() => {
    const rev = {};
    Object.entries(activeSlug).forEach(([id, m]) => {
      ["F","B"].forEach(v2 => {
        if (!m[v2]) return;
        rev[`${m[v2]}|${m.side||""}|${v2}`] = id;
      });
    });
    return rev;
  }, [pediatric]);

  const safeValue = Array.isArray(value) ? value : [];
  const selectedData = useMemo(() => {
    const groups = {};
    safeValue.forEach(id => {
      const m = activeSlug[id];
      if (!m) return;
      const slug = m[kv];
      if (!slug) return;
      if (!groups[slug]) groups[slug] = { sides: new Set() };
      if (m.side) {
        const adjSide = kv === "F"
          ? (m.side === "left" ? "right" : m.side === "right" ? "left" : m.side)
          : m.side;
        groups[slug].sides.add(adjSide);
      }
    });
    return Object.entries(groups).map(([slug, g]) => ({
      slug,
      color: colors?.mark || C_BODY.green,
      ...(g.sides.size === 1 ? { side: [...g.sides][0] } : {}),
    }));
  }, [safeValue, kv, pediatric, colors?.mark]);

  const handlePartPress = (_part, side) => {
    const id = resolveBodyMapPartPress(_part?.slug, side, view, activeSlug);
    if (id) {
      const sel = safeValue.includes(id);
      onChange?.(sel ? safeValue.filter(x => x !== id) : Array.from(new Set([...safeValue, id])));
    }
  };

  const bodyWrapRef = useRef(null);
  // Correção de hit-box: a silhueta da cabeça (slug "head"/"hair") do react-muscle-highlighter
  // se estende até ~y350 e é renderizada por último, ficando por cima dos ombros/pescoço e
  // roubando os cliques. Movemos esses paths para o fundo do SVG para que ombro/pescoço respondam.
  useLayoutEffect(() => {
    const svg = bodyWrapRef.current?.querySelector("svg");
    if (!svg) return;
    ["head", "hair"].forEach((slug) => {
      svg.querySelectorAll(`path[id="${slug}"]`).forEach((el) => svg.prepend(el));
    });
    // Garante que Lombar ("lower-back") fique acima de paths adjacentes para receber cliques no verso
    svg.querySelectorAll('path[id="lower-back"]').forEach((el) => svg.appendChild(el));
  }, [view, sex, pediatric]);

  const tglStyle = (v) => ({
    background: view === v ? "rgba(var(--green-rgb), 0.125)" : "transparent",
    border: view === v ? "1px solid rgba(var(--green-rgb), 0.375)" : `1px solid ${C_BODY.border}`,
    borderRadius: 6, padding: isTiny ? "2px 8px" : "4px 14px", fontSize: isTiny ? 10 : 11, fontWeight: view === v ? 700 : 400,
    color: view === v ? "var(--green)" : C_BODY.textMuted,
    cursor: "pointer", fontFamily: "'Inter','Segoe UI',sans-serif",
  });

  const labelStyle = {
    position: "absolute",
    transform: "translate(-50%,-50%)",
    background: "rgba(0,0,0,0.8)",
    color: colors?.mark || "var(--green)",
    fontSize: pediatric ? (isTiny ? 7 : 9) : (isTiny ? 8 : 10),
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 4,
    whiteSpace: "nowrap",
    pointerEvents: "none",
    fontFamily: "'Inter','Segoe UI',sans-serif",
    zIndex: 10,
    border: "1px solid rgba(var(--green-rgb), 0.3)",
  };

  return (
    <div style={{ textAlign:"center" }}>
      <div style={{ display:"flex", justifyContent:"center", gap: isTiny ? 3 : 6, marginBottom:6 }}>
        {pediatric && <span style={{ fontSize: isTiny ? 9 : 10, color: C_BODY.textMuted, marginRight:4, alignSelf:"center", display:"inline-flex" }}><Baby size={isTiny ? 12 : 14} strokeWidth={1.75} /></span>}
        <button onClick={() => setView("front")} style={tglStyle("front")}>Frente</button>
        <button onClick={() => setView("back")} style={tglStyle("back")}>Costas</button>
      </div>
      <div ref={bodyWrapRef} style={{ position:"relative", display:"inline-block" }}>
        <Body
          data={selectedData}
          side={view}
          gender={sex === "Feminino" ? "female" : "male"}
          onBodyPartPress={handlePartPress}
          defaultFill="var(--bodyFill)" defaultStroke="var(--bodyStroke)" defaultStrokeWidth={0.5}
          scale={bodyScale}
          border="#3D5675"
        />
        {!pediatric && (BODYMAP_OVERLAY_ZONES[view] || []).map((z) => {
          const active = safeValue.includes(z.id);
          return (
            <button
              key={`hz-${view}-${z.id}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange?.(active ? safeValue.filter((x) => x !== z.id) : Array.from(new Set([...safeValue, z.id])));
              }}
              aria-label={`Selecionar ${z.id}`}
              title={z.id}
              style={{
                position: "absolute",
                left: `${z.left}%`,
                top: `${z.top}%`,
                transform: "translate(-50%, -50%)",
                width: isTiny ? 22 : 26,
                height: isTiny ? 22 : 26,
                borderRadius: 999,
                background: active ? "rgba(var(--green-rgb), 0.28)" : "transparent",
                border: active ? "2px solid var(--green)" : "1px solid transparent",
                cursor: "pointer",
                padding: 0,
                zIndex: 8,
              }}
            />
          );
        })} {(value||[]).map(id => {
          const pos = activeLabelPos[id];
          if (!pos) return null;
          const xy = pos[kv];
          if (!xy) return null;
          const [sx, sy] = xy;
          const left = kv === "F" ? (sx / SVG_W) * 100 : ((sx - SVG_W) / SVG_W) * 100;
          const top = (sy / SVG_H) * 100;
          return (
            <div key={id} style={{ ...labelStyle, left: left + "%", top: top + "%" }}> {id}
            </div>
          );
        })}
      </div> {(value||[]).length > 0 && (
        <div style={{ marginTop: isTiny ? 6 : 10, textAlign:"left", background:"var(--card)", border:"1px solid var(--border)", borderRadius:10, padding: isTiny ? "6px 8px" : "10px 12px" }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8 }}>
            <div style={{ fontSize: isTiny ? 8 : 9, fontWeight:800, color:"var(--textMuted)", textTransform:"uppercase", letterSpacing:"0.1em" }}> {pediatric ? "Áreas selecionadas" : "Áreas selecionadas — articulação e músculos"}
            </div>
            <button
              type="button"
              onClick={() => onChange?.([])}
              style={{ background:"transparent", border:"1px solid var(--border)", borderRadius:6, padding:"2px 7px", fontSize:10, color:"var(--textMuted)", cursor:"pointer" }}
            >
              Limpar
            </button>
          </div>
          <div style={{ display:"flex", flexWrap:"wrap", gap:5, marginBottom:8 }}>
            {(value||[]).map(id => (
              <button
                key={`chip-${id}`}
                type="button"
                onClick={() => onChange?.((value||[]).filter(x => x !== id))}
                title={`Remover ${id}`}
                style={{ display:"inline-flex", alignItems:"center", gap:4, background:"var(--greenBg)", border:"1px solid var(--green)", borderRadius:999, padding:"2px 8px", fontSize:10.5, fontWeight:700, color:"var(--green)", cursor:"pointer" }}
              >
                <span>{id}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
          {(value||[]).map(id => {
            const d = activeDetails[id];
            if (!d) return null;
            return (
              <div key={id} style={{ marginBottom:6, padding:"6px 8px", background:"var(--surface)", borderRadius:6, border:"1px solid var(--borderLight)", display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:6 }}>
                <div>
                  <div style={{ fontSize:11, fontWeight:700, color:"var(--green)" }}>{id}</div> {d.joint && <div style={{ fontSize:10, color:"var(--textSub)", marginTop:2 }}>{d.joint}</div>}
                  {d.muscles && <div style={{ fontSize:10, color:"var(--textMuted)", marginTop:1 }}>{d.muscles}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => onChange?.((value||[]).filter(x => x !== id))}
                  aria-label={`Remover ${id}`}
                  style={{ background:"transparent", border:"none", color:"var(--textMuted)", fontSize:13, fontWeight:700, cursor:"pointer", padding:"0 4px" }}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      )}
      <div style={{ marginTop: 8 }}>
        <button
          type="button"
          onClick={() => setShowAccessibleRegions((prev) => !prev)}
          aria-expanded={showAccessibleRegions}
          aria-controls="bodymap-accessible-regions"
          style={{
            background: "transparent",
            border: "1px solid var(--borderLight)",
            borderRadius: 6,
            padding: "4px 8px",
            fontSize: 10.5,
            fontWeight: 600,
            color: "var(--textSub)",
            cursor: "pointer",
          }}
        >
          {showAccessibleRegions ? "Ocultar seleção por botão" : "Selecionar por botão (teclado)"}
        </button>
        {showAccessibleRegions && (
          <div
            id="bodymap-accessible-regions"
            role="group"
            aria-label="Regiões do mapa corporal"
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 4,
              marginTop: 6,
              padding: 8,
              background: "var(--bg)",
              borderRadius: 8,
              border: "1px solid var(--borderLight)",
            }}
          >
            {(pediatric ? PEDIATRIC_PARTS : BODYMAP_ACCESSIBLE_REGIONS).map((regionId) => {
              const isSelected = safeValue.includes(regionId);
              return (
                <button
                  key={`a11y-region-${regionId}`}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    const next = isSelected
                      ? safeValue.filter((x) => x !== regionId)
                      : [...safeValue, regionId];
                    onChange?.(next);
                  }}
                  style={{
                    padding: "3px 8px",
                    borderRadius: 999,
                    fontSize: 10.5,
                    fontWeight: isSelected ? 700 : 500,
                    cursor: "pointer",
                    border: `1px solid ${isSelected ? "var(--green)" : "var(--borderLight)"}`,
                    background: isSelected ? "var(--greenBg)" : "var(--surface)",
                    color: isSelected ? "var(--green)" : "var(--textSub)",
                  }}
                >
                  {regionId}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div style={{ fontSize: isTiny ? 9 : 10, color: C_BODY.textMuted, marginTop: isTiny ? 4 : 6, lineHeight:1.4 }}> {pediatric ? "Toque nas áreas para marcar onde a criança sente dor" : "Clique nas áreas do corpo para adicionar/remover"}
      </div>
    </div>
  );
}

// ── PaywallModal ──────────────────────────────────────────────────────────────
export function PaywallModal({ open, onClose, featureName, featureDesc, onUpgrade, mode = "ai" }) {
  if (!open) return null;
  const C2 = {
    bg:          "var(--bg)",
    surface:     "var(--surface)",
    card:        "var(--card)",
    border:      "var(--border)",
    green:       "var(--green)",
    greenBg:     "var(--greenBg)",
    greenBgHov:  "var(--greenBgHov)",
    amber:       "var(--amber)",
    text:        "var(--text)",
    textMuted:   "var(--textMuted)",
  };
  const isModuleLock = mode === "module";
  const isReportLock = mode === "report";
  return (
    <div style={{ position:"fixed", inset:0, zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center", background:"rgba(0,0,0,0.6)", backdropFilter:"blur(4px)", padding:16 }}
      onClick={onClose}>
      <div style={{ background:C2.surface, border:`1px solid ${C2.border}`, borderRadius:16, padding:"32px 28px", maxWidth:480, width:"100%", textAlign:"center" }}
        onClick={e=>e.stopPropagation()}>
        <div style={{ width:52, height:52, borderRadius:14, background:"var(--amberBg)", color:"var(--amber)", display:"inline-flex", alignItems:"center", justifyContent:"center", marginBottom:12 }}>
          <Lock size={24} strokeWidth={1.75} />
        </div> {isModuleLock ? (
          <>
            <h2 style={{ margin:"0 0 4px", fontSize:20, fontWeight:700, color:C2.text, fontFamily:"'Inter','Segoe UI',sans-serif" }}> Desbloqueie o 3º módulo com o plano <span style={{ color:C2.green }}>All Access</span>
            </h2>
            <p style={{ fontSize:13, color:C2.textMuted, lineHeight:1.6, margin:"12px 0 18px", fontFamily:"'Inter','Segoe UI',sans-serif" }}> {featureDesc || `O módulo "${featureName}" excede o limite de especialidades ativas do seu plano atual.`}
            </p>
            <div style={{ fontSize:12, color:C2.textMuted, lineHeight:1.75, margin:"0 0 18px", background:C2.card, border:`1px solid ${C2.border}`, borderRadius:10, padding:"12px 14px", textAlign:"left", fontFamily:"'Inter','Segoe UI',sans-serif", display:"flex", flexDirection:"column", gap:6 }}>
              <div style={{ display:"flex", alignItems:"center", gap:7 }}><Sparkles size={14} strokeWidth={1.75} style={{ color:C2.green, flexShrink:0 }} /><span><strong style={{ color:C2.green }}>All Access (R$ 149,90/mês)</strong> — 3 módulos ativos (Ortopedia + Neurofuncional + Cardiorrespiratória)</span></div>
              <div style={{ display:"flex", alignItems:"center", gap:7 }}><Layers size={14} strokeWidth={1.75} style={{ color:C2.green, flexShrink:0 }} /><span>Prontuário Central multiespecialidade + 120 análises IA/mês</span></div>
              <div style={{ display:"flex", alignItems:"center", gap:7 }}><CheckCircle2 size={14} strokeWidth={1.75} style={{ color:C2.green, flexShrink:0 }} /><span>Todas as futuras especialidades e atualizações inclusas</span></div>
            </div>
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              <button onClick={()=>{onUpgrade?.(); onClose?.();}}
                style={{ background:"var(--primary)", color:"var(--primaryText)", border:"none", borderRadius:10, padding:"12px 24px", fontSize:14, fontWeight:600, cursor:"pointer", fontFamily:"'Inter','Segoe UI',sans-serif", display:"inline-flex", alignItems:"center", justifyContent:"center", gap:8 }}>
                <span>Fazer Upgrade para All Access</span><ArrowRight size={16} strokeWidth={1.75} />
              </button>
              <button onClick={onClose}
                style={{ background:"transparent", border:`1px solid ${C2.border}`, borderRadius:10, padding:"10px 20px", fontSize:13, fontWeight:600, color:C2.textMuted, cursor:"pointer", fontFamily:"'Inter','Segoe UI',sans-serif" }}> Continuar com meus módulos ativos
              </button>
            </div>
          </>
        ) : isReportLock ? (
          <>
            <h2 style={{ margin:"0 0 4px", fontSize:20, fontWeight:700, color:C2.text, fontFamily:"'Inter','Segoe UI',sans-serif" }}> Exportação de relatório completo no plano <span style={{ color:C2.green }}>Profissional</span>
            </h2>
            <p style={{ fontSize:13, color:C2.textMuted, lineHeight:1.6, margin:"12px 0 18px", fontFamily:"'Inter','Segoe UI',sans-serif" }}> {featureDesc || "No Trial Gratuito você pode testar as avaliações na tela. Assine qualquer plano para imprimir ou exportar PDF completo."}
            </p>
            <div style={{ fontSize:12, color:C2.textMuted, lineHeight:1.65, margin:"0 0 16px", background:C2.card, border:`1px solid ${C2.border}`, borderRadius:10, padding:"12px 14px", textAlign:"left", fontFamily:"'Inter','Segoe UI',sans-serif", display:"flex", flexDirection:"column", gap:5 }}>
              <div>• <strong>1 Especialidade (R$ 69,90/mês)</strong> — 1 módulo + 30 IA/mês + PDF completo</div>
              <div>• <strong>Combo 2 Especialidades (R$ 119,90/mês)</strong> — 2 módulos + 60 IA/mês + PDF integrado</div>
              <div>• <strong>All Access (R$ 149,90/mês)</strong> — 3 módulos + 120 IA/mês + futuras atualizações</div>
            </div>
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              <button onClick={()=>{onUpgrade?.(); onClose?.();}}
                style={{ background:"var(--primary)", color:"var(--primaryText)", border:"none", borderRadius:10, padding:"12px 24px", fontSize:14, fontWeight:600, cursor:"pointer", fontFamily:"'Inter','Segoe UI',sans-serif", display:"inline-flex", alignItems:"center", justifyContent:"center", gap:8 }}>
                <Unlock size={15} strokeWidth={1.75} /> Desbloquear Exportação Completa
              </button>
              <button onClick={onClose}
                style={{ background:"transparent", border:`1px solid ${C2.border}`, borderRadius:10, padding:"10px 20px", fontSize:13, fontWeight:600, color:C2.textMuted, cursor:"pointer", fontFamily:"'Inter','Segoe UI',sans-serif" }}> Continuar no Trial
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 style={{ margin:"0 0 4px", fontSize:20, fontWeight:700, color:C2.text, fontFamily:"'Inter','Segoe UI',sans-serif" }}> {featureName} disponível nos planos <span style={{ color:C2.green }}>Sasyra Pro</span>
            </h2> {featureDesc && (
              <p style={{ fontSize:13, color:C2.textMuted, lineHeight:1.6, margin:"12px 0 20px", fontFamily:"'Inter','Segoe UI',sans-serif" }}> {featureDesc}
              </p>
            )}
            <div style={{ fontSize:12, color:C2.textMuted, lineHeight:1.65, margin:"0 0 16px", fontFamily:"'Inter','Segoe UI',sans-serif" }}>
              <div>• <strong>1 Especialidade (R$ 69,90/mês)</strong> — 1 módulo + 30 análises IA/mês</div>
              <div>• <strong>Combo 2 Especialidades (R$ 119,90/mês)</strong> — 2 módulos + 60 análises IA/mês</div>
              <div>• <strong>All Access (R$ 149,90/mês)</strong> — 3 módulos ativos + 120 IA/mês + atualizações</div>
            </div>
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              <button onClick={()=>{onUpgrade?.(); onClose?.();}}
                style={{ background:"var(--primary)", color:"var(--primaryText)", border:"none", borderRadius:10, padding:"12px 24px", fontSize:14, fontWeight:600, cursor:"pointer", fontFamily:"'Inter','Segoe UI',sans-serif", display:"inline-flex", alignItems:"center", justifyContent:"center", gap:8 }}>
                <Unlock size={15} strokeWidth={1.75} /> Ver Planos Disponíveis
              </button>
              <button onClick={onClose}
                style={{ background:"transparent", border:`1px solid ${C2.border}`, borderRadius:10, padding:"10px 20px", fontSize:13, fontWeight:600, color:C2.textMuted, cursor:"pointer", fontFamily:"'Inter','Segoe UI',sans-serif" }}> Continuar sem este recurso
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── PlanCard ──────────────────────────────────────────────────────────────────
export function PlanCard({ plan, billingCycle, isAnnual, onSelect, isCurrent, hideBadge }) {
  const { t, i18n } = useTranslation();
  const isPt = String(i18n?.language || "pt-BR").toLowerCase().startsWith("pt");
  const fmtPrice = (val) => Number(val || 0).toLocaleString(isPt ? "pt-BR" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cycle = billingCycle || (isAnnual ? "yearly" : "monthly");
  const isHighlight = plan.highlight;
  const C3 = {
    surface:     "var(--surface)",
    card:        "var(--card)",
    border:      "var(--border)",
    green:       "var(--green)",
    greenBg:     "var(--greenBg)",
    text:        "var(--text)",
    textMuted:   "var(--textMuted)",
    amber:       "var(--amber)",
    amberBg:     "var(--amberBg)",
  };
  const accent = isHighlight ? C3.green : C3.textMuted;
  const accentBg = isHighlight ? C3.greenBg : "transparent";
  const allFeatures = Object.entries(plan.features);
  const unlocked = allFeatures.filter(([, f]) => f[plan.key]);
  const locked = allFeatures.filter(([, f]) => !f[plan.key]);
  return (
    <div style={{
      flex:1, minWidth:"min(270px, 100%)",
      background: plan.highlight ? C3.card : C3.surface,
      border: plan.highlight ? `2px solid ${C3.green}99` : `1px solid ${C3.border}`,
      borderRadius:16, padding:"24px 20px", display:"flex", flexDirection:"column",
      position:"relative", overflow:"hidden",
      boxShadow: plan.highlight ? `0 0 30px ${C3.green}15` : "none",
    }}>
      {plan.highlight ? (
        <div style={{ position:"absolute", top:0, left:0, right:0, height:2, background:`linear-gradient(90deg,transparent,${C3.green},transparent)` }} />
      ) : null}
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, marginBottom:4, flexWrap:"wrap" }}>
        <div style={{ fontSize:11, fontWeight:700, color:C3.textMuted, textTransform:"uppercase", letterSpacing:"0.1em", fontFamily:"'Inter','Segoe UI',sans-serif" }}>{plan.name}</div>
        {plan.badge && !hideBadge && (
          <span
            data-testid={`plan-badge-${plan.key}`}
            style={{
              background:"var(--primary)",
              color:"var(--primaryText)",
              fontSize:10,
              fontWeight:700,
              padding:"3px 10px",
              borderRadius:999,
              letterSpacing:"0.04em",
              fontFamily:"'Inter','Segoe UI',sans-serif",
              whiteSpace:"nowrap",
              flexShrink:0,
            }}
          >
            {plan.badge}
          </span>
        )}
      </div>
      <div style={{ fontSize:13, color:C3.textMuted, marginBottom:12, fontFamily:"'Inter','Segoe UI',sans-serif" }}>{plan.tagline}</div> {plan.featuredNote && (
        <div style={{ fontSize:11, color:C3.text, lineHeight:1.5, marginBottom:16, padding:"8px 10px", background:accentBg, borderRadius:8, fontFamily:"'Inter','Segoe UI',sans-serif" }}> {plan.featuredNote}
        </div>
      )}

      <div style={{ marginBottom:16 }}> {plan.monthly === 0 ? (
          <>
            <span style={{ fontSize:30, fontWeight:800, color:C3.green, fontFamily:"'Inter','Segoe UI',sans-serif" }}>R$ 0</span>
            <span style={{ fontSize:13, color:C3.textMuted, marginLeft:6, fontFamily:"'Inter','Segoe UI',sans-serif" }}>{t("plans.trialTerm")}</span>
          </>
        ) : cycle === "yearly" ? (
          <>
            <span style={{ fontSize:30, fontWeight:800, color:C3.text, fontFamily:"'Inter','Segoe UI',sans-serif" }}>R$ {fmtPrice(plan.yearlyMonth)}</span>
            <span style={{ fontSize:13, color:C3.textMuted, marginLeft:4, fontFamily:"'Inter','Segoe UI',sans-serif" }}>{t("plans.perMonth")}</span>
            <div style={{ fontSize:11, color:C3.amber, marginTop:4, fontWeight:600, fontFamily:"'Inter','Segoe UI',sans-serif" }}>
              <s style={{ color:C3.textMuted, fontWeight:400 }}>R$ {fmtPrice(plan.monthly)}</s> — {t("plans.discountBadge")}
            </div>
            <div style={{ fontSize:11.5, fontWeight:600, color:C3.text, marginTop:6, padding:"6px 9px", borderRadius:8, background:C3.greenBg, fontFamily:"'Inter','Segoe UI',sans-serif" }}>
              {t("plans.perYearBilled", { amount: fmtPrice(plan.yearly) })}
            </div>
          </>
        ) : cycle === "quarterly" ? (
          <>
            <span style={{ fontSize:30, fontWeight:800, color:C3.text, fontFamily:"'Inter','Segoe UI',sans-serif" }}>R$ {fmtPrice(plan.quarterlyMonth)}</span>
            <span style={{ fontSize:13, color:C3.textMuted, marginLeft:4, fontFamily:"'Inter','Segoe UI',sans-serif" }}>{t("plans.perMonth")}</span>
            <div style={{ fontSize:11, color:C3.amber, marginTop:4, fontWeight:600, fontFamily:"'Inter','Segoe UI',sans-serif" }}>
              <s style={{ color:C3.textMuted, fontWeight:400 }}>R$ {fmtPrice(plan.monthly)}</s> — {t("plans.discountBadgeQuarterly")}
            </div>
            <div style={{ fontSize:11.5, fontWeight:600, color:C3.text, marginTop:6, padding:"6px 9px", borderRadius:8, background:C3.greenBg, fontFamily:"'Inter','Segoe UI',sans-serif" }}>
              {t("plans.perQuarterBilled", { amount: fmtPrice(plan.quarterly) })}
            </div>
          </>
        ) : (
          <>
            <span style={{ fontSize:30, fontWeight:800, color:C3.text, fontFamily:"'Inter','Segoe UI',sans-serif" }}>R$ {fmtPrice(plan.monthly)}</span>
            <span style={{ fontSize:13, color:C3.textMuted, marginLeft:4, fontFamily:"'Inter','Segoe UI',sans-serif" }}>{t("plans.perMonth")}</span>
          </>
        )}
      </div> {/* Unlocked features */}
      <div style={{ marginBottom:8 }}>
        <div style={{ fontSize:10, fontWeight:700, color:accent, textTransform:"uppercase", letterSpacing:"0.06em", marginBottom:6, fontFamily:"'Inter','Segoe UI',sans-serif", display:"flex", alignItems:"center", gap:4 }}><Check size={12} strokeWidth={2} /> {t("plans.included")}</div> {unlocked.map(([key, feat]) => (
          <div key={key} style={{ display:"flex", alignItems:"flex-start", gap:8, marginBottom:6, fontFamily:"'Inter','Segoe UI',sans-serif" }}>
            <CheckCircle2 size={14} strokeWidth={1.75} style={{ flexShrink:0, color:"var(--emerald)", marginTop:2 }} />
            <div>
              <div style={{ fontSize:12, fontWeight:600, color:C3.text }}>{feat.label}</div>
              <div style={{ fontSize:11, color:C3.textMuted }}>{feat.value}</div>
            </div>
          </div>
        ))}
      </div> {/* Locked features */}
      {locked.length > 0 && (
        <div style={{ marginBottom:12, padding:"8px 10px", background:C3.amberBg, borderRadius:8 }}>
          <div style={{ fontSize:10, fontWeight:700, color:C3.amber, textTransform:"uppercase", letterSpacing:"0.06em", marginBottom:4, fontFamily:"'Inter','Segoe UI',sans-serif", display:"flex", alignItems:"center", gap:4 }}><AlertTriangle size={12} strokeWidth={1.75} /> {t("plans.notIncluded")}</div> {locked.map(([key, feat]) => (
            <div key={key} style={{ display:"flex", alignItems:"flex-start", gap:6, marginBottom:3, fontFamily:"'Inter','Segoe UI',sans-serif" }}>
              <X size={12} strokeWidth={2} style={{ color:C3.amber, flexShrink:0, marginTop:2 }} />
              <span style={{ fontSize:11, color:C3.textMuted }}>{feat.label}: <strong style={{color:C3.amber}}>{feat.note || feat.value}</strong></span>
            </div>
          ))}
        </div>
      )}

      <button onClick={()=>onSelect?.(plan.key)}
        style={{
          marginTop:"auto", width:"100%",
          background: isCurrent ? C3.border : (plan.highlight ? "var(--primary)" : "transparent"),
          color: isCurrent ? C3.textMuted : (plan.highlight ? "var(--primaryText)" : C3.green),
          border: `1px solid ${isCurrent ? C3.border : (plan.highlight ? "var(--primary)" : C3.green)}`,
          borderRadius:10, padding:"11px 16px", fontSize:13, fontWeight:600,
          cursor: isCurrent ? "default" : "pointer",
          fontFamily:"'Inter','Segoe UI',sans-serif",
          transition:"all 0.12s",
          display:"inline-flex", alignItems:"center", justifyContent:"center", gap:6,
        }}> {isCurrent ? <><Check size={14} strokeWidth={2} /> {t("plans.currentPlanBtn")}</> : (plan.key === "trial" ? t("plans.useTrialBtn") : t("plans.selectPlanBtn"))}
      </button>
    </div>
  );
}

export function Tooltip({ text, children, position = "top" }) {
  const [show, setShow] = useState(false);
  const positions = {
    top: { bottom: "100%", left: "50%", transform: "translateX(-50%)", marginBottom: 6 },
    bottom: { top: "100%", left: "50%", transform: "translateX(-50%)", marginTop: 6 },
    left: { right: "100%", top: "50%", transform: "translateY(-50%)", marginRight: 6 },
    right: { left: "100%", top: "50%", transform: "translateY(-50%)", marginLeft: 6 },
  };
  return (
    <div style={{ position: "relative", display: "inline-flex" }}
      onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}> {children}
      {show && (
        <div style={{
          position: "absolute", ...positions[position], zIndex: 9999,
          background: C.textSub, color: C.bg, fontSize: 11, fontWeight: 600,
          padding: "4px 10px", borderRadius: 6, whiteSpace: "nowrap",
          pointerEvents: "none", fontFamily: F, lineHeight: 1.4,
        }}> {text}
        </div>
      )}
    </div>
  );
}

export function HelpHint({ text }) {
  const [show, setShow] = useState(false);
  return (
    <span style={{ position: "relative", display: "inline-flex", cursor: "pointer", alignItems: "center" }}
      onClick={() => setShow(s => !s)}>
      <HelpCircle size={13} strokeWidth={1.75} style={{ color: C.textMuted }} /> {show && (
        <div style={{
          position: "absolute", top: "100%", left: 0, zIndex: 9999, marginTop: 4,
          background: C.card, border: `1px solid ${C.border}`, borderRadius: 8,
          padding: "8px 12px", fontSize: 11, color: C.textSub, lineHeight: 1.5,
          minWidth: 200, maxWidth: 280, fontWeight: 400,
          boxShadow: "var(--shadow-hover)", fontFamily: F,
        }} onClick={(e) => e.stopPropagation()}> {text}
        </div>
      )}
    </span>
  );
}

export function OnboardingDica({ dicas, storageKey }) {
  const [step, setStep] = useState(() => {
    const done = localStorage.getItem("sasyra_onboarding_" + storageKey);
    return done ? -1 : 0;
  });
  if (step < 0 || step >= dicas.length) return null;
  const dica = dicas[step];
  return (
    <div style={{
      background: C.greenBg,
      border: `1px solid ${C.border}`, borderRadius: 10,
      padding: "10px 14px", marginBottom: 12, display: "flex", alignItems: "center", gap: 10, fontSize: 12,
    }}>
      <Lightbulb size={16} strokeWidth={1.75} style={{ color: C.green, flexShrink: 0 }} />
      <div style={{ flex: 1, color: C.textSub, lineHeight: 1.5 }}>
        <strong style={{ color: C.text }}>{dica.titulo}</strong>: {dica.texto}
      </div>
      <div style={{ display: "flex", gap: 4, flexShrink: 0 }}> {step < dicas.length - 1 ? (
          <button onClick={() => setStep(s => s + 1)}
            style={{ background: "var(--primary)", border: "none", color: "var(--primaryText)", borderRadius: 6, padding: "5px 12px", fontSize: 11, fontWeight: 600, cursor: "pointer" }}> Próximo →</button>
        ) : (
          <button onClick={() => { localStorage.setItem("sasyra_onboarding_" + storageKey, "1"); setStep(-1); }}
            style={{ background: "var(--primary)", border: "none", color: "var(--primaryText)", borderRadius: 6, padding: "5px 12px", fontSize: 11, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}>
            <Check size={12} strokeWidth={2} /> Entendi</button>
        )}
        <button onClick={() => { localStorage.setItem("sasyra_onboarding_" + storageKey, "1"); setStep(-1); }}
          style={{ background: "none", border: "none", color: C.textMuted, fontSize: 11, cursor: "pointer", padding: "4px 6px" }}> Fechar</button>
      </div>
    </div>
  );
}

export function CollapsibleSection({ title, icon, badge, status, statusLabels, expanded, onToggle, children, accent = C.green }) {
  const isMobile = useMediaQuery("(max-width:767px)");
  const isDone = status === "completed";
  return (
    <div style={{ ...cardStyle(), padding: isMobile ? "14px 12px" : "20px 22px" }}>
      <div onClick={onToggle}
        style={{ display:"flex", alignItems:"center", gap:8, cursor:"pointer", paddingBottom:expanded?12:0, borderBottom:expanded?`1px solid ${C.border}`:"none", marginBottom:expanded?isMobile?14:18:0 }}>
        <span style={{ fontSize:10, color:C.textMuted, transition:"transform 0.15s", transform:expanded?"rotate(90deg)":"rotate(0deg)" }}>▸</span>
        <span style={{ fontSize:16 }}>{icon}</span>
        <h3 style={{ margin:0, fontSize:isMobile?10:11, fontWeight:800, letterSpacing:"0.11em", textTransform:"uppercase", color:accent, flex:1 }}>{title}</h3> {badge && <span style={{ fontSize:11, background:C.amberBg, color:C.amber, border:`1px solid ${C.amber}40`, borderRadius:20, padding:"2px 10px" }}>{badge}</span>}
        {status && (
          <span style={{
            fontSize: 10, fontWeight: 700, letterSpacing: "0.04em", borderRadius: 999, padding: "3px 9px",
            background: isDone ? "var(--emeraldBg)" : "var(--cardAlt)",
            color: isDone ? "var(--emerald)" : "var(--textMuted)",
            border: `1px solid ${isDone ? "rgba(5, 150, 105, 0.25)" : "var(--border)"}`,
            whiteSpace: "nowrap",
          }}>
            {isDone ? (statusLabels?.completed || "Preenchido") : (statusLabels?.pending || "Pendente")}
          </span>
        )}
      </div> {expanded && <div>{children}</div>}
    </div>
  );
}

export function CollapsibleSub({ title, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen);
  const isMobile = useMediaQuery("(max-width:767px)");
  return (
    <div style={{ marginBottom: 14, background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 10, padding: isMobile ? "8px 10px" : "10px 14px" }}>
      <div onClick={() => setOpen(!open)}
        style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", userSelect: "none", paddingBottom: open ? 8 : 0, borderBottom: open ? `1px solid ${C.border}` : "none", marginBottom: open ? 10 : 0 }}>
        <span style={{ fontSize: 10, color: C.textMuted, transition: "transform 0.15s", transform: open ? "rotate(90deg)" : "rotate(0deg)" }}>▸</span>
        <span style={{ fontSize: 11, fontWeight: 800, color: C.textMuted, letterSpacing: "0.1em", textTransform: "uppercase", flex: 1 }}>{title}</span>
      </div> {open && <div>{children}</div>}
    </div>
  );
}

export function NumericField({ label, value, onChange, unit, min, max, step, required, readOnly }) {
  const v = Number(value);
  const outOfRange = value !== "" && value !== undefined && !isNaN(v) && ((min !== undefined && v < min) || (max !== undefined && v > max));
  const isEmpty = required && (value === "" || value === undefined || value === null);
  const isInvalid = !readOnly && (outOfRange || isEmpty);

  return (
    <div>
      <span style={{ display:"block", fontSize:10, fontWeight:700, letterSpacing:"0.1em", textTransform:"uppercase", color: C.textMuted, marginBottom:5 }}>
        {label}{required && <span style={{ color:"var(--red)", marginLeft:2 }}> *</span>}
      </span>
      <div style={{ display:"flex", alignItems:"center", background:C.surface, border:`1px solid ${isInvalid ? C.red : C.border}`, borderRadius:10, overflow:"hidden", transition:"border-color 0.15s" }}>
        <input type="number" value={value ?? ""} min={min} max={max} step={step || 1} onChange={onChange ? (e => onChange(e.target.value)) : undefined} readOnly={readOnly || false}
          style={{ width:"100%", boxSizing:"border-box", border:"none", background:"transparent", textAlign:"center", fontSize:16, fontWeight:700, color:C.text, padding:"10px 4px", flex:1, outline:"none", fontFamily:"'Inter','Segoe UI',system-ui,sans-serif", opacity:readOnly ? 0.7 : 1, cursor:readOnly ? "not-allowed" : "text" }} />
        {unit && <span style={{ fontSize:11, color:C.textMuted, paddingRight:12, flexShrink:0 }}>{unit}</span>}
      </div>
      {outOfRange && !readOnly && (
        <div style={{ fontSize:9, color:C.red, marginTop:2, fontWeight:600 }}>
          Fora do intervalo ({min}–{max})
        </div>
      )}
    </div>
  );
}

// ── Feedback de salvamento (loading + toast) ──────────────────────────────────
export function useSaveFeedback() {
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const run = useCallback(async (saveFn) => {
    if (saving) return false;
    if (isTrialReadOnly()) {
      notifyTrialReadOnlyBlocked();
      return false;
    }
    setSaving(true);
    try {
      const res = await saveFn();
      if (res === false) return false;
      setToast({ ok: true, text: "Alterações salvas com sucesso!" });
      return res;
    } catch (err) {
      if (err?.code === "TRIAL_READ_ONLY") {
        notifyTrialReadOnlyBlocked();
        return false;
      }
      const errCode = err?.code || err?.status;
      const rawConstraint = `${err?.constraint || ""} ${err?.details || ""} ${err?.message || ""}`;
      const fkMatch = rawConstraint.match(/Key \(([^)]+)\)=/i) || rawConstraint.match(/constraint "([^"]+)"/i);
      const fkHint = errCode === "23503" && fkMatch?.[1] ? `: ${fkMatch[1]}` : "";
      const safeDetail = errCode ? ` (código ${errCode}${fkHint})` : "";
      setToast({ ok: false, text: `Não foi possível salvar${safeDetail}. Verifique sua conexão e tente novamente.` });
      return false;
    } finally {
      setSaving(false);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 4500);
    }
  }, [saving]);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  return { saving, toast, run };
}

export function SaveToast({ toast }) {
  if (!toast) return null;
  return (
    <div style={{
      position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", zIndex: 1500,
      background: toast.ok ? "var(--green)" : "var(--red)", color: "#fff",
      borderRadius: 10, padding: "12px 20px", fontSize: 13, fontWeight: 700,
      display: "flex", alignItems: "center", gap: 8, boxShadow: "var(--shadow-hover)",
      fontFamily: "'Inter','Segoe UI',system-ui,sans-serif", maxWidth: "90vw",
    }}>
      {toast.ok ? <CheckCircle2 size={16} strokeWidth={2} /> : <AlertTriangle size={16} strokeWidth={2} />}
      {toast.text}
    </div>
  );
}
