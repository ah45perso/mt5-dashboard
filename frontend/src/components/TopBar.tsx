import {
  Calendar,
  Lock,
  RefreshCw,
  RotateCcw,
  Unlock,
  Wifi,
  WifiOff,
} from "lucide-react";
import { formatCurrency } from "../format";
import type { AccountInfo, TradeFilters } from "../types";

const PRESET_SYMBOLS = ["XAUUSD.p", "NAS100.fs", "BTCUSD"];

interface TopBarProps {
  mt5Connected: boolean;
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
}

export function TopBar({
  mt5Connected,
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
}: TopBarProps) {
  const currency = account?.currency ?? "USD";
  const mergedSymbols = Array.from(new Set([...PRESET_SYMBOLS, ...availableSymbols]));

  return (
    <header className="sticky top-0 z-20 border-b border-terminal-border bg-terminal-panel/95 px-4 py-2.5 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Identité + Statut MT5 + Infos Compte */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 font-mono text-sm font-bold text-accent">
              M5
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-terminal-text">
                MT5Dash
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                {mt5Connected ? (
                  <>
                    <Wifi className="h-3 w-3 text-profit" />
                    <span className="text-profit">MT5 connecté</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3 text-loss" />
                    <span className="text-loss">MT5 déconnecté</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="hidden h-7 w-px bg-terminal-border md:block" />

          {account ? (
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div>
                <span className="block text-[10px] uppercase text-terminal-muted">
                  Solde
                </span>
                <span className="font-mono font-semibold text-terminal-text">
                  {formatCurrency(account.balance, currency)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase text-terminal-muted">
                  Équité
                </span>
                <span
                  className={`font-mono font-semibold ${
                    account.equity >= account.balance ? "text-profit" : "text-loss"
                  }`}
                >
                  {formatCurrency(account.equity, currency)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase text-terminal-muted">
                  Marge libre
                </span>
                <span className="font-mono font-semibold text-terminal-text">
                  {formatCurrency(account.margin_free, currency)}
                </span>
              </div>
            </div>
          ) : (
            <span className="text-xs text-terminal-muted">
              Lecture seule — ouvrez MetaTrader 5 pour lire le compte en direct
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
            className="h-8 rounded-lg border border-terminal-border bg-terminal-bg px-2.5 text-xs text-terminal-text focus:border-accent focus:outline-none"
          >
            <option value="ALL">Tous les actifs</option>
            {mergedSymbols.map((sym) => (
              <option key={sym} value={sym}>
                {sym}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 rounded-lg border border-terminal-border bg-terminal-bg px-2 py-1 text-xs">
            <Calendar className="h-3.5 w-3.5 text-terminal-muted" />
            <input
              type="date"
              aria-label="Date de début"
              value={filters.fromDate}
              onChange={(e) =>
                onFiltersChange({ ...filters, fromDate: e.target.value })
              }
              className="bg-transparent text-xs text-terminal-text focus:outline-none"
            />
            <span className="text-terminal-muted">→</span>
            <input
              type="date"
              aria-label="Date de fin"
              value={filters.toDate}
              onChange={(e) =>
                onFiltersChange({ ...filters, toDate: e.target.value })
              }
              className="bg-transparent text-xs text-terminal-text focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Synchronisation..." : "Synchroniser MT5"}
          </button>

          <button
            type="button"
            onClick={onToggleEditMode}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition ${
              editMode
                ? "border-accent bg-accent/15 text-accent"
                : "border-terminal-border bg-terminal-elevated text-terminal-text hover:border-terminal-muted"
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
                Éditer la disposition
              </>
            )}
          </button>

          {editMode && (
            <button
              type="button"
              onClick={onResetLayout}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-terminal-border bg-terminal-bg px-2.5 text-xs text-terminal-muted transition hover:border-loss/60 hover:text-terminal-text"
              title="Réinitialiser la disposition des widgets"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Réinitialiser
            </button>
          )}
        </div>
      </div>

      {syncMessage && (
        <div className="mt-1.5 text-right text-[11px] text-terminal-muted">
          {syncMessage}
        </div>
      )}
    </header>
  );
}
