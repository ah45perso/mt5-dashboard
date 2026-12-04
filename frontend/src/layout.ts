import type { Layout, Layouts } from "react-grid-layout";

export const LAYOUT_STORAGE_KEY = "mt5dash.dashboard.layouts.v1";

export const DEFAULT_LG_LAYOUT: Layout[] = [
  { i: "kpi-net-pnl", x: 0, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
  { i: "kpi-win-rate", x: 3, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
  { i: "kpi-profit-factor", x: 6, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
  { i: "kpi-r-multiple", x: 9, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
  { i: "kpi-expectancy", x: 0, y: 2, w: 4, h: 2, minW: 2, minH: 2 },
  { i: "kpi-max-dd", x: 4, y: 2, w: 4, h: 2, minW: 2, minH: 2 },
  { i: "kpi-avg-win-loss", x: 8, y: 2, w: 4, h: 2, minW: 2, minH: 2 },
  { i: "chart-equity", x: 0, y: 4, w: 8, h: 6, minW: 4, minH: 4 },
  { i: "chart-by-symbol", x: 8, y: 4, w: 4, h: 6, minW: 3, minH: 4 },
  { i: "live-positions", x: 0, y: 10, w: 12, h: 5, minW: 4, minH: 3 },
  { i: "trades-history", x: 0, y: 15, w: 12, h: 8, minW: 6, minH: 5 },
];

export const DEFAULT_MD_LAYOUT: Layout[] = [
  { i: "kpi-net-pnl", x: 0, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
  { i: "kpi-win-rate", x: 3, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
  { i: "kpi-profit-factor", x: 6, y: 0, w: 4, h: 2, minW: 2, minH: 2 },
  { i: "kpi-r-multiple", x: 0, y: 2, w: 5, h: 2, minW: 2, minH: 2 },
  { i: "kpi-expectancy", x: 5, y: 2, w: 5, h: 2, minW: 2, minH: 2 },
  { i: "kpi-max-dd", x: 0, y: 4, w: 5, h: 2, minW: 2, minH: 2 },
  { i: "kpi-avg-win-loss", x: 5, y: 4, w: 5, h: 2, minW: 2, minH: 2 },
  { i: "chart-equity", x: 0, y: 6, w: 6, h: 6, minW: 4, minH: 4 },
  { i: "chart-by-symbol", x: 6, y: 6, w: 4, h: 6, minW: 3, minH: 4 },
  { i: "live-positions", x: 0, y: 12, w: 10, h: 5, minW: 4, minH: 3 },
  { i: "trades-history", x: 0, y: 17, w: 10, h: 8, minW: 6, minH: 5 },
];

export function getDefaultLayouts(): Layouts {
  return {
    lg: DEFAULT_LG_LAYOUT.map((item) => ({ ...item })),
    md: DEFAULT_MD_LAYOUT.map((item) => ({ ...item })),
  };
}

function mergeMissingItems(saved: Layout[], defaults: Layout[]): Layout[] {
  const existingKeys = new Set(saved.map((item) => item.i));
  const missing = defaults
    .filter((item) => !existingKeys.has(item.i))
    .map((item) => ({ ...item }));
  return [...saved, ...missing];
}

export function loadSavedLayouts(): Layouts {
  const defaults = getDefaultLayouts();
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === "object" && parsed !== null && "lg" in parsed) {
      const saved = parsed as Layouts;
      return {
        ...saved,
        lg: mergeMissingItems(saved.lg ?? [], defaults.lg),
        md: mergeMissingItems(saved.md ?? [], defaults.md),
      };
    }
  } catch {
    // Fallback to default layout on corrupted storage
  }
  return defaults;
}

export function saveLayouts(layouts: Layouts): void {
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layouts));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetSavedLayouts(): Layouts {
  try {
    window.localStorage.removeItem(LAYOUT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  return getDefaultLayouts();
}
