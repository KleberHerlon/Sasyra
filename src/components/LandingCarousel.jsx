import { useEffect, useRef, useState } from "react";

const F = "'Inter','Segoe UI',system-ui,sans-serif";

// Estrutura pronta para trocar por capturas reais (imagem) ou vídeo vertical.
// Para usar capturas reais: publique PNGs em /public/screens e defina
// slide.image = "/screens/nome.png" (ou troque <MockScreen/> por <img/>).
const SLIDES = [
  {
    id: "testes",
    title: "Testes clínicos por segmento",
    subtitle: "Sugestão automática pela queixa e lateralidade",
    image: "/screens/01-testes.jpg",
  },
  {
    id: "evolucao",
    title: "Evolução com gráfico de EVA",
    subtitle: "EVA comparável sessão a sessão",
    image: "/screens/02-evolucao.jpg",
  },
  {
    id: "relatorio",
    title: "Relatório completo justificado",
    subtitle: "Mapa de dor, CIF, Red Flags e escalas",
    image: "/screens/03-relatorio.jpg",
  },
  {
    id: "ia",
    title: "Análise por IA com plano de tratamento",
    subtitle: "Conduta em fases com critérios de avanço",
    image: "/screens/04-analise-ia.jpg",
  },
];

function MiniBar({ h = 20, w = "100%", tone = "var(--green)", opacity = 1 }) {
  return <div style={{ height: h, width: w, borderRadius: 4, background: tone, opacity, flexShrink: 0 }} />;
}

function MockScreen({ id }) {
  if (id === "testes") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {["Lasègue (SLR) — positivo", "Slump Test — negativo", "Schober — 4,5 cm", "FABER — negativo"].map((t, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, background: "rgba(255,255,255,0.08)", borderRadius: 8, padding: "8px 10px", fontSize: 11, color: "#e8f5ee" }}>
            <span style={{ width: 8, height: 8, borderRadius: 99, background: i === 0 ? "#34d399" : "#64748b", flexShrink: 0 }} />
            <span>{t}</span>
          </div>
        ))}
      </div>
    );
  }
  if (id === "evolucao") {
    return (
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 120, paddingTop: 8 }}>
        {[7, 6, 5, 5, 4, 3, 2].map((v, i) => (
          <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
            <div style={{ height: (v / 8) * 110, width: "100%", background: "linear-gradient(180deg,#34d399,#0f6e56)", borderRadius: 5, opacity: 0.35 + i * 0.09 }} />
            <span style={{ fontSize: 9, color: "#94a3b8" }}>S{i + 1}</span>
          </div>
        ))}
      </div>
    );
  }
  if (id === "relatorio") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 8, padding: "10px", fontSize: 11, color: "#e8f5ee", display: "flex", justifyContent: "space-between" }}>
          <span style={{ color: "#94a3b8" }}>Paciente</span><strong>Anonimizado</strong>
        </div>
        <MiniBar h={8} />
        <MiniBar h={8} w="82%" />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {["b28013.2", "s76002.2", "d415.2", "e355+3"].map((c) => (
            <span key={c} style={{ fontSize: 9, background: "rgba(52,211,153,0.15)", color: "#6ee7b7", border: "1px solid rgba(52,211,153,0.4)", borderRadius: 6, padding: "2px 7px" }}>{c}</span>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 10, color: "#6ee7b7", fontWeight: 800, letterSpacing: "0.05em", textTransform: "uppercase" }}>Sugestão de Conduta e Plano de Tratamento</div>
      {[
        "Fase 1 (Sem 1–2) — Modulação álgica e controle",
        "Fase 2 (Sem 3–6) — Força e capacidade funcional",
        "Fase 3 (Sem 7+) — Retorno funcional e prevenção",
      ].map((f, i) => (
        <div key={i} style={{ background: "rgba(255,255,255,0.08)", borderRadius: 8, padding: "8px 10px", fontSize: 11, color: "#e8f5ee" }}>{f}</div>
      ))}
    </div>
  );
}

export default function LandingCarousel({ height = 460 }) {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const drag = useRef({ startX: 0, dx: 0, active: false });
  const touchId = useRef(null);

  const go = (n) => setIdx((p) => (p + n + SLIDES.length) % SLIDES.length);

  useEffect(() => {
    if (paused) return undefined;
    const t = setTimeout(() => setIdx((p) => (p + 1) % SLIDES.length), 6000);
    return () => clearTimeout(t);
  }, [idx, paused]);

  const onPointerDown = (e) => {
    setPaused(true);
    drag.current = { startX: e.clientX, dx: 0, active: true };
    touchId.current = e.pointerId;
  };
  const onPointerMove = (e) => {
    if (!drag.current.active) return;
    drag.current.dx = e.clientX - drag.current.startX;
  };
  const onPointerUp = () => {
    if (!drag.current.active) return;
    const dx = drag.current.dx;
    drag.current = { startX: 0, dx: 0, active: false };
    if (Math.abs(dx) > 48) go(dx < 0 ? 1 : -1);
    setPaused(false);
  };

  return (
    <div
      style={{
        position: "relative", width: "100%", maxWidth: 420, margin: "0 auto",
        touchAction: "pan-y", userSelect: "none", fontFamily: F,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={(e) => { if (drag.current.active && touchId.current !== e.pointerId) onPointerUp(); }}
    >
      <div style={{ aspectRatio: "4 / 5", width: "100%", maxWidth: 320, margin: "0 auto", background: "linear-gradient(165deg,#07130f,#0f6e56)", borderRadius: 22, overflow: "hidden", position: "relative", boxShadow: "0 18px 50px rgba(0,0,0,0.35)" }}>
        <div style={{ position: "absolute", top: 12, left: 12, right: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: "0.08em", color: "#6ee7b7", textTransform: "uppercase" }}>SASYRA</span>
          <span style={{ fontSize: 9, color: "#94a3b8" }}>{String(idx + 1).padStart(2, "0")}/{String(SLIDES.length).padStart(2, "0")}</span>
        </div>
        {SLIDES[idx].image ? (
          <>
            <img src={SLIDES[idx].image} alt={SLIDES[idx].title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />
            <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "48px 16px 16px", background: "linear-gradient(180deg, transparent, rgba(0,0,0,0.82))" }}>
              <h4 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "#fff", letterSpacing: "-0.3px" }}>{SLIDES[idx].title}</h4>
              <p style={{ margin: "4px 0 0", fontSize: 11, color: "#cbd5e1", lineHeight: 1.4 }}>{SLIDES[idx].subtitle}</p>
            </div>
          </>
        ) : (
          <div style={{ padding: "46px 18px 18px", height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
            <MockScreen id={SLIDES[idx].id} />
          </div>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 14 }}>
        <button type="button" aria-label="Anterior" onClick={() => go(-1)}
          style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)", width: 34, height: 34, borderRadius: 99, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>‹</button>
        <div style={{ display: "flex", gap: 6 }}>
          {SLIDES.map((s, i) => (
            <button key={s.id} type="button" aria-label={s.title} onClick={() => setIdx(i)}
              style={{ width: i === idx ? 20 : 8, height: 8, borderRadius: 99, border: "none", cursor: "pointer", background: i === idx ? "var(--green)" : "var(--border)", transition: "all 0.2s" }} />
          ))}
        </div>
        <button type="button" aria-label="Próximo" onClick={() => go(1)}
          style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)", width: 34, height: 34, borderRadius: 99, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>›</button>
      </div>
    </div>
  );
}
