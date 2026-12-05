export interface BackendConfig {
  baseUrl: string;
  token: string;
}

export interface WallpaperResult {
  dataUrl: string;
  filename: string;
}

export interface MT5DashBridge {
  getBackendConfig: () => Promise<BackendConfig>;
  selectWallpaper: () => Promise<WallpaperResult | null>;
  getWallpaper: () => Promise<WallpaperResult | null>;
  clearWallpaper: () => Promise<void>;
  openMt5DownloadPage: () => Promise<void>;
}

declare global {
  interface Window {
    mt5dash?: MT5DashBridge;
  }
}

export interface ConnectionStatus {
  connected: boolean;
  terminal_installed: boolean;
  terminal_running: boolean;
  company: string;
  terminal_name: string;
  terminal_path: string;
  last_error: string | null;
  last_connected_at: string | null;
  reconnect_attempts: number;
}

export interface AccountInfo {
  login: number;
  name: string;
  server: string;
  currency: string;
  balance: number;
  equity: number;
  margin: number;
  margin_free: number;
  profit: number;
  leverage: number;
}

export interface Position {
  ticket: number;
  symbol: string;
  type: string;
  volume: number;
  price_open: number;
  price_current: number;
  sl: number;
  tp: number;
  profit: number;
  swap: number;
  time: string;
  magic: number;
  comment: string;
}

export interface ScreenshotRecord {
  id: string;
  position_id: number;
  filename: string;
  caption: string;
  created_at: string;
}

export interface TradeRecord {
  position_id: number;
  symbol: string;
  direction: string;
  volume: number;
  open_time: string;
  close_time: string;
  open_price: number;
  close_price: number;
  gross_profit: number;
  swap: number;
  commission: number;
  net_pnl: number;
  notes: string;
  tags: string[];
  initial_sl: number | null;
  take_profit: number | null;
  risk_amount: number | null;
  planned_rr: number | null;
  realized_r: number | null;
}

export interface TradeRiskUpdate {
  initial_sl?: number | null;
  take_profit?: number | null;
  risk_amount?: number | null;
}

export interface TradeDetail extends TradeRecord {
  screenshots: ScreenshotRecord[];
}

export interface SyncResult {
  deals_fetched: number;
  trades_synced: number;
}

export interface EquityPoint {
  timestamp: string;
  pnl: number;
  cumulative_pnl: number;
}

export interface SymbolStats {
  symbol: string;
  total_trades: number;
  net_pnl: number;
  gross_profit: number;
  gross_loss: number;
  win_rate: number;
  profit_factor: number | null;
  expectancy: number;
  avg_win: number;
  avg_loss: number;
}

export interface TradingStats {
  total_trades: number;
  net_pnl: number;
  gross_profit: number;
  gross_loss: number;
  win_rate: number;
  profit_factor: number | null;
  expectancy: number;
  avg_win: number;
  avg_loss: number;
  max_drawdown: number;
  max_drawdown_pct: number;
  best_trade: number;
  worst_trade: number;
  avg_planned_rr: number | null;
  avg_realized_r: number | null;
  total_r: number;
  equity_curve: EquityPoint[];
  by_symbol: Record<string, SymbolStats>;
}

export interface TradeFilters {
  symbol: string;
  fromDate: string;
  toDate: string;
}
