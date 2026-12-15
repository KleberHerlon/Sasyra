import { useTranslation } from "react-i18next";

/**
 * Logotipo Oficial SASYRA:
 * App icon oficial (#033D47 + laço caligráfico dourado com ponto focal superior)
 * acompanhado do wordmark SASYRA e assinatura bilíngue.
 */
export function getSasyraLogoPrintSvg(lang = "pt-BR") {
  const isEnglish = String(lang).toLowerCase().startsWith("en");
  const tagline = isEnglish
    ? "Gold Standard in Rehabilitation &amp; Evidence"
    : "Padrão Ouro em Reabilitação &amp; Evidência";
  const ariaLabel = isEnglish
    ? "SASYRA — Gold Standard in Rehabilitation & Evidence"
    : "SASYRA — Padrão Ouro em Reabilitação & Evidência";

  return `<svg viewBox="0 0 288 46" width="244" height="39" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${ariaLabel}">
  <defs>
    <linearGradient id="sasyraGoldPrint" x1="10" y1="8" x2="34" y2="38" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#E8C067"/>
      <stop offset="55%" stop-color="#D4A243"/>
      <stop offset="100%" stop-color="#C28D31"/>
    </linearGradient>
  </defs>
  <rect x="2" y="3" width="40" height="40" rx="10" fill="#033D47"/>
  <circle cx="32.2" cy="11" r="1.45" fill="url(#sasyraGoldPrint)"/>
  <path d="M 31.4 12.8 C 27 20.5, 19.5 25.3, 15.4 27.8 C 12.6 29.5, 13.2 34.7, 17.9 34.7 C 22.3 34.7, 23.2 29.5, 19.5 26.7 C 15.1 23.6, 12.3 19.2, 13.4 13.7 C 12.9 18.9, 16 22.8, 21.2 25.6 C 26.9 28.8, 25.8 37.2, 17.6 37.2 C 11 37.2, 9.8 28.9, 14.8 25.8 C 20.1 22.5, 26.7 18.3, 31.4 12.8 Z" fill="url(#sasyraGoldPrint)"/>
  <text x="52" y="21" fill="#044148" font-family="Inter, Segoe UI, system-ui, sans-serif" font-size="16.5" font-weight="700" letter-spacing="3.3">SASYRA</text>
  <text x="52" y="34.5" fill="#9E762A" font-family="Inter, Segoe UI, system-ui, sans-serif" font-size="9.2" font-weight="500" letter-spacing="0.25">${tagline}</text>
</svg>`;
}

export const SASYRA_LOGO_PRINT_SVG = getSasyraLogoPrintSvg("pt-BR");

const SIZES = {
  sm: { emblem: 30, title: 14.5, sub: 9.5, gap: 9 },
  md: { emblem: 38, title: 17, sub: 10.5, gap: 11 },
  lg: { emblem: 46, title: 20.5, sub: 11.5, gap: 13 },
};

export default function SasyraLogo({
  size = "md",
  showSubtitle = true,
  variant = "default",
}) {
  const { t } = useTranslation();
  const dims = SIZES[size] || SIZES.md;
  const titleColor = variant === "print" ? "#044148" : "var(--text)";
  const subColor = variant === "print" ? "#9E762A" : "var(--textMuted)";

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: dims.gap,
        userSelect: "none",
        textAlign: "left",
      }}
    >
      <img
        src="/sasyra-icon.png"
        alt=""
        width={dims.emblem}
        height={dims.emblem}
        style={{
          display: "block",
          flexShrink: 0,
          borderRadius: Math.round(dims.emblem * 0.24),
          objectFit: "cover",
        }}
        aria-hidden="true"
      />

      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
        <span
          style={{
            fontSize: dims.title,
            fontWeight: 700,
            letterSpacing: "0.2em",
            color: titleColor,
            fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
          }}
        >
          SASYRA
        </span>
        {showSubtitle && (
          <span
            style={{
              fontSize: dims.sub,
              fontWeight: 500,
              letterSpacing: "0.02em",
              color: subColor,
              marginTop: 2,
              fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
            }}
          >
            {t("brand.tagline")}
          </span>
        )}
      </div>
    </div>
  );
}
