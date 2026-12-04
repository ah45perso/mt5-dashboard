import type { Layout, Layouts } from "react-grid-layout";

export const LAYOUT_STORAGE_KEY = "mt5dash.dashboard.layouts.v1";

export const DEFAULT_LG_LAYOUT: Layout[] = [
  { i: "kpi-net-pnl", x: 0, y: 0, w: 2, h: 2, minW: 2, minH: 2 },
  { i: "kpi-win-rate", x: 2, y: 0, w: 2, h: 2, minW: 2, minH: 2 },
  { i: "kpi-profit-factor", x: 4, y: 0, w: 2, h: 2, minW: 2, minH: 2 },
  { i: "kpi-expectancy", x: 6, y: 0, w: 2, h: 2, minW: 2, minH: 2 },
  { i: "kpi-max-dd", x: 8, y: 0, w: 2, h: 2, minW: 2, minH: 2 },
  { i: "kpi-avg-win-loss", x: 10, y: 0, w: 2, h: 2, minW: 2, minH: 2 },
  { i: "chart-equity", x: 0, y: 2, w: 8, h: 6, minW: 4, minH: 4 },
  { i: "chart-by-symbol", x: 8, y: 2, w: 4, h: 6, minW: 3, minH: 4 },
  { i: "live-positions", x: 0, y: 8, w: 12, h: 5, minW: 4, minH: 3 },
  { i: "trades-history", x: 0, y: 13, w: 12, h: 8, minW: 6, minH: 5 },
];

export const DEFAULT_MD_LAYOUT: Layout[] = [
  { i: "kpi-net-pnl", x: 0, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
  { i: "kpi-win-rate", x: 3, y: 0, w: 3, h: 2, minW: 2, minH: 2 },
  { i: "kpi-profit-factor", x: 6, y: 0, w: 4, h: 2, minW: 2, minH: 2 },
  { i: "kpi-expectancy", x: 0, y: 2, w: 3, h: 2, minW: 2, minH: 2 },
  { i: "kpi-max-dd", x: 3, y: 2, w: 3, h: 2, minW: 2, minH: 2 },
  { i: "kpi-avg-win-loss", x: 6, y: 2, w: 4, h: 2, minW: 2, minH: 2 },
  { i: "chart-equity", x: 0, y: 4, w: 6, h: 6, minW: 4, minH: 4 },
  { i: "chart-by-symbol", x: 6, y: 4, w: 4, h: 6, minW: 3, minH: 4 },
  { i: "live-positions", x: 0, y: 10, w: 10, h: 5, minW: 4, minH: 3 },
  { i: "trades-history", x: 0, y: 15, w: 10, h: 8, minW: 6, minH: 5 },
];

export function getDefaultLayouts(): Layouts {
  return {
    lg: DEFAULT_LG_LAYOUT.map((item) => ({ ...item })),
    md: DEFAULT_MD_LAYOUT.map((item) => ({ ...item })),
  };
}

export function loadSavedLayouts(): Layouts {
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) {
      return getDefaultLayouts();
    }
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === "object" && parsed !== null && "lg" in parsed) {
      return parsed as Layouts;
    }
  } catch {
    // Fallback to default layout on corrupted storage
  }
  return getDefaultLayouts();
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
