import { useState } from "react";
import { Camera, CheckCircle2, Trash2, ShieldCheck } from "lucide-react";
import { todayBR, formatDateBR } from "../core/reports/reportSanitizer";

const F = "'Inter','Segoe UI',system-ui,-apple-system,sans-serif";

function resizeImageToDataUrl(file, maxWidth = 960, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof Image === "undefined") {
        resolve(String(reader.result || ""));
        return;
      }
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => resolve(String(reader.result || ""));
      img.src = String(reader.result || "");
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function BeforeAfterPhotosSection({
  value = {},
  onChange,
  patientName = "",
  title = "Fotos Clínicas (Antes / Depois) — Opcional",
}) {
  const [expanded, setExpanded] = useState(false);
  const state = {
    consentSigned: Boolean(value?.consentSigned),
    consentSigner: value?.consentSigner || patientName || "",
    consentDate: value?.consentDate || "",
    includeInReport: Boolean(value?.includeInReport),
    beforePhotos: Array.isArray(value?.beforePhotos) ? value.beforePhotos : [],
    afterPhotos: Array.isArray(value?.afterPhotos) ? value.afterPhotos : [],
  };

  const patch = (updates) => onChange?.({ ...state, ...updates });

  const handleUpload = async (slot, files) => {
    if (!state.consentSigned || !files?.length) return;
    const list = [];
    for (const f of Array.from(files).slice(0, 4)) {
      const dataUrl = await resizeImageToDataUrl(f);
      list.push({
        id: `${slot}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        dataUrl,
        date: todayBR(),
        note: "",
      });
    }
    const key = slot === "before" ? "beforePhotos" : "afterPhotos";
    patch({ [key]: [...state[key], ...list] });
  };

  const removePhoto = (slot, id) => {
    const key = slot === "before" ? "beforePhotos" : "afterPhotos";
    patch({ [key]: state[key].filter((p) => p.id !== id) });
  };

  const totalPhotos = state.beforePhotos.length + state.afterPhotos.length;

  return (
    <div style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, marginBottom: 14, fontFamily: F }}>
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        style={{
          width: "100%",
          background: "transparent",
          border: "none",
          padding: "12px 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          cursor: "pointer",
          textAlign: "left",
          fontFamily: F,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 10, color: "var(--textMuted)", transform: expanded ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}>▸</span>
          <Camera size={15} strokeWidth={1.75} style={{ color: "var(--green)" }} />
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text)" }}>{title}</span>
        </div>
        <span style={{ fontSize: 10, fontWeight: 700, color: totalPhotos > 0 ? "var(--green)" : "var(--textMuted)" }}>
          {totalPhotos > 0 ? `${totalPhotos} foto(s)` : "Opcional"}
        </span>
      </button>

      {expanded && (
        <div style={{ padding: "0 16px 16px", borderTop: "1px solid var(--border)" }}>
          <div style={{ marginTop: 12, background: "var(--cardAlt)", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "var(--text)", marginBottom: 8 }}>
              <ShieldCheck size={14} strokeWidth={1.75} style={{ color: "var(--green)" }} />
              <span>Termo de Consentimento para Registro Fotográfico (LGPD / COFFITO)</span>
            </div>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12, color: "var(--textSub)", cursor: "pointer", lineHeight: 1.4 }}>
              <input
                type="checkbox"
                checked={state.consentSigned}
                onChange={(e) => {
                  const checked = e.target.checked;
                  patch({
                    consentSigned: checked,
                    consentDate: checked ? (state.consentDate || todayBR()) : "",
                    consentSigner: state.consentSigner || patientName || "",
                  });
                }}
                style={{ marginTop: 2, accentColor: "var(--green)" }}
              />
              <span>
                Paciente (ou responsável legal) autorizou o registro fotográfico clínico para acompanhamento evolutivo, antes da captura da primeira imagem.
              </span>
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 140px", gap: 8, marginTop: 8 }}>
              <input
                type="text"
                value={state.consentSigner}
                onChange={(e) => patch({ consentSigner: e.target.value })}
                placeholder="Nome do paciente/responsável assinante"
                aria-label="Assinante do termo de consentimento"
                style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, padding: "7px 10px", fontSize: 12, color: "var(--text)", fontFamily: F }}
              />
              <input
                type="date"
                value={state.consentDate}
                onChange={(e) => patch({ consentDate: e.target.value })}
                aria-label="Data do consentimento"
                style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, padding: "7px 10px", fontSize: 12, color: "var(--text)", fontFamily: F }}
              />
            </div>
            {state.consentSigned && (
              <div style={{ marginTop: 6, fontSize: 11, color: "var(--green)", display: "flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
                <CheckCircle2 size={12} strokeWidth={2} />
                Consentimento registrado{state.consentDate ? ` em ${formatDateBR(state.consentDate)}` : ""}.
              </div>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginTop: 12 }}>
            {[
              { slot: "before", label: "Antes (Basal)", list: state.beforePhotos },
              { slot: "after", label: "Depois (Evolução)", list: state.afterPhotos },
            ].map(({ slot, label, list }) => (
              <div key={slot} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text)", marginBottom: 8 }}>{label}</div>
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 12px",
                    borderRadius: 8,
                    border: "1px dashed var(--border)",
                    fontSize: 11,
                    fontWeight: 700,
                    color: state.consentSigned ? "var(--green)" : "var(--textMuted)",
                    cursor: state.consentSigned ? "pointer" : "not-allowed",
                    opacity: state.consentSigned ? 1 : 0.6,
                  }}
                >
                  <Camera size={13} strokeWidth={1.75} />
                  <span>{state.consentSigned ? "Adicionar foto" : "Assine o consentimento acima"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={!state.consentSigned}
                    onChange={(e) => handleUpload(slot, e.target.files)}
                    style={{ display: "none" }}
                  />
                </label>
                {list.length > 0 && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(90px, 1fr))", gap: 8, marginTop: 10 }}>
                    {list.map((p) => (
                      <div key={p.id} style={{ position: "relative", border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden", background: "var(--cardAlt)" }}>
                        <img src={p.dataUrl} alt={label} style={{ width: "100%", height: 84, objectFit: "cover", display: "block" }} />
                        <div style={{ padding: "4px 6px", fontSize: 10, color: "var(--textMuted)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                          <span>{formatDateBR(p.date)}</span>
                          <button type="button" onClick={() => removePhoto(slot, p.id)} aria-label="Remover foto" style={{ background: "transparent", border: "none", color: "var(--red)", cursor: "pointer", padding: 2 }}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 12, color: "var(--text)", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={state.includeInReport}
              disabled={!state.consentSigned || totalPhotos === 0}
              onChange={(e) => patch({ includeInReport: e.target.checked })}
              style={{ accentColor: "var(--green)" }}
            />
            <span>Incluir comparativo Antes/Depois no relatório clínico final (opcional)</span>
          </label>
        </div>
      )}
    </div>
  );
}
