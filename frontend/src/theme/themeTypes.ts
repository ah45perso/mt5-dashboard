export type BackgroundPresetId =
  | "obsidian-mesh"
  | "emerald-terminal"
  | "cyber-grid"
  | "midnight-gold"
  | "aurora-slate"
  | "pure-carbon"
  | "custom";

export type WidgetId =
  | "kpi-net-pnl"
  | "kpi-win-rate"
  | "kpi-profit-factor"
  | "kpi-r-multiple"
  | "kpi-expectancy"
  | "kpi-max-dd"
  | "kpi-avg-win-loss"
  | "chart-equity"
  | "chart-by-symbol"
  | "live-positions"
  | "trades-history";

export interface WidgetMeta {
  id: WidgetId;
  label: string;
  group: "KPIs" | "Graphiques" | "Tableaux";
}

export const ALL_WIDGETS: WidgetMeta[] = [
  { id: "kpi-net-pnl", label: "Net PnL", group: "KPIs" },
  { id: "kpi-win-rate", label: "Win Rate (%)", group: "KPIs" },
  { id: "kpi-profit-factor", label: "Profit Factor", group: "KPIs" },
  { id: "kpi-r-multiple", label: "R-Multiple / Total R", group: "KPIs" },
  { id: "kpi-expectancy", label: "Expectancy", group: "KPIs" },
  { id: "kpi-max-dd", label: "Max Drawdown", group: "KPIs" },
  { id: "kpi-avg-win-loss", label: "Gain / Perte moy.", group: "KPIs" },
  { id: "chart-equity", label: "Courbe d'équité", group: "Graphiques" },
  { id: "chart-by-symbol", label: "Répartition par actif", group: "Graphiques" },
  { id: "live-positions", label: "Positions ouvertes", group: "Tableaux" },
  { id: "trades-history", label: "Historique des trades", group: "Tableaux" },
];

export interface AccentPreset {
  name: string;
  hex: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { name: "Cyan Néon", hex: "#38bdf8" },
  { name: "Émeraude", hex: "#10b981" },
  { name: "Indigo", hex: "#818cf8" },
  { name: "Or", hex: "#f59e0b" },
  { name: "Corail", hex: "#fb7185" },
];

export interface ThemeConfig {
  backgroundPreset: BackgroundPresetId;
  bgDim: number; // 0 à 85 (%)
  bgBlur: number; // 0 à 24 (px)
  accentColor: string; // #RRGGBB
  cardOpacity: number; // 15 à 90 (%)
  glassBlur: number; // 0 à 24 (px)
  highlightIntensity: number; // 0 à 100 (%)
  cardRadius: number; // 8 à 24 (px)
  profitColor: string;
  lossColor: string;
  visibleWidgets: Record<WidgetId, boolean>;
}

export const DEFAULT_VISIBLE_WIDGETS: Record<WidgetId, boolean> = {
  "kpi-net-pnl": true,
  "kpi-win-rate": true,
  "kpi-profit-factor": true,
  "kpi-r-multiple": true,
  "kpi-expectancy": true,
  "kpi-max-dd": true,
  "kpi-avg-win-loss": true,
  "chart-equity": true,
  "chart-by-symbol": true,
  "live-positions": true,
  "trades-history": true,
};

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  backgroundPreset: "obsidian-mesh",
  bgDim: 22,
  bgBlur: 0,
  accentColor: "#38bdf8",
  cardOpacity: 56,
  glassBlur: 16,
  highlightIntensity: 55,
  cardRadius: 16,
  profitColor: "#10b981",
  lossColor: "#ef4444",
  visibleWidgets: { ...DEFAULT_VISIBLE_WIDGETS },
};
