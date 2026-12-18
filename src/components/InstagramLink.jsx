import { SITE_SOCIAL } from "../config/site";

const F = "'Inter','Segoe UI',system-ui,-apple-system,sans-serif";

function InstagramIcon({ size = 14 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

export default function InstagramLink({ variant = "button", style }) {
  const base = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontFamily: F,
    textDecoration: "none",
    cursor: "pointer",
    ...style,
  };

  if (variant === "text") {
    return (
      <a
        href={SITE_SOCIAL.instagramUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Instagram ${SITE_SOCIAL.instagramHandle}`}
        style={{ ...base, color: "var(--primary)", fontWeight: 600, fontSize: 12 }}
      >
        <InstagramIcon size={13} />
        {SITE_SOCIAL.instagramHandle}
      </a>
    );
  }

  return (
    <a
      href={SITE_SOCIAL.instagramUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Instagram ${SITE_SOCIAL.instagramHandle}`}
      title="Demonstrações e novidades no Instagram"
      style={{
        ...base,
        color: "var(--textSub)",
        fontSize: 12,
        fontWeight: 600,
        padding: "6px 10px",
        borderRadius: 8,
        border: "1px solid var(--border)",
        background: "var(--surface)",
      }}
    >
      <InstagramIcon size={14} />
      {SITE_SOCIAL.instagramHandle}
    </a>
  );
}
