import { Activity } from "lucide-react";
import { formatCurrency, formatDateTime, formatPrice } from "../format";
import type { Position } from "../types";
import { WidgetCard } from "./WidgetCard";

interface LivePositionsWidgetProps {
  positions: Position[];
  mt5Connected: boolean;
  currency: string;
  editMode: boolean;
}

export function LivePositionsWidget({
  positions,
  mt5Connected,
  currency,
  editMode,
}: LivePositionsWidgetProps) {
  const floatingPnl = positions.reduce((acc, p) => acc + p.profit + p.swap, 0);

  return (
    <WidgetCard
      title="Positions ouvertes en direct"
      subtitle="Rafraîchi toutes les 3 s"
      editMode={editMode}
      headerRight={
        <div className="flex items-center gap-2 text-xs">
          <Activity
            className={`h-3.5 w-3.5 ${mt5Connected ? "text-profit" : "text-terminal-muted"}`}
          />
          <span
            className={`font-mono font-semibold ${
              floatingPnl >= 0 ? "text-profit" : "text-loss"
            }`}
          >
            {formatCurrency(floatingPnl, currency, true)}
          </span>
        </div>
      }
    >
      {!mt5Connected ? (
        <div className="flex h-full items-center justify-center text-xs text-terminal-muted">
          Terminal MT5 déconnecté.
        </div>
      ) : positions.length === 0 ? (
        <div className="flex h-full items-center justify-center text-xs text-terminal-muted">
          Aucune position ouverte actuellement.
        </div>
      ) : (
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-white/10 text-[11px] uppercase text-terminal-muted">
              <th className="py-1.5 pr-3">Ticket</th>
              <th className="py-1.5 pr-3">Symbole</th>
              <th className="py-1.5 pr-3">Sens</th>
              <th className="py-1.5 pr-3 text-right">Volume</th>
              <th className="py-1.5 pr-3 text-right">Ouverture</th>
              <th className="py-1.5 pr-3 text-right">Actuel</th>
              <th className="py-1.5 pr-3 text-right">SL / TP</th>
              <th className="py-1.5 pr-3 text-right">Swap</th>
              <th className="py-1.5 pr-3 text-right">Profit</th>
              <th className="py-1.5 text-right">Ouvert le</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
            {positions.map((pos) => (
              <tr key={pos.ticket} className="transition-colors hover:bg-white/[0.04]">
                <td className="py-1.5 pr-3 text-terminal-muted">#{pos.ticket}</td>
                <td className="py-1.5 pr-3 font-sans font-semibold text-terminal-text">
                  {pos.symbol}
                </td>
                <td className="py-1.5 pr-3">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      pos.type === "BUY"
                        ? "bg-profit/15 text-profit"
                        : "bg-loss/15 text-loss"
                    }`}
                  >
                    {pos.type}
                  </span>
                </td>
                <td className="py-1.5 pr-3 text-right">{pos.volume.toFixed(2)}</td>
                <td className="py-1.5 pr-3 text-right">{formatPrice(pos.price_open)}</td>
                <td className="py-1.5 pr-3 text-right">
                  {formatPrice(pos.price_current)}
                </td>
                <td className="py-1.5 pr-3 text-right text-terminal-muted">
                  {pos.sl > 0 ? formatPrice(pos.sl) : "—"} /{" "}
                  {pos.tp > 0 ? formatPrice(pos.tp) : "—"}
                </td>
                <td className="py-1.5 pr-3 text-right text-terminal-muted">
                  {formatCurrency(pos.swap, currency, true)}
                </td>
                <td
                  className={`py-1.5 pr-3 text-right font-semibold ${
                    pos.profit >= 0 ? "text-profit" : "text-loss"
                  }`}
                >
                  {formatCurrency(pos.profit, currency, true)}
                </td>
                <td className="py-1.5 text-right font-sans text-terminal-muted">
                  {formatDateTime(pos.time)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </WidgetCard>
  );
}
