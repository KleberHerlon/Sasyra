import { useTranslation } from "react-i18next";
import { LANGUAGE_STORAGE_KEY } from "../i18n";

export default function LanguageSwitcher({ style, styles, compact = false }) {
  const { i18n, t } = useTranslation();
  const current = i18n.language === "en" ? "en" : "pt-BR";

  const changeLang = (lng) => {
    i18n.changeLanguage(lng);
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
      }
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <div
      role="group"
      aria-label={t("language.label")}
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: compact ? 2 : 3,
        gap: 2,
        background: "var(--cardAlt)",
        border: "1px solid var(--border)",
        borderRadius: compact ? 8 : 9,
        ...styles,
        ...style,
      }}
    >
      {[
        { code: "pt-BR", label: "PT-BR" },
        { code: "en", label: "EN" },
      ].map(({ code, label }) => {
        const active = current === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => changeLang(code)}
            aria-pressed={active}
            style={{
              border: "none",
              borderRadius: compact ? 5 : 6,
              padding: compact ? "3px 6px" : "4px 9px",
              fontSize: compact ? 10.5 : 11,
              fontWeight: active ? 700 : 500,
              letterSpacing: "0.04em",
              background: active ? "var(--primary)" : "transparent",
              color: active ? "var(--primaryText)" : "var(--textSub)",
              cursor: "pointer",
              fontFamily: "inherit",
              transition: "background-color 0.15s ease, color 0.15s ease",
              lineHeight: 1.35,
              whiteSpace: "nowrap",
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
