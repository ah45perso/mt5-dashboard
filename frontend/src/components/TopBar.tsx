import {
  Calendar,
  Lock,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Unlock,
} from "lucide-react";
import { formatCurrency } from "../format";
import type { AccountInfo, TradeFilters } from "../types";

const PRESET_SYMBOLS = ["XAUUSD.p", "NAS100.fs", "BTCUSD"];

interface TopBarProps {
  mt5Connected: boolean;
  mt5StatusDetail: string | null;
  reconnecting: boolean;
  onReconnectMt5: () => void;
  account: AccountInfo | null;
  availableSymbols: string[];
  filters: TradeFilters;
  onFiltersChange: (next: TradeFilters) => void;
  syncing: boolean;
  syncMessage: string | null;
  onSync: () => void;
  editMode: boolean;
  onToggleEditMode: () => void;
  onResetLayout: () => void;
  onOpenStudio: () => void;
}

export function TopBar({
  mt5Connected,
  mt5StatusDetail,
  reconnecting,
  onReconnectMt5,
  account,
  availableSymbols,
  filters,
  onFiltersChange,
  syncing,
  syncMessage,
  onSync,
  editMode,
  onToggleEditMode,
  onResetLayout,
  onOpenStudio,
}: TopBarProps) {
  const currency = account?.currency ?? "USD";
  const mergedSymbols = Array.from(new Set([...PRESET_SYMBOLS, ...availableSymbols]));

  return (
    <div className="sticky top-0 z-20 px-3 pt-3">
      <header className="glass-bar px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Identité + Statut MT5 pulsant + Pilules Compte */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-xl font-mono text-sm font-bold text-slate-950 shadow-lg"
                style={{
                  background:
                    "linear-gradient(135deg, var(--accent-primary), rgba(var(--accent-rgb), 0.65))",
                  boxShadow: "0 6px 20px -6px rgba(var(--accent-rgb), 0.65)",
                }}
              >
                M5
              </div>
              <div>
                <div className="text-sm font-bold tracking-tight text-terminal-text">
                  MT5Dash
                </div>
                <div
                  className="flex items-center gap-1.5 text-[11px]"
                  title={mt5StatusDetail ?? undefined}
                >
                  <span className="relative flex h-2 w-2">
                    {mt5Connected && (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-profit opacity-75" />
                    )}
                    <span
                      className={`relative inline-flex h-2 w-2 rounded-full ${
                        mt5Connected ? "bg-profit" : "bg-loss"
                      }`}
                    />
                  </span>
                  <span className={mt5Connected ? "text-profit" : "text-loss"}>
                    {mt5Connected ? "MT5 connecté" : "MT5 déconnecté"}
                  </span>
                  {!mt5Connected && (
                    <button
                      type="button"
                      onClick={onReconnectMt5}
                      disabled={reconnecting}
                      className="ml-1 inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-terminal-text transition hover:border-accent/60 hover:text-accent disabled:opacity-50"
                      title="Forcer une reconnexion au terminal MetaTrader 5"
                    >
                      <PlugZap
                        className={`h-2.5 w-2.5 ${reconnecting ? "animate-pulse" : ""}`}
                      />
                      {reconnecting ? "..." : "Reconnecter"}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {account ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="glass-pill rounded-xl px-3 py-1">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-terminal-muted">
                    Solde
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-terminal-text">
                    {formatCurrency(account.balance, currency)}
                  </span>
                </div>
                <div className="glass-pill rounded-xl px-3 py-1">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-terminal-muted">
                    Équité
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      account.equity >= account.balance ? "text-profit" : "text-loss"
                    }`}
                  >
                    {formatCurrency(account.equity, currency)}
                  </span>
                </div>
                <div className="glass-pill hidden rounded-xl px-3 py-1 xl:block">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-terminal-muted">
                    Marge libre
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-terminal-text">
                    {formatCurrency(account.margin_free, currency)}
                  </span>
                </div>
              </div>
            ) : (
              <span className="glass-pill rounded-full px-3 py-1 text-[11px] text-terminal-muted">
                Lecture seule — ouvrez MetaTrader 5 pour lire le compte
              </span>
            )}
          </div>

          {/* Filtres + Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Sélecteur de symbole"
              value={filters.symbol}
              onChange={(e) =>
                onFiltersChange({ ...filters, symbol: e.target.value })
              }
              className="glass-input h-8 rounded-lg px-2.5 text-xs"
            >
              <option value="ALL" className="bg-slate-900 text-slate-100">
                Tous les actifs
              </option>
              {mergedSymbols.map((sym) => (
                <option key={sym} value={sym} className="bg-slate-900 text-slate-100">
                  {sym}
                </option>
              ))}
            </select>

            <div className="glass-input flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs">
              <Calendar className="h-3.5 w-3.5 text-terminal-muted" />
              <input
                type="date"
                aria-label="Date de début"
                value={filters.fromDate}
                onChange={(e) =>
                  onFiltersChange({ ...filters, fromDate: e.target.value })
                }
                className="bg-transparent font-mono tabular-nums text-xs text-terminal-text focus:outline-none"
              />
              <span className="text-terminal-muted">→</span>
              <input
                type="date"
                aria-label="Date de fin"
                value={filters.toDate}
                onChange={(e) =>
                  onFiltersChange({ ...filters, toDate: e.target.value })
                }
                className="bg-transparent font-mono tabular-nums text-xs text-terminal-text focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={onSync}
              disabled={syncing}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-slate-950 shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Sync..." : "Synchroniser MT5"}
            </button>

            <button
              type="button"
              onClick={onToggleEditMode}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
                editMode
                  ? "border-accent bg-accent/20 text-accent"
                  : "border-white/10 bg-white/[0.05] text-terminal-text hover:border-white/25"
              }`}
            >
              {editMode ? (
                <>
                  <Unlock className="h-3.5 w-3.5" />
                  Verrouiller
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Disposition
                </>
              )}
            </button>

            {editMode && (
              <button
                type="button"
                onClick={onResetLayout}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs text-terminal-muted transition hover:border-loss/60 hover:text-loss"
                title="Réinitialiser la disposition des widgets"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenStudio}
              className="glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-terminal-text transition hover:border-accent/60 hover:text-accent"
              title="Ouvrir le Studio d'interface"
            >
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              Studio
            </button>
          </div>
        </div>

        {syncMessage && (
          <div className="mt-1.5 text-right text-[11px] text-terminal-muted">
            {syncMessage}
          </div>
        )}
      </header>
    </div>
  );
}
