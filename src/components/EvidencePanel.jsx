import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useMediaQuery } from "../components";
import { SCIENTIFIC_PORTALS } from "../core/ai/promptRegistry";
import {
  EVIDENCE_RECORDS,
  isApprovedEvidence,
  getEvidenceLibraryStatus,
} from "../core/evidence/evidenceLibrary";
import { saveApprovedRecordsToCuratedCache, rollbackCuratedCache } from "../core/evidence/liveEvidenceSearch";

const C = {
  bg:"var(--bg)",surface:"var(--surface)",card:"var(--card)",cardAlt:"var(--cardAlt)",
  border:"var(--border)",green:"var(--green)",greenDim:"var(--greenDim)",
  greenBg:"var(--greenBg)",amber:"var(--amber)",amberBg:"var(--amberBg)",
  red:"var(--red)",redBg:"var(--redBg)",blue:"var(--blue)",blueBg:"var(--blueBg)",
  purple:"var(--purple)",purpleBg:"var(--purpleBg)",
  text:"var(--text)",textSub:"var(--textSub)",textMuted:"var(--textMuted)",textDim:"var(--textDim)",
};
const F = "'Inter','Segoe UI',system-ui,sans-serif";

function ExtLink({ href, label }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" style={{ color:C.blue, textDecoration:"none", fontSize:12, fontWeight:600, display:"inline-flex", alignItems:"center", gap:4, transition:"color 0.12s" }}
      onMouseEnter={e => e.target.style.color = C.green}
      onMouseLeave={e => e.target.style.color = C.blue}> {label}
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
        <polyline points="15 3 21 3 21 9"/>
        <line x1="10" y1="14" x2="21" y2="3"/>
      </svg>
    </a>
  );
}

function Badge({ label, color, bg }) {
  return (
    <span style={{ fontSize:9, fontWeight:800, letterSpacing:"0.06em", padding:"2px 8px", borderRadius:20, color, background:bg || `${color}18`, border:`1px solid ${color}40`, whiteSpace:"nowrap" }}> {label}
    </span>
  );
}

const EVIDENCE_LABELS = {
  lombalgia: { icon:"", color:"#F59E0B" },
  cervicalgia: { icon:"", color:"#8B5CF6" },
  gonalgia: { icon:"", color:"#3B82F6" },
  ombralgia: { icon:"", color:"#EF4444" },
  tornozelo: { icon:"", color:"#10B981" },
  cotovelo: { icon:"", color:"#F97316" },
  "fascite-plantar":{ icon:"", color:"#6366F1" },
  "tendinopatia-aquiles":{ icon:"", color:"#14B8A6" },
  lca:{ icon:"", color:"#0EA5E9" },
  "artrose-joelho":{ icon:"", color:"#8B5CF6" },
  coxartrose:{ icon:"", color:"#EC4899" },
  "hernia-disco-lombar":{ icon:"", color:"#F59E0B" },
  fibromialgia:{ icon:"", color:"#A855F7" },
};

const TABS = ["Diretriz Clínica", "Padrão-Ouro", "Referências"];

function StudyCard({ study }) {
  return (
    <div style={{ background:C.surface, border:`1px solid ${C.borderLight}`, borderRadius:8, padding:"10px 14px", marginBottom:8 }}>
      <div style={{ display:"flex", justifyContent:"space-between", gap:8 }}>
        <div style={{ flex:1 }}>
          <div style={{ fontSize:12, fontWeight:700, color:C.text, marginBottom:3 }}>{study.titulo}</div>
          <div style={{ fontSize:11, color:C.textSub, lineHeight:1.5 }}>{study.conclusao}</div>
          <div style={{ display:"flex", gap:6, marginTop:6, flexWrap:"wrap" }}>
            <span style={{ fontSize:10, color:C.amber, background:C.amberBg, border:`1px solid ${C.amber}30`, borderRadius:6, padding:"2px 8px", fontWeight:600 }}>{study.id}</span>
            <span style={{ fontSize:10, color:C.textMuted, background:C.card, border:`1px solid ${C.border}`, borderRadius:6, padding:"2px 8px" }}>{study.fonte}</span> {study.url && <ExtLink href={study.url} label="Artigo" />}
            {study.doi && <ExtLink href={`https://doi.org/${study.doi}`} label="DOI" />}
          </div>
        </div>
        <div style={{ textAlign:"center", flexShrink:0 }}>
          <div style={{ fontSize:18, fontWeight:900, color:C.green }}>{study.pontuacao}</div>
          <div style={{ fontSize:9, color:C.textMuted, fontWeight:700 }}>/10 PEDro</div>
        </div>
      </div>
    </div>
  );
}

function RefLink({ ref }) {
  return (
    <div style={{ padding:"6px 0", borderBottom:`1px solid ${C.borderLight}`, display:"flex", gap:8, alignItems:"flex-start" }}>
      <span style={{ fontSize:10, color:C.textMuted, fontWeight:700, minWidth:80, flexShrink:0, letterSpacing:"0.03em" }}>{ref.id}</span>
      <div style={{ flex:1 }}>
        <span style={{ fontSize:12, color:C.text }}>{ref.title}</span>
      </div> {ref.url && <ExtLink href={ref.url} label="Abrir" />}
    </div>
  );
}

export default function EvidencePanel({ evidence, kb }) {
  const { i18n } = useTranslation();
  const isEnglish = String(i18n?.language || "pt-BR").toLowerCase().startsWith("en");
  const isMobile = useMediaQuery("(max-width:767px)");
  const [expanded, setExpanded] = useState("");
  const [activeTab, setActiveTab] = useState({});
  const [moduleFilter, setModuleFilter] = useState("all");
  const [showAdminStatus, setShowAdminStatus] = useState(false);
  const [liveQuery, setLiveQuery] = useState("");
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveResult, setLiveResult] = useState(null);

  const libStatus = useMemo(() => getEvidenceLibraryStatus(), [liveResult]);
  const approvedStudies = useMemo(() => {
    return EVIDENCE_RECORDS.filter((r) => {
      if (!isApprovedEvidence(r)) return false;
      if (moduleFilter === "all") return true;
      return Array.isArray(r.sasyraModules) && r.sasyraModules.includes(moduleFilter);
    });
  }, [moduleFilter]);
  const excludedControls = useMemo(() => EVIDENCE_RECORDS.filter((r) => !isApprovedEvidence(r)), []);

  const runLiveSearch = async () => {
    const q = liveQuery.trim();
    if (!q || liveLoading) return;
    setLiveLoading(true);
    try {
      const res = await fetch("/api/evidence/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleId: moduleFilter === "all" ? "ortopedica" : moduleFilter,
          queixa: q,
        }),
      });
      const data = await res.json();
      if (Array.isArray(data?.approvedRecords) && data.approvedRecords.length > 0) {
        const cacheRes = saveApprovedRecordsToCuratedCache({
          queryInfo: data.queryInfo,
          approvedRecords: data.approvedRecords,
          excludedRecords: data.excludedRecords || [],
          existingBaseRecords: EVIDENCE_RECORDS,
        });
        data._cacheSaveInfo = cacheRes;
      }
      setLiveResult(data);
    } catch {
      setLiveResult({ approvedRecords: [], excludedRecords: [], basesQueried: [], errors: ["Falha de rede na consulta ao vivo."] });
    } finally {
      setLiveLoading(false);
    }
  };

  const toggle = (key) => setExpanded(p => p === key ? "" : key);

  return (
    <div style={{ maxWidth:800, margin:"0 auto" }}>
      {/* Status & Governança da Biblioteca Científica (Admin / Auditoria) */}
      <div style={{ marginBottom:14, padding:"14px 16px", background:C.card, border:`1px solid ${libStatus.isStale ? C.amber : C.green}40`, borderRadius:12 }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:8, flexWrap:"wrap" }}>
          <div>
            <div style={{ fontSize:11, fontWeight:800, color:libStatus.isStale ? C.amber : C.green, textTransform:"uppercase", letterSpacing:"0.08em" }}>
              {isEnglish ? `Versioned Evidence Library · v${libStatus.version}` : `Biblioteca Científica Versionada · v${libStatus.version}`}
            </div>
            <div style={{ fontSize:11.5, color:C.textSub, marginTop:3 }}>
              {isEnglish
                ? `Updated ${libStatus.updatedAt.slice(0, 10)} · Curated: ${libStatus.curatedBaseCount} · Dynamic cache: ${libStatus.dynamicCacheCount} · Unique total: ${libStatus.totalUniqueApproved} (dedup: ${libStatus.dedupRemovedCount || 0} · outside 18 frequent: ${libStatus.outsideFrequentConditionsCount || 0}) · Excluded: ${libStatus.excludedCount}`
                : `Atualizada em ${libStatus.updatedAt.slice(0, 10)} · Curadas: ${libStatus.curatedBaseCount} · Cache dinâmico: ${libStatus.dynamicCacheCount} · Total único: ${libStatus.totalUniqueApproved} (duplicatas removidas: ${libStatus.dedupRemovedCount || 0} · fora das 18 frequentes: ${libStatus.outsideFrequentConditionsCount || 0}) · Excluídas: ${libStatus.excludedCount}`}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAdminStatus((s) => !s)}
            style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"6px 12px", fontSize:11, fontWeight:700, color:C.text, cursor:"pointer", fontFamily:F }}
          >
            {showAdminStatus ? (isEnglish ? "Hide governance" : "Ocultar governança") : (isEnglish ? "Library status & criteria" : "Status e critérios")}
          </button>
        </div>

        {libStatus.isStale && (
          <div style={{ marginTop:8, padding:"6px 10px", borderRadius:8, background:C.amberBg, color:C.amber, fontSize:11, fontWeight:700 }}>
            {isEnglish
              ? `Staleness alert: ${libStatus.ageDays} days since last verification (limit ${libStatus.staleThresholdDays}d). Run scripts/updateEvidenceLibrary.mjs.`
              : `Alerta de desatualização: ${libStatus.ageDays} dias desde a última verificação (limite ${libStatus.staleThresholdDays}d). Execute scripts/updateEvidenceLibrary.mjs.`}
          </div>
        )}

        {showAdminStatus && (
          <div style={{ marginTop:12, paddingTop:12, borderTop:`1px solid ${C.borderLight}`, fontSize:11.5, color:C.textSub, lineHeight:1.6 }}>
            <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, 1fr)", gap:8, marginBottom:10 }}>
              {Object.entries(libStatus.sourcePolicies || {}).map(([key, pol]) => (
                <div key={key} style={{ background:C.surface, border:`1px solid ${C.borderLight}`, borderRadius:8, padding:"8px 10px" }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:6, marginBottom:3 }}>
                    <strong style={{ fontSize:11, color:C.text }}>{pol.name}</strong>
                    <Badge label={pol.badgeLabel || (pol.liveApiSupported ? "Ao Vivo (API)" : "Curadoria Manual")} color={pol.liveApiSupported ? C.green : C.amber} />
                  </div>
                  <div style={{ fontSize:10.5, color:C.textSub }}>{pol.criterion}</div>
                  <div style={{ fontSize:10, color:C.textMuted, marginTop:3 }}>{pol.reason}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize:10.5, color:C.textMuted, marginBottom:10 }}>
              <strong>{isEnglish ? "Live sources:" : "Fontes consultadas ao vivo:"}</strong> {(libStatus.liveSources || []).join(", ")} ·{" "}
              <strong>{isEnglish ? "Manual curation:" : "Curadoria manual:"}</strong> {(libStatus.manualSources || []).join(", ")}
            </div>
            {Array.isArray(libStatus.conditionCoverage) && (
              <div style={{ marginBottom:10 }}>
                <div style={{ fontSize:10.5, fontWeight:700, color:C.text, marginBottom:6 }}>
                  {isEnglish ? "Coverage by frequent condition (target: 10–20 strong refs):" : "Cobertura por condição frequente (meta: 10–20 refs fortes):"}
                </div>
                <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap:6 }}>
                  {libStatus.conditionCoverage.map((cc) => {
                    const statusColor = cc.status === "insufficient" ? C.amber : (cc.status === "excess" ? C.blue : C.green);
                    const statusText = cc.status === "insufficient" ? "Lacuna" : (cc.status === "excess" ? "Excesso" : "Meta");
                    return (
                      <div key={cc.key} style={{ background:C.surface, border:`1px solid ${statusColor}50`, borderRadius:6, padding:"5px 8px", fontSize:10.5 }}>
                        <span style={{ fontWeight:700, color:C.text }}>{cc.label}:</span>{" "}
                        <span style={{ color: statusColor, fontWeight:700 }}>{cc.count}/10–20 ({statusText})</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div style={{ fontSize:10.5, color:C.textMuted, display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
              <span>
                <strong>{isEnglish ? "Rollback version:" : "Versão de rollback:"}</strong> {libStatus.previousVersion} ·{" "}
                <strong>{isEnglish ? "Excluded controls:" : "Controles excluídos:"}</strong>{" "}
                {excludedControls.map((c) => `${c.id} (${c.status})`).join(", ")}
              </span>
              {libStatus.canRollbackCache && (
                <button
                  type="button"
                  onClick={() => { rollbackCuratedCache(); setLiveResult((prev) => ({ ...(prev || {}), rolledBackAt: Date.now() })); }}
                  style={{ background:C.amberBg, border:`1px solid ${C.amber}50`, color:C.amber, borderRadius:6, padding:"3px 8px", fontSize:10.5, fontWeight:700, cursor:"pointer", fontFamily:F }}
                >
                  {isEnglish ? "Rollback dynamic cache" : "Rollback cache dinâmico"}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Busca ao vivo complementar (PubMed + Europe PMC) */}
        <div style={{ marginTop:12, paddingTop:10, borderTop:`1px solid ${C.borderLight}`, display:"flex", gap:8, flexWrap:"wrap", alignItems:"center" }}>
          <input
            type="text"
            value={liveQuery}
            onChange={(e) => setLiveQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") runLiveSearch(); }}
            placeholder={isEnglish ? "Live search PubMed + Europe PMC (e.g. patellar tendinopathy, COPD, stroke)..." : "Buscar ao vivo em PubMed + Europe PMC (ex.: tendinopatia patelar, DPOC, AVC)..."}
            style={{ flex:1, minWidth:220, background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"7px 10px", fontSize:12, color:C.text, fontFamily:F }}
          />
          <button
            type="button"
            onClick={runLiveSearch}
            disabled={liveLoading || !liveQuery.trim()}
            style={{ background:C.green, color:"#fff", border:"none", borderRadius:8, padding:"7px 14px", fontSize:11.5, fontWeight:700, cursor:"pointer", fontFamily:F, opacity: liveLoading || !liveQuery.trim() ? 0.6 : 1 }}
          >
            {liveLoading ? (isEnglish ? "Querying..." : "Consultando...") : (isEnglish ? "Search live" : "Consultar ao vivo")}
          </button>
        </div>

        {liveResult && (
          <div style={{ marginTop:10, background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 12px" }}>
            <div style={{ fontSize:11, fontWeight:700, color:C.text, marginBottom:6 }}>
              {isEnglish
                ? `Live results: ${liveResult.approvedRecords?.length || 0} approved · ${liveResult.excludedRecords?.length || 0} filtered out`
                : `Resultado ao vivo: ${liveResult.approvedRecords?.length || 0} aprovadas · ${liveResult.excludedRecords?.length || 0} filtradas fora`}
              {liveResult._cacheSaveInfo
                ? ` (+${liveResult._cacheSaveInfo.added} novas no cache · ${liveResult._cacheSaveInfo.skippedExistingInBase} já na curadoria · ${liveResult._cacheSaveInfo.skippedAlreadyInDynamicCache || 0} já no cache)`
                : ""}
              {liveResult.edgeCached ? " (cache de borda)" : ""}
            </div>
            {(liveResult.approvedRecords || []).map((st) => (
              <div key={st.id} style={{ padding:"6px 0", borderTop:`1px solid ${C.borderLight}`, fontSize:11.5 }}>
                <div style={{ fontWeight:700, color:C.text }}>{st.title}</div>
                <div style={{ fontSize:10.5, color:C.textMuted, display:"flex", gap:8, flexWrap:"wrap", marginTop:2, alignItems:"center" }}>
                  <Badge label={st.sourceChannel || st.base || "PubMed"} color={C.blue} />
                  <span>{st.studyType}</span>
                  <span>· {st.journal} ({st.year})</span>
                  {st.pmid && <ExtLink href={`https://pubmed.ncbi.nlm.nih.gov/${st.pmid}/`} label={`PMID ${st.pmid}`} />}
                  {st.doi && <ExtLink href={`https://doi.org/${st.doi}`} label={`DOI ${st.doi}`} />}
                </div>
              </div>
            ))}
            {Array.isArray(liveResult.excludedRecords) && liveResult.excludedRecords.length > 0 && (
              <div style={{ marginTop:8, paddingTop:6, borderTop:`1px dashed ${C.borderLight}`, fontSize:10.5, color:C.textMuted }}>
                <strong>{isEnglish ? "Filtered out:" : "Filtradas fora:"}</strong>{" "}
                {liveResult.excludedRecords.slice(0, 5).map((ex, idx) => `${ex.source || "Live"} (${ex.reason})`).join(" · ")}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Estudos Aprovados e Verificados (DOI/PMID) */}
      <div style={{ marginBottom:14, padding:"14px 16px", background:C.card, border:`1px solid ${C.border}`, borderRadius:12 }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:8, flexWrap:"wrap", marginBottom:10 }}>
          <div style={{ fontSize:11, fontWeight:800, color:C.text, textTransform:"uppercase", letterSpacing:"0.08em" }}>
            {isEnglish ? `Approved Evidence Library (${approvedStudies.length})` : `Estudos Aprovados na Biblioteca (${approvedStudies.length})`}
          </div>
          <div style={{ display:"flex", gap:4, flexWrap:"wrap" }}>
            {[
              { id: "all", label: isEnglish ? "All" : "Todos" },
              { id: "ortopedica", label: "Ortopedia" },
              { id: "neurologica", label: "Neurofuncional" },
              { id: "cardioRespiratoria", label: "Cardio" },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setModuleFilter(m.id)}
                style={{
                  background: moduleFilter === m.id ? `${C.green}18` : C.surface,
                  border: `1px solid ${moduleFilter === m.id ? C.green : C.border}`,
                  color: moduleFilter === m.id ? C.green : C.textMuted,
                  borderRadius: 99, padding: "4px 10px", fontSize: 10.5, fontWeight: 700, cursor: "pointer", fontFamily: F,
                }}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {approvedStudies.map((st) => (
          <div key={st.id} style={{ background:C.surface, border:`1px solid ${C.borderLight}`, borderRadius:8, padding:"10px 12px", marginBottom:8 }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:8, flexWrap:"wrap", marginBottom:4 }}>
              <div style={{ fontSize:12, fontWeight:700, color:C.text, flex:1 }}>{st.title}</div>
              <div style={{ display:"flex", gap:4, flexWrap:"wrap" }}>
                <Badge label={st.id} color={C.blue} />
                <Badge label={st.pedroScore != null ? `PEDro ${st.pedroScore}/10` : (st.grade || st.base)} color={C.green} />
              </div>
            </div>
            <div style={{ fontSize:11, color:C.textSub, lineHeight:1.5, marginBottom:5 }}>{st.summarySnippet}</div>
            <div style={{ display:"flex", gap:8, flexWrap:"wrap", alignItems:"center", fontSize:10, color:C.textMuted }}>
              <span>{st.journal} ({st.year})</span>
              <span>· {st.studyType}</span>
              {st.pmid && <ExtLink href={`https://pubmed.ncbi.nlm.nih.gov/${st.pmid}/`} label={`PMID ${st.pmid}`} />}
              {st.doi && <ExtLink href={`https://doi.org/${st.doi}`} label={`DOI ${st.doi}`} />}
            </div>
          </div>
        ))}
      </div>

      <div style={{ marginBottom:14, padding:"14px 16px", background:C.blueBg, border:`1px solid ${C.blue}40`, borderRadius:12, fontSize:12, color:C.textSub, lineHeight:1.65 }}>
        <div style={{ fontWeight:800, fontSize:11, color:C.blue, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:6 }}>
          {isEnglish
            ? "Curated High-Reliability Scientific Portals by Specialty"
            : "Curadoria Científica de Alta Confiabilidade por Especialidade"}
        </div>
        <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap:8, marginBottom:8 }}>
          <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px" }}>
            <div style={{ fontSize:10, fontWeight:700, color:C.green, textTransform:"uppercase", marginBottom:4 }}>
              {isEnglish ? "Orthopedics & General" : "Ortopedia & Geral"}
            </div>
            <div style={{ fontSize:11, color:C.textSub }}>{SCIENTIFIC_PORTALS.geralMusculoesqueletica.join(" · ")}</div>
          </div>
          <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px" }}>
            <div style={{ fontSize:10, fontWeight:700, color:C.purple, textTransform:"uppercase", marginBottom:4 }}>
              {isEnglish ? "Neurofunctional" : "Neurofuncional"}
            </div>
            <div style={{ fontSize:11, color:C.textSub }}>{SCIENTIFIC_PORTALS.neurofuncional.join(" · ")}</div>
          </div>
          <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px" }}>
            <div style={{ fontSize:10, fontWeight:700, color:C.amber, textTransform:"uppercase", marginBottom:4 }}>
              {isEnglish ? "Cardiorespiratory & Brazil" : "Cardiorrespiratória & Brasil"}
            </div>
            <div style={{ fontSize:11, color:C.textSub }}>{SCIENTIFIC_PORTALS.cardiorrespiratoriaBrasil.join(" · ")}</div>
          </div>
        </div>
        <div style={{ fontSize:11, color:C.textMuted }}>
          {isEnglish
            ? "Strict anti-hallucination policy: fabricated DOIs, authors or years are prohibited. Unindexed interventions are explicitly marked as clinical physical therapy consensus."
            : "Regra rígida anti-alucinação: proibida a invenção de DOIs, autores ou anos. Condutas sem citação indexada específica são declaradas como consenso clínico fisioterapêutico."}
        </div>
      </div> {Object.entries(kb).map(([key, entry]) => {
        const ev = evidence[key];
        if (!ev) return null;
        const meta = EVIDENCE_LABELS[key] || { icon:"", color:C.green };
        const isOpen = expanded === key;
        const tab = activeTab[key] || 0;
        const pedroCount = ev.pedro?.length || 0;
        const refCount = ev.referencias?.length || 0;

        return (
          <div key={key} style={{
            background:C.card, border:`1px solid ${isOpen ? meta.color+"50" : C.border}`,
            borderRadius:14, marginBottom:10, overflow:"hidden",
            transition:"border-color 0.15s",
          }}> {/* Header (clickable accordion) */}
            <div onClick={() => toggle(key)}
              style={{
                display:"flex", alignItems:"center", gap:10, padding:isMobile?"12px 14px":"14px 18px",
                cursor:"pointer", userSelect:"none",
                background: isOpen ? `${meta.color}08` : "transparent",
                transition:"background 0.12s",
              }}>
              <span style={{ fontSize:18 }}>{meta.icon}</span>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:isMobile?12:13, fontWeight:800, color:C.text, marginBottom:1 }}> {entry.label}
                </div> {ev.atualizacao && (
                  <div style={{ fontSize:9, color:C.textMuted, display:"flex", gap:6, flexWrap:"wrap" }}>
                    <span> {ev.atualizacao}</span>
                  </div>
                )}
              </div>
              <div style={{ display:"flex", gap:4, flexShrink:0 }}> {pedroCount > 0 && <Badge label={`${pedroCount} PEDro`} color={C.green} />}
                {refCount > 0 && <Badge label={`${refCount} refs`} color={C.blue} />}
              </div>
              <span style={{ fontSize:11, color:C.textMuted, transition:"transform 0.15s", transform:isOpen?"rotate(180deg)":"rotate(0deg)" }}>▼</span>
            </div> {/* Expanded body */}
            {isOpen && (
              <div style={{ padding:isMobile?"8px 12px 14px":"10px 18px 18px", borderTop:`1px solid ${C.borderLight}` }}> {/* Sub-tabs */}
                <div style={{ display:"flex", gap:2, marginBottom:14, flexWrap:"wrap" }}> {TABS.map((t, i) => (
                    <button key={t} onClick={() => setActiveTab(p => ({...p, [key]:i}))}
                      style={{
                        background: tab === i ? `${meta.color}18` : C.surface,
                        border: tab === i ? `1px solid ${meta.color}50` : `1px solid ${C.borderLight}`,
                        borderRadius:8, padding:"6px 14px", fontSize:isMobile?10:11, fontWeight: tab === i ? 800 : 600,
                        color: tab === i ? meta.color : C.textMuted, cursor:"pointer", fontFamily:F, transition:"all 0.1s",
                      }}> {t}
                    </button>
                  ))}
                </div> {/* Tab: Diretriz Clínica */}
                {tab === 0 && (
                  <div> {ev.diretrizes?.length > 0 ? (
                      ev.diretrizes.map((d, i) => (
                        <div key={i} style={{ background:C.surface, border:`1px solid ${C.borderLight}`, borderRadius:10, padding:"12px 14px", marginBottom:10 }}>
                          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:8, marginBottom:6 }}>
                            <div style={{ fontWeight:700, fontSize:12, color:C.text, flex:1 }}>{d.title}</div>
                            <Badge label={d.org} color={meta.color} />
                          </div>
                          <div style={{ fontSize:12, color:C.textSub, lineHeight:1.7, marginBottom:8 }}>{d.summary}</div>
                          <div style={{ display:"flex", gap:6, flexWrap:"wrap", alignItems:"center" }}> {d.grade && <Badge label={`Grau ${d.grade}`} color={C.green} bg={C.greenBg} />}
                            {d.year && <span style={{ fontSize:10, color:C.textMuted }}>{d.year}</span>}
                            {d.url && <ExtLink href={d.url} label="Diretriz completa" />}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div style={{ fontSize:12, color:C.textSub, lineHeight:1.7, marginBottom:10 }}> {entry.goldStandard}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab: Padrão-Ouro */}
                {tab === 1 && (
                  <div> {/* Conduta padrão-ouro */}
                    <div style={{ background:`${C.greenBg}80`, border:`1px solid ${C.green}40`, borderRadius:10, padding:"12px 14px", marginBottom:12 }}>
                      <div style={{ fontSize:10, fontWeight:800, color:C.green, letterSpacing:"0.08em", textTransform:"uppercase", marginBottom:6 }}> Conduta Padrão-Ouro
                      </div>
                      <div style={{ fontSize:12, color:C.text, lineHeight:1.7 }}> {entry.goldStandard}
                      </div>
                    </div> {/* Estudos PEDro */}
                    {pedroCount > 0 && (
                      <>
                        <div style={{ fontSize:10, fontWeight:800, color:C.textMuted, letterSpacing:"0.08em", textTransform:"uppercase", marginBottom:8, marginTop:4 }}> Ensaios Clínicos (PEDro ≥ 7)
                        </div> {ev.pedro.map(study => (
                          <StudyCard key={study.id} study={study} />
                        ))}
                      </>
                    )}
                  </div>
                )}

                {/* Tab: Referências */}
                {tab === 2 && (
                  <div> {ev.referencias?.length > 0 ? (
                      <>
                        <div style={{ fontSize:10, fontWeight:800, color:C.textMuted, letterSpacing:"0.08em", textTransform:"uppercase", marginBottom:8 }}> Referências Bibliográficas
                        </div> {ev.referencias.map((r, i) => (
                          <RefLink key={i} ref={r} />
                        ))}
                      </>
                    ) : (
                      <div style={{ fontSize:12, color:C.textMuted, fontStyle:"italic" }}> Nenhuma referência adicional cadastrada para esta condição.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Diretrizes Complementares dos Módulos Ativos: Neurofuncional & Cardiorrespiratória */}
      <div style={{ marginTop: 18, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: "16px 18px" }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: C.text, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>
          {isEnglish
            ? "Active Specialty Guidelines — Neurofunctional & Cardiorespiratory"
            : "Diretrizes Complementares — Neurofuncional & Cardiorrespiratória"}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10 }}>
          <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 6 }}>
              <strong style={{ fontSize: 12, color: C.text }}>
                {isEnglish ? "Stroke / Hemiparesis & Neurorehabilitation" : "AVE / Hemiparesia & Reabilitação Neurofuncional"}
              </strong>
              <Badge label="Neurofuncional" color={C.purple} />
            </div>
            <div style={{ fontSize: 11.5, color: C.textSub, lineHeight: 1.6, marginBottom: 6 }}>
              {isEnglish
                ? "Task-oriented repetitive training, gait/balance training (BBS, TUG), upper-limb CIMT, FES for foot drop, and spasticity management (MAS) aligned with AHA/ASA Stroke, Archives of PM&R, and Neurorehabilitation & Neural Repair."
                : "Treino orientado à tarefa repetitiva, equilíbrio e marcha (BBS, TUG), CIMT para membro superior, FES e manejo de espasticidade (MAS) alinhados às diretrizes Stroke (AHA/ASA), Archives of PM&R e Neurorehabilitation and Neural Repair."}
            </div>
            <div style={{ fontSize: 10, color: C.textMuted }}>CIF: b7300, b7350, b755, b770, s110, d450, d540, e120, e355</div>
          </div>

          <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 6 }}>
              <strong style={{ fontSize: 12, color: C.text }}>
                {isEnglish ? "COPD, Pulmonary & Cardiac Rehabilitation" : "DPOC, Reabilitação Pulmonar & Cardíaca"}
              </strong>
              <Badge label="Cardiorrespiratória" color={C.red} />
            </div>
            <div style={{ fontSize: 11.5, color: C.textSub, lineHeight: 1.6, marginBottom: 6 }}>
              {isEnglish
                ? "Supervised aerobic/resistance conditioning guided by 6MWT (Enright & Sherrill), Borg CR10, mMRC, NYHA, spirometry (FEV1/FVC), and inspiratory muscle training (IMT) aligned with ERJ, ATS/ERS, ASSOBRAFIR, SBC, and SciELO."
                : "Recondicionamento aeróbico e resistido guiado por TC6M (Enright & Sherrill), Borg CR10, mMRC, NYHA, espirometria (VEF1/CVF) e TMI alinhados às diretrizes ERJ, ATS/ERS, ASSOBRAFIR, SBC e SciELO."}
            </div>
            <div style={{ fontSize: 10, color: C.textMuted }}>CIF: b410, b440, b445, b450, b455, b460, s410, s430, d450, e1101, e355</div>
          </div>
        </div>
      </div>
    </div>
  );
}
