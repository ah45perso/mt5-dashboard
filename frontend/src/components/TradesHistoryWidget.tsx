import { useMemo, useState } from "react";
import { ArrowUpDown, Search, StickyNote } from "lucide-react";
import { formatCurrency, formatDateTime, formatPrice } from "../format";
import type { TradeRecord } from "../types";
import { WidgetCard } from "./WidgetCard";

type SortField = "close_time" | "symbol" | "volume" | "net_pnl" | "realized_r";

interface TradesHistoryWidgetProps {
  trades: TradeRecord[];
  currency: string;
  selectedPositionId: number | null;
  onSelectTrade: (positionId: number) => void;
  editMode: boolean;
}

export function TradesHistoryWidget({
  trades,
  currency,
  selectedPositionId,
  onSelectTrade,
  editMode,
}: TradesHistoryWidgetProps) {
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("close_time");
  const [sortDesc, setSortDesc] = useState(true);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc((prev) => !prev);
    } else {
      setSortField(field);
      setSortDesc(true);
    }
  };

  const filteredTrades = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? trades.filter(
          (t) =>
            t.symbol.toLowerCase().includes(q) ||
            String(t.position_id).includes(q) ||
            t.notes.toLowerCase().includes(q) ||
            t.tags.some((tag) => tag.toLowerCase().includes(q))
        )
      : [...trades];

    list.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "close_time":
          cmp = a.close_time.localeCompare(b.close_time);
          break;
        case "symbol":
          cmp = a.symbol.localeCompare(b.symbol);
          break;
        case "volume":
          cmp = a.volume - b.volume;
          break;
        case "net_pnl":
          cmp = a.net_pnl - b.net_pnl;
          break;
        case "realized_r":
          cmp = (a.realized_r ?? -Infinity) - (b.realized_r ?? -Infinity);
          break;
      }
      return sortDesc ? -cmp : cmp;
    });
    return list;
  }, [trades, search, sortField, sortDesc]);

  return (
    <WidgetCard
      title="Historique des trades fermés"
      subtitle={`${filteredTrades.length} / ${trades.length}`}
      editMode={editMode}
      headerRight={
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-terminal-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher symbole, tag, note..."
            className="h-7 w-52 rounded-md border border-terminal-border bg-terminal-bg pl-7 pr-2 text-xs text-terminal-text placeholder:text-terminal-muted/70 focus:border-accent focus:outline-none"
          />
        </div>
      }
    >
      {filteredTrades.length === 0 ? (
        <div className="flex h-full items-center justify-center text-xs text-terminal-muted">
          Aucun trade correspondant.
        </div>
      ) : (
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-terminal-border text-[11px] uppercase text-terminal-muted">
              <th className="py-1.5 pr-3">ID</th>
              <th className="py-1.5 pr-3">
                <button
                  type="button"
                  onClick={() => toggleSort("symbol")}
                  className="inline-flex items-center gap-1 hover:text-terminal-text"
                >
                  Symbole <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="py-1.5 pr-3">Sens</th>
              <th className="py-1.5 pr-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort("volume")}
                  className="inline-flex items-center gap-1 hover:text-terminal-text"
                >
                  Volume <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="py-1.5 pr-3 text-right">Entrée / Sortie</th>
              <th className="py-1.5 pr-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort("net_pnl")}
                  className="inline-flex items-center gap-1 hover:text-terminal-text"
                >
                  Net PnL <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="py-1.5 pr-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort("realized_r")}
                  className="inline-flex items-center gap-1 hover:text-terminal-text"
                >
                  R <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="py-1.5 pr-3">Tags</th>
              <th className="py-1.5 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort("close_time")}
                  className="inline-flex items-center gap-1 hover:text-terminal-text"
                >
                  Clôture <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-terminal-border/50">
            {filteredTrades.map((trade) => {
              const isSelected = selectedPositionId === trade.position_id;
              return (
                <tr
                  key={trade.position_id}
                  onClick={() => onSelectTrade(trade.position_id)}
                  className={`cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-accent/15"
                      : "hover:bg-terminal-elevated/70"
                  }`}
                >
                  <td className="py-2 pr-3 font-mono text-terminal-muted">
                    #{trade.position_id}
                  </td>
                  <td className="py-2 pr-3 font-semibold text-terminal-text">
                    {trade.symbol}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        trade.direction === "BUY"
                          ? "bg-profit/15 text-profit"
                          : "bg-loss/15 text-loss"
                      }`}
                    >
                      {trade.direction}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-right font-mono">
                    {trade.volume.toFixed(2)}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono text-terminal-muted">
                    {formatPrice(trade.open_price)} → {formatPrice(trade.close_price)}
                  </td>
                  <td
                    className={`py-2 pr-3 text-right font-mono font-semibold ${
                      trade.net_pnl >= 0 ? "text-profit" : "text-loss"
                    }`}
                  >
                    {formatCurrency(trade.net_pnl, currency, true)}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono">
                    {trade.realized_r === null ? (
                      <span className="text-terminal-muted">—</span>
                    ) : (
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-bold ${
                          trade.realized_r > 0
                            ? "bg-profit/15 text-profit"
                            : trade.realized_r < 0
                              ? "bg-loss/15 text-loss"
                              : "bg-terminal-elevated text-terminal-muted"
                        }`}
                      >
                        {trade.realized_r > 0 ? "+" : ""}
                        {trade.realized_r.toFixed(2)}R
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <div className="flex flex-wrap items-center gap-1">
                      {trade.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-terminal-elevated px-1.5 py-0.5 text-[10px] text-accent"
                        >
                          {tag}
                        </span>
                      ))}
                      {trade.notes.trim().length > 0 && (
                        <StickyNote className="h-3.5 w-3.5 text-amber-400" />
                      )}
                    </div>
                  </td>
                  <td className="py-2 text-right text-terminal-muted">
                    {formatDateTime(trade.close_time)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </WidgetCard>
  );
}
