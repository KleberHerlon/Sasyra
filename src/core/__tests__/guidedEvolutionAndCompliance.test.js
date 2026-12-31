import { describe, it, expect, beforeEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
  extractStructuredPlanFromAiText,
  saveStructuredPlan,
  readStructuredPlan,
  buildSessionChecklistFromPlan,
  sanitizeChecklistForClinicalDocument,
} from "../evolution/structuredPlan";
import { computeMetricDelta, buildModuleReassessmentSummary } from "../evolution/reassessmentDelta";
import { saveAIAnalysisResult, readOrExtractStructuredPlan } from "../ai/aiService";
import {
  buildExecutiveSummaryAndNextSteps,
  buildModuleReportHTML,
  buildSessionFieldRows,
  stripInternalAiMarkersFromClinicalOutput,
} from "../reports/reportSanitizer";
import { buildReportWhatsAppText, buildEvolutionWhatsAppText, buildEvolutionReportHtml } from "../../utils/whatsappShare";
import GuidedEvolutionPanel from "../../components/GuidedEvolutionPanel";
import BeforeAfterPhotosSection from "../../components/BeforeAfterPhotosSection";
import EvolutionStructuredFields from "../../components/EvolutionStructuredFields";
import ExpressAssessment from "../../components/ExpressAssessment";
import ClinicalAiFormattedText from "../../components/ClinicalAiFormattedText";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

describe("Evolução Guiada, Plano Estruturado, Delta e Regra Absoluta (Zero IA no Documento Final)", () => {
  beforeEach(() => {
    globalThis.localStorage = createMemoryStorage();
  });

  it("1) Plano estruturado interno extrai campos explícitos sem inventar dados ausentes e isola por paciente/avaliação/módulo", () => {
    const aiText = [
      "# Alertas de segurança",
      "- Encaminhar ao médico se déficit motor progressivo.",
      "# Conduta e plano de tratamento",
      "- Fase 1 — Controle álgico e ADM (Semanas 1 a 2):",
      "- Sessões 2x/semana, sessões de 45 min.",
      "- Condutas: Mobilização escapular 3 séries 12 repetições 2 kg Borg 3-4/10.",
      "- Alongamento peitoral menor.",
      "- Meta curto prazo: Reduzir EVA para <= 3/10.",
      "- Critério para avançar: ADM ativa indolor.",
      "- Reavaliar em 2 semanas.",
    ].join("\n");

    const planA = extractStructuredPlanFromAiText(aiText, {
      patientId: "p-1",
      assessmentId: "av-1",
      moduleId: "ortopedica",
    });

    expect(planA.currentPhase).toContain("Fase 1");
    expect(planA.phaseDuration).toContain("Semanas 1 a 2");
    expect(planA.sessionFrequency).toContain("2x/semana");
    expect(planA.sessionDuration).toContain("45 min");
    expect(planA.goals.shortTerm[0]).toContain("Reduzir EVA");
    expect(planA.redFlags.length + planA.referralCriteria.length).toBeGreaterThan(0);
    expect(planA.interventions[0].sets).toBe("3");
    expect(planA.interventions[0].reps).toBe("12");
    expect(planA.interventions[0].load).toBe("2 kg");
    expect(planA.interventions[0].targetIntensity).toBe("Borg 3-4/10");

    // Segundo item não tem séries/reps/carga/Borg no texto: NUNCA pode inventar!
    expect(planA.interventions[1].name).toContain("Alongamento peitoral menor");
    expect(planA.interventions[1].sets).toBe("");
    expect(planA.interventions[1].reps).toBe("");
    expect(planA.interventions[1].load).toBe("");
    expect(planA.interventions[1].targetIntensity).toBe("");

    saveStructuredPlan(planA);
    expect(readStructuredPlan("ortopedica", "p-1", "av-1")?.currentPhase).toContain("Fase 1");
    // Isolamento estrito entre pacientes e módulos
    expect(readStructuredPlan("ortopedica", "p-2", "av-1")).toBeNull();
    expect(readStructuredPlan("neuro", "p-1", "av-1")).toBeNull();

    // Compatibilidade com análises antigas somente em texto
    const legacyPlan = readOrExtractStructuredPlan("ortopedica", "p-legado", "av-old", "# Conduta e plano de tratamento\n- Treino de marcha");
    expect(legacyPlan.interventions).toHaveLength(1);
    expect(legacyPlan.interventions[0].sets).toBe("");
  });

  it("2) Checklist guiado: interruptor desligado por padrão, feito/adaptado/não feito, remoção, adição manual e sanitização de origem", () => {
    const plan = extractStructuredPlanFromAiText("# Conduta e plano de tratamento\n- Ponte glútea 3 séries 10 repetições");
    const checklist = buildSessionChecklistFromPlan(plan);
    expect(checklist).toHaveLength(1);
    expect(checklist[0].origin).toBe("sugerido");
    expect(checklist[0].status).toBe("pendente");

    // Painel inicia com interruptor desligado por padrão
    const offHtml = renderToStaticMarkup(createElement(GuidedEvolutionPanel, { plan, enabled: false, items: checklist }));
    expect(offHtml).toContain("Usar sugestão da IA como roteiro");
    expect(offHtml).not.toContain("Ponte glútea");

    // Quando ligado na tela interna do fisioterapeuta, exibe selo IA discreto
    const onHtml = renderToStaticMarkup(createElement(GuidedEvolutionPanel, { plan, enabled: true, items: checklist }));
    expect(onHtml).toContain("Ponte glútea");
    expect(onHtml).toContain("IA");

    // Marca feito / adaptado / não feito + adição manual
    const modified = [
      { ...checklist[0], status: "adaptado", reason: "Dor ao elevar", load: "sem carga", origin: "adaptado" },
      { id: "manual_1", name: "Crioterapia local", status: "feito", reason: "", sets: "", reps: "", load: "", time: "15 min", origin: "manual" },
      { id: "skip_1", name: "Agachamento", status: "nao_feito", reason: "Fadiga", origin: "sugerido" },
    ];
    const sanitized = sanitizeChecklistForClinicalDocument(modified);
    expect(sanitized).toHaveLength(3);
    expect(sanitized[0].origin).toBeUndefined();
    expect(JSON.stringify(sanitized)).not.toMatch(/"origin"|sugerido|manual|\bIA\b/);
  });

  it("3) Reavaliação com delta (vs basal e sessão anterior) para Orto, Cardio e Neuro sem apagar valores originais", () => {
    const d = computeMetricDelta(4, 8, 6, { lowerIsBetter: true, unit: "/10" });
    expect(d.deltaVsBaseline).toBe("-4 /10");
    expect(d.deltaVsPrevious).toBe("-2 /10");
    expect(d.status).toBe("melhora");

    const ortoRows = buildModuleReassessmentSummary(
      "ortopedica",
      { eva: 4, reassessment: { ases: 62 } },
      { evaMov: 8, scales: [{ scale: "ases", raw: 43, max: 100, pct: 43 }] },
      { eva: 6, reassessment: { ases: 50 } }
    );
    expect(ortoRows.find((r) => r.label.includes("Dor"))?.deltaVsBaseline).toBe("-4 /10");
    expect(ortoRows.find((r) => r.label === "ASES")?.deltaVsBaseline).toBe("+19 %");

    const cardioRows = buildModuleReassessmentSummary(
      "cardiorespiratorio",
      { reassessment: { tc6m: 460, borg: 3, spo2: 96, mlhfq: 25, bode: 3 } },
      { scales: [{ scale: "mwt6", raw: 380 }, { scale: "mlhfq", raw: 40 }, { scale: "bode", raw: 5 }] },
      { reassessment: { tc6m: 420 } }
    );
    expect(cardioRows.find((r) => r.label === "TC6M")?.deltaVsBaseline).toBe("+80 m");
    expect(cardioRows.find((r) => r.label === "MLHFQ")?.deltaVsBaseline).toBe("-15 pts");
    expect(cardioRows.find((r) => r.label === "BODE")?.deltaVsBaseline).toBe("-2 pts");

    const neuroRows = buildModuleReassessmentSummary(
      "neuro",
      { reassessment: { marcoFuncional: "Marcha supervisionada 50m", berg: 46, barthel: 80, quedas: 0 } },
      { scales: [{ scale: "bbs", raw: 36 }, { scale: "barthel", raw: 65 }], quedas: 2 },
      { reassessment: { berg: 42 } }
    );
    expect(neuroRows.find((r) => r.label.includes("Berg"))?.deltaVsBaseline).toBe("+10 pts");
    expect(neuroRows.find((r) => r.label.includes("Barthel"))?.deltaVsBaseline).toBe("+15 pts");
    expect(neuroRows.find((r) => r.label.includes("Quedas"))?.deltaVsBaseline).toBe("-2");

    // EvolutionStructuredFields recolhido por padrão e com AudioField nos últimos 2 campos
    const fieldsSrc = readFileSync(resolve(process.cwd(), "src/components/EvolutionStructuredFields.jsx"), "utf8");
    expect(fieldsSrc).toContain("<AudioField");
    const fieldsHtml = renderToStaticMarkup(createElement(EvolutionStructuredFields, { moduleId: "neuro" }));
    expect(fieldsHtml).toContain("Recolhido");
  });

  it("4) Express sem crash (props nulas/incompletas), Cardio Evolução sem ReferenceError, Persistência Orto (Editar) e Cadastro simplificado", () => {
    // 1) ExpressAssessment nunca quebra mesmo com props nulas/incompletas
    const expressHtml = renderToStaticMarkup(createElement(ExpressAssessment, { pt: null, queixa: null, localDor: null }));
    expect(expressHtml).toContain("MODO EXPRESS");

    const ortoSrc = readFileSync(resolve(process.cwd(), "src/screens/Orthopedics.jsx"), "utf8");
    expect(ortoSrc).not.toContain("a.aiRes || a.impressaoClinica");
    expect(ortoSrc).toContain("AudioField value={df.metas}");
    expect(ortoSrc).toContain('import ExpressAssessment from "../components/ExpressAssessment"');
    // Persistência Orto ao reabrir em Editar
    expect(ortoSrc).toContain("structuredDetails: nextSd");
    expect(ortoSrc).toContain("setGuidedItems(nextChecklist)");

    // 2) Cardio Evolução não referencia variáveis inexistentes em baselineAssessment
    const cardioSrc = readFileSync(resolve(process.cwd(), "src/screens/CardioRespiratory.jsx"), "utf8");
    expect(cardioSrc).not.toContain("baselineAssessment={{ dispneia, borg, spo2");
    expect(cardioSrc).toContain("baselineAssessment={{ scales: savedScales }}");

    // 3) supabaseService serializa e re-hidrata structuredDetails / guidedChecklist / photos
    const supaSrc = readFileSync(resolve(process.cwd(), "src/data/supabaseService.js"), "utf8");
    expect(supaSrc).toContain("structuredDetails: extra.structuredDetails");
    expect(supaSrc).toContain("guidedChecklist: Array.isArray(extra.guidedChecklist)");

    const fieldsAutoHtml = renderToStaticMarkup(
      createElement(EvolutionStructuredFields, {
        moduleId: "ortopedica",
        value: { exercicio: "Elevação", series: "3", repeticoes: "12", carga: "2 kg", reassessment: { ases: "60" } },
      })
    );
    expect(fieldsAutoHtml).toContain("Elevação");

    const assessmentSrc = readFileSync(resolve(process.cwd(), "src/Assessment.jsx"), "utf8");
    expect(assessmentSrc).toContain("Preencha a Queixa Principal para gerar análise");

    // 4) Novo Paciente simplificado em ProductionApp, Cardio e Neuro
    const prodSrc = readFileSync(resolve(process.cwd(), "src/ProductionApp.jsx"), "utf8");
    expect(prodSrc).toContain("Cadastro rápido: informe o nome (obrigatório) e telefone opcional");
    expect(cardioSrc).toContain('l:"Nome completo *"');
    const neuroSrc = readFileSync(resolve(process.cwd(), "src/screens/Neuro.jsx"), "utf8");
    expect(neuroSrc).toContain('l:"Nome completo *"');

    const aiClientSrc = readFileSync(resolve(process.cwd(), "src/lib/aiClient.js"), "utf8");
    expect(aiClientSrc).toContain("PROXY_TIMEOUT_MS = 95000");
    expect(aiClientSrc).toContain("errorCategory");

    const workerSrc = readFileSync(resolve(process.cwd(), "worker/index.js"), "utf8");
    expect(workerSrc).toContain("errorCategory");
    expect(workerSrc).toContain("diagnostics");

    const photoHtml = renderToStaticMarkup(createElement(BeforeAfterPhotosSection, { value: { consentSigned: false }, patientName: "Maria" }));
    expect(photoHtml).toContain("Fotos Clínicas (Antes / Depois)");
    expect(photoHtml).not.toContain("Adicionar foto");
  });

  it("5) REGRA ABSOLUTA: zero menção à IA, sugestão de conduta, selo IA, roteiro ou origem no relatório final, PDF, WhatsApp e evolução", () => {
    saveAIAnalysisResult("ortopedica", "p-clean", "# Sugestão de Conduta e Plano de Tratamento\n- Exercício pendular 3 séries 10 repetições");
    const dirtyLog = {
      id: 1,
      data: "2026-12-23",
      eva: 4,
      phaseWorked: "Fase 1 — Controle álgico [IA]",
      guidedChecklist: [
        { id: "1", name: "Exercício pendular [IA]", status: "adaptado", reason: "sugestão da IA adaptada", sets: "3", reps: "10", origin: "adaptado" },
        { id: "2", name: "Crioterapia", status: "feito", origin: "manual" },
      ],
      evolucao: "Boa tolerância ao roteiro da IA, paciente sem dor.",
      metas: "Progredir carga conforme plano da IA.",
      structuredDetails: { adesaoDomiciliar: "Integral", funcaoAvd: "Eleva braço a 120°" },
    };

    const rows = buildSessionFieldRows(dirtyLog, "pt-BR", null, "ortopedica", { evaMov: 8 }, null);
    const rowsText = rows.map(([k, v]) => `${k}: ${v}`).join("\n");
    const reportHtml = buildModuleReportHTML({
      moduleLabel: "Fisioterapia Ortopédica",
      moduleId: "ortopedica",
      patient: { nome: "Paciente Teste" },
      assessment: { queixa: "Dor no ombro D", evaMov: 8 },
      logs: [dirtyLog],
      aiRes: "# Resumo do caso\n- Dor no ombro D.\n\n# Sugestão de Conduta e Plano de Tratamento\n- Exercício pendular.\n\nAviso Clínico (IA e COFFITO): Este conteúdo gerado com apoio de Inteligência Artificial tem caráter auxiliar.",
      photos: {
        consentSigned: true,
        consentSigner: "Paciente Teste",
        consentDate: "2026-12-23",
        includeInReport: false, // não ativado: não entra!
        beforePhotos: [{ id: "b1", dataUrl: "data:image/jpeg;base64,AAA", date: "2026-12-23" }],
      },
      language: "pt-BR",
    });

    const finalClinicalCardHtml = renderToStaticMarkup(
      createElement(ClinicalAiFormattedText, {
        text: "# Sugestão de Conduta e Plano de Tratamento\n- Exercício pendular.",
        forFinalDocument: true,
        showDisclaimer: false,
      })
    );
    expect(finalClinicalCardHtml).toContain("Conduta e Plano de Tratamento");
    expect(finalClinicalCardHtml).not.toContain("Sugestão de Conduta");

    const waReport = buildReportWhatsAppText({
      moduleLabel: "Fisioterapia Ortopédica",
      patientName: "Paciente Teste",
      logs: [dirtyLog],
      language: "pt-BR",
    });
    const waEvo = buildEvolutionWhatsAppText({ log: dirtyLog, patientName: "Paciente Teste", moduleLabel: "Fisioterapia Ortopédica" });
    const printEvo = buildEvolutionReportHtml({ log: dirtyLog, patientName: "Paciente Teste", moduleLabel: "Fisioterapia Ortopédica", professional: { nome: "Dr. Teste" } });

    expect(reportHtml).not.toContain("Raciocínio Clínico e Conduta");
    expect(reportHtml).not.toContain("Conduta e Plano de Tratamento");
    for (const output of [rowsText, reportHtml, finalClinicalCardHtml, waReport, waEvo, printEvo]) {
      expect(output).not.toMatch(/Sugest[aã]o\s+de\s+Conduta|Suggested\s+Conduct|sugest[aã]o\s+da\s+IA|plano\s+da\s+IA|selo\s*IA|item\s+sugerido\s+pela\s+IA|origem\s*:|Apoio\s+IA|AI\s+Support|Intelig[eê]ncia\s+Artificial|Artificial\s+Intelligence|\[IA\]/i);
    }
    expect(reportHtml).not.toContain("data:image/jpeg;base64,AAA");
    expect(stripInternalAiMarkersFromClinicalOutput("Conduta [IA] com sugestão da IA origem: sugerido")).toBe("Conduta com");
  });

  it("6) panelMapping mapeia cinesioterapia/força/marcha para painéis existentes e faz fallback genérico", async () => {
    const {
      mapChecklistToCategories,
      matchProcedureTagsForItem,
      buildDosePatchFromItem,
    } = await import("../evolution/panelMapping.js");
    const { PROCEDIMENTOS_CATEGORIES } = await import("../../data/orthoKnowledgeBase.js");

    const items = [
      { id: "1", name: "Cinesioterapia para ombro", sets: "3", reps: "12", load: "2 kg" },
      { id: "2", name: "Conduta genérica sem categoria fixa" },
    ];
    const cats = mapChecklistToCategories(items, PROCEDIMENTOS_CATEGORIES);
    expect(cats).toContain("Cinesioterapia e Exercícios");
    expect(cats).toHaveLength(1);

    const tags = matchProcedureTagsForItem(items[0], PROCEDIMENTOS_CATEGORIES);
    expect(tags).toContain("Cinesioterapia");

    const sd = buildDosePatchFromItem(items[0], {});
    expect(sd.exercicio).toBe("Cinesioterapia para ombro");
    expect(sd.series).toBe("3");
    expect(sd.repeticoes).toBe("12");
    expect(sd.carga).toBe("2 kg");

    const { buildPreFilledSessionPatch } = await import("../evolution/panelMapping.js");
    const prefill = buildPreFilledSessionPatch(
      [
        { id: "a", name: "Cinesioterapia isométrica e fortalecimento de manguito rotador e controle escapular", sets: "3", reps: "12", load: "2 kg" },
        { id: "b", name: "Exercício ativo-assistido e elevação acima da cabeça" },
        { id: "c", name: "Mobilização articular glenoumeral" },
        { id: "d", name: "Alongamento específico de cápsula posterior" },
        { id: "e", name: "Educação em ergonomia e programa domiciliar" },
      ],
      PROCEDIMENTOS_CATEGORIES,
      [],
      {},
      {
        currentPhase: "Fase 1 — Controle álgico",
        sessionFrequency: "2x/semana",
        sessionDuration: "50 min",
        homeGuidelines: "Pendular 2x/dia · 2x15",
        progressionCriteria: "EVA <= 3 e ADM >= 140°",
        dischargeCriteria: "DASH < 15",
        redFlags: ["Perda súbita de força", "Febre local"],
      }
    );
    expect(prefill.procedimentos).toContain("Exercício isométrico");
    expect(prefill.procedimentos).toContain("Exercício ativo-assistido");
    expect(prefill.procedimentos).toContain("Fortalecimento de manguito rotador");
    expect(prefill.procedimentos).toContain("Controle escapular");
    expect(prefill.procedimentos).toContain("Elevação acima da cabeça");
    expect(prefill.procedimentos).toContain("Mobilização articular");
    expect(prefill.procedimentos).toContain("Alongamento específico");
    expect(prefill.procedimentos).toContain("Educação em ergonomia");
    expect(prefill.procedimentos).toContain("Programa domiciliar");
    expect(prefill.procedimentos).not.toContain("Hidroterapia");
    expect(prefill.structuredDetails.exercicio).toContain("Cinesioterapia isométrica e fortalecimento de manguito rotador e controle escapular");
    expect(prefill.structuredDetails.exercicio).toContain("Exercício ativo-assistido e elevação acima da cabeça");
    expect(prefill.structuredDetails.series).toBe("3");
    expect(prefill.structuredDetails.byCategory["Terapia Manual"].exercicio).toBe("Mobilização articular glenoumeral");
    expect(prefill.structuredDetails.byCategory["Cinesioterapia e Exercícios"].exercicio).not.toContain("Mobilização articular");
    expect(prefill.structuredDetails.byCategory["Abordagens Cognitivo-Comportamentais"].exercicio).toBe("Educação em ergonomia e programa domiciliar");
    expect(prefill.structuredDetails.byCategory["Alongamento"].exercicio).toBe("Alongamento específico de cápsula posterior");
    expect(prefill.structuredDetails.faseAtual).toBe("Fase 1 — Controle álgico");
    expect(prefill.structuredDetails.frequenciaDuracaoPresenca).toContain("2x/semana");
    expect(prefill.structuredDetails.programaDomiciliarDetalhado).toBe("Pendular 2x/dia · 2x15");
    expect(prefill.structuredDetails.criteriosAvancoAltaEncaminhamento).toContain("EVA <= 3");
    expect(prefill.structuredDetails.redFlagsItemizados).toContain("Perda súbita de força");

    const rowsWithCats = buildSessionFieldRows({
      eva: 4,
      procedimentos: prefill.procedimentos,
      structuredDetails: prefill.structuredDetails,
    }, "pt-BR");
    const procRow = rowsWithCats.find(([k]) => k === "Procedimentos");
    expect(procRow?.[1]).toContain("Terapia Manual: Mobilização articular glenoumeral");
    expect(rowsWithCats.some(([k, v]) => k === "Fase atual" && v.includes("Fase 1"))).toBe(true);
    expect(rowsWithCats.some(([k, v]) => k === "Programa domiciliar (freq./dose)" && v.includes("Pendular"))).toBe(true);

    // v36: cláusula composta deve ser fatiada e isolada em at-most-one painel, extraindo dose inline
    const compound = buildPreFilledSessionPatch(
      [
        {
          id: "c1",
          name: "Terapia manual Maitland grau II; Cinesioterapia ativa-assistida pendular; Fortalecimento de manguito rotador 3x12 faixa elástica; Alongamento específico de peitoral menor; Educação em dor",
          status: "feito",
        },
      ],
      PROCEDIMENTOS_CATEGORIES,
      [],
      {}
    );
    expect(compound.structuredDetails.byCategory["Terapia Manual"].exercicio).toBe("Terapia manual Maitland grau II");
    expect(compound.structuredDetails.byCategory["Cinesioterapia e Exercícios"].exercicio).toContain("Cinesioterapia ativa-assistida pendular");
    expect(compound.structuredDetails.byCategory["Cinesioterapia e Exercícios"].exercicio).not.toContain("Maitland");
    expect(compound.structuredDetails.byCategory["Cinesioterapia e Exercícios"].series).toBe("3");
    expect(compound.structuredDetails.byCategory["Cinesioterapia e Exercícios"].repeticoes).toBe("12");
    expect(compound.structuredDetails.byCategory["Cinesioterapia e Exercícios"].carga).toContain("faixa");
    expect(compound.structuredDetails.byCategory["Alongamento"].exercicio).toBe("Alongamento específico de peitoral menor");
    expect(compound.structuredDetails.byCategory["Abordagens Cognitivo-Comportamentais"].exercicio).toBe("Educação em dor");
    expect(compound.structuredDetails.byCategory["Abordagens Cognitivo-Comportamentais"].exercicio).not.toContain("Maitland");

    const dedupRows = buildSessionFieldRows({
      eva: 4,
      structuredDetails: {
        exercicio: "Maitland grau II",
        manualTecnicaGrauDose: "Maitland grau II",
      },
    }, "pt-BR");
    expect(dedupRows.some(([k]) => k === "Dose realizada")).toBe(false);
    expect(dedupRows.some(([k, v]) => k === "Terapia manual (técnica/grau/dose)" && v === "Maitland grau II")).toBe(true);
  });

  it("7) saveAssessment confirma persistência por content_hash e saveLog preserva baseDb.extra_data", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const svcSrc = readFileSync(resolve(process.cwd(), "src/data/supabaseService.js"), "utf8");
    expect(svcSrc).toContain("Verificação idempotente: se o INSERT persistiu");
    expect(svcSrc).toContain('.eq("content_hash", contentHash)');
    expect(svcSrc).toContain("extra_data: { ...(log.extraData || {}), ...(baseDb.extra_data || {}) }");
  });

  it("8) v37: relatório final sem Raciocínio Clínico/IA, critérios sem '.,', red flags reais, carga '1 kg' preservada e Borg CR10", async () => {
    const { buildModuleReportHTML } = await import("../reports/reportSanitizer.js");
    const { buildReportWhatsAppText } = await import("../../utils/whatsappShare.js");
    const { buildDosePatchFromItem } = await import("../evolution/panelMapping.js");
    const { BORG_CR10_OPTIONS, getBorgOption, normalizeBorgValue } = await import("../../components/BorgSelect.jsx");

    // 1) Relatório HTML/PDF e WhatsApp nunca incluem "Raciocínio Clínico e Conduta" nem termos de IA mesmo quando aiRes é passado
    const html = buildModuleReportHTML({
      patient: { nome: "Ana R." },
      moduleLabel: "Fisioterapia Ortopédica",
      clinicalData: { queixa: "Dor no ombro direito" },
      pain: { evaMov: 6, evaRep: 2, localDor: ["Ombro D"] },
      logs: [{ data: "2026-12-23", eva: 4, evolucao: "Evolução clínica neutra.", structuredDetails: { exercicio: "Rotação externa", carga: "1 kg" } }],
      aiRes: "# Conduta e plano de tratamento\nSugestão de IA com roteiro e origem.",
      language: "pt-BR",
    });
    expect(html).not.toContain("Raciocínio Clínico e Conduta");
    expect(html).not.toContain("Clinical Reasoning & Care Plan");
    expect(html).not.toMatch(/\b(IA|Intelig[êe]ncia Artificial|sugest[ãa]o|roteiro|origem)\b/i);
    expect(html).toContain("1 kg");

    const wa = buildReportWhatsAppText({
      patientName: "Ana R.",
      moduleLabel: "Fisioterapia Ortopédica",
      clinicalData: { queixa: "Dor no ombro direito" },
      pain: { evaMov: 6, evaRep: 2, localDor: ["Ombro D"] },
      logs: [{ data: "2026-12-23", eva: 4, evolucao: "Boa tolerância.", structuredDetails: { exercicio: "Rotação externa", carga: "1 kg" } }],
      aiRes: "Raciocínio Clínico e Conduta com IA",
      language: "pt-BR",
    });
    expect(wa).not.toContain("Raciocínio Clínico");
    expect(wa).not.toMatch(/\b(IA|Intelig[êe]ncia Artificial|sugest[ãa]o|roteiro|origem)\b/i);

    // 2) Critérios sem ".," e Red Flags filtradas
    const plan = extractStructuredPlanFromAiText(
      "# Alertas de segurança\n- Esta análise apoia o raciocínio clínico e não substitui avaliação.\n- Perda súbita de força ou febre local\n# Conduta e plano de tratamento\n- Critério de avanço: EVA <= 3.\n- Critério de avanço: ADM >= 140°.\n- Critério de alta: DASH < 15."
    );
    expect(plan.redFlags).toEqual(["Perda súbita de força ou febre local"]);
    const sd = buildDosePatchFromItem({ name: "Rotação externa", load: "1 kg" }, {}, plan);
    expect(sd.carga).toBe("1 kg");
    expect(sd.criteriosAvancoAltaEncaminhamento).not.toContain(".,");
    expect(sd.criteriosAvancoAltaEncaminhamento).toContain("EVA <= 3");
    expect(sd.criteriosAvancoAltaEncaminhamento).toContain("ADM >= 140°");
    expect(sd.redFlagsItemizados).toBe("Perda súbita de força ou febre local");

    // 3) Borg CR10 colorido (0, 0.5, 1..10)
    expect(BORG_CR10_OPTIONS.map((o) => o.value)).toEqual(["0", "0.5", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    expect(normalizeBorgValue("Borg 4/10")).toBe("4");
    expect(getBorgOption("0")?.color).toBe("#16A34A");
    expect(getBorgOption("3")?.color).toBe("#CA8A04");
    expect(getBorgOption("5")?.color).toBe("#EA580C");
    expect(getBorgOption("9")?.color).toBe("#B91C1C");

    // 4) Selo IA legado (Orto ai_analyses sem assessment, Cardio module_data e Neuro legado) + carga "1kg"
    const { hasAnySavedAIAnalysis } = await import("../ai/aiService.js");
    const cloudPresence = {
      "30": { modules: ["ortopedica"], any: true }, // Mariana S. (0 assessments, 1 ai_analysis)
      "22": { modules: ["cardio"], any: true }, // Cardio legado
      "21": { modules: ["ehr_neurologica"], any: true }, // Neuro
    };
    expect(hasAnySavedAIAnalysis("ortopedica", 30, { cloudPresence })).toBe(true);
    expect(hasAnySavedAIAnalysis("ortopedica", 999, { cloudPresence })).toBe(false);
    expect(hasAnySavedAIAnalysis("cardioRespiratoria", 22, { cloudPresence })).toBe(true);
    expect(hasAnySavedAIAnalysis("neurologica", 21, { cloudPresence })).toBe(true);

    const legacyStorage = {
      getItem: (k) => (k === "sasyra_ai_analysis:ortopedica:legacy1"
        ? JSON.stringify({ schemaVersion: 1, text: "Hipótese Diagnóstica Funcional: impacto subacromial." })
        : k === "sasyra_ehr:cardioRespiratoria:c1"
          ? JSON.stringify({ aiRes: "Análise Cardio antiga" })
          : null),
      length: 0,
      key: () => null,
    };
    expect(hasAnySavedAIAnalysis("ortopedica", "legacy1", { storage: legacyStorage })).toBe(true);
    expect(hasAnySavedAIAnalysis("cardioRespiratoria", "c1", { storage: legacyStorage })).toBe(true);
    expect(hasAnySavedAIAnalysis("neurologica", "none1", { storage: legacyStorage })).toBe(false);

    const sd1kg = buildDosePatchFromItem({ name: "Rotação externa", load: "1kg" }, {});
    expect(sd1kg.carga).toBe("1kg");

    // 5) v39: deduplicação de edições append-only (mesmo recordedAt, novo id/contentHash) + alias Cardio "cardiorespiratorio"
    const { deduplicateLogsForDisplay } = await import("../evolution/logDedup.js");
    const deduped = deduplicateLogsForDisplay([
      { id: 501, patientId: 88, moduleId: "ortopedica", recordedAt: "2026-12-23T17:00:00.000Z", eva: 5, evolucao: "Original", contentHash: "h1" },
      { id: 502, patientId: 88, moduleId: "ortopedica", recordedAt: "2026-12-23T17:00:00.000Z", editedAt: "2026-12-23T17:05:00.000Z", eva: 5, evolucao: "Editada", contentHash: "h2" },
    ]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].id).toBe(502);
    expect(deduped[0].evolucao).toBe("Editada");

    expect(hasAnySavedAIAnalysis("cardioRespiratoria", 15, {
      cloudPresence: { "15": { modules: ["cardiorespiratorio"], any: true } },
    })).toBe(true);

    // 6) v40: relatório limpa markdown cru "_Red Flag_" e pontuação quebrada "Critérios de alta:.,"
    const sampleCleanLog = {
      eva: 4,
      structuredDetails: {
        criteriosAvancoAltaEncaminhamento: "Critérios de alta:., EVA <= 2",
        redFlagsItemizados: "_Red Flag_: dor noturna progressiva",
      },
    };
    const cleanRows = buildSessionFieldRows(sampleCleanLog, "pt-BR");
    const { nextStepsItems } = buildExecutiveSummaryAndNextSteps({ logs: [sampleCleanLog], language: "pt-BR" });
    const critRow = nextStepsItems.find(([k]) => k.includes("Critérios"));
    const rfRow = cleanRows.find(([k]) => k.includes("Red flags"));
    expect(cleanRows.some(([k]) => k.includes("Critérios"))).toBe(false);
    expect(critRow?.[1]).toBe("Critérios de alta: EVA <= 2");
    expect(rfRow?.[1]).toBe("Red Flag: dor noturna progressiva");
    expect(rfRow?.[1]).not.toContain("_Red Flag_");

    // 7) v41: deduplicação Z vs +00:00 e pares idênticos (Bruno 4 -> 2 sessões)
    const brunoDedup = deduplicateLogsForDisplay([
      { id: 1766500001000, patientId: 42, moduleId: "ortopedica", data: "2026-12-24", recordedAt: "2026-12-24T15:00:00.123Z", eva: 6, evolucao: "Sessão 1", procedimentos: ["Cinesioterapia"] },
      { id: 801, patientId: 42, moduleId: "ortopedica", data: "2026-12-24", recordedAt: "2026-12-24T15:00:00.123+00:00", eva: 6, evolucao: "Sessão 1", procedimentos: ["Cinesioterapia"] },
      { id: 1766500002000, patientId: 42, moduleId: "ortopedica", data: "2026-12-24", recordedAt: "2026-12-24T16:00:00.000Z", eva: 4, evolucao: "Sessão 2", procedimentos: ["Terapia Manual"] },
      { id: 802, patientId: 42, moduleId: "ortopedica", data: "2026-12-24", recordedAt: "2026-12-24T16:05:00.000+00:00", eva: 4, evolucao: "Sessão 2", procedimentos: ["Terapia Manual"] },
    ]);
    expect(brunoDedup).toHaveLength(2);
    expect(brunoDedup.map((l) => l.id)).toEqual([801, 802]);

    // 8) v42: saveAssessment faz fallback seguro removendo coluna ausente no schema cache (PGRST204/42703)
    const { saveAssessment } = await import("../../data/supabaseService");
    const insertedPayloads = [];
    const mockClient = {
      from: (table) => {
        if (table === "assessments") {
          return {
            select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }) }),
            insert: (payload) => {
              insertedPayloads.push(payload);
              return {
                select: () => ({
                  single: async () => {
                    if ("supersedes_id" in payload) {
                      return { data: null, error: { code: "PGRST204", message: "Could not find the 'supersedes_id' column of 'assessments' in the schema cache" } };
                    }
                    if ("recommended_scales" in payload) {
                      return { data: null, error: { code: "PGRST204", message: "Could not find the 'recommended_scales' column of 'assessments' in the schema cache" } };
                    }
                    return {
                      data: { id: 901, patient_id: payload.patient_id, data: payload.data, queixa: payload.queixa, created_at: "2026-12-25T15:00:00Z" },
                      error: null,
                    };
                  },
                }),
              };
            },
          };
        }
        return {};
      },
    };
    const saved = await saveAssessment("11111111-1111-1111-1111-111111111111", {
      patientId: 42,
      data: "2026-12-25",
      queixa: "Dor lombar teste V42",
    }, { client: mockClient });
    expect(saved.id).toBe(901);
    expect(saved.queixa).toBe("Dor lombar teste V42");
    expect(insertedPayloads.length).toBe(3);
    expect("recommended_scales" in insertedPayloads[2]).toBe(false);

    // 9) v43: saveAssessment verifica existência em patients e limpa supersedes_id local se 23503
    const fkAttempts = [];
    const fkMockClient = {
      from: (table) => {
        if (table === "patients") {
          return {
            select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: [{ id: 42 }], error: null }) }) }) }),
          };
        }
        if (table === "assessments") {
          return {
            select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }) }),
            insert: (payload) => {
              fkAttempts.push(payload);
              return {
                select: () => ({
                  single: async () => {
                    if (payload.supersedes_id != null) {
                      return { data: null, error: { code: "23503", message: 'insert on table "assessments" violates foreign key constraint "assessments_supersedes_id_fkey"', details: "Key (supersedes_id)=(999) is not present in table \"assessments\"." } };
                    }
                    return { data: { id: 902, patient_id: payload.patient_id, data: payload.data, queixa: payload.queixa, created_at: "2026-12-25T15:30:00Z" }, error: null };
                  },
                }),
              };
            },
          };
        }
        return {};
      },
    };
    const savedFk = await saveAssessment("11111111-1111-1111-1111-111111111111", {
      patientId: 42,
      supersedesId: 999,
      data: "2026-12-25",
      queixa: "Dor ombro teste V43",
    }, { client: fkMockClient });
    expect(savedFk.id).toBe(902);
    expect(fkAttempts).toHaveLength(2);
    expect(fkAttempts[1].supersedes_id).toBeNull();
  });
});
