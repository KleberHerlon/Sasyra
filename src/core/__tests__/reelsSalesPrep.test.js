import { describe, it, expect, beforeEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HonorariosCard, BodyMap } from "../../components";
import EvolutionCharts from "../../components/EvolutionCharts";
import { buildEvolutionChartsModel, computeClinicalDelta } from "../evolution/evolutionChartData";
import { isDemoPatientName } from "../../data/moduleAssignment";
import { unarchivePatient } from "../../data/supabaseService";
import { buildExecutiveSummaryAndNextSteps, buildModuleReportHTML } from "../reports/reportSanitizer";
import fs from "node:fs";
import path from "node:path";

describe("Preparação Reels & Vendas (v44)", () => {
  beforeEach(() => {
    if (typeof localStorage !== "undefined") {
      localStorage.clear();
    }
  });

  it("1) HonorariosCard formata todos os valores em R$ com vírgula (PT-BR), exibe R$ no campo editável e evita overflow", () => {
    const html = renderToStaticMarkup(
      React.createElement(HonorariosCard, {
        convenio: "Particular",
        regiao: "Centro-Oeste",
        sessoesAuth: 10,
        patientId: "77",
      })
    );
    expect(html).toContain("R$ 150,00");
    expect(html).toContain("R$ 1.500,00");
    expect(html).toContain("R$ 240,00");
    expect(html).toContain("R$ 170,00");
    expect(html).toContain("R$ 110,00");
    expect(html).toContain("R$ 2.020,00");
    expect(html).not.toMatch(/R\$\s*\d+\.\d{2}(?!\d)/);
    expect(html).toContain("flex-wrap:wrap");
    expect(html).toContain("overflow:hidden");
  });

  it("2) BodyMap mantém seleções bilaterais independentes (Ombro D e Ombro E juntos com caixinhas de articulação/músculos)", () => {
    const html = renderToStaticMarkup(
      React.createElement(BodyMap, {
        value: ["Ombro E", "Ombro D"],
        onChange: () => {},
        sex: "Masculino",
      })
    );
    expect(html).toContain("Ombro E");
    expect(html).toContain("Ombro D");
    expect(html).toContain("Áreas selecionadas — articulação e músculos");
    expect(html).toContain("Glenoumeral, Acromioclavicular, Esternoclavicular");
  });

  it("3) EvolutionCharts: 0 sessões não renderiza gráfico vazio; 1 sessão mostra resumo simples; 3 sessões renderiza linha EVA, escalas (inclusive invertida), goniometria e força sem menção a IA", () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(EvolutionCharts, { logs: [], assessments: [] })
    );
    expect(emptyHtml).toBe("");

    const singleHtml = renderToStaticMarkup(
      React.createElement(EvolutionCharts, {
        logs: [{ id: 1, data: "2026-12-20", eva: 7 }],
      })
    );
    expect(singleHtml).toContain("Dor (EVA)");
    expect(singleHtml).toContain("7/10");
    expect(singleHtml).toContain("a partir de 2 sessões");
    expect(singleHtml).not.toContain("<svg");

    const multiLogs = [
      {
        id: 1,
        data: "2026-12-18",
        eva: 8,
        sessionScales: [
          { id: "dash", name: "DASH", score: 60 },
          { id: "ases", name: "ASES", score: 45 },
        ],
        adms: [{ joint: "Ombro D", movement: "Flexão", value: "110" }],
        mrcs: [{ muscle: "Supraespinal", value: "3" }],
      },
      {
        id: 2,
        data: "2026-12-21",
        eva: 5,
        sessionScales: [
          { id: "dash", name: "DASH", score: 42 },
          { id: "ases", name: "ASES", score: 68 },
        ],
        adms: [{ joint: "Ombro D", movement: "Flexão", value: "130" }],
        mrcs: [{ muscle: "Supraespinal", value: "4" }],
      },
      {
        id: 3,
        data: "2026-12-25",
        eva: 2,
        sessionScales: [
          { id: "dash", name: "DASH", score: 25 },
          { id: "ases", name: "ASES", score: 84 },
        ],
        adms: [{ joint: "Ombro D", movement: "Flexão", value: "150" }],
        mrcs: [{ muscle: "Supraespinal", value: "5" }],
      },
    ];

    const model = buildEvolutionChartsModel({ logs: multiLogs });
    expect(model.hasEvaChart).toBe(true);
    expect(model.scaleSeries).toHaveLength(2);
    expect(model.gonioSeries).toHaveLength(1);
    expect(model.forceSeries).toHaveLength(1);

    const dashDelta = computeClinicalDelta(60, 25, "lower_better");
    expect(dashDelta.status).toBe("improved");
    expect(dashDelta.diff).toBe(-35);

    const multiHtml = renderToStaticMarkup(
      React.createElement(EvolutionCharts, { logs: multiLogs })
    );
    expect(multiHtml).toContain("Evolução da Dor (EVA 0–10)");
    expect(multiHtml).toContain("DASH");
    expect(multiHtml).toContain("Menor escore = melhora clínica");
    expect(multiHtml).toContain("ASES");
    expect(multiHtml).toContain("Maior escore = melhora clínica");
    expect(multiHtml).toContain("Goniometria (ADM) — Ombro D — Flexão");
    expect(multiHtml).toContain("Força Muscular (MRC) — Supraespinal");
    expect(multiHtml).toContain("18/12");
    expect(multiHtml).toContain("25/12");
    expect(multiHtml).not.toMatch(/\b(IA|Inteligência Artificial|sugestão da IA|roteiro)\b/i);
  });

  it("4) Ocultar demonstrações identifica nomes de teste/demo e unarchivePatient restaura registro sem perda", async () => {
    expect(isDemoPatientName("DEMONSTRAÇÃO RETESTE V43")).toBe(true);
    expect(isDemoPatientName("DEMONSTRAÇÃO OMBRO")).toBe(true);
    expect(isDemoPatientName("Mariana R.")).toBe(false);
    expect(isDemoPatientName("Carlos M.")).toBe(false);

    const updates = [];
    const mockClient = {
      from: (table) => ({
        update: (payload) => {
          updates.push({ table, payload });
          return { eq: () => ({ eq: async () => ({ error: null }) }) };
        },
      }),
    };
    const res = await unarchivePatient("11111111-1111-1111-1111-111111111111", 10, { client: mockClient });
    expect(res.ok).toBe(true);
    expect(res.archivedAt).toBeNull();
    expect(updates).toEqual([{ table: "patients", payload: { archived_at: null } }]);
  });

  it("5) Relatório final (Orto/Neuro/Cardio): Resumo Executivo, ordem cronológica (Sessão 1 antes de Sessão 2), Próximos Passos e zero menção a IA/markdown cru", () => {
    const logs = [
      {
        id: 202,
        data: "2026-12-24",
        recordedAt: "2026-12-24T15:00:00Z",
        eva: 3,
        resposta: "Boa melhora",
        evolucao: "Evolução **consolidada**",
        metas: "Progressão de carga",
        structuredDetails: {
          proximosPassos: "Manter exercícios 3x/semana",
          criteriosAvancoAltaEncaminhamento: "EVA $\\le$ 2 e ADM completa",
        },
      },
      {
        id: 201,
        data: "2026-12-20",
        recordedAt: "2026-12-20T15:00:00Z",
        eva: 7,
        resposta: "Melhora parcial",
        evolucao: "Sessão inicial",
      },
    ];
    const { orderedLogs, summaryItems, nextStepsItems } = buildExecutiveSummaryAndNextSteps({
      queixa: "Dor no ombro direito ao elevar o braço",
      objTrat: ["Analgesia", "Ganho de ADM"],
      logs,
      evaMov: 8,
    });
    expect(orderedLogs.map((l) => l.id)).toEqual([201, 202]);
    expect(summaryItems.some(([k]) => k === "Queixa principal")).toBe(true);
    expect(summaryItems.some(([k, v]) => k === "Sessões registradas" && v === "2 sessões")).toBe(true);
    expect(nextStepsItems.some(([k, v]) => k === "Próximos passos" && v.includes("Manter exercícios"))).toBe(true);

    const html = buildModuleReportHTML({
      moduleLabel: "Neurofuncional",
      patientName: "Carlos M.",
      professional: { nome: "Dr. Teste", crefito: "CREFITO-11 12345-F" },
      clinicalData: { queixa: "Hemiparesia à direita", objTrat: ["Treino de marcha"] },
      pain: { evaMov: 6, evaRep: 2, localDor: ["Ombro D"] },
      logs,
      aiRes: "Sugestão de Conduta e Plano de Tratamento\n\nEste conteúdo gerado com apoio de Inteligência Artificial.",
    });
    expect(html).toContain("Resumo Executivo");
    expect(html).toContain("Próximos Passos e Critérios");
    const posS1 = html.indexOf("Sessão 1");
    const posS2 = html.indexOf("Sessão 2");
    expect(posS1).toBeGreaterThan(-1);
    expect(posS2).toBeGreaterThan(posS1);
    expect(html).not.toMatch(/\b(Inteligência Artificial|sugestão da IA|plano da IA|selo IA|roteiro)\b/i);
    expect(html).not.toContain("**consolidada**");
    expect(html).not.toContain("$\\le$");
    expect(html).toContain("EVA ≤ 2");
    expect(html).not.toContain("undefined");
    expect(html).not.toContain("null");
  });

  it("6) v46: Orthopedics passa currentPatientAssessments (nunca variável indefinida) ao EvolutionCharts, charts toleram legado e SW/worker preservam /api/health", () => {
    const orthoSrc = fs.readFileSync(path.resolve(process.cwd(), "src/screens/Orthopedics.jsx"), "utf8");
    expect(orthoSrc).toContain("const currentPatientAssessments = useMemo(");
    expect(orthoSrc).not.toContain("assessments={patientAssessments}");
    expect((orthoSrc.match(/assessments=\{currentPatientAssessments\}/g) || []).length).toBeGreaterThanOrEqual(2);

    const legacyHtml = renderToStaticMarkup(
      React.createElement(EvolutionCharts, {
        logs: [null, { id: 1, data: "invalid", eva: "6", escalaData: "legacy-str", adms: null, mrcs: undefined }, { id: 2, data: "2026-12-25", eva: 4 }],
        assessments: [null, { gonio: "legacy", forca: 123, scales: null }],
      })
    );
    expect(legacyHtml).toContain("Evolução da Dor (EVA 0–10)");

    const swSrc = fs.readFileSync(path.resolve(process.cwd(), "public/sw.js"), "utf8");
    expect(swSrc).toContain('url.pathname.startsWith("/api/")');

    const workerSrc = fs.readFileSync(path.resolve(process.cwd(), "worker/index.js"), "utf8");
    expect(workerSrc).toContain('path === "/api/health" || path === "/api/health/"');

    // v47: nenhum ReferenceError de lang/language em Orthopedics ou ModuleEnhancer + assets staging explicito
    expect(orthoSrc).toContain('language={i18n.language || "pt-BR"}');
    expect(orthoSrc).not.toMatch(/logs=\{currentLogs\}[^>]*language=\{lang\}/);
    const enhancerSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/ModuleEnhancer.jsx"), "utf8");
    expect(enhancerSrc).not.toContain("<EvolutionCharts logs={logs} language={language} />");
    expect(enhancerSrc).toContain('<EvolutionCharts logs={logs} language={i18n.language || "pt-BR"} />');
    const wranglerSrc = fs.readFileSync(path.resolve(process.cwd(), "wrangler.toml"), "utf8");
    expect(wranglerSrc).toContain("[env.staging.assets]");
  });
});
