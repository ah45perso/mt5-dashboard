import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrency, formatShortDate } from "../format";
import type { EquityPoint, SymbolStats } from "../types";
import { WidgetCard } from "./WidgetCard";

interface EquityCurveWidgetProps {
  points: EquityPoint[];
  currency: string;
  editMode: boolean;
}

export function EquityCurveWidget({
  points,
  currency,
  editMode,
}: EquityCurveWidgetProps) {
  const lastValue = points.length > 0 ? points[points.length - 1].cumulative_pnl : 0;
  const strokeColor = lastValue >= 0 ? "#10b981" : "#ef4444";

  return (
    <WidgetCard
      title="Courbe d'équité"
      subtitle={`${points.length} trade(s)`}
      editMode={editMode}
    >
      {points.length === 0 ? (
        <div className="flex h-full items-center justify-center text-xs text-terminal-muted">
          Aucun trade fermé sur cette période.
        </div>
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={strokeColor} stopOpacity={0.35} />
                <stop offset="95%" stopColor={strokeColor} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="timestamp"
              tickFormatter={(value: string) => formatShortDate(value)}
              stroke="#64748b"
              tick={{ fontSize: 11 }}
              minTickGap={24}
            />
            <YAxis
              stroke="#64748b"
              tick={{ fontSize: 11 }}
              width={64}
              tickFormatter={(v: number) => `${v.toFixed(0)}`}
            />
            <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
            <Tooltip
              contentStyle={{
                backgroundColor: "#0f172a",
                borderColor: "#243047",
                borderRadius: "8px",
                fontSize: "12px",
              }}
              labelFormatter={(label: string) =>
                new Date(label).toLocaleString("fr-FR")
              }
              formatter={(value: number) => [
                formatCurrency(value, currency, true),
                "PnL cumulé",
              ]}
            />
            <Area
              type="monotone"
              dataKey="cumulative_pnl"
              stroke={strokeColor}
              strokeWidth={2}
              fill="url(#equityGradient)"
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </WidgetCard>
  );
}

interface BySymbolWidgetProps {
  bySymbol: Record<string, SymbolStats>;
  currency: string;
  editMode: boolean;
}

export function BySymbolWidget({
  bySymbol,
  currency,
  editMode,
}: BySymbolWidgetProps) {
  const rows = Object.values(bySymbol).sort((a, b) => b.net_pnl - a.net_pnl);

  return (
    <WidgetCard
      title="Répartition par actif"
      subtitle={`${rows.length} actif(s)`}
      editMode={editMode}
    >
      {rows.length === 0 ? (
        <div className="flex h-full items-center justify-center text-xs text-terminal-muted">
          Aucune donnée par actif.
        </div>
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="symbol"
              stroke="#64748b"
              tick={{ fontSize: 11 }}
            />
            <YAxis
              stroke="#64748b"
              tick={{ fontSize: 11 }}
              width={56}
              tickFormatter={(v: number) => `${v.toFixed(0)}`}
            />
            <ReferenceLine y={0} stroke="#475569" />
            <Tooltip
              contentStyle={{
                backgroundColor: "#0f172a",
                borderColor: "#243047",
                borderRadius: "8px",
                fontSize: "12px",
              }}
              formatter={(value: number) => [
                formatCurrency(value, currency, true),
                "Net PnL",
              ]}
            />
            <Bar dataKey="net_pnl" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {rows.map((entry) => (
                <Cell
                  key={entry.symbol}
                  fill={entry.net_pnl >= 0 ? "#10b981" : "#ef4444"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </WidgetCard>
  );
}
