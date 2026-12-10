import {
  DEFAULT_THEME_ID,
  THEME_STORAGE_KEY,
  getTheme,
  type AppTheme,
  type ThemeTokens,
} from "./themes";

const TOKEN_TO_CSS: Record<keyof ThemeTokens, string> = {
  themeColor: "--theme-color",
  themeColorHover: "--theme-color-hover",
  themeColorMuted: "--theme-color-muted",
  background: "--background",
  foreground: "--foreground",
  card: "--card",
  cardForeground: "--card-foreground",
  popover: "--popover",
  popoverForeground: "--popover-foreground",
  primary: "--primary",
  primaryForeground: "--primary-foreground",
  secondary: "--secondary",
  secondaryForeground: "--secondary-foreground",
  muted: "--muted",
  mutedForeground: "--muted-foreground",
  accent: "--accent",
  accentForeground: "--accent-foreground",
  destructive: "--destructive",
  destructiveForeground: "--destructive-foreground",
  border: "--border",
  input: "--input",
  ring: "--ring",
  sidebar: "--sidebar",
  sidebarForeground: "--sidebar-foreground",
  sidebarPrimary: "--sidebar-primary",
  sidebarPrimaryForeground: "--sidebar-primary-foreground",
  sidebarAccent: "--sidebar-accent",
  sidebarAccentForeground: "--sidebar-accent-foreground",
  sidebarBorder: "--sidebar-border",
  sidebarRing: "--sidebar-ring",
  chart1: "--chart-1",
  chart2: "--chart-2",
  chart3: "--chart-3",
  chart4: "--chart-4",
  chart5: "--chart-5",
  radius: "--radius",
};

function writeTokens(root: HTMLElement, tokens: ThemeTokens) {
  (Object.keys(TOKEN_TO_CSS) as Array<keyof ThemeTokens>).forEach((key) => {
    root.style.setProperty(TOKEN_TO_CSS[key], tokens[key]);
  });
}

/** Apply a registered theme to `:root` and persist the choice. */
export function applyTheme(themeId?: string | null): AppTheme {
  const theme = getTheme(themeId || localStorage.getItem(THEME_STORAGE_KEY));
  const root = document.documentElement;
  writeTokens(root, theme.tokens);
  root.dataset.theme = theme.id;
  root.classList.remove("dark");
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme.id);
  } catch {
    /* ignore */
  }
  return theme;
}

/** Boot helper — call once before React render. */
export function initTheme(): AppTheme {
  const saved = (() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      return null;
    }
  })();
  return applyTheme(saved || DEFAULT_THEME_ID);
}
