import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { CORE_DICTIONARY, MODULE_DICTIONARIES } from "./moduleDictionaries.js";

export const LANGUAGE_STORAGE_KEY = "sasyra_lang";

function buildTranslationBundle(lang) {
  const core = CORE_DICTIONARY[lang] || CORE_DICTIONARY["pt-BR"];
  const moduleData = {};
  for (const [moduleId, dict] of Object.entries(MODULE_DICTIONARIES)) {
    moduleData[moduleId] = dict[lang] || dict["pt-BR"];
  }
  return {
    ...core,
    moduleData,
  };
}

function getInitialLanguage() {
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved === "pt-BR" || saved === "en") return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return "pt-BR";
}

const initialLng = getInitialLanguage();

i18n.use(initReactI18next).init({
  resources: {
    "pt-BR": { translation: buildTranslationBundle("pt-BR") },
    en: { translation: buildTranslationBundle("en") },
  },
  lng: initialLng,
  fallbackLng: "pt-BR",
  interpolation: { escapeValue: false },
});

if (typeof document !== "undefined" && document.documentElement) {
  document.documentElement.lang = initialLng;
}

i18n.on("languageChanged", (lng) => {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
    }
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.lang = lng;
    }
  } catch {
    // Ignore storage errors in non-browser environments
  }
});

export default i18n;
