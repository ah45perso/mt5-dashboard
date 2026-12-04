import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_THEME_CONFIG,
  DEFAULT_VISIBLE_WIDGETS,
  type ThemeConfig,
  type WidgetId,
} from "./themeTypes";

const THEME_STORAGE_KEY = "mt5dash.theme.v1";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isValidHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function hexToRgbString(hex: string): string {
  const normalized = isValidHexColor(hex) ? hex : DEFAULT_THEME_CONFIG.accentColor;
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return `${r}, ${g}, ${b}`;
}

function sanitizeThemeConfig(raw: unknown): ThemeConfig {
  if (typeof raw !== "object" || raw === null) {
    return {
      ...DEFAULT_THEME_CONFIG,
      visibleWidgets: { ...DEFAULT_VISIBLE_WIDGETS },
    };
  }
  const obj = raw as Partial<ThemeConfig>;

  const validPresets = new Set([
    "obsidian-mesh",
    "emerald-terminal",
    "cyber-grid",
    "midnight-gold",
    "aurora-slate",
    "pure-carbon",
    "custom",
  ]);

  const mergedVisible: Record<WidgetId, boolean> = { ...DEFAULT_VISIBLE_WIDGETS };
  if (typeof obj.visibleWidgets === "object" && obj.visibleWidgets !== null) {
    for (const key of Object.keys(DEFAULT_VISIBLE_WIDGETS) as WidgetId[]) {
      const candidate = (obj.visibleWidgets as Record<string, unknown>)[key];
      if (typeof candidate === "boolean") {
        mergedVisible[key] = candidate;
      }
    }
  }

  return {
    backgroundPreset:
      typeof obj.backgroundPreset === "string" && validPresets.has(obj.backgroundPreset)
        ? obj.backgroundPreset
        : DEFAULT_THEME_CONFIG.backgroundPreset,
    bgDim:
      typeof obj.bgDim === "number" && Number.isFinite(obj.bgDim)
        ? clamp(obj.bgDim, 0, 85)
        : DEFAULT_THEME_CONFIG.bgDim,
    bgBlur:
      typeof obj.bgBlur === "number" && Number.isFinite(obj.bgBlur)
        ? clamp(obj.bgBlur, 0, 24)
        : DEFAULT_THEME_CONFIG.bgBlur,
    accentColor: isValidHexColor(obj.accentColor)
      ? obj.accentColor
      : DEFAULT_THEME_CONFIG.accentColor,
    cardOpacity:
      typeof obj.cardOpacity === "number" && Number.isFinite(obj.cardOpacity)
        ? clamp(obj.cardOpacity, 15, 90)
        : DEFAULT_THEME_CONFIG.cardOpacity,
    glassBlur:
      typeof obj.glassBlur === "number" && Number.isFinite(obj.glassBlur)
        ? clamp(obj.glassBlur, 0, 24)
        : DEFAULT_THEME_CONFIG.glassBlur,
    highlightIntensity:
      typeof obj.highlightIntensity === "number" && Number.isFinite(obj.highlightIntensity)
        ? clamp(obj.highlightIntensity, 0, 100)
        : DEFAULT_THEME_CONFIG.highlightIntensity,
    cardRadius:
      typeof obj.cardRadius === "number" && Number.isFinite(obj.cardRadius)
        ? clamp(obj.cardRadius, 8, 24)
        : DEFAULT_THEME_CONFIG.cardRadius,
    profitColor: isValidHexColor(obj.profitColor)
      ? obj.profitColor
      : DEFAULT_THEME_CONFIG.profitColor,
    lossColor: isValidHexColor(obj.lossColor)
      ? obj.lossColor
      : DEFAULT_THEME_CONFIG.lossColor,
    visibleWidgets: mergedVisible,
  };
}

function loadThemeFromStorage(): ThemeConfig {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) {
      return sanitizeThemeConfig(null);
    }
    return sanitizeThemeConfig(JSON.parse(raw));
  } catch {
    return sanitizeThemeConfig(null);
  }
}

export interface ThemeContextValue {
  theme: ThemeConfig;
  customWallpaperUrl: string | null;
  customWallpaperName: string | null;
  updateTheme: (patch: Partial<ThemeConfig>) => void;
  toggleWidget: (widgetId: WidgetId) => void;
  selectCustomWallpaper: () => Promise<boolean>;
  clearCustomWallpaper: () => Promise<void>;
  resetTheme: () => void;
  exportThemeJson: () => string;
  importThemeJson: (jsonText: string) => { ok: boolean; error?: string };
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeConfig>(() => loadThemeFromStorage());
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState<string | null>(null);
  const [customWallpaperName, setCustomWallpaperName] = useState<string | null>(null);

  // Charge le fond d'écran local sauvegardé dans userData via Electron IPC
  useEffect(() => {
    let cancelled = false;
    if (!window.mt5dash?.getWallpaper) {
      return;
    }
    window.mt5dash
      .getWallpaper()
      .then((res) => {
        if (!cancelled && res) {
          setCustomWallpaperUrl(res.dataUrl);
          setCustomWallpaperName(res.filename);
        }
      })
      .catch(() => {
        // Ignore if wallpaper is unavailable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persiste dans localStorage et applique toutes les variables CSS globales
  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
    } catch {
      // Ignore storage quota errors
    }

    const root = document.documentElement;
    const cardAlpha = (theme.cardOpacity / 100).toFixed(3);
    const strongAlpha = Math.min(0.96, theme.cardOpacity / 100 + 0.22).toFixed(3);
    const borderAlpha = (0.04 + (theme.highlightIntensity / 100) * 0.2).toFixed(3);
    const highlightAlpha = (0.02 + (theme.highlightIntensity / 100) * 0.26).toFixed(3);
    const bgDimAlpha = (theme.bgDim / 100).toFixed(3);

    root.style.setProperty("--bg-overlay", `rgba(5, 8, 15, ${bgDimAlpha})`);
    root.style.setProperty("--bg-blur", `${theme.bgBlur}px`);
    root.style.setProperty("--glass-bg", `rgba(14, 21, 36, ${cardAlpha})`);
    root.style.setProperty("--glass-bg-strong", `rgba(11, 17, 30, ${strongAlpha})`);
    root.style.setProperty("--glass-blur", `${theme.glassBlur}px`);
    root.style.setProperty("--glass-border", `rgba(255, 255, 255, ${borderAlpha})`);
    root.style.setProperty("--glass-highlight", `rgba(255, 255, 255, ${highlightAlpha})`);
    const accentRgb = hexToRgbString(theme.accentColor);
    root.style.setProperty("--accent-primary", theme.accentColor);
    root.style.setProperty("--accent-rgb", accentRgb);
    root.style.setProperty("--accent-rgb-space", accentRgb.replace(/,\s*/g, " "));
    root.style.setProperty("--card-radius", `${theme.cardRadius}px`);
    root.style.setProperty("--profit-color", theme.profitColor);
    root.style.setProperty("--loss-color", theme.lossColor);
  }, [theme]);

  const updateTheme = useCallback((patch: Partial<ThemeConfig>) => {
    setTheme((prev) => sanitizeThemeConfig({ ...prev, ...patch }));
  }, []);

  const toggleWidget = useCallback((widgetId: WidgetId) => {
    setTheme((prev) => ({
      ...prev,
      visibleWidgets: {
        ...prev.visibleWidgets,
        [widgetId]: !prev.visibleWidgets[widgetId],
      },
    }));
  }, []);

  const selectCustomWallpaper = useCallback(async (): Promise<boolean> => {
    if (!window.mt5dash?.selectWallpaper) {
      return false;
    }
    const result = await window.mt5dash.selectWallpaper();
    if (!result) {
      return false;
    }
    setCustomWallpaperUrl(result.dataUrl);
    setCustomWallpaperName(result.filename);
    setTheme((prev) => ({ ...prev, backgroundPreset: "custom" }));
    return true;
  }, []);

  const clearCustomWallpaper = useCallback(async (): Promise<void> => {
    if (window.mt5dash?.clearWallpaper) {
      await window.mt5dash.clearWallpaper();
    }
    setCustomWallpaperUrl(null);
    setCustomWallpaperName(null);
    setTheme((prev) => ({
      ...prev,
      backgroundPreset:
        prev.backgroundPreset === "custom" ? "obsidian-mesh" : prev.backgroundPreset,
    }));
  }, []);

  const resetTheme = useCallback(() => {
    setTheme({
      ...DEFAULT_THEME_CONFIG,
      visibleWidgets: { ...DEFAULT_VISIBLE_WIDGETS },
    });
  }, []);

  const exportThemeJson = useCallback((): string => {
    return JSON.stringify(theme, null, 2);
  }, [theme]);

  const importThemeJson = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(jsonText) as unknown;
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          return { ok: false, error: "Le JSON doit contenir un objet de thème valide." };
        }
        setTheme(sanitizeThemeConfig(parsed));
        return { ok: true };
      } catch {
        return { ok: false, error: "JSON invalide. Vérifiez la syntaxe du fichier." };
      }
    },
    []
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      customWallpaperUrl,
      customWallpaperName,
      updateTheme,
      toggleWidget,
      selectCustomWallpaper,
      clearCustomWallpaper,
      resetTheme,
      exportThemeJson,
      importThemeJson,
    }),
    [
      theme,
      customWallpaperUrl,
      customWallpaperName,
      updateTheme,
      toggleWidget,
      selectCustomWallpaper,
      clearCustomWallpaper,
      resetTheme,
      exportThemeJson,
      importThemeJson,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme doit être utilisé à l'intérieur de ThemeProvider.");
  }
  return ctx;
}
