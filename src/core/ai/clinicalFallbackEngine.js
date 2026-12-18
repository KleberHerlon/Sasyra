import { extractClinicalEntities, detectKB, detectMultipleKB, detectLocalDor, resolveKBWithTests } from "../../utils/clinicalDetection.js";
import { KB, EVIDENCE } from "../../data/orthoKnowledgeBase.js";
import { generateOrthoCIF, generateNeuroCIF, generateCardioCIF, groupCifByDomain } from "../../data/cifEngine.js";
import { evaluateRedFlags } from "../clinical/flagsEngine.js";
import { SCIENTIFIC_PORTALS } from "./promptRegistry.js";

function extractField(summaryText, labelRegex) {
  if (!summaryText) return "";
  const m = summaryText.match(labelRegex);
  return m ? m[1].trim() : "";
}

function parseEvaFromText(text = "") {
  const m = text.match(/EVA\s*(?:mov(?:imento)?|dor)?\s*[:=]?\s*(\d{1,2})/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 0 && n <= 10 ? n : null;
}

function parseNumberMetric(text = "", regex) {
  const m = text.match(regex);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

const CLINICAL_AI_UNAVAILABLE_PT =
  "Instabilidade temporária no servidor de análise clínica. Tente novamente em alguns segundos — nenhum crédito foi descontado.";
const CLINICAL_AI_UNAVAILABLE_EN =
  "Temporary clinical analysis server instability. Please try again in a few seconds — no credits were deducted.";

function sanitizeFallbackReason(reason = "", isEnglish = false) {
  const clean = String(reason || "").trim();
  if (!clean) return "";
  if (/\/api\/anthropic|servidor proxy|chave de api|api key|wrangler|proxy erro|gemini erro|deepseek erro|unreachable/i.test(clean)) {
    return isEnglish ? CLINICAL_AI_UNAVAILABLE_EN : CLINICAL_AI_UNAVAILABLE_PT;
  }
  return clean;
}

/**
 * Gera análise clínica determinística baseada em conhecimento validado (PBE + CIF 4 domínios)
 * quando o provedor externo de IA oscila ou encontra indisponibilidade de saldo/rede.
 * Nunca inventa DOIs, autores ou estudos; cita exclusivamente os portais permitidos e regras clínicas reais.
 */
function isScaleAlreadyApplied(candidateName = "", appliedScales = []) {
  const cLower = String(candidateName || "").toLowerCase();
  const tokens = ["berg", "bbs", "fugl", "ashworth", "mas", "mif", "barthel", "tug", "timed up", "oswestry", "odi", "spadi", "eva", "vas", "tc6m", "mmrc", "borg", "nyha", "mlhfq", "glasgow", "tis"];
  return (appliedScales || []).some((s) => {
    const sText = `${s?.name || ""} ${s?.scaleName || ""} ${s?.shortName || ""} ${s?.scale || ""}`.toLowerCase();
    if (!sText.trim()) return false;
    if (sText.includes(cLower) || cLower.includes(sText.trim())) return true;
    return tokens.some((tok) => cLower.includes(tok) && sText.includes(tok));
  });
}

export function buildClinicalFallbackAnalysis({
  moduleId = "ortopedica",
  specialty = "fisioterapia",
  language = "pt-BR",
  patientName = "Paciente",
  queixa = "",
  summaryText = "",
  snapshot = null,
  appliedScales = [],
  reason = "",
} = {}) {
  void specialty;
  const isEnglish = String(language).toLowerCase().startsWith("en");
  const safeAppliedScales = Array.isArray(appliedScales) ? appliedScales.filter(Boolean) : [];
  const normalizedComplaint =
    queixa ||
    extractField(summaryText, /Queixa(?:\s+principal)?\s*:\s*([^\n]+)/i) ||
    snapshot?.conditions?.[0]?.label ||
    summaryText.slice(0, 180);

  const entities = extractClinicalEntities(normalizedComplaint + "\n" + summaryText);
  const detectedRegions = detectLocalDor(normalizedComplaint + " " + summaryText);
  const primaryKey = detectKB(normalizedComplaint + " " + summaryText);
  const allKeys = detectMultipleKB(normalizedComplaint + " " + summaryText);
  const kbResolved = primaryKey ? resolveKBWithTests(primaryKey, KB) : null;
  const evidenceEntry = primaryKey ? EVIDENCE[primaryKey] : null;

  const evaMov = parseEvaFromText(summaryText) ?? parseEvaFromText(normalizedComplaint) ?? 5;
  const combinedText = `${normalizedComplaint}\n${summaryText}`;

  let cifList = [];
  let specialtyLabel = "Fisioterapia Ortopédica";
  let specialtyKind = "ortopedica";
  let portals = SCIENTIFIC_PORTALS.geralMusculoesqueletica;
  let recommendedScales = evidenceEntry?.escalas || ["EVA / NPRS", "Escala Funcional Específica do Paciente (PSFS)"];
  let suggestedTests = kbResolved?.tests || [];

  const bergFromApplied = safeAppliedScales.find(s => /berg|bbs/i.test(`${s.name || ""} ${s.shortName || ""}`));
  const bbsNumFromApplied = bergFromApplied && Number.isFinite(Number(bergFromApplied.score)) ? Number(bergFromApplied.score) : null;

  if (moduleId === "neurologica" || moduleId === "neurofuncional" || /\b(ave|avc|hemipares|parkinson|ashworth|bbs|mif)\b/i.test(combinedText)) {
    specialtyKind = "neurologica";
    specialtyLabel = isEnglish ? "Neurofunctional Physical Therapy" : "Fisioterapia Neurofuncional";
    portals = SCIENTIFIC_PORTALS.neurofuncional;
    const masVal = parseNumberMetric(combinedText, /MAS\s*[:=]?\s*(\d)/i);
    const bbsVal = bbsNumFromApplied ?? parseNumberMetric(combinedText, /BBS\s*[:=]?\s*(\d{1,2})/i);
    const mifVal = parseNumberMetric(combinedText, /MIF\s*[:=]?\s*(\d{1,3})/i);
    const ortesesMatch = [];
    if (/bengala/i.test(combinedText)) ortesesMatch.push("Bengala");
    if (/andador/i.test(combinedText)) ortesesMatch.push("Andador");
    if (/\bafo\b|[óo]rtese/i.test(combinedText)) ortesesMatch.push("AFO");

    cifList = generateNeuroCIF({
      evaMov: parseEvaFromText(combinedText) ?? 0,
      tono: masVal !== null ? `MAS ${masVal}` : (/esp[aá]stic|hiperton/i.test(combinedText) ? "Hipertonia espástica" : "Normal"),
      tipoMarcha: /marcha|ceifante|hemipl/i.test(combinedText) ? ["Hemiparética"] : [],
      forcaNeuro: /hemipares|paresia|fraqueza/i.test(combinedText) ? { hemicorpo: 3 } : {},
      masResult: masVal !== null ? { maxScore: masVal } : null,
      bbsResult: bbsVal !== null ? { total: bbsVal } : null,
      mifResult: mifVal !== null ? { total: mifVal } : null,
      savedScales: safeAppliedScales,
      orteses: ortesesMatch,
      ladoAfetado: entities.laterality || (/direit/i.test(combinedText) ? "Direito" : (/esquerd/i.test(combinedText) ? "Esquerdo" : "")),
      queixa: normalizedComplaint,
      avdsNeuro: /avd|vestir|banho|transfer/i.test(combinedText) ? ["Transferências", "Vestuário", "Deambulação"] : ["Deambulação"],
      conditionKey: /avc|ave|hemipares/i.test(combinedText) ? "avc" : "neuro",
    });
    recommendedScales = ["Escala Modificada de Ashworth (MAS)", "Berg Balance Scale (BBS)", "MIF / Índice de Barthel", "Fugl-Meyer", "Timed Up and Go (TUG)"];
    suggestedTests = [
      { name: "Teste de Equilíbrio de Berg (BBS)", video: "https://www.youtube.com/watch?v=RxGxE7cWctc" },
      { name: "Timed Up and Go (TUG)", video: "https://www.youtube.com/watch?v=grrYoBucNPE" },
      { name: "Teste de Barré / Pronator Drift (MMSS)", video: "https://www.youtube.com/watch?v=2MkNKTXp7L8" },
    ];
  } else if (moduleId === "cardioRespiratoria" || moduleId === "cardiorespiratorio" || /\b(dpoc|tc6m|nyha|borg|vef1|espirometr|dispneia|spo2)\b/i.test(combinedText)) {
    specialtyKind = "cardiorespiratoria";
    specialtyLabel = isEnglish ? "Cardiorespiratory Physical Therapy" : "Fisioterapia Cardiorrespiratória";
    portals = SCIENTIFIC_PORTALS.cardiorrespiratoriaBrasil;
    const tc6mPct = parseNumberMetric(combinedText, /TC6M[^\n]*?(\d{2,3})\s*%/i);
    const vef1Pct = parseNumberMetric(combinedText, /VEF1[^\n]*?(\d{2,3})\s*%/i);
    const borgVal = parseNumberMetric(combinedText, /Borg\s*[:=]?\s*(\d{1,2})/i);
    const spo2Val = parseNumberMetric(combinedText, /SpO2\s*[:=]?\s*(\d{2,3})/i);
    const nyhaMatch = combinedText.match(/NYHA\s*(?:Classe\s*)?(IV|III|II|I)/i);
    cifList = generateCardioCIF({
      evaMov: parseEvaFromText(combinedText) ?? 0,
      sintomas: [
        /dispneia|falta de ar/i.test(combinedText) ? "Dispneia" : null,
        /tosse|secre[çc][ãa]o/i.test(combinedText) ? "Tosse" : null,
        /fadiga|cansa[çc]o/i.test(combinedText) ? "Fadiga" : null,
      ].filter(Boolean),
      limitacoes: ["Deambular", "Subir escadas", "Exercício físico"],
      tc6mPct,
      vef1Pct,
      borg: borgVal,
      spo2: spo2Val,
      nyha: nyhaMatch ? nyhaMatch[1] : "",
      conditionKey: /dpoc/i.test(combinedText) ? "dpoc" : "cardio",
    });
    recommendedScales = ["TC6M (Enright & Sherrill)", "Escala de Dispneia mMRC", "Borg CR10", "Classificação Funcional NYHA", "MLHFQ"];
    suggestedTests = [
      { name: "Teste de Caminhada de 6 Minutos (TC6M)", video: null },
      { name: "Avaliação de PImáx / PEmáx (Manovacuometria)", video: null },
      { name: "Espirometria e Pico de Fluxo Expiratório", video: null },
    ];
  } else {
    specialtyKind = "ortopedica";
    specialtyLabel = isEnglish ? "Orthopedic Physical Therapy" : "Fisioterapia Ortopédica";
    portals = SCIENTIFIC_PORTALS.geralMusculoesqueletica;
    const avdsDetected = [];
    if (/escada/i.test(combinedText)) avdsDetected.push("Subir escadas");
    if (/andar|marcha|deambul/i.test(combinedText)) avdsDetected.push("Andar");
    if (/esporte|corrida|futebol|treino/i.test(combinedText)) avdsDetected.push("Esporte");
    if (avdsDetected.length === 0) avdsDetected.push("Andar", "Subir escadas");

    const gonioMock = [];
    const romMatch = combinedText.match(/(\d{2,3})\s*°\s*\/\s*(\d{2,3})\s*°/);
    if (romMatch) {
      gonioMock.push({ joint: detectedRegions[0] || "Joelho", movement: "Flexão", value: Number(romMatch[1]), ref: Number(romMatch[2]) });
    }
    const mrcMatch = combinedText.match(/MRC\s*[:=]?\s*(\d)/i);
    const forcaMock = mrcMatch ? [{ muscle: "segmento", value: mrcMatch[1] }] : [];

    cifList = generateOrthoCIF({
      evaMov,
      avds: avdsDetected,
      localDor: detectedRegions.length > 0 ? detectedRegions : ["Joelho D"],
      gonio: gonioMock,
      forca: forcaMock,
      queixaKeys: allKeys.length > 0 ? allKeys : (primaryKey ? [primaryKey] : []),
    });
  }

  // Filtrar escalas e testes já aplicados para nunca sugerir re-aplicação
  const pendingScales = recommendedScales.filter((s) => !isScaleAlreadyApplied(s, safeAppliedScales));
  const pendingTests = suggestedTests.filter((t) => !isScaleAlreadyApplied(t.name, safeAppliedScales));

  const redFlagEval = evaluateRedFlags(
    /cauda equina|spo2\s*<\s*88|angina em repouso|glasgow\s*<\s*13|fratura/i.test(combinedText)
      ? ["Sinal clínico de alerta detectado no resumo"]
      : [],
    moduleId
  );

  const bbsAppliedVal = bbsNumFromApplied ?? parseNumberMetric(combinedText, /BBS\s*[:=]?\s*(\d{1,2})/i);
  const fallRiskAlertPt = (bbsAppliedVal !== null && bbsAppliedVal < 45)
    ? `Alerta de Risco de Queda (Berg ${bbsAppliedVal}/56 < 45): exigir supervisão próxima, cinto de transferência/apoio lateral em treino de pé e remoção de obstáculos ambientais.`
    : null;
  const fallRiskAlertEn = (bbsAppliedVal !== null && bbsAppliedVal < 45)
    ? `Fall Risk Alert (Berg ${bbsAppliedVal}/56 < 45): require close supervision, gait belt/lateral support during standing balance tasks, and environmental hazard removal.`
    : null;

  const cifGroups = groupCifByDomain(cifList, { maxTotal: 10 });
  const domainTitlesEn = {
    b: "Body Functions (b)",
    s: "Body Structures (s)",
    d: "Activities & Participation (d)",
    e: "Environmental Factors (e)",
  };
  const cifFormatted = cifGroups.length > 0
    ? cifGroups.map((g) => {
        const heading = isEnglish ? (domainTitlesEn[g.domain] || g.heading) : g.heading;
        return `${heading}: ${g.items.map(c => `${c.formatted} (${c.desc})`).join("; ")}`;
      }).join(" | ")
    : "b280.2 (Sensação de dor); s770.2 (Estruturas musculoesqueléticas); d450.2 (Andar); e355+3 (Profissionais da saúde)";

  const acronymsText = entities.acronyms?.length > 0
    ? entities.acronyms.map(a => `${a.acronym} = ${a.meaning}`).join(" | ")
    : "Nenhuma sigla adicional destacada";

  const testsBlock = pendingTests.length > 0
    ? pendingTests.slice(0, 5).map(t => `  - ${t.name}${t.video ? ` (Vídeo demonstrativo: ${t.video})` : ""}`).join("\n")
    : "  - Testes funcionais complementares conforme evolução clínica (escalas principais já registradas no prontuário)";

  const appliedScalesLinePt = safeAppliedScales.length > 0
    ? `- Escalas já aplicadas no prontuário: ${safeAppliedScales.map(s => `${s.name}${s.score !== null && s.score !== undefined ? ` (${s.score}${s.max ? `/${s.max}` : ""}${s.pct !== null && s.pct !== undefined ? ` — ${s.pct}%` : ""})` : (s.pct !== null && s.pct !== undefined ? ` (${s.pct}%)` : "")}${s.classification ? `: ${s.classification}` : ""}`).join("; ")}`
    : null;

  const goldConduct = kbResolved?.goldStandard
    || (specialtyKind === "neurologica"
        ? "Conduta baseada em consenso clínico fisioterapêutico neurofuncional: treino de equilíbrio estático e dinâmico, transferências, treino de marcha orientado à tarefa, manejo de espasticidade e autonomia segura em AVDs."
        : "Conduta baseada em consenso clínico fisioterapêutico: controle álgico e edematoso inicial, restauração progressiva de ADM e controle motor, fortalecimento resistido graduado, treino funcional específico da tarefa e educação do paciente.");

  const safeReason = sanitizeFallbackReason(reason, isEnglish);

  const phasesPt = specialtyKind === "neurologica"
    ? [
        "- Meta Curto Prazo (SMART, 2–4 sem): Reduzir risco de queda elevando controle postural sentado/em pé e segurança em transferências com supervisão mínima.",
        "- Meta Médio Prazo (SMART, 4–8 sem): Aumentar escore na Berg (BBS ≥ +4 a +6 pts / MDC) e melhorar velocidade/simetria de marcha assistida.",
        "- Meta Longo Prazo (SMART, 8–12+ sem): Maximizar independência funcional em AVDs e deambulação domiciliar/comunitária segura.",
        "- Fase 1 (Semanas 1–3 — Segurança Postural, Controle de Tônus e Ativação): Educação ao paciente/cuidador sobre prevenção de quedas, alongamento/posicionamento para controle de espasticidade, descarga de peso em membro parético e estabilização de tronco.",
        "- Fase 2 (Semanas 4–8 — Equilíbrio Dinâmico e Treino Orientado à Tarefa): Treino de transferências, equilíbrio em base reduzida sob supervisão, alcance funcional e treino de marcha repetitivo com pistas visuais/auditivas (e FES se indicado).",
        "- Fase 3 (Semanas 9+ — Autonomia Funcional e Prevenção de Quedas): Deambulação em diferentes superfícies/obstáculos, dupla tarefa funcional, orientações domiciliares e reavaliação objetiva por escalas.",
      ]
    : specialtyKind === "cardiorespiratoria"
      ? [
          "- Fase 1 (Semanas 1–2 — Estabilização e Higiene Brônquica / Reexpansão): Educação respiratória, higiene brônquica quando indicada, controle de dispneia e mobilização precoce monitorada por Borg e SpO2.",
          "- Fase 2 (Semanas 3–6 — Recondicionamento Cardiorrespiratório): Treinamento aeróbico intervalado/contínuo e TMI em zonas seguras monitoradas por FC, SpO2 e Borg.",
          "- Fase 3 (Semanas 7+ — Autonomia e Manutenção): Progressão de tolerância ao esforço (TC6M) e plano domiciliar de condicionamento.",
        ]
      : [
          "- Fase 1 (Semanas 1–2 — Proteção, Modulação Álgica e Controle Inicial): Educação em dor, modulação de carga, ganho progressivo de ADM sem dor provocativa e ativação neuromuscular segura.",
          "- Fase 2 (Semanas 3–6 — Ganho de Força e Capacidade Funcional): Progressão de carga resistida, controle escapular/lombopélvico ou estabilização articular conforme tolerância.",
          "- Fase 3 (Semanas 7+ — Retorno Funcional e Prevenção de Recidivas): Treino de tarefas específicas da rotina/trabalho/esporte conforme critérios objetivos de alta.",
        ];

  const text = isEnglish
    ? [
        `[LOCAL CLINICAL CONTINGENCY MODE — ${safeReason || CLINICAL_AI_UNAVAILABLE_EN}]`,
        `Patient: ${patientName} | Specialty: ${specialtyLabel}`,
        "",
        "1. FUNCTIONAL PHYSICAL THERAPY DIAGNOSIS & 4-DOMAIN WHO ICF",
        `- Primary Presentation: ${normalizedComplaint || "Clinical condition under evaluation"}`,
        `- Detected Entities & Laterality: ${entities.laterality || "As recorded"} | Segments: ${detectedRegions.join(", ") || "Per clinical record"} | Acronyms: ${acronymsText}`,
        `- Official 4-Domain ICF (b, s, d, e): ${cifFormatted}`,
        "",
        "2. SAFETY ALERTS (RED FLAGS / YELLOW FLAGS)",
        `- ${redFlagEval.urgentReferral ? redFlagEval.bannerMessage : "No immediate acute Red Flags detected in structured text; maintain continuous monitoring of vital signs, neurological status, and load response."}`,
        ...(fallRiskAlertEn ? [`- ${fallRiskAlertEn}`] : []),
        "",
        "3. RECOMMENDED CLINICAL TESTS & VALIDATED SCALES",
        `- Complementary Scales (not yet applied): ${pendingScales.length > 0 ? pendingScales.join(", ") : "Core scales already recorded in chart."}`,
        "- Specific Tests & Demonstration Videos:",
        testsBlock,
        "",
        "4. STRUCTURED EVIDENCE-BASED CARE PLAN",
        `- Phase 1 (Weeks 1–2): Symptom modulation, patient education, safe ROM, and low-load motor control activation.`,
        `- Phase 2 (Weeks 3–6): Progressive task-oriented or resistance training guided by functional milestones.`,
        `- Phase 3 (Weeks 7+): Return-to-function / ADLs criteria verification and secondary prevention.`,
        `- Clinical Reference Summary: ${goldConduct}`,
        "",
        "5. AUTHORIZED SCIENTIFIC PORTALS & ANTI-HALLUCINATION NOTICE",
        `- Portals applicable to this specialty: ${portals.join(", ")}.`,
        "- Note: Generated by SASYRA's deterministic clinical engine (Intervention based on clinical physical therapy consensus; no fabricated DOIs or citations).",
      ].join("\n")
    : [
        `[MODO DE CONTINGÊNCIA CLÍNICA LOCAL — ${safeReason || CLINICAL_AI_UNAVAILABLE_PT}]`,
        `Paciente: ${patientName} | Especialidade: ${specialtyLabel}`,
        "",
        "1. HIPÓTESE DIAGNÓSTICA FUNCIONAL & CIF (OMS / COFFITO — 4 DOMÍNIOS)",
        `- Quadro clínico analisado: ${normalizedComplaint || "Condição funcional em avaliação"}`,
        ...(appliedScalesLinePt ? [appliedScalesLinePt] : []),
        `- Varredura Semântica: Lateralidade = ${entities.laterality || "Conforme prontuário"} | Segmentos = ${detectedRegions.join(", ") || "Conforme exame"} | Siglas = ${acronymsText}`,
        `- Classificação CIF (b, s, d, e): ${cifFormatted}`,
        "",
        "2. ALERTAS DE SEGURANÇA (RED FLAGS / YELLOW FLAGS)",
        `- ${redFlagEval.urgentReferral ? redFlagEval.bannerMessage : "Sem Red Flags agudas explícitas no resumo textual; monitorar resposta sintomática, sinais vitais e sinais neurológicos durante toda a evolução."}`,
        ...(fallRiskAlertPt ? [`- ${fallRiskAlertPt}`] : []),
        "",
        "3. ESCALAS COMPLEMENTARES & TESTES CLÍNICOS",
        `- Escalas complementares sugeridas: ${pendingScales.length > 0 ? pendingScales.join(", ") : "Escalas principais já aplicadas neste atendimento."}`,
        "- Testes específicos alinhados à queixa/lateralidade:",
        testsBlock,
        "",
        "4. METAS SMART & PLANO DE TRATAMENTO BASEADO EM EVIDÊNCIAS (EM FASES)",
        ...phasesPt,
        `- Síntese Padrão-Ouro Local: ${goldConduct}`,
        "",
        "5. PORTAIS CIENTÍFICOS DE REFERÊNCIA & TRANSPARÊNCIA",
        `- Portais permitidos para esta especialidade: ${portals.join(", ")}.`,
        "- Nota: Síntese gerada em contingência determinística pelo motor PBE do SASYRA (Conduta baseada em consenso clínico fisioterapêutico; zero citações ou DOIs inventados).",
      ].join("\n");

  return {
    text,
    inputTokens: 0,
    outputTokens: 0,
    model: "sasyra-clinical-contingency-v1",
    fallback: true,
    providerError: safeReason || undefined,
    cif: cifList,
    portals,
  };
}
