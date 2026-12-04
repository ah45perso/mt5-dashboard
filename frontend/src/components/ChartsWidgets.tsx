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
import { useTheme } from "../theme/ThemeProvider";
import type { EquityPoint, SymbolStats } from "../types";
import { WidgetCard } from "./WidgetCard";

const FROSTED_TOOLTIP_STYLE = {
  backgroundColor: "rgba(10, 16, 29, 0.88)",
  backdropFilter: "blur(12px)",
  border: "1px solid var(--glass-border)",
  borderRadius: "12px",
  fontSize: "12px",
  boxShadow: "0 12px 30px rgba(0, 0, 0, 0.55)",
};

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
  const { theme } = useTheme();
  const strokeColor = theme.accentColor;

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
              <linearGradient id="equityAccentGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity={0.42} />
                <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid
              stroke="rgba(148, 163, 184, 0.12)"
              strokeDasharray="3 3"
              vertical={false}
            />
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
            <ReferenceLine y={0} stroke="rgba(148, 163, 184, 0.35)" strokeDasharray="3 3" />
            <Tooltip
              contentStyle={FROSTED_TOOLTIP_STYLE}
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
              strokeWidth={2.25}
              fill="url(#equityAccentGradient)"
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
  const { theme } = useTheme();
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
            <CartesianGrid
              stroke="rgba(148, 163, 184, 0.12)"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis dataKey="symbol" stroke="#64748b" tick={{ fontSize: 11 }} />
            <YAxis
              stroke="#64748b"
              tick={{ fontSize: 11 }}
              width={56}
              tickFormatter={(v: number) => `${v.toFixed(0)}`}
            />
            <ReferenceLine y={0} stroke="rgba(148, 163, 184, 0.35)" />
            <Tooltip
              contentStyle={FROSTED_TOOLTIP_STYLE}
              cursor={{ fill: "rgba(255, 255, 255, 0.04)" }}
              formatter={(value: number) => [
                formatCurrency(value, currency, true),
                "Net PnL",
              ]}
            />
            <Bar dataKey="net_pnl" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {rows.map((entry) => (
                <Cell
                  key={entry.symbol}
                  fill={entry.net_pnl >= 0 ? theme.profitColor : theme.lossColor}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </WidgetCard>
  );
}
