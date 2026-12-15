import { CREFITO_REGIOES, HonorariosCard } from "../components";
import { CIF, CIF_DOMAINS } from "../data/cif";

const C = {
  bg: "var(--bg)",
  surface: "var(--surface)",
  card: "var(--card)",
  cardAlt: "var(--cardAlt)",
  border: "var(--border)",
  borderLight: "var(--borderLight)",
  green: "var(--green)",
  text: "var(--text)",
  textSub: "var(--textSub)",
  textMuted: "var(--textMuted)",
  purple: "var(--purple)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";
const sel = (e = {}) => ({ width: "100%", boxSizing: "border-box", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13, padding: "9px 12px", outline: "none", fontFamily: F, cursor: "pointer", ...e });
const lbl = (e = {}) => ({ display: "block", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: C.textMuted, marginBottom: 5, ...e });
const card = (e = {}) => ({ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "20px 22px", marginBottom: 14, boxShadow: "var(--shadow-card)", ...e });

export default function CifAndHonorarios({ cifCodes, convenio, regiao, setRegiao, sessoesAuth, color }) {
  const accent = color || C.purple;
  const accentBg = `${accent}14`;

  return (
    <div style={{ marginTop: 4 }}>
      {cifCodes && cifCodes.length > 0 && (
        <div style={card()}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
            <h3 style={{ margin: 0, fontSize: 11, fontWeight: 800, letterSpacing: "0.11em", textTransform: "uppercase", color: accent, flex: 1 }}>Classificação CIF (OMS / COFFITO) — Diagnóstico Funcional</h3>
          </div>
          <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 10, lineHeight: 1.5 }}>
            Códigos da Classificação Internacional de Funcionalidade, Incapacidade e Saúde sugeridos para o quadro clínico (domínios b, s, d e e).
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {cifCodes.map(code => {
              const domain = String(code).charAt(0).toLowerCase();
              return (
                <div key={code} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: accentBg, border: `1px solid ${accent}30`, borderRadius: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: accent, fontFamily: "'Courier New',monospace", minWidth: 64 }}>{code}</span>
                  <span style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 999, padding: "2px 8px" }}>
                    {CIF_DOMAINS[domain] || domain}
                  </span>
                  <span style={{ fontSize: 12, color: C.textSub, lineHeight: 1.4 }}>{CIF[code] || "Código não encontrado"}</span>
                </div>
              );
            })}
          </div>
          <div style={{ fontSize: 10, color: C.textMuted, marginTop: 8, lineHeight: 1.5 }}>
            Qualificadores OMS: 0=nenhuma (0–4%), 1=ligeira (5–24%), 2=moderada (25–49%), 3=grave (50–95%), 4=completa (96–100%), 8=não especificada, 9=não aplicável. Ambiental: barreiras (.1–.4) e facilitadores (+1–+4).
          </div>
        </div>
      )}

      <div style={card()}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
          <h3 style={{ margin: 0, fontSize: 11, fontWeight: 800, letterSpacing: "0.11em", textTransform: "uppercase", color: accent, flex: 1 }}>Honorários CREFITO</h3>
        </div>
        <div style={{ marginBottom: 12 }}>
          <span style={lbl()}>Região CREFITO</span>
          <select value={regiao} onChange={e => setRegiao(e.target.value)} style={sel()}>
            {Object.keys(CREFITO_REGIOES).map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <HonorariosCard convenio={convenio} regiao={regiao} sessoesAuth={sessoesAuth || 10} />
      </div>
    </div>
  );
}
