import {
  Activity,
  Apple,
  Baby,
  Bone,
  Brain,
  Dumbbell,
  Flame,
  Hand,
  HeartHandshake,
  HeartPulse,
  Lock,
  Ribbon,
  ShieldCheck,
  Sparkles,
  Trophy,
} from "lucide-react";

const MODULE_STYLE_MAP = {
  ortopedica: {
    Icon: Bone,
    bg: "var(--spec-ortho-bg, #F0FDFA)",
    fg: "var(--spec-ortho-fg, #0F766E)",
  },
  neurologica: {
    Icon: Brain,
    bg: "var(--spec-neuro-bg, #EEF2FF)",
    fg: "var(--spec-neuro-fg, #4338CA)",
  },
  cardioRespiratoria: {
    Icon: HeartPulse,
    bg: "var(--spec-cardio-bg, #FFF1F2)",
    fg: "var(--spec-cardio-fg, #BE123C)",
  },
  pediatrica: { Icon: Baby, bg: "var(--greenBg)", fg: "var(--green)" },
  uroginecologica: { Icon: ShieldCheck, bg: "var(--purpleBg)", fg: "var(--purple)" },
  geriatria: { Icon: HeartHandshake, bg: "var(--amberBg)", fg: "var(--amber)" },
  dermatoFuncional: { Icon: Sparkles, bg: "var(--purpleBg)", fg: "var(--purple)" },
  reumatologica: { Icon: Activity, bg: "var(--redBg)", fg: "var(--red)" },
  esportiva: { Icon: Trophy, bg: "var(--greenBg)", fg: "var(--green)" },
  oncologica: { Icon: Ribbon, bg: "var(--purpleBg)", fg: "var(--purple)" },
  educacaoFisica: { Icon: Dumbbell, bg: "var(--blueBg)", fg: "var(--blue)" },
  nutricao: { Icon: Apple, bg: "var(--emeraldBg)", fg: "var(--emerald)" },
  terapiaOcupacional: { Icon: Hand, bg: "var(--amberBg)", fg: "var(--amber)" },
  crossfit: { Icon: Flame, bg: "var(--redBg)", fg: "var(--red)" },
};

export function ModuleIconBadge({ moduleId, size = 40, locked = false }) {
  const entry = MODULE_STYLE_MAP[moduleId] || {
    Icon: Activity,
    bg: "var(--greenBg)",
    fg: "var(--green)",
  };
  const IconComp = entry.Icon;
  const iconSize = Math.round(size * 0.5);

  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
        borderRadius: 10,
        background: entry.bg,
        color: entry.fg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        border: "1px solid var(--border)",
      }}
    >
      <IconComp size={iconSize} strokeWidth={1.75} /> {locked && (
        <span
          aria-hidden="true" style={{
            position: "absolute",
            right: -4,
            bottom: -4,
            width: 17,
            height: 17,
            borderRadius: 999,
            background: "var(--surface)",
            border: "1px solid var(--borderLight)",
            color: "var(--amber)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "var(--shadow-card)",
          }}
        >
          <Lock size={10} strokeWidth={2} />
        </span>
      )}
    </div>
  );
}

/**
 * Formata nome exibido do profissional a partir do cadastro ou prefixo de e-mail.
 * Aplica Title Case limpo e normaliza strings em caixa mista (ex: KLeBeRHeRLON -> Kleberherlon).
 */
export function formatDisplayName(user) {
  const source =
    typeof user === "string"
      ? user
      : user?.nome?.trim() || (user?.email ? user.email.split("@")[0] : "");
  const raw = String(source || "").trim();
  if (!raw) return "Profissional";

  const cleaned = raw
    .replace(/\b(dra?)\.\s*/gi, "$1. ")
    .replace(/(?!\b(?:dr|dra)\.)[._+\-]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "Profissional";

  const prepositions = new Set(["de", "da", "do", "dos", "das", "e"]);

  return cleaned
    .split(" ")
    .filter(Boolean)
    .map((part, idx) => {
      const lower = part.toLowerCase();
      if (/^(dr|dra)\.?$/.test(lower)) {
        return lower.startsWith("dra") ? "Dra." : "Dr.";
      }
      if (idx > 0 && prepositions.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

export const formatUserDisplayName = formatDisplayName;
