import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useSubscription } from "../hooks/useSubscription";
import { useTokens } from "../hooks/useTokens";
import { PLANS, PLAN_ORDER, PLAN_LABELS, AI_LIMITS, AI_OVERAGE } from "../data/plans";
import { getModuleLabelsMap } from "../core/modules/moduleRegistry";
import SasyraLogo from "../components/SasyraLogo";
import SupportModal from "../components/SupportModal";
import { saveAIConfig } from "../lib/aiClient";
import { SITE_COMPANY, SITE_EMAILS, SITE_MAILTO } from "../config/site";
import { downloadCompleteBackupJSON, downloadCompleteDossierHTML } from "../core/reports/fullBackupExport";
import { supabase } from "../lib/supabase";

const C = {
  bg:          "var(--bg)",
  surface:     "var(--surface)",
  card:        "var(--card)",
  cardAlt:     "var(--cardAlt)",
  border:      "var(--border)",
  borderLight: "var(--borderLight)",
  green:       "var(--green)",
  greenBg:     "var(--greenBg)",
  greenBgHov:  "var(--greenBgHov)",
  text:        "var(--text)",
  textSub:     "var(--textSub)",
  textMuted:   "var(--textMuted)",
  textDim:     "var(--textDim)",
  amber:       "var(--amber)",
  amberBg:     "var(--amberBg)",
  red:         "var(--red)",
  redBg:       "var(--redBg)",
  blue:        "var(--blue)",
  blueBg:      "var(--blueBg)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";

const inp = (extra={}) => ({ width:"100%", boxSizing:"border-box", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:13, padding:"9px 12px", outline:"none", fontFamily:F, ...extra });
const sel = (extra={}) => ({...inp(), cursor:"pointer", ...extra});
const ghostBtn = (extra={}) => ({ background:"transparent", color:C.green, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 16px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:F, display:"inline-flex", alignItems:"center", gap:6, ...extra });
const primaryBtn = (extra={}) => ({ background:"var(--primary)", color:"var(--primaryText)", border:"none", borderRadius:8, padding:"10px 18px", fontSize:13, fontWeight:600, cursor:"pointer", fontFamily:F, display:"inline-flex", alignItems:"center", gap:6, ...extra });
const cardStyle = (extra={}) => ({ background:C.card, border:`1px solid ${C.border}`, borderRadius:14, padding:"20px 22px", marginBottom:14, boxShadow:"var(--shadow-card)", ...extra });

export default function SubscriptionSettings({ onNavigate }) {
  const { sub, plan, label, setPlan, extraUsers, addExtraUser, removeExtraUser, invoices, isAnnual, aiAnalysesUsed, aiLimit, aiRemaining, pctUsed, daysUntilReset, hasQuota, isAvulso, unlockedModules, maxModules, isAllAccess, billingStatus, cancelSubscription } = useSubscription();
  const moduleLabels = getModuleLabelsMap();
  const { summary: tokenSummary, loading: tokenLoading } = useTokens();

  const [profProfile, setProfProfile] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("sasyra_auth_user") || "{}");
      return {
        id: saved?.id || "",
        nome: saved?.nome || "",
        email: saved?.email || "",
        crefito: saved?.crefito || "",
      };
    } catch {
      return { id: "", nome: "", email: "", crefito: "" };
    }
  });
  const [profileSaveMsg, setProfileSaveMsg] = useState("");
  const [exportMsg, setExportMsg] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState("");
  const [supportOpen, setSupportOpen] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("sasyra_ai_config");
      if (raw) {
        const c = JSON.parse(raw);
        setDkKey(c.deepseekKey || "");
        setGmKey(c.geminiKey || "");
        setGcKey(c.googleClientId || "");
      }
    } catch {}
  }, []);
  const [newUser, setNewUser] = useState({ nome: "", crefito: "", email: "" });
  const [showChangePlan, setShowChangePlan] = useState(false);
  const [dkKey, setDkKey] = useState("");
  const [gmKey, setGmKey] = useState("");
  const [gcKey, setGcKey] = useState("");
  const [keySaveMsg, setKeySaveMsg] = useState("");

  const nextBilling = sub.nextBilling ? new Date(sub.nextBilling).toLocaleDateString("pt-BR") : "Trial Gratuito (sem cobrança)";
  const startDate = sub.startDate ? new Date(sub.startDate).toLocaleDateString("pt-BR") : new Date().toLocaleDateString("pt-BR");

  const handleAddUser = () => {
    if (!newUser.nome || !newUser.crefito) return;
    addExtraUser({ ...newUser });
    setNewUser({ nome: "", crefito: "", email: "" });
  };

  const handleChangePlan = (key) => {
    const cycle = sub.billing === "yearly" ? "yearly" : (sub.billing === "quarterly" ? "quarterly" : "monthly");
    setPlan(key, cycle);
    setShowChangePlan(false);
  };
  const billingLabel = sub.billing === "yearly" ? "Cobrança anual" : (sub.billing === "quarterly" ? "Cobrança trimestral" : "Cobrança mensal");

  const handleSaveProfessional = async () => {
    const nextNome = profProfile.nome.trim();
    const nextCrefito = profProfile.crefito.trim();
    try {
      const current = JSON.parse(localStorage.getItem("sasyra_auth_user") || "{}");
      localStorage.setItem("sasyra_auth_user", JSON.stringify({ ...current, nome: nextNome || current.nome, crefito: nextCrefito }));
    } catch {}
    try {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.user) {
        await supabase.auth.updateUser({ data: { nome: nextNome, crefito: nextCrefito } }).catch(() => {});
        await supabase.from("profiles").update({ nome: nextNome, crefito: nextCrefito }).eq("id", data.session.user.id).catch(() => {});
      }
    } catch {}
    setProfileSaveMsg("Identificação profissional salva e aplicada aos próximos laudos.");
    setTimeout(() => setProfileSaveMsg(""), 3000);
  };

  const handleExportDossier = () => {
    const bundle = downloadCompleteDossierHTML(profProfile);
    setExportMsg(`Dossiê completo exportado (${bundle.totalPatients} paciente(s)). Abra o arquivo HTML baixado e imprima/salve em PDF.`);
    setTimeout(() => setExportMsg(""), 5000);
  };

  const handleExportJson = () => {
    const bundle = downloadCompleteBackupJSON(profProfile);
    setExportMsg(`Backup estruturado LGPD exportado (${bundle.totalPatients} paciente(s)).`);
    setTimeout(() => setExportMsg(""), 5000);
  };

  const handleConfirmCancel = async () => {
    setCancelLoading(true);
    setCancelFeedback("");
    try {
      const res = await cancelSubscription(cancelReason);
      setCancelFeedback(res.message || "Assinatura cancelada sem burocracia.");
      setCancelOpen(false);
    } catch (err) {
      setCancelFeedback(err?.message || "Não foi possível cancelar agora. Tente novamente ou contate contato@sasyra.com.br.");
    } finally {
      setCancelLoading(false);
    }
  };

  return (
    <div style={{ background:C.bg, minHeight:"100vh", fontFamily:F, color:C.text }}>
      <div style={{ background:C.surface, borderBottom:`1px solid ${C.border}`, padding:"0 24px", display:"flex", alignItems:"center", justifyContent:"space-between", minHeight:64 }}>
        <div style={{ display:"flex", alignItems:"center", gap:12 }}>
          <SasyraLogo size="sm" showSubtitle={false} />
          <span style={{ fontWeight:600, fontSize:13, color:C.textMuted }}>Configurações da Assinatura</span>
        </div>
        <button onClick={()=>onNavigate?.("back")} style={ghostBtn({ padding:"6px 12px", fontSize:12 })}>← Voltar</button>
      </div>

      <div style={{ maxWidth:680, margin:"0 auto", padding:"24px 16px" }}>
        <h2 style={{ fontSize:22, fontWeight:700, margin:"0 0 20px", color:C.text }}>Gerenciar Assinatura</h2>

        {/* Identificação Profissional — Resolução COFFITO nº 414/2012 */}
        <div style={cardStyle()}>
          <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:8 }}>
            Identificação Profissional (Resolução COFFITO nº 414/2012)
          </div>
          <p style={{ fontSize:12, color:C.textSub, margin:"0 0 12px", lineHeight:1.5 }}>
            Seu nome completo e registro no CREFITO são exibidos obrigatoriamente nos cabeçalhos, evoluções e assinaturas dos laudos emitidos.
          </p>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(200px, 1fr))", gap:10, marginBottom:10 }}>
            <div>
              <label style={{ display:"block", fontSize:10, fontWeight:700, color:C.textMuted, marginBottom:4 }}>NOME COMPLETO</label>
              <input
                value={profProfile.nome}
                onChange={(e) => setProfProfile((p) => ({ ...p, nome: e.target.value }))}
                placeholder="Dr(a). Nome Completo"
                style={inp({ fontSize:12 })}
              />
            </div>
            <div>
              <label style={{ display:"block", fontSize:10, fontWeight:700, color:C.textMuted, marginBottom:4 }}>CREFITO / REGISTRO PROFISSIONAL</label>
              <input
                value={profProfile.crefito}
                onChange={(e) => setProfProfile((p) => ({ ...p, crefito: e.target.value }))}
                placeholder="Ex: CREFITO-3/123456-F"
                style={inp({ fontSize:12 })}
              />
            </div>
          </div>
          {!profProfile.crefito?.trim() && (
            <div style={{ fontSize:11.5, color:C.amber, background:C.amberBg, borderRadius:8, padding:"8px 10px", marginBottom:10 }}>
              Atenção: Preencha seu CREFITO acima para manter todos os seus laudos e evoluções em conformidade com a Resolução COFFITO nº 414/2012.
            </div>
          )}
          <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
            <button type="button" onClick={handleSaveProfessional} style={primaryBtn({ fontSize:12, padding:"8px 14px" })}>
              Salvar Identificação
            </button>
            {profileSaveMsg && <span style={{ fontSize:12, color:C.green, fontWeight:600 }}>{profileSaveMsg}</span>}
          </div>
        </div>

        {/* Portabilidade & Exportação Completa (LGPD / COFFITO 5 anos) */}
        <div style={{ ...cardStyle(), borderColor:"var(--primary)" }}>
          <div style={{ fontSize:10, fontWeight:700, color:C.green, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:6 }}>
            Portabilidade &amp; Download Completo de Prontuários (LGPD / COFFITO)
          </div>
          <p style={{ fontSize:12.5, color:C.textSub, margin:"0 0 12px", lineHeight:1.55 }}>
            Baixe integralmente todos os seus pacientes, avaliações, escalas, evoluções e laudos a qualquer momento — <strong>inclusive após o cancelamento</strong>, sem bloqueio ou cobrança adicional — garantindo o cumprimento da guarda mínima de 5 anos exigida pelo COFFITO.
          </p>
          <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
            <button type="button" onClick={handleExportDossier} style={primaryBtn({ fontSize:12, padding:"9px 14px" })}>
              Baixar Dossiê Completo (PDF / Impressão)
            </button>
            <button type="button" onClick={handleExportJson} style={ghostBtn({ fontSize:12, padding:"9px 14px" })}>
              Exportar Backup Completo (JSON — LGPD)
            </button>
          </div>
          {exportMsg && (
            <div style={{ marginTop:10, fontSize:12, color:C.green, background:C.greenBg, borderRadius:8, padding:"8px 12px", fontWeight:600 }}>
              {exportMsg}
            </div>
          )}
        </div>

        {/* Current Plan */}
        <div style={{ ...cardStyle(), display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:12 }}>
          <div>
            <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:4 }}>Plano Atual</div>
            <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
              <span style={{ fontSize:22, fontWeight:800, color:C.green }}>{label}</span>
              {billingStatus === "canceled" && (
                <span style={{ fontSize:11, fontWeight:700, background:C.redBg, color:C.red, padding:"2px 8px", borderRadius:999 }}>
                  Assinatura Cancelada
                </span>
              )}
            </div>
            <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}> {billingLabel} • Desde {startDate}
            </div>
          </div>
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
            <button onClick={()=>onNavigate?.("plans")} style={{ ...primaryBtn({ padding:"8px 14px", fontSize:12 }) }}> Vitrine de Planos
            </button>
            <button onClick={()=>setShowChangePlan(p=>!p)} style={{ ...ghostBtn({ padding:"8px 14px" }) }}> {showChangePlan ? "Cancelar" : "Trocar Rápido"}
            </button>
          </div>
        </div> {/* Module Entitlements */}
        <div style={cardStyle()}>
          <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:10 }}> Especialidades Liberadas
          </div> {isAllAccess ? (
            <div style={{ fontSize:13, color:C.green, fontWeight:700 }}> Plano All Access ativo — todas as especialidades desbloqueadas sem limite.
            </div>
          ) : (
            <div>
              <div style={{ fontSize:12, color:C.textSub, marginBottom:8 }}> {unlockedModules.length} de {maxModules} módulos gratuitos/do plano utilizados (3º módulo requer <strong>All Access</strong>).
              </div> {unlockedModules.length > 0 && (
                <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}> {unlockedModules.map(id => (
                    <span key={id} style={{ fontSize:11, background:C.greenBg, color:C.green, border:`1px solid ${C.green}40`, borderRadius:8, padding:"4px 10px", fontWeight:700 }}> {moduleLabels[id] || id}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div> {/* AI Usage Dashboard */}
        {!isAvulso && (
          <div style={cardStyle()}>
            <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:12 }}> Análises de IA — Uso do Mês
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:14 }}>
              <div style={{ background:C.surface, borderRadius:8, padding:"10px 12px", border:`1px solid ${C.borderLight}` }}>
                <div style={{ fontSize:9, color:C.textMuted, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>Utilizadas</div>
                <div style={{ fontSize:22, fontWeight:800, color: aiRemaining <= 0 ? C.red : C.text }}>{aiAnalysesUsed}</div>
                <div style={{ fontSize:10, color:C.textDim }}>de {aiLimit} disponíveis</div>
              </div>
              <div style={{ background:C.surface, borderRadius:8, padding:"10px 12px", border:`1px solid ${C.borderLight}` }}>
                <div style={{ fontSize:9, color:C.textMuted, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>Disponíveis</div>
                <div style={{ fontSize:22, fontWeight:800, color: aiRemaining <= 0 ? C.red : C.green }}>{aiRemaining}</div>
                <div style={{ fontSize:10, color:C.textDim }}>{daysUntilReset} dias até o reset</div>
              </div>
            </div> {/* Progress bar */}
            <div style={{ background:C.surface, borderRadius:6, height:8, overflow:"hidden", marginBottom:10 }}>
              <div style={{ width:`${Math.min(pctUsed,100)}%`, height:"100%", background: pctUsed >= 80 ? C.amber : C.green, borderRadius:6, transition:"width 0.3s" }} />
            </div>
            <div style={{ display:"flex", justifyContent:"space-between", fontSize:10, color:C.textDim, marginBottom:12 }}>
              <span>0%</span>
              <span>{pctUsed}% utilizado{(!hasQuota || pctUsed >= 80) ? " Alerta: " : ""}</span>
              <span>100%</span>
            </div> {!hasQuota && (
              <div style={{ fontSize:11, color:C.amber, background:C.amberBg, borderRadius:8, padding:"8px 12px" }}> Seu plano não inclui análises de IA. Use o modo avulso (R$ 5,90/análise) ou faça upgrade para Evidência (40 análises/mês inclusas).
              </div>
            )}
            {hasQuota && aiRemaining <= 5 && aiRemaining > 0 && (
              <div style={{ fontSize:11, color:C.amber, background:C.amberBg, borderRadius:8, padding:"8px 12px" }}> Alerta: Restam apenas {aiRemaining} análises. Considere fazer upgrade para o plano Clínica ou adquirir créditos avulsos.
              </div>
            )}
            {hasQuota && aiRemaining <= 0 && (
              <div style={{ fontSize:11, color:C.red, background:C.redBg, borderRadius:8, padding:"8px 12px" }}> Cota de análises esgotada. As próximas análises serão cobradas como excedente (R$ {AI_OVERAGE[plan]?.pricePerAnalysis.toFixed(2) || "2,90"}/análise).
              </div>
            )}
          </div>
        )}

        {/* Avulso usage info */}
        {isAvulso && (
          <div style={cardStyle()}>
            <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:12 }}> Análises Avulsas
            </div>
            <div style={{ fontSize:12, color:C.textDim, lineHeight:1.6 }}> Modo avulso ativo. Cada análise de IA custa <strong style={{color:C.amber}}>R$ 5,90</strong> e é cobrada por uso.
              {!isAvulso && " Emita nota fiscal e acompanhe o histórico de faturas abaixo."}
            </div>
            <div style={{ marginTop:12, fontSize:11, color:C.textMuted }}> {aiAnalysesUsed > 0 ? ` ${aiAnalysesUsed} análise(s) realizada(s) neste ciclo.` : "Nenhuma análise realizada ainda."}
            </div>
          </div>
        )}

        {/* Change Plan */}
        {showChangePlan && (
          <div style={{ ...cardStyle() }}>
            <div style={{ fontSize:12, fontWeight:700, color:C.textMuted, marginBottom:12 }}>Selecione o plano desejado:</div>
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}> {PLAN_ORDER.map(key => {
                const p = PLANS[key];
                if (!p) return null;
                const price = sub.billing === "yearly" ? p.yearlyMonth : (sub.billing === "quarterly" ? p.quarterlyMonth : p.monthly);
                const isCurrent = key === plan;
                return (
                  <button key={key} onClick={()=>handleChangePlan(key)} disabled={isCurrent}
                    style={{
                      display:"flex", justifyContent:"space-between", alignItems:"center", gap:12,
                      background: isCurrent ? C.greenBg : "transparent",
                      border: `1px solid ${isCurrent ? C.green+"50" : C.border}`,
                      borderRadius:10, padding:"12px 16px", cursor: isCurrent ? "default" : "pointer",
                      fontFamily:F, textAlign:"left", width:"100%",
                    }}>
                    <div>
                      <div style={{ fontSize:13, fontWeight:700, color: isCurrent ? C.green : C.text }}>{p.name}</div>
                      <div style={{ fontSize:11, color:C.textMuted }}>{p.tagline}</div>
                    </div>
                    <div style={{ textAlign:"right" }}> {isCurrent ? (
                        <span style={{ fontSize:12, color:C.green, fontWeight:700 }}>Atual</span>
                      ) : price === 0 ? (
                        <span style={{ fontSize:14, fontWeight:800, color:C.text }}>Grátis (R$ 0)</span>
                      ) : (
                        <span style={{ fontSize:14, fontWeight:800, color:C.text }}>R$ {price.toFixed(2)}<span style={{ fontSize:11, fontWeight:400, color:C.textMuted }}>/mês</span></span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Extra Users (Clinicas only) */}
        {plan === "clinicas" && (
          <div style={cardStyle()}>
            <div style={{ fontSize:12, fontWeight:700, color:C.textMuted, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:12 }}> Profissionais Adicionais (R$ 14,90/mês cada)
            </div> {extraUsers.length > 0 && (
              <div style={{ marginBottom:12, display:"flex", flexDirection:"column", gap:6 }}> {extraUsers.map((u, i) => (
                  <div key={i} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", background:C.surface, borderRadius:8, padding:"8px 12px", border:`1px solid ${C.borderLight}` }}>
                    <div>
                      <div style={{ fontSize:13, fontWeight:600, color:C.text }}>{u.nome}</div>
                      <div style={{ fontSize:11, color:C.textMuted }}>CREFITO: {u.crefito}{u.email ? ` • ${u.email}` : ""}</div>
                    </div>
                    <button onClick={()=>removeExtraUser(i)} style={{ background:"transparent", border:"none", color:C.red, cursor:"pointer", fontSize:12, fontWeight:700, fontFamily:F }}>Remover</button>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
              <input value={newUser.nome} onChange={e=>setNewUser(u=>({...u, nome:e.target.value}))} placeholder="Nome do profissional" style={{ ...inp({ flex:1, minWidth:140, fontSize:12 }) }} />
              <input value={newUser.crefito} onChange={e=>setNewUser(u=>({...u, crefito:e.target.value}))} placeholder="CREFITO" style={{ ...inp({ width:120, fontSize:12 }) }} />
              <input value={newUser.email} onChange={e=>setNewUser(u=>({...u, email:e.target.value}))} placeholder="E-mail" style={{ ...inp({ width:160, fontSize:12 }) }} />
              <button onClick={handleAddUser} disabled={!newUser.nome || !newUser.crefito} style={{ ...primaryBtn({ opacity: !newUser.nome || !newUser.crefito ? 0.45 : 1 }), fontSize:12, padding:"6px 14px" }}>Adicionar</button>
            </div>
          </div>
        )}

        {/* Next Billing */}
        <div style={cardStyle()}>
          <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:8 }}>Próxima Cobrança</div>
          <div style={{ fontSize:16, fontWeight:700, color:C.text }}>{nextBilling}</div>
          <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}> {billingLabel} • Plano {label}
          </div>
        </div> {/* Token Usage */}
        <div style={cardStyle()}>
          <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:12 }}> Uso de Tokens — IA
          </div> {tokenLoading ? (
            <div style={{ fontSize:12, color:C.textDim }}>Carregando...</div>
          ) : (
            <>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:14 }}>
                <div style={{ background:C.surface, borderRadius:8, padding:"10px 12px", border:`1px solid ${C.borderLight}` }}>
                  <div style={{ fontSize:9, color:C.textMuted, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>Mês Atual</div>
                  <div style={{ fontSize:18, fontWeight:800, color:C.amber }}>{(tokenSummary.currentMonth.totalTokens || 0).toLocaleString()}</div>
                  <div style={{ fontSize:10, color:C.textDim }}>tokens ({tokenSummary.currentMonth.totalAnalyses || 0} análises)</div>
                </div>
                <div style={{ background:C.surface, borderRadius:8, padding:"10px 12px", border:`1px solid ${C.borderLight}` }}>
                  <div style={{ fontSize:9, color:C.textMuted, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>Total Acumulado</div>
                  <div style={{ fontSize:18, fontWeight:800, color:C.green }}>{(tokenSummary.allTime.totalTokens || 0).toLocaleString()}</div>
                  <div style={{ fontSize:10, color:C.textDim }}>tokens ({tokenSummary.allTime.totalAnalyses || 0} análises)</div>
                </div>
              </div> {tokenSummary.months && tokenSummary.months.length > 0 && (
                <div style={{ maxHeight:160, overflowY:"auto" }}> {tokenSummary.months.map(m => {
                    const cost = (m.inputTokens / 1_000_000 * 3) + (m.outputTokens / 1_000_000 * 15);
                    return (
                      <div key={m.month} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"6px 0", borderBottom:`1px solid ${C.borderLight}`, fontSize:12 }}>
                        <span style={{ color:C.textMuted }}>{m.month}</span>
                        <div style={{ textAlign:"right" }}>
                          <span style={{ color:C.text, fontWeight:600 }}>{m.totalTokens.toLocaleString()} tok</span>
                          <span style={{ color:C.textDim, marginLeft:8 }}>R$ {cost.toFixed(2)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <div style={{ fontSize:10, color:C.textDim, marginTop:10 }}> Custo estimado: input ~R$ 3,00/milhão • output ~R$ 15,00/milhão
              </div>
            </>
          )}
        </div> {/* API Key Configuration */}
        <div style={cardStyle()}>
          <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:12 }}> Chaves de API — IA Direta
          </div>
          <div style={{ fontSize:11, color:C.textMuted, marginBottom:16, lineHeight:1.5 }}> Configure suas chaves para usar IA diretamente do navegador (funciona no site publicado sem proxy). As chaves ficam salvas apenas no seu dispositivo.
          </div>
          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
            <div>
              <div style={{ fontSize:11, fontWeight:700, color:C.text, marginBottom:4 }}>DeepSeek (pago, ~R$ 0,0016/análise)</div>
              <div style={{ display:"flex", gap:8 }}>
                <input type="password" value={dkKey} onChange={e => setDkKey(e.target.value)} placeholder="sk-..." style={{ ...inp({ flex:1, fontSize:12 }) }} />
              </div>
              <div style={{ fontSize:9, color:C.textDim, marginTop:3 }}>
                <a href="https://platform.deepseek.com/" target="_blank" rel="noopener" style={{ color:C.green }}>Obter chave DeepSeek</a>
              </div>
            </div>
            <div>
              <div style={{ fontSize:11, fontWeight:700, color:C.text, marginBottom:4 }}>Gemini (gratuito)</div>
              <div style={{ display:"flex", gap:8 }}>
                <input type="password" value={gmKey} onChange={e => setGmKey(e.target.value)} placeholder="AIza..." style={{ ...inp({ flex:1, fontSize:12 }) }} />
              </div>
              <div style={{ fontSize:9, color:C.textDim, marginTop:3 }}>
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style={{ color:C.green }}>Obter chave Gemini (grátis)</a>
              </div>
            </div>
            <div>
              <div style={{ fontSize:11, fontWeight:700, color:C.text, marginBottom:4 }}>Google Calendar — Client ID OAuth</div>
              <div style={{ display:"flex", gap:8 }}>
                <input type="password" value={gcKey} onChange={e => setGcKey(e.target.value)} placeholder="XXXX.apps.googleusercontent.com" style={{ ...inp({ flex:1, fontSize:12 }) }} />
              </div>
              <div style={{ fontSize:9, color:C.textDim, marginTop:3 }}>
                <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener" style={{ color:C.green }}>Criar credencial OAuth 2.0</a> · Redirect: {typeof window !== "undefined" ? window.location.origin + "/oauth-callback.html" : ""}
              </div>
            </div>
            <div style={{ display:"flex", alignItems:"center", gap:10, marginTop:4 }}>
              <button onClick={() => {
                saveAIConfig({ deepseekKey: dkKey, geminiKey: gmKey, googleClientId: gcKey });
                setKeySaveMsg("Chaves salvas com sucesso!");
                setTimeout(() => setKeySaveMsg(""), 2500);
              }} style={{ ...primaryBtn({ fontSize:12, padding:"7px 16px" }) }}>Salvar Chaves</button> {keySaveMsg && <span style={{ fontSize:11, color:C.green, fontWeight:600 }}>{keySaveMsg}</span>}
            </div>
          </div>
        </div> {/* Invoice History */}
        <div style={cardStyle()}>
          <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:12 }}>Histórico de Faturas</div> {invoices.length === 0 ? (
            <div style={{ fontSize:12, color:C.textDim }}>Nenhuma fatura encontrada. As faturas aparecerão aqui após o primeiro ciclo de cobrança.</div>
          ) : (
            <div style={{ display:"flex", flexDirection:"column", gap:6 }}> {invoices.map((inv, i) => (
                <div key={i} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", background:C.surface, borderRadius:8, padding:"8px 12px", border:`1px solid ${C.borderLight}` }}>
                  <div style={{ fontSize:12, color:C.text }}>{new Date(inv.date).toLocaleDateString("pt-BR")}</div>
                  <div style={{ fontSize:12, fontWeight:700, color:C.green }}>R$ {inv.amount?.toFixed(2)}</div>
                  <div style={{ fontSize:11, color:C.textMuted }}>{inv.status || "Pago"}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Cancelamento Transparente (CDC / Sem Burocracia) */}
        <div style={cardStyle()}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:10 }}>
            <div>
              <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:4 }}>
                Cancelamento Transparente (CDC / Sem Multa)
              </div>
              <div style={{ fontSize:12.5, color:C.textSub, lineHeight:1.5 }}>
                {billingStatus === "canceled"
                  ? "Sua assinatura está cancelada e não haverá novas cobranças. Seus prontuários permanecem disponíveis para download acima."
                  : "Você pode cancelar a qualquer momento diretamente por aqui, sem multa ou burocracia, mantendo o direito de baixar todos os prontuários."}
              </div>
            </div>
            {billingStatus !== "canceled" && (
              <button
                type="button"
                onClick={() => setCancelOpen((o) => !o)}
                style={{ background:"transparent", color:C.red, border:`1px solid ${C.red}55`, borderRadius:8, padding:"8px 14px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:F }}
              >
                {cancelOpen ? "Fechar" : "Cancelar assinatura"}
              </button>
            )}
          </div>

          {cancelOpen && billingStatus !== "canceled" && (
            <div style={{ marginTop:14, paddingTop:14, borderTop:`1px solid ${C.border}` }}>
              <div style={{ fontSize:12, color:C.text, background:C.amberBg, borderRadius:8, padding:"10px 12px", marginBottom:10, lineHeight:1.5 }}>
                <strong>Garantia de Portabilidade:</strong> Antes de confirmar o cancelamento, você pode baixar imediatamente todos os seus prontuários e evoluções para cumprir a guarda mínima de 5 anos do COFFITO. Contratações dentro de 7 dias corridos têm reembolso integral conforme Art. 49 do CDC.
              </div>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginBottom:10 }}>
                <button type="button" onClick={handleExportDossier} style={ghostBtn({ fontSize:12, padding:"8px 12px" })}>
                  Baixar Todos os Meus Prontuários Agora
                </button>
              </div>
              <input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Motivo do cancelamento (opcional)"
                style={{ ...inp({ fontSize:12, marginBottom:10 }) }}
              />
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                <button
                  type="button"
                  disabled={cancelLoading}
                  onClick={handleConfirmCancel}
                  style={{ background:C.red, color:"#fff", border:"none", borderRadius:8, padding:"9px 16px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:F, opacity: cancelLoading ? 0.6 : 1 }}
                >
                  {cancelLoading ? "Cancelando..." : "Confirmar Cancelamento da Assinatura"}
                </button>
                <button type="button" onClick={() => setCancelOpen(false)} style={ghostBtn({ fontSize:12, padding:"9px 14px" })}>
                  Manter assinatura
                </button>
              </div>
            </div>
          )}

          {cancelFeedback && (
            <div style={{ marginTop:10, fontSize:12, color:C.green, background:C.greenBg, borderRadius:8, padding:"8px 12px", fontWeight:600 }}>
              {cancelFeedback}
            </div>
          )}
        </div>

        {/* Need Help & Corporate Footer */}
        <div style={{ textAlign:"center", marginTop:24, paddingTop:16, borderTop:`1px solid ${C.border}` }}>
          <p style={{ fontSize:12, color:C.textMuted, margin:"0 0 10px" }}>Precisa de ajuda com sua assinatura, portabilidade ou suporte técnico?</p>
          <div style={{ display:"flex", justifyContent:"center", gap:10, flexWrap:"wrap", marginBottom:10 }}>
            <button type="button" onClick={() => setSupportOpen(true)} style={primaryBtn({ fontSize:12, padding:"8px 16px" })}>
              Abrir Suporte / Fale Conosco
            </button>
            <a href={SITE_MAILTO.contact} style={{ ...ghostBtn({ fontSize:12, padding:"8px 14px", textDecoration:"none" }) }}>
              {SITE_EMAILS.contact}
            </a>
          </div>
          <p style={{ fontSize:11, color:C.textDim, margin:"8px 0 4px" }}>
            Solicitações de titulares / Encarregado de Dados (LGPD):{" "}
            <a href={SITE_MAILTO.privacy} style={{ color:C.textMuted, fontWeight:600, textDecoration:"none" }}>{SITE_EMAILS.privacy}</a>
          </p>
          <p style={{ fontSize:11, color:C.textDim, margin:"4px 0 8px" }}>
            {SITE_COMPANY.legalName} · CNPJ {SITE_COMPANY.cnpj}
          </p>
          <div style={{ display:"flex", justifyContent:"center", gap:12, flexWrap:"wrap", fontSize:11 }}>
            <Link to="/termos" style={{ color:C.green, fontWeight:600, textDecoration:"none" }}>Termos de Uso</Link>
            <Link to="/privacidade" style={{ color:C.green, fontWeight:600, textDecoration:"none" }}>Política de Privacidade (LGPD)</Link>
            <Link to="/consentimento" style={{ color:C.green, fontWeight:600, textDecoration:"none" }}>Termo de Consentimento</Link>
          </div>
        </div>
      </div>

      <SupportModal
        isOpen={supportOpen}
        onClose={() => setSupportOpen(false)}
        userEmail={profProfile.email}
        userName={profProfile.nome}
      />
    </div>
  );
}
