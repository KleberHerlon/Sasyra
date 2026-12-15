import { CIF } from "../data/cif";
import { groupCifByDomain } from "../data/cifEngine";

export default function CifSection({ cifSuggestions, autoCif, colors, canUseFeature, onUpgrade }) {
  const C = colors;
  if ((!cifSuggestions || cifSuggestions.length === 0) && (!autoCif || autoCif.length === 0)) return null;

  const suggestionGroups = cifSuggestions?.length > 0
    ? groupCifByDomain(
        cifSuggestions.map((code) => ({
          code,
          desc: CIF[code] || code,
          qualifier: null,
          formatted: String(code),
        })),
        { maxTotal: 10 }
      )
    : [];

  const autoCifGroups = autoCif?.length > 0
    ? groupCifByDomain(autoCif, { maxTotal: 10 })
    : [];

  return (
    <div style={{ margin: "12px 0" }}>
      {cifSuggestions?.length > 0 && canUseFeature && !canUseFeature("cif") ? (
        <div style={{ background: C.card, borderRadius: 8, padding: "12px" }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: C.textMuted, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8 }}>CIF sugeridos pela condição</div>
          <div style={{ fontSize: 12, color: C.textMuted, display: "flex", alignItems: "center", gap: 8 }}>
            [Pro] Sugestão CIF disponível nos planos <strong style={{ color: C.green }}>1 Especialidade</strong>, <strong style={{ color: C.green }}>Combo 2</strong> e <strong style={{ color: C.green }}>All Access</strong>.
            {onUpgrade && <button onClick={onUpgrade} style={{ background: "transparent", border: "none", color: C.green, fontWeight: 700, cursor: "pointer", fontSize: 12, textDecoration: "underline" }}>Desbloquear</button>}
          </div>
        </div>
      ) : suggestionGroups.length > 0 && (
        <div style={{ background: C.card, borderRadius: 8, padding: "10px 12px", marginBottom: 10 }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: C.textMuted, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8 }}>CIF sugeridos pela condição (OMS / COFFITO)</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {suggestionGroups.map((group) => (
              <div key={group.domain}>
                <div style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, marginBottom: 4 }}>{group.heading}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {group.items.map((item) => (
                    <span key={item.code} style={{ fontSize: 11, color: C.blue, background: C.blueBg, border: `1px solid ${C.blue}30`, borderRadius: 6, padding: "3px 10px" }}>
                      <strong>{item.code}</strong> — {item.desc}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {autoCif?.length > 0 && canUseFeature && !canUseFeature("cif") ? (
        <div style={{ background: C.surface, borderRadius: 8, padding: "12px" }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: C.textMuted, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8 }}>CIF identificados automaticamente</div>
          <div style={{ fontSize: 12, color: C.textMuted, display: "flex", alignItems: "center", gap: 8 }}>
            [Pro] CIF automática com qualificadores disponível nos planos <strong style={{ color: C.green }}>1 Especialidade</strong>, <strong style={{ color: C.green }}>Combo 2</strong> e <strong style={{ color: C.green }}>All Access</strong>.
            {onUpgrade && <button onClick={onUpgrade} style={{ background: "transparent", border: "none", color: C.green, fontWeight: 700, cursor: "pointer", fontSize: 12, textDecoration: "underline" }}>Desbloquear</button>}
          </div>
        </div>
      ) : autoCifGroups.length > 0 && (
        <div style={{ background: C.surface, borderRadius: 8, padding: "10px 12px" }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: C.textMuted, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8 }}>CIF identificados automaticamente (4 domínios + qualificadores OMS)</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {autoCifGroups.map((group) => (
              <div key={group.domain}>
                <div style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, marginBottom: 4 }}>{group.heading}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {group.items.map((item) => (
                    <span key={item.code} style={{ fontSize: 11, color: C.purple, background: C.purpleBg, border: `1px solid ${C.purple}30`, borderRadius: 6, padding: "3px 10px" }}>
                      <strong>{item.formatted || `${item.code}.${item.qualifier}`}</strong> — {item.desc}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
