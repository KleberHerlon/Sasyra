import { useState } from "react";
import {
  BarChart3,
  Calendar,
  ClipboardList,
  CreditCard,
  FlaskConical,
  Headphones,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Star,
  Sun,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import LanguageSwitcher from "./LanguageSwitcher";
import InstagramLink from "./InstagramLink";

const F = "'Inter','Segoe UI',system-ui,sans-serif";

/**
 * Menu suspenso unificado do SASYRA — mesma estrutura, ordem e visual em todas as telas.
 * - Navegação: Pacientes, Agenda, Financeiro, Assinatura, Suporte
 * - Paciente atual: Avaliação, Evolução, Relatório, Evidências (desabilitado sem paciente)
 * - Configurações e Preferências: Especialidade/Módulos, Plano, Idioma, Modo Escuro
 * - Sair + rodapé Instagram
 */
export default function AppMenu({
  hasPatient = false,
  activeItem = null,
  theme = "light",
  planLabel = "",
  onNavigate = () => {},
  onSelectTab = () => {},
  onBackToModules = null,
  onToggleTheme = null,
  onLogout = null,
  onSupport = null,
  triggerStyle = {},
  triggerLabel = null,
}) {
  const [open, setOpen] = useState(false);
  const C = {
    surface: "var(--surface)", card: "var(--card)", cardAlt: "var(--cardAlt)",
    border: "var(--border)", green: "var(--green)", greenBg: "var(--greenBg)",
    text: "var(--text)", textSub: "var(--textSub)", textMuted: "var(--textMuted)",
  };

  const navItems = [
    { k: "patients", Icon: Users, lb: "Pacientes", onClick: () => onNavigate("patients") },
    { k: "agenda", Icon: Calendar, lb: "Agenda", onClick: () => onNavigate("agenda") },
    { k: "financeiro", Icon: Wallet, lb: "Financeiro", onClick: () => onNavigate("financeiro") },
    { k: "assinatura", Icon: CreditCard, lb: "Assinatura", onClick: () => onNavigate("subscription") },
    { k: "suporte", Icon: Headphones, lb: "Suporte", onClick: () => { onSupport?.(); } },
  ];

  const patientItems = [
    { k: "avaliacao", Icon: ClipboardList, lb: "Avaliação", onClick: () => onSelectTab("avaliacao") },
    { k: "diario", Icon: TrendingUp, lb: "Evolução", onClick: () => onSelectTab("diario") },
    { k: "relatorio", Icon: BarChart3, lb: "Relatório", onClick: () => onSelectTab("relatorio") },
    { k: "evidencias", Icon: FlaskConical, lb: "Evidências", onClick: () => onSelectTab("evidencias") },
  ];

  const go = (fn) => { setOpen(false); fn?.(); };

  return (
    <div style={{ position: "relative", fontFamily: F }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-label={open ? "Fechar menu" : "Abrir menu"}
        aria-expanded={open}
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 8,
          color: "var(--text)",
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "8px 12px",
          fontSize: 13,
          fontWeight: 600,
          fontFamily: F,
          ...triggerStyle,
        }}
      >
        {open ? <X size={18} strokeWidth={1.75} /> : <Menu size={18} strokeWidth={1.75} />}
        {triggerLabel}
      </button>

      {open && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 190 }} onClick={() => setOpen(false)} />
          <div
            data-testid="app-menu-dropdown"
            style={{
              position: "absolute",
              top: "calc(100% + 6px)",
              right: 0,
              zIndex: 200,
              width: "min(300px, 88vw)",
              maxHeight: "calc(100dvh - 72px)",
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 14,
              boxShadow: "var(--shadow-hover)",
              display: "flex",
              flexDirection: "column",
              color: "var(--text)",
              overflow: "hidden",
            }}
          >
            <div data-testid="app-menu-scroll-body" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "8px 10px" }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.textMuted, margin: "4px 4px 4px" }}>Navegação</div>
              {navItems.map(({ k, Icon, lb, onClick }) => {
                const active = activeItem === k;
                return (
                  <button key={k} type="button" onClick={() => go(onClick)} style={{ width: "100%", minHeight: 36, background: active ? C.greenBg : "transparent", border: `1px solid ${active ? "var(--primary)" : "transparent"}`, borderRadius: 9, padding: "7px 11px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 10, fontSize: 13, fontWeight: active ? 700 : 500, color: active ? C.green : C.text, marginBottom: 2, textAlign: "left" }}>
                    <Icon size={16} strokeWidth={1.75} style={{ color: active ? C.green : C.textSub, flexShrink: 0 }} /> {lb}
                  </button>
                );
              })}

              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.textMuted, margin: "10px 4px 4px" }}>Paciente atual</div>
              {!hasPatient && (
                <div style={{ fontSize: 11, color: C.textMuted, padding: "0 6px 4px", lineHeight: 1.4 }}>Selecione um paciente para ativar estes itens.</div>
              )}
              {patientItems.map(({ k, Icon, lb, onClick }) => {
                const active = activeItem === k;
                const disabled = !hasPatient;
                return (
                  <button key={k} type="button" disabled={disabled} onClick={() => go(onClick)} style={{ width: "100%", minHeight: 36, background: active ? C.greenBg : "transparent", border: `1px solid ${active ? "var(--primary)" : "transparent"}`, borderRadius: 9, padding: "7px 11px", cursor: disabled ? "not-allowed" : "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 10, fontSize: 13, fontWeight: active ? 700 : 500, color: disabled ? C.textMuted : active ? C.green : C.text, opacity: disabled ? 0.5 : 1, marginBottom: 2, textAlign: "left" }}>
                    <Icon size={16} strokeWidth={1.75} style={{ color: active ? C.green : disabled ? C.textMuted : C.textSub, flexShrink: 0 }} /> {lb}
                  </button>
                );
              })}

              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.textMuted, margin: "10px 4px 4px", display: "flex", alignItems: "center", gap: 6 }}>Configurações e Preferências</div>

              {onBackToModules && (
                <button type="button" onClick={() => go(onBackToModules)} style={{ width: "100%", minHeight: 36, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 9, padding: "7px 11px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 10, fontSize: 12.5, fontWeight: 600, color: C.text, marginBottom: 4, textAlign: "left" }}>
                  <LayoutGrid size={15} strokeWidth={1.75} style={{ color: C.textSub }} /> Especialidade / Módulos
                </button>
              )}
              <button type="button" onClick={() => go(() => onNavigate("subscription"))} style={{ width: "100%", minHeight: 36, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 9, padding: "7px 11px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 10, fontSize: 12.5, fontWeight: 600, color: C.text, marginBottom: 4, textAlign: "left" }}>
                <Star size={15} strokeWidth={1.75} style={{ color: C.textSub }} /> Plano: {planLabel || "—"}
              </button>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 36, padding: "0 4px" }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: C.text }}>Idioma (PT-BR / EN)</span>
                <LanguageSwitcher />
              </div>
              {onToggleTheme && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 36, padding: "0 4px" }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: C.text }}>Modo {theme === "dark" ? "Claro" : "Escuro"}</span>
                  <button type="button" onClick={() => go(onToggleTheme)} style={{ width: 34, height: 34, borderRadius: 8, background: "var(--surface)", border: "1px solid var(--border)", color: C.textSub, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }} aria-label={theme === "dark" ? "Modo claro" : "Modo escuro"}>
                    {theme === "dark" ? <Sun size={16} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />}
                  </button>
                </div>
              )}
            </div>

            <div data-testid="app-menu-footer" style={{ flexShrink: 0, padding: "8px 10px 10px", borderTop: "1px solid var(--border)", background: "var(--surface)", display: "flex", flexDirection: "column", gap: 8 }}>
              {onLogout && (
                <button type="button" onClick={() => go(onLogout)} style={{ width: "100%", minHeight: 38, background: "var(--redBg)", border: "1px solid var(--red)", borderRadius: 9, padding: "8px 12px", cursor: "pointer", fontFamily: F, display: "flex", alignItems: "center", gap: 10, fontSize: 13, fontWeight: 700, color: "var(--red)", textAlign: "left" }}>
                  <LogOut size={16} strokeWidth={1.75} /> Sair
                </button>
              )}
              <div style={{ padding: "0 4px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <InstagramLink variant="text" />
                <span style={{ fontSize: 10, fontWeight: 700, color: C.textMuted }}>v65</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
