"""Moteur de statistiques de trading pour MT5Dash."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Sequence
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.storage import TradeRecord


class EquityPoint(BaseModel):
    """Point chronologique de la courbe d'équité cumulée."""

    model_config = ConfigDict(frozen=True)

    timestamp: datetime
    pnl: float
    cumulative_pnl: float


class SymbolStats(BaseModel):
    """Statistiques agrégées pour un symbole donné."""

    model_config = ConfigDict(frozen=True)

    symbol: str
    total_trades: int
    net_pnl: float
    gross_profit: float
    gross_loss: float
    win_rate: float
    profit_factor: float | None
    expectancy: float
    avg_win: float
    avg_loss: float


class TradingStats(BaseModel):
    """Ensemble des statistiques calculées sur les trades fermés."""

    model_config = ConfigDict(frozen=True)

    total_trades: int
    net_pnl: float
    gross_profit: float
    gross_loss: float
    win_rate: float
    profit_factor: float | None
    expectancy: float
    avg_win: float
    avg_loss: float
    max_drawdown: float
    max_drawdown_pct: float
    best_trade: float
    worst_trade: float
    avg_planned_rr: float | None = None
    avg_realized_r: float | None = None
    total_r: float = 0.0
    equity_curve: list[EquityPoint] = Field(default_factory=list)
    by_symbol: dict[str, SymbolStats] = Field(default_factory=dict)


def _compute_profit_factor(gross_profit: float, gross_loss: float) -> float | None:
    """Calcule le profit factor sans division par zéro (None si 0 perte et profit > 0)."""
    abs_loss = abs(gross_loss)
    if abs_loss == 0.0:
        return None if gross_profit > 0.0 else 0.0
    return gross_profit / abs_loss


def _compute_symbol_stats(symbol: str, trades: Sequence[TradeRecord]) -> SymbolStats:
    total = len(trades)
    pnls = [trade.net_pnl for trade in trades]
    wins = [pnl for pnl in pnls if pnl > 0.0]
    losses = [pnl for pnl in pnls if pnl < 0.0]

    net_pnl = sum(pnls)
    gross_profit = sum(wins)
    gross_loss = sum(losses)
    win_rate = (len(wins) / total) * 100.0 if total > 0 else 0.0
    profit_factor = _compute_profit_factor(gross_profit, gross_loss)
    expectancy = net_pnl / total if total > 0 else 0.0
    avg_win = sum(wins) / len(wins) if wins else 0.0
    avg_loss = sum(losses) / len(losses) if losses else 0.0

    return SymbolStats(
        symbol=symbol,
        total_trades=total,
        net_pnl=net_pnl,
        gross_profit=gross_profit,
        gross_loss=gross_loss,
        win_rate=win_rate,
        profit_factor=profit_factor,
        expectancy=expectancy,
        avg_win=avg_win,
        avg_loss=avg_loss,
    )


def compute_stats(trades: Sequence[TradeRecord]) -> TradingStats:
    """Calcule les statistiques globales, la courbe d'équité et l'agrégation par symbole."""
    if not trades:
        return TradingStats(
            total_trades=0,
            net_pnl=0.0,
            gross_profit=0.0,
            gross_loss=0.0,
            win_rate=0.0,
            profit_factor=0.0,
            expectancy=0.0,
            avg_win=0.0,
            avg_loss=0.0,
            max_drawdown=0.0,
            max_drawdown_pct=0.0,
            best_trade=0.0,
            worst_trade=0.0,
            avg_planned_rr=None,
            avg_realized_r=None,
            total_r=0.0,
            equity_curve=[],
            by_symbol={},
        )

    ordered = sorted(trades, key=lambda t: (t.close_time, t.position_id))
    pnls = [trade.net_pnl for trade in ordered]
    wins = [pnl for pnl in pnls if pnl > 0.0]
    losses = [pnl for pnl in pnls if pnl < 0.0]

    total = len(ordered)
    net_pnl = sum(pnls)
    gross_profit = sum(wins)
    gross_loss = sum(losses)
    win_rate = (len(wins) / total) * 100.0
    profit_factor = _compute_profit_factor(gross_profit, gross_loss)
    expectancy = net_pnl / total
    avg_win = sum(wins) / len(wins) if wins else 0.0
    avg_loss = sum(losses) / len(losses) if losses else 0.0
    best_trade = max(pnls)
    worst_trade = min(pnls)

    equity_curve: list[EquityPoint] = []
    cumulative = 0.0
    peak = 0.0
    max_drawdown = 0.0
    max_drawdown_pct = 0.0

    for trade in ordered:
        cumulative += trade.net_pnl
        equity_curve.append(
            EquityPoint(
                timestamp=trade.close_time,
                pnl=trade.net_pnl,
                cumulative_pnl=cumulative,
            )
        )
        peak = max(peak, cumulative)
        drawdown = peak - cumulative
        max_drawdown = max(max_drawdown, drawdown)
        if peak > 0.0:
            drawdown_pct = (drawdown / peak) * 100.0
            max_drawdown_pct = max(max_drawdown_pct, drawdown_pct)

    grouped: dict[str, list[TradeRecord]] = defaultdict(list)
    for trade in ordered:
        grouped[trade.symbol].append(trade)

    by_symbol = {
        symbol: _compute_symbol_stats(symbol, symbol_trades)
        for symbol, symbol_trades in sorted(grouped.items())
    }

    planned_rr_values = [
        trade.planned_rr
        for trade in ordered
        if trade.planned_rr is not None
    ]
    realized_r_values = [
        trade.realized_r
        for trade in ordered
        if trade.risk_amount is not None
        and trade.risk_amount > 0.0
        and trade.realized_r is not None
    ]

    avg_planned_rr = (
        sum(planned_rr_values) / len(planned_rr_values) if planned_rr_values else None
    )
    avg_realized_r = (
        sum(realized_r_values) / len(realized_r_values) if realized_r_values else None
    )
    total_r = sum(realized_r_values) if realized_r_values else 0.0

    return TradingStats(
        total_trades=total,
        net_pnl=net_pnl,
        gross_profit=gross_profit,
        gross_loss=gross_loss,
        win_rate=win_rate,
        profit_factor=profit_factor,
        expectancy=expectancy,
        avg_win=avg_win,
        avg_loss=avg_loss,
        max_drawdown=max_drawdown,
        max_drawdown_pct=max_drawdown_pct,
        best_trade=best_trade,
        worst_trade=worst_trade,
        avg_planned_rr=avg_planned_rr,
        avg_realized_r=avg_realized_r,
        total_r=total_r,
        equity_curve=equity_curve,
        by_symbol=by_symbol,
    )
