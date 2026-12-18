import { describe, it, expect } from "vitest";
import { detectKB, detectMultipleKB, detectLocalDor } from "../../utils/clinicalDetection.js";
import { generateOrthoCIF, groupCifByDomain } from "../cifEngine.js";
import { EVIDENCE } from "../orthoKnowledgeBase.js";

describe("CIF por segmento/lateralidade (lombalgia)", () => {
  it("lombalgia detecta somente a condição lombar (sem gonalgia/tornozelo)", () => {
    const keys = detectMultipleKB("Lombalgia crônica");
    expect(keys).toContain("lombalgia");
    expect(keys).not.toContain("gonalgia");
    expect(keys).not.toContain("tornozelo");
    expect(keys).not.toContain("coxartrose");
  });

  it("cifSuggestions de lombalgia (EVIDENCE) não traz joelho/tornozelo", () => {
    const cif = EVIDENCE.lombalgia.cif;
    expect(cif).not.toContain("s75011");
    expect(cif).not.toContain("s7502");
    expect(cif).toContain("s76002");
  });

  it("autoCIF de lombalgia tem os 4 domínios e não traz joelho/tornozelo", () => {
    const r = generateOrthoCIF({
      evaMov: 7,
      localDor: ["Lombar"],
      queixaKeys: ["lombalgia"],
      avds: ["Andar", "Subir escadas"],
      gonio: [{ joint: "Lombar", movement: "Flexão", value: 50, ref: 90 }],
      forca: [{ muscle: "segmento", value: 4 }],
      tests: {},
    });
    const groups = groupCifByDomain(r, { maxTotal: 100 });
    const domains = groups.map(g => g.domain);
    expect(domains).toEqual(expect.arrayContaining(["b", "s", "d", "e"]));
    const codes = r.map(c => c.code);
    expect(codes).not.toContain("s75011");
    expect(codes).not.toContain("s7502");
    expect(codes).toContain("s76002");
  });

  it("detectLocalDor de lombalgia não resolve joelho/tornozelo", () => {
    const dor = detectLocalDor("Lombalgia");
    expect(dor.some(d => /lombar/i.test(d))).toBe(true);
    expect(dor.some(d => /joelho|tornozelo|pé/i.test(d))).toBe(false);
  });
});
