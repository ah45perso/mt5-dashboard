import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Responsive, WidthProvider, type Layouts } from "react-grid-layout";
import {
  AlertTriangle,
  BarChart3,
  ExternalLink,
  Gauge,
  PlugZap,
  Scale,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { ApiError, createApiClientFromBridge, type MT5DashApiClient } from "./api";
import { BySymbolWidget, EquityCurveWidget } from "./components/ChartsWidgets";
import { KpiCard } from "./components/KpiCard";
import { LivePositionsWidget } from "./components/LivePositionsWidget";
import { ThemeStudioDrawer } from "./components/ThemeStudioDrawer";
import { TopBar } from "./components/TopBar";
import { TradeInspectorDrawer } from "./components/TradeInspectorDrawer";
import { TradesHistoryWidget } from "./components/TradesHistoryWidget";
import { formatCurrency, formatPercent } from "./format";
import { loadSavedLayouts, resetSavedLayouts, saveLayouts } from "./layout";
import { getPresetStyle } from "./theme/backgrounds";
import { useTheme } from "./theme/ThemeProvider";
import type {
  AccountInfo,
  Position,
  TradeDetail,
  TradeFilters,
  TradeRecord,
  TradingStats,
} from "./types";

const ResponsiveGridLayout = WidthProvider(Responsive);

const INITIAL_FILTERS: TradeFilters = {
  symbol: "ALL",
  fromDate: "",
  toDate: "",
};

export function App() {
  const { theme, customWallpaperUrl } = useTheme();

  const [api, setApi] = useState<MT5DashApiClient | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const [mt5Connected, setMt5Connected] = useState(false);
  const [mt5Installed, setMt5Installed] = useState(true);
  const [dismissedInstallBanner, setDismissedInstallBanner] = useState(false);
  const [mt5StatusDetail, setMt5StatusDetail] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const [stats, setStats] = useState<TradingStats | null>(null);

  const [filters, setFilters] = useState<TradeFilters>(INITIAL_FILTERS);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const pollInFlightRef = useRef(false);
  const wasConnectedRef = useRef(false);
  const filtersRef = useRef<TradeFilters>(filters);
  filtersRef.current = filters;

  const [editMode, setEditMode] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [layouts, setLayouts] = useState<Layouts>(() => loadSavedLayouts());
  const [selectedPositionId, setSelectedPositionId] = useState<number | null>(null);

  // Initialisation du client API via le bridge Electron
  useEffect(() => {
    let cancelled = false;
    createApiClientFromBridge()
      .then((client) => {
        if (!cancelled) {
          setApi(client);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setBootError(
            err instanceof Error ? err.message : "Erreur de connexion au backend."
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Chargement des trades fermés et des statistiques
  const refreshTradesAndStats = useCallback(
    async (client: MT5DashApiClient, activeFilters: TradeFilters) => {
      try {
        const [nextTrades, nextStats] = await Promise.all([
          client.getTrades(activeFilters),
          client.getStats(activeFilters),
        ]);
        setTrades(nextTrades);
        setStats(nextStats);
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          setSyncMessage(err.message);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!api) {
      return;
    }
    void refreshTradesAndStats(api, filters);
  }, [api, filters, refreshTradesAndStats]);

  // Rafraîchissement en direct du compte et des positions toutes les 3 secondes
  // + synchronisation automatique dès qu'une reconnexion MT5 est détectée
  useEffect(() => {
    if (!api) {
      return;
    }

    let cancelled = false;
    const pollLive = async () => {
      if (pollInFlightRef.current) {
        return;
      }
      pollInFlightRef.current = true;
      try {
        const [acc, pos] = await Promise.all([
          api.getAccount(),
          api.getPositions(),
        ]);
        if (!cancelled) {
          const justConnected = !wasConnectedRef.current;
          wasConnectedRef.current = true;
          setAccount(acc);
          setPositions(pos);
          setMt5Connected(true);
          setMt5Installed(true);
          setMt5StatusDetail(`Connecté à ${acc.server} (${acc.name})`);

          if (justConnected) {
            try {
              const res = await api.syncTrades();
              if (!cancelled) {
                await refreshTradesAndStats(api, filtersRef.current);
                setSyncMessage(
                  `MT5 connecté — synchronisation auto : ${res.trades_synced} trade(s).`
                );
              }
            } catch {
              // Ignore transient auto-sync errors
            }
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          wasConnectedRef.current = false;
          setMt5Connected(false);
          setAccount(null);
          setPositions([]);
          try {
            const status = await api.getMt5Status();
            if (!cancelled) {
              setMt5Installed(status.terminal_installed);
              setMt5StatusDetail(status.last_error);
            }
          } catch {
            if (!cancelled) {
              if (err instanceof ApiError) {
                setMt5StatusDetail(err.message);
              } else {
                setMt5StatusDetail(
                  "Connexion au backend local en cours de rétablissement..."
                );
              }
            }
          }
        }
      } finally {
        pollInFlightRef.current = false;
      }
    };

    void pollLive();
    const timer = window.setInterval(() => {
      void pollLive();
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [api, refreshTradesAndStats]);

  const handleReconnectMt5 = async () => {
    if (!api || reconnecting) {
      return;
    }
    setReconnecting(true);
    setSyncMessage(null);
    try {
      const status = await api.reconnectMt5();
      if (status.connected) {
        const [acc, pos, syncRes] = await Promise.all([
          api.getAccount(),
          api.getPositions(),
          api.syncTrades(),
        ]);
        wasConnectedRef.current = true;
        setAccount(acc);
        setPositions(pos);
        setMt5Connected(true);
        setMt5Installed(true);
        setMt5StatusDetail(`Connecté à ${acc.server} (${acc.name})`);
        await refreshTradesAndStats(api, filters);
        setSyncMessage(
          `Reconnexion MT5 réussie : ${syncRes.trades_synced} trade(s) synchronisé(s).`
        );
      } else {
        setMt5Connected(false);
        setMt5Installed(status.terminal_installed);
        setMt5StatusDetail(status.last_error ?? "Terminal MT5 introuvable ou déconnecté.");
        setSyncMessage(
          status.last_error ?? "Impossible de joindre MetaTrader 5. Vérifiez que le terminal est ouvert."
        );
      }
    } catch (err: unknown) {
      setSyncMessage(
        err instanceof Error ? err.message : "Échec de la reconnexion MT5."
      );
    } finally {
      setReconnecting(false);
    }
  };

  const handleSync = async () => {
    if (!api) {
      return;
    }
    setSyncing(true);
    setSyncMessage(null);
    try {
      const result = await api.syncTrades();
      await refreshTradesAndStats(api, filters);
      setMt5Connected(true);
      setSyncMessage(
        `Synchronisation terminée : ${result.trades_synced} trade(s) mis à jour (${result.deals_fetched} deals lus).`
      );
    } catch (err: unknown) {
      setSyncMessage(
        err instanceof Error ? err.message : "Erreur de synchronisation MT5."
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleLayoutChange = (_current: unknown, allLayouts: Layouts) => {
    setLayouts(allLayouts);
    saveLayouts(allLayouts);
  };

  const handleResetLayout = () => {
    setLayouts(resetSavedLayouts());
  };

  const handleTradeUpdated = (updated: TradeDetail) => {
    setTrades((prev) =>
      prev.map((t) =>
        t.position_id === updated.position_id
          ? {
              ...t,
              notes: updated.notes,
              tags: updated.tags,
              initial_sl: updated.initial_sl,
              take_profit: updated.take_profit,
              risk_amount: updated.risk_amount,
              planned_rr: updated.planned_rr,
              realized_r: updated.realized_r,
            }
          : t
      )
    );
    if (api) {
      void refreshTradesAndStats(api, filters);
    }
  };

  const availableSymbols = useMemo(
    () => Array.from(new Set(trades.map((t) => t.symbol))).sort(),
    [trades]
  );

  const backgroundStyle = useMemo<CSSProperties>(() => {
    const baseStyle: CSSProperties =
      theme.backgroundPreset === "custom" && customWallpaperUrl
        ? {
            backgroundColor: "#060911",
            backgroundImage: `url("${customWallpaperUrl}")`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
          }
        : getPresetStyle(theme.backgroundPreset);

    return {
      ...baseStyle,
      filter: theme.bgBlur > 0 ? `blur(${theme.bgBlur}px)` : undefined,
      transform: theme.bgBlur > 0 ? "scale(1.05)" : undefined,
    };
  }, [theme.backgroundPreset, theme.bgBlur, customWallpaperUrl]);

  const currency = account?.currency ?? "USD";
  const v = theme.visibleWidgets;

  const profitFactorDisplay =
    stats === null
      ? "—"
      : stats.profit_factor === null
        ? "∞"
        : stats.profit_factor.toFixed(2);

  const formatRValue = (val: number): string =>
    `${val > 0 ? "+" : ""}${val.toFixed(2)}R`;

  const rMultipleValue =
    stats === null || stats.avg_realized_r === null
      ? "—"
      : `${formatRValue(stats.avg_realized_r)} / ${formatRValue(stats.total_r)}`;

  const plannedRrSubtext =
    stats?.avg_planned_rr !== null && stats?.avg_planned_rr !== undefined
      ? `R:R prévu moy. : 1:${stats.avg_planned_rr.toFixed(2)}`
      : "R:R prévu moy. : —";

  return (
    <div className="relative min-h-full text-terminal-text">
      {/* Couche d'arrière-plan 100 % locale (preset CSS/SVG ou image userData) */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="h-full w-full transition-[filter,transform] duration-300"
          style={backgroundStyle}
        />
        <div
          className="absolute inset-0 transition-colors duration-200"
          style={{ backgroundColor: "var(--bg-overlay)" }}
        />
      </div>

      {/* Contenu principal au-dessus du fond */}
      <div className="relative z-10 flex min-h-screen flex-col">
        {bootError ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="glass-card max-w-md p-6 text-center">
              <AlertTriangle className="mx-auto h-8 w-8 text-loss" />
              <h1 className="mt-3 text-base font-bold text-terminal-text">
                Backend local indisponible
              </h1>
              <p className="mt-2 text-xs text-terminal-muted">{bootError}</p>
            </div>
          </div>
        ) : !api ? (
          <div className="flex flex-1 items-center justify-center text-sm text-terminal-muted">
            Connexion au backend local sécurisé...
          </div>
        ) : (
          <>
            <TopBar
              mt5Connected={mt5Connected}
              mt5StatusDetail={mt5StatusDetail}
              reconnecting={reconnecting}
              onReconnectMt5={() => void handleReconnectMt5()}
              account={account}
              availableSymbols={availableSymbols}
              filters={filters}
              onFiltersChange={setFilters}
              syncing={syncing}
              syncMessage={syncMessage}
              onSync={() => void handleSync()}
              editMode={editMode}
              onToggleEditMode={() => setEditMode((prev) => !prev)}
              onResetLayout={handleResetLayout}
              onOpenStudio={() => setStudioOpen(true)}
            />

            {!mt5Connected && !mt5Installed && !dismissedInstallBanner && (
              <div className="px-3 pt-2.5">
                <div className="glass-card flex flex-wrap items-center justify-between gap-3 border-amber-400/40 px-4 py-3 text-xs">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-400">
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="font-semibold text-terminal-text">
                        MetaTrader 5 n&apos;est pas détecté sur cet ordinateur
                      </div>
                      <p className="text-[11px] text-terminal-muted">
                        Installez et ouvrez le terminal MetaTrader 5 Windows pour lire vos
                        statistiques en lecture seule.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void window.mt5dash?.openMt5DownloadPage()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-slate-950 transition hover:brightness-110"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Télécharger MetaTrader 5
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReconnectMt5()}
                      disabled={reconnecting}
                      className="glass-pill inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-terminal-text transition hover:border-accent/60 hover:text-accent disabled:opacity-50"
                    >
                      <PlugZap className="h-3.5 w-3.5" />
                      {reconnecting ? "Recherche..." : "J'ai installé MT5"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDismissedInstallBanner(true)}
                      aria-label="Fermer l'alerte"
                      className="rounded-lg p-1.5 text-terminal-muted hover:bg-white/10 hover:text-terminal-text"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            <main className="flex-1 p-3">
              <ResponsiveGridLayout
                className="layout"
                layouts={layouts}
                breakpoints={{ lg: 1200, md: 900, sm: 600 }}
                cols={{ lg: 12, md: 10, sm: 6 }}
                rowHeight={48}
                margin={[12, 12]}
                isDraggable={editMode}
                isResizable={editMode}
                draggableHandle=".widget-drag-handle"
                onLayoutChange={handleLayoutChange}
              >
                {v["kpi-net-pnl"] && (
                  <div key="kpi-net-pnl">
                    <KpiCard
                      label="Net PnL"
                      value={formatCurrency(stats?.net_pnl ?? 0, currency, true)}
                      subtext={`${stats?.total_trades ?? 0} trade(s) clôturé(s)`}
                      tone={(stats?.net_pnl ?? 0) >= 0 ? "profit" : "loss"}
                      icon={<TrendingUp className="h-4 w-4" />}
                      editMode={editMode}
                    />
                  </div>
                )}

                {v["kpi-win-rate"] && (
                  <div key="kpi-win-rate">
                    <KpiCard
                      label="Win Rate"
                      value={formatPercent(stats?.win_rate ?? 0)}
                      subtext={`Best: ${formatCurrency(stats?.best_trade ?? 0, currency, true)}`}
                      tone={(stats?.win_rate ?? 0) >= 50 ? "profit" : "neutral"}
                      icon={<Target className="h-4 w-4" />}
                      editMode={editMode}
                    />
                  </div>
                )}

                {v["kpi-profit-factor"] && (
                  <div key="kpi-profit-factor">
                    <KpiCard
                      label="Profit Factor"
                      value={profitFactorDisplay}
                      subtext={`Brut +${(stats?.gross_profit ?? 0).toFixed(0)} / ${(stats?.gross_loss ?? 0).toFixed(0)}`}
                      tone={
                        stats?.profit_factor === null ||
                        (stats?.profit_factor ?? 0) >= 1.5
                          ? "profit"
                          : (stats?.profit_factor ?? 0) >= 1
                            ? "accent"
                            : "loss"
                      }
                      icon={<Scale className="h-4 w-4" />}
                      editMode={editMode}
                    />
                  </div>
                )}

                {v["kpi-r-multiple"] && (
                  <div key="kpi-r-multiple">
                    <KpiCard
                      label="R-Multiple moy. / Total R"
                      value={rMultipleValue}
                      subtext={plannedRrSubtext}
                      tone={
                        stats?.avg_realized_r === null ||
                        stats?.avg_realized_r === undefined
                          ? "neutral"
                          : stats.total_r >= 0
                            ? "profit"
                            : "loss"
                      }
                      icon={<Gauge className="h-4 w-4" />}
                      editMode={editMode}
                    />
                  </div>
                )}

                {v["kpi-expectancy"] && (
                  <div key="kpi-expectancy">
                    <KpiCard
                      label="Expectancy"
                      value={formatCurrency(stats?.expectancy ?? 0, currency, true)}
                      subtext="Espérance moyenne / trade"
                      tone={(stats?.expectancy ?? 0) >= 0 ? "profit" : "loss"}
                      icon={<BarChart3 className="h-4 w-4" />}
                      editMode={editMode}
                    />
                  </div>
                )}

                {v["kpi-max-dd"] && (
                  <div key="kpi-max-dd">
                    <KpiCard
                      label="Max Drawdown"
                      value={formatCurrency(-(stats?.max_drawdown ?? 0), currency)}
                      subtext={`${formatPercent(stats?.max_drawdown_pct ?? 0)} du pic`}
                      tone={(stats?.max_drawdown ?? 0) > 0 ? "loss" : "neutral"}
                      icon={<TrendingDown className="h-4 w-4" />}
                      editMode={editMode}
                    />
                  </div>
                )}

                {v["kpi-avg-win-loss"] && (
                  <div key="kpi-avg-win-loss">
                    <KpiCard
                      label="Gain / Perte moy."
                      value={`+${(stats?.avg_win ?? 0).toFixed(2)} / ${(stats?.avg_loss ?? 0).toFixed(2)}`}
                      subtext={`Pire trade: ${formatCurrency(stats?.worst_trade ?? 0, currency, true)}`}
                      tone="accent"
                      icon={<Scale className="h-4 w-4" />}
                      editMode={editMode}
                    />
                  </div>
                )}

                {v["chart-equity"] && (
                  <div key="chart-equity">
                    <EquityCurveWidget
                      points={stats?.equity_curve ?? []}
                      currency={currency}
                      editMode={editMode}
                    />
                  </div>
                )}

                {v["chart-by-symbol"] && (
                  <div key="chart-by-symbol">
                    <BySymbolWidget
                      bySymbol={stats?.by_symbol ?? {}}
                      currency={currency}
                      editMode={editMode}
                    />
                  </div>
                )}

                {v["live-positions"] && (
                  <div key="live-positions">
                    <LivePositionsWidget
                      positions={positions}
                      mt5Connected={mt5Connected}
                      currency={currency}
                      editMode={editMode}
                    />
                  </div>
                )}

                {v["trades-history"] && (
                  <div key="trades-history">
                    <TradesHistoryWidget
                      trades={trades}
                      currency={currency}
                      selectedPositionId={selectedPositionId}
                      onSelectTrade={(posId) => setSelectedPositionId(posId)}
                      editMode={editMode}
                    />
                  </div>
                )}
              </ResponsiveGridLayout>
            </main>

            <TradeInspectorDrawer
              api={api}
              positionId={selectedPositionId}
              currency={currency}
              onClose={() => setSelectedPositionId(null)}
              onTradeUpdated={handleTradeUpdated}
            />

            <ThemeStudioDrawer
              open={studioOpen}
              onClose={() => setStudioOpen(false)}
              onResetLayout={handleResetLayout}
            />
          </>
        )}
      </div>
    </div>
  );
}
