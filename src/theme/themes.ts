/**
 * App theme registry.
 * Add a new entry here, then call `applyTheme("your-id")` (or set localStorage `app-theme`).
 *
 * Logo palette (procureIcon.png): bright #F28C33, mid #D9732B, deep #C45A1E
 * Default theme keeps contrast soft — not neon-bright, not dark-mode heavy.
 */

export type ThemeTokens = {
  /** Site-ops + accent hex used as `var(--theme-color)` */
  themeColor: string;
  themeColorHover: string;
  themeColorMuted: string;
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  popover: string;
  popoverForeground: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  destructive: string;
  destructiveForeground: string;
  border: string;
  input: string;
  ring: string;
  sidebar: string;
  sidebarForeground: string;
  sidebarPrimary: string;
  sidebarPrimaryForeground: string;
  sidebarAccent: string;
  sidebarAccentForeground: string;
  sidebarBorder: string;
  sidebarRing: string;
  chart1: string;
  chart2: string;
  chart3: string;
  chart4: string;
  chart5: string;
  radius: string;
};

export type AppTheme = {
  id: string;
  name: string;
  description: string;
  tokens: ThemeTokens;
};

/** Soft warm UI driven by logo oranges — easy on the eyes. */
export const procureLogoTheme: AppTheme = {
  id: "procure-logo",
  name: "Procure Logo",
  description: "Warm orange brand accents on a soft stone background",
  tokens: {
    themeColor: "#D9772B",
    themeColorHover: "#C45A1E",
    themeColorMuted: "#F2E6DA",
    background: "hsl(30, 18%, 96%)",
    foreground: "hsl(24, 12%, 18%)",
    card: "hsl(36, 30%, 99%)",
    cardForeground: "hsl(24, 12%, 18%)",
    popover: "hsl(36, 30%, 99%)",
    popoverForeground: "hsl(24, 12%, 18%)",
    primary: "hsl(24, 70%, 48%)",
    primaryForeground: "hsl(36, 40%, 98%)",
    secondary: "hsl(28, 22%, 92%)",
    secondaryForeground: "hsl(24, 14%, 28%)",
    muted: "hsl(30, 16%, 93%)",
    mutedForeground: "hsl(25, 8%, 42%)",
    accent: "hsl(28, 35%, 92%)",
    accentForeground: "hsl(24, 70%, 38%)",
    destructive: "hsl(0, 62%, 48%)",
    destructiveForeground: "hsl(0, 0%, 98%)",
    border: "hsl(30, 14%, 86%)",
    input: "hsl(30, 14%, 86%)",
    ring: "hsl(24, 70%, 48%)",
    sidebar: "hsl(32, 22%, 97%)",
    sidebarForeground: "hsl(24, 12%, 22%)",
    sidebarPrimary: "hsl(24, 70%, 48%)",
    sidebarPrimaryForeground: "hsl(0, 0%, 100%)",
    sidebarAccent: "hsl(28, 40%, 93%)",
    sidebarAccentForeground: "hsl(24, 70%, 38%)",
    sidebarBorder: "hsl(30, 14%, 88%)",
    sidebarRing: "hsl(24, 70%, 48%)",
    chart1: "hsl(24, 70%, 48%)",
    chart2: "hsl(165, 45%, 38%)",
    chart3: "hsl(40, 70%, 48%)",
    chart4: "hsl(200, 35%, 42%)",
    chart5: "hsl(350, 40%, 48%)",
    radius: "8px",
  },
};

/** Cool slate alternative — same structure for easy swapping. */
export const slateCalmTheme: AppTheme = {
  id: "slate-calm",
  name: "Slate Calm",
  description: "Neutral blue-gray surfaces with a soft teal accent",
  tokens: {
    themeColor: "#3D7A8C",
    themeColorHover: "#2F6270",
    themeColorMuted: "#E2EEF1",
    background: "hsl(210, 20%, 97%)",
    foreground: "hsl(215, 20%, 18%)",
    card: "hsl(0, 0%, 100%)",
    cardForeground: "hsl(215, 20%, 18%)",
    popover: "hsl(0, 0%, 100%)",
    popoverForeground: "hsl(215, 20%, 18%)",
    primary: "hsl(192, 38%, 40%)",
    primaryForeground: "hsl(0, 0%, 100%)",
    secondary: "hsl(210, 16%, 92%)",
    secondaryForeground: "hsl(215, 18%, 28%)",
    muted: "hsl(210, 16%, 94%)",
    mutedForeground: "hsl(215, 12%, 44%)",
    accent: "hsl(192, 25%, 92%)",
    accentForeground: "hsl(192, 40%, 28%)",
    destructive: "hsl(0, 62%, 48%)",
    destructiveForeground: "hsl(0, 0%, 98%)",
    border: "hsl(214, 18%, 88%)",
    input: "hsl(214, 18%, 88%)",
    ring: "hsl(192, 38%, 40%)",
    sidebar: "hsl(210, 22%, 97%)",
    sidebarForeground: "hsl(215, 20%, 22%)",
    sidebarPrimary: "hsl(192, 38%, 40%)",
    sidebarPrimaryForeground: "hsl(0, 0%, 100%)",
    sidebarAccent: "hsl(192, 25%, 93%)",
    sidebarAccentForeground: "hsl(192, 40%, 28%)",
    sidebarBorder: "hsl(214, 16%, 90%)",
    sidebarRing: "hsl(192, 38%, 40%)",
    chart1: "hsl(192, 38%, 40%)",
    chart2: "hsl(165, 40%, 38%)",
    chart3: "hsl(35, 55%, 48%)",
    chart4: "hsl(250, 25%, 48%)",
    chart5: "hsl(350, 35%, 48%)",
    radius: "8px",
  },
};

/** Registry — add new themes here. */
export const THEMES: Record<string, AppTheme> = {
  [procureLogoTheme.id]: procureLogoTheme,
  [slateCalmTheme.id]: slateCalmTheme,
};

export const DEFAULT_THEME_ID = procureLogoTheme.id;
export const THEME_STORAGE_KEY = "app-theme";

export function listThemes(): AppTheme[] {
  return Object.values(THEMES);
}

export function getTheme(id?: string | null): AppTheme {
  if (id && THEMES[id]) return THEMES[id];
  return THEMES[DEFAULT_THEME_ID];
}
