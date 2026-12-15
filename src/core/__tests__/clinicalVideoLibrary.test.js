import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { KB } from "../../data/orthoKnowledgeBase.js";
import {
  NEURO_SCALE_VIDEOS,
  NEURO_TESTES,
  buildClinicalManeuverCatalog,
  buildNoCookieEmbedUrl,
  extractYouTubeVideoId,
  formatExecutionSteps,
  isPlayableClinicalVideo,
  saveVideoSuggestion,
} from "../../data/clinicalVideos.js";

describe("Biblioteca de Manobras & Testes Clínicos", () => {
  it("extrai videoId e constrói URL embed youtube-nocookie com rel=0, rejeitando URLs de busca", () => {
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=8Qknf8yyMFQ")).toBe("8Qknf8yyMFQ");
    expect(extractYouTubeVideoId("https://youtu.be/RxGxE7cWctc")).toBe("RxGxE7cWctc");
    expect(buildNoCookieEmbedUrl("https://www.youtube.com/watch?v=8Qknf8yyMFQ")).toBe(
      "https://www.youtube-nocookie.com/embed/8Qknf8yyMFQ?rel=0"
    );
    expect(extractYouTubeVideoId("https://www.youtube.com/results?search_query=berg")).toBeNull();
    expect(buildNoCookieEmbedUrl("https://www.youtube.com/results?search_query=berg")).toBeNull();
  });

  it("corrige o Slump Test na Ortopedia com ID válido e sem videoStatus broken", () => {
    const slump = KB.lombalgia?.tests?.find((t) => t.name === "Slump Test");
    expect(slump).toBeTruthy();
    expect(slump.videoStatus).not.toBe("broken");
    expect(extractYouTubeVideoId(slump.video)).toBe("8Qknf8yyMFQ");
    expect(isPlayableClinicalVideo(slump)).toBe(true);
  });

  it("agrega testes de Ortopedia e Neurofuncional no catálogo unificado com vídeos curados e itens para sugestão", () => {
    const catalog = buildClinicalManeuverCatalog(KB);
    const orthoItems = catalog.filter((i) => i.specialty === "ortopedica");
    const neuroItems = catalog.filter((i) => i.specialty === "neurofuncional");

    expect(orthoItems.length).toBeGreaterThanOrEqual(50);
    expect(neuroItems.length).toBeGreaterThanOrEqual(12);

    const berg = neuroItems.find((i) => i.name.includes("Berg"));
    const ashworth = neuroItems.find((i) => i.name.includes("Ashworth"));
    const romberg = neuroItems.find((i) => i.name.includes("Romberg"));
    const babinski = neuroItems.find((i) => i.name.includes("Babinski"));
    const mingazzini = neuroItems.find((i) => i.name.includes("Mingazzini"));

    expect(berg?.hasPlayableVideo).toBe(true);
    expect(ashworth?.hasPlayableVideo).toBe(true);
    expect(romberg?.hasPlayableVideo).toBe(true);
    expect(babinski?.hasPlayableVideo).toBe(true);
    expect(mingazzini?.hasPlayableVideo).toBe(false);
    expect(NEURO_SCALE_VIDEOS.tug.video).toContain("youtube.com/watch?v=");
    expect(Object.keys(NEURO_TESTES).length).toBe(12);
  });

  it("formata passo a passo textual e persiste sugestões sem redirecionamento externo", () => {
    const steps = formatExecutionSteps(NEURO_TESTES.romberg.how);
    expect(steps.length).toBeGreaterThanOrEqual(2);

    const res = saveVideoSuggestion({
      testName: "Teste de Mingazzini (MMII)",
      specialty: "neurofuncional",
      suggestedUrl: "https://www.youtube.com/watch?v=2MkNKTXp7L8",
      note: "Sugestão clínica",
    });
    expect(res.ok).toBe(true);
    expect(res.entry.testName).toBe("Teste de Mingazzini (MMII)");
  });

  it("não contém redirecionamentos para youtube.com/results?search_query= e implementa fallback onError no modal", () => {
    const root = path.resolve(process.cwd(), "src");
    const componentsCode = fs.readFileSync(path.join(root, "components.jsx"), "utf8");
    const fallbackCode = fs.readFileSync(path.join(root, "core/ai/clinicalFallbackEngine.js"), "utf8");
    const modalCode = fs.readFileSync(path.join(root, "components/ClinicalVideoModal.jsx"), "utf8");
    const videoHelperCode = fs.readFileSync(path.join(root, "data/clinicalVideos.js"), "utf8");

    expect(componentsCode).not.toContain("youtube.com/results?search_query=");
    expect(fallbackCode).not.toContain("youtube.com/results?search_query=");
    expect(videoHelperCode).toContain("https://www.youtube-nocookie.com/embed/");
    expect(modalCode).toContain("buildNoCookieEmbedUrl");
    expect(modalCode).toContain("onError");
    expect(modalCode).toContain("Sugerir vídeo");
  });
});
