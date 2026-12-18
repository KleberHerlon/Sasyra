export const THEME_STORAGE_KEY = "sasyra_theme_v2";

export function getInitialTheme() {
  try {
    if (typeof localStorage === "undefined") return "light";
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  try {
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.dataset.theme = next;
    }
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return next;
}
