import { describe, it, expect } from "vitest";
import { getAllModules } from "../modules/moduleRegistry.js";
import { CORE_DICTIONARY, MODULE_DICTIONARIES } from "../../i18n/moduleDictionaries.js";
import { formatDisplayName } from "../../components/ClinicalIcon.jsx";
import { getSystemPromptForSpecialty } from "../ai/promptRegistry.js";

const EMOJI_RE = /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function collectLeafEntries(obj, prefix = "") {
  const entries = {};
  for (const [key, val] of Object.entries(obj || {})) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === "object" && !Array.isArray(val)) {
      Object.assign(entries, collectLeafEntries(val, fullKey));
    } else {
      entries[fullKey] = val;
    }
  }
  return entries;
}

describe("i18n Strict Bilingual Parity Contract (pt-BR <-> en)", () => {
  it("CORE_DICTIONARY possui 100% de paridade de chaves, strings nao vazias e zero emojis", () => {
    const ptLeaves = collectLeafEntries(CORE_DICTIONARY["pt-BR"]);
    const enLeaves = collectLeafEntries(CORE_DICTIONARY.en);

    const ptKeys = Object.keys(ptLeaves).sort();
    const enKeys = Object.keys(enLeaves).sort();

    expect(enKeys).toEqual(ptKeys);

    for (const key of ptKeys) {
      expect(typeof ptLeaves[key]).toBe("string");
      expect(typeof enLeaves[key]).toBe("string");
      expect(ptLeaves[key].trim().length).toBeGreaterThan(0);
      expect(enLeaves[key].trim().length).toBeGreaterThan(0);
      expect(EMOJI_RE.test(ptLeaves[key])).toBe(false);
      expect(EMOJI_RE.test(enLeaves[key])).toBe(false);
    }
  });

  it("todos os modulos registrados em moduleRegistry.js possuem dicionario pt-BR/en completo com paridade total", () => {
    const registeredModules = getAllModules();
    expect(registeredModules.length).toBeGreaterThanOrEqual(3);

    for (const mod of registeredModules) {
      const dict = MODULE_DICTIONARIES[mod.id];
      expect(dict, `Modulo "${mod.id}" precisa de dicionario em MODULE_DICTIONARIES`).toBeDefined();
      expect(dict["pt-BR"], `Modulo "${mod.id}" sem chaves pt-BR`).toBeDefined();
      expect(dict.en, `Modulo "${mod.id}" sem chaves en`).toBeDefined();

      const ptLeaves = collectLeafEntries(dict["pt-BR"]);
      const enLeaves = collectLeafEntries(dict.en);
      expect(Object.keys(enLeaves).sort(), `Paridade de chaves falhou para modulo "${mod.id}"`).toEqual(
        Object.keys(ptLeaves).sort()
      );

      for (const [k, ptVal] of Object.entries(ptLeaves)) {
        const enVal = enLeaves[k];
        expect(typeof ptVal).toBe("string");
        expect(typeof enVal).toBe("string");
        expect(ptVal.trim().length, `Valor pt-BR vazio em ${mod.id}.${k}`).toBeGreaterThan(0);
        expect(enVal.trim().length, `Valor en vazio em ${mod.id}.${k}`).toBeGreaterThan(0);
        expect(EMOJI_RE.test(ptVal)).toBe(false);
        expect(EMOJI_RE.test(enVal)).toBe(false);
      }
    }
  });

  it("formatDisplayName normaliza caixa mista, prefixo de email e titulos clinicos", () => {
    expect(formatDisplayName({ nome: "KLeBeRHeRLON" })).toBe("Kleberherlon");
    expect(formatDisplayName({ email: "kleber.silva@clinica.com" })).toBe("Kleber Silva");
    expect(formatDisplayName({ nome: "dr. joao da silva" })).toBe("Dr. Joao da Silva");
    expect(formatDisplayName(null)).toBe("Profissional");
  });

  it("promptRegistry suporta pt-BR e Ingles Clinico mantendo curadoria cientifica estrita", () => {
    const ptPrompt = getSystemPromptForSpecialty("ortopedica", "pt-BR");
    const enPrompt = getSystemPromptForSpecialty("ortopedica", "en");

    expect(ptPrompt).toContain("Português do Brasil");
    expect(ptPrompt).toContain("PubMed/MEDLINE");
    expect(enPrompt).toContain("Clinical English (en)");
    expect(enPrompt).toContain("ROM, MMT, VAS, ADLs, COPD, Stroke, ACL, PCL, Subacromial Impingement");
    expect(enPrompt).toContain("PubMed/MEDLINE");
    expect(enPrompt).toContain("Cochrane Library");
    expect(enPrompt).toContain("PEDro");
  });
});
