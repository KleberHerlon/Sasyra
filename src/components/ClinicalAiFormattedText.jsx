import { useMemo } from "react";
import { parseClinicalAiBlocks } from "../core/reports/reportSanitizer";
import { resolveEvidenceById } from "../core/evidence/evidenceLibrary";
import { AI_CLINICAL_DISCLAIMER_EN, AI_CLINICAL_DISCLAIMER_PT } from "../config/site";

function renderTextWithEvidenceLinks(text, forFinalDocument, baseKey) {
  const raw = String(text ?? "");
  if (forFinalDocument) {
    return raw.replace(/\s*\[(EV-[A-Z0-9-]+)\]/gi, "");
  }
  const parts = raw.split(/(\[EV-[A-Z0-9-]+\])/gi);
  if (parts.length === 1) return raw;
  return parts.map((part, pIdx) => {
    const m = part.match(/^\[(EV-[A-Z0-9-]+)\]$/i);
    if (!m) return <span key={`${baseKey}-${pIdx}`}>{part}</span>;
    const ref = resolveEvidenceById(m[1]);
    if (!ref) return <span key={`${baseKey}-${pIdx}`}>{part}</span>;
    const label = `${ref.shortTitle} (${ref.year || "s.d."} · ${ref.studyType || ref.base} · ${ref.base}${ref.pmid ? ` · PMID ${ref.pmid}` : ref.doi ? ` · DOI ${ref.doi}` : ""})`;
    return ref.url ? (
      <a
        key={`${baseKey}-${pIdx}`}
        href={ref.url}
        target="_blank"
        rel="noopener noreferrer"
        title={label}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          margin: "0 3px",
          padding: "1px 6px",
          borderRadius: 6,
          background: "var(--blueBg, #eff6ff)",
          border: "1px solid rgba(59, 130, 246, 0.35)",
          color: "var(--blue, #1d4ed8)",
          fontSize: "0.86em",
          fontWeight: 600,
          textDecoration: "none",
        }}
      >
        [{ref.id}] {ref.shortTitle} ({ref.year} · {ref.studyType} · {ref.base}{ref.pmid ? ` · PMID ${ref.pmid}` : ref.doi ? ` · DOI ${ref.doi}` : ""}) ↗
      </a>
    ) : (
      <span key={`${baseKey}-${pIdx}`} title={label} style={{ fontWeight: 600 }}>
        [{ref.id}] {ref.shortTitle}
      </span>
    );
  });
}

function renderRuns(runs, forFinalDocument = false) {
  return runs.map((run, idx) =>
    run.bold
      ? <strong key={idx}>{renderTextWithEvidenceLinks(run.text, forFinalDocument, `b-${idx}`)}</strong>
      : <span key={idx}>{renderTextWithEvidenceLinks(run.text, forFinalDocument, `s-${idx}`)}</span>
  );
}

export default function ClinicalAiFormattedText({
  text = "",
  fontSize = 13,
  lineHeight = 1.7,
  textColor = "var(--text)",
  headingColor = "var(--green)",
  showDisclaimer = true,
  forFinalDocument = false,
  language = "pt-BR",
}) {
  const blocks = useMemo(() => {
    try {
      return parseClinicalAiBlocks(text, { forFinalDocument });
    } catch {
      // Contingência de renderização: nunca derrubar a tela com erro de parsing.
      const safe = String(text ?? "").trim();
      return safe ? [{ type: "p", runs: [{ text: safe, bold: false }] }] : [];
    }
  }, [text, forFinalDocument]);
  if (blocks.length === 0) return null;

  const grouped = [];
  let listBuffer = [];
  const flushList = () => {
    if (listBuffer.length > 0) {
      grouped.push({ type: "ul", items: listBuffer });
      listBuffer = [];
    }
  };

  for (const block of blocks) {
    if (block.type === "li") {
      listBuffer.push(block.runs);
    } else {
      flushList();
      grouped.push(block);
    }
  }
  flushList();

  const MAIN_TOPIC = /(?:sugest[aã]o\s+de\s+)?conduta\s+e\s+plano\s+de\s+tratamento|(?:suggested\s+)?conduct\s+and\s+treatment\s+plan/i;

  return (
    <div style={{ fontSize, lineHeight, color: textColor }}>
      {grouped.map((node, idx) => {
        if (node.type === "h3") {
          const headingText = (node.runs || []).map((r) => r.text).join("");
          const isMainTopic = MAIN_TOPIC.test(headingText);
          return (
            <h4
              key={idx}
              style={{
                margin: idx === 0 ? "0 0 8px" : "18px 0 8px",
                padding: isMainTopic ? "8px 12px" : "0 0 6px",
                fontSize: isMainTopic ? Math.max(fontSize + 3, 16) : Math.max(fontSize + 1, 14),
                fontWeight: 800,
                color: isMainTopic ? "#ffffff" : headingColor,
                background: isMainTopic ? headingColor : "transparent",
                borderRadius: isMainTopic ? 8 : 0,
                borderBottom: isMainTopic ? "none" : `2px solid ${headingColor}`,
                display: isMainTopic ? "inline-block" : "block",
                width: isMainTopic ? "auto" : "100%",
                letterSpacing: "0.02em",
                textTransform: "uppercase",
              }}
            >
              {renderRuns(node.runs, forFinalDocument)}
            </h4>
          );
        }
        if (node.type === "h4") {
          return (
            <h5
              key={idx}
              style={{
                margin: idx === 0 ? "0 0 4px" : "10px 0 4px",
                fontSize: fontSize,
                fontWeight: 700,
                color: textColor,
              }}
            >
              {renderRuns(node.runs, forFinalDocument)}
            </h5>
          );
        }
        if (node.type === "ul") {
          return (
            <ul key={idx} style={{ margin: "4px 0 8px", paddingLeft: 18 }}>
              {node.items.map((itemRuns, liIdx) => (
                <li key={liIdx} style={{ marginBottom: 3 }}>
                  {renderRuns(itemRuns, forFinalDocument)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} style={{ margin: "6px 0", textAlign: "justify" }}>
            {renderRuns(node.runs, forFinalDocument)}
          </p>
        );
      })}
      {showDisclaimer && text !== "Carregando..." && (
        <div
          role="note"
          style={{
            marginTop: 12,
            padding: "8px 11px",
            borderRadius: 8,
            background: "var(--amberBg, #fffbeb)",
            border: "1px solid rgba(217, 119, 6, 0.35)",
            color: "var(--amber, #92400e)",
            fontSize: 11,
            lineHeight: 1.5,
          }}
        >
          {String(language).toLowerCase().startsWith("en") ? AI_CLINICAL_DISCLAIMER_EN : AI_CLINICAL_DISCLAIMER_PT}
        </div>
      )}
    </div>
  );
}
