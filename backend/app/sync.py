"""Synchronisation MT5 et reconstitution des trades fermés depuis les deals."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime, timedelta

from pydantic import BaseModel, ConfigDict

from app.sources.base import DataSource, Deal
from app.storage import (
    Storage,
    TradeUpsert,
    compute_planned_rr,
    compute_realized_r,
    estimate_risk_amount,
)

_TRADE_DEAL_TYPES = frozenset({"BUY", "SELL"})
_ENTRY_KINDS = frozenset({"IN", "INOUT"})
_EXIT_KINDS = frozenset({"OUT", "INOUT", "OUT_BY"})

DEFAULT_SYNC_FROM = datetime(2000, 1, 1, tzinfo=UTC)


class SyncResult(BaseModel):
    """Résultat d'une synchronisation de l'historique MT5 vers SQLite."""

    model_config = ConfigDict(frozen=True)

    deals_fetched: int
    trades_synced: int


def _weighted_average_price(deals: Sequence[Deal]) -> float:
    """Calcule le prix moyen pondéré par le volume sur une liste de deals."""
    total_volume = sum(deal.volume for deal in deals)
    if total_volume <= 0.0:
        return deals[0].price
    return sum(deal.price * deal.volume for deal in deals) / total_volume


def _extract_sl_tp_from_deals(ordered: Sequence[Deal]) -> tuple[float | None, float | None]:
    initial_sl: float | None = None
    take_profit: float | None = None
    for deal in ordered:
        if initial_sl is None and deal.sl > 0.0:
            initial_sl = deal.sl
        if deal.tp > 0.0:
            take_profit = deal.tp
    return initial_sl, take_profit


def reconstruct_trades(
    deals: Sequence[Deal],
    sl_tp_by_position: Mapping[int, tuple[float | None, float | None]] | None = None,
) -> list[TradeUpsert]:
    """Regroupe les deals par position_id pour reconstituer les trades fermés complets.

    Les opérations de solde/dépôt/retrait/crédit (type hors BUY/SELL ou position_id <= 0)
    ainsi que les positions sans deal de sortie sont ignorées.
    """
    grouped: dict[int, list[Deal]] = defaultdict(list)
    for deal in deals:
        if deal.type not in _TRADE_DEAL_TYPES:
            continue
        if deal.position_id <= 0 or not deal.symbol.strip():
            continue
        grouped[deal.position_id].append(deal)

    sl_tp_lookup = sl_tp_by_position or {}
    reconstructed: list[TradeUpsert] = []
    for position_id, group in grouped.items():
        ordered = sorted(group, key=lambda d: (d.time, d.ticket))
        entry_deals = [d for d in ordered if d.entry in _ENTRY_KINDS]
        exit_deals = [d for d in ordered if d.entry in _EXIT_KINDS]

        # On ne retient que les trades complets (au moins une entrée et une sortie)
        if not entry_deals or not exit_deals:
            continue

        volume = sum(d.volume for d in entry_deals)
        open_price = _weighted_average_price(entry_deals)
        close_price = _weighted_average_price(exit_deals)
        gross_profit = sum(d.profit for d in ordered)
        swap = sum(d.swap for d in ordered)
        commission = sum(d.commission for d in ordered)
        net_pnl = gross_profit + swap + commission

        order_sl, order_tp = sl_tp_lookup.get(position_id, (None, None))
        deal_sl, deal_tp = _extract_sl_tp_from_deals(ordered)
        initial_sl = order_sl if order_sl is not None else deal_sl
        take_profit = order_tp if order_tp is not None else deal_tp

        planned_rr = compute_planned_rr(open_price, initial_sl, take_profit)
        risk_amount = estimate_risk_amount(open_price, close_price, gross_profit, initial_sl)
        realized_r = compute_realized_r(net_pnl, risk_amount)

        reconstructed.append(
            TradeUpsert(
                position_id=position_id,
                symbol=entry_deals[0].symbol,
                direction=entry_deals[0].type,
                volume=volume,
                open_time=entry_deals[0].time,
                close_time=exit_deals[-1].time,
                open_price=open_price,
                close_price=close_price,
                gross_profit=gross_profit,
                swap=swap,
                commission=commission,
                net_pnl=net_pnl,
                initial_sl=initial_sl,
                take_profit=take_profit,
                risk_amount=risk_amount,
                planned_rr=planned_rr,
                realized_r=realized_r,
            )
        )

    reconstructed.sort(key=lambda t: (t.close_time, t.position_id))
    return reconstructed


def sync_trades(
    source: DataSource,
    storage: Storage,
    from_dt: datetime | None = None,
    to_dt: datetime | None = None,
) -> SyncResult:
    """Récupère les deals depuis DataSource, reconstitue les trades et les enregistre."""
    start = from_dt if from_dt is not None else DEFAULT_SYNC_FROM
    end = to_dt if to_dt is not None else datetime.now(tz=UTC) + timedelta(days=1)

    deals = source.get_closed_deals(start, end)
    sl_tp_map = source.get_position_sl_tp(start, end)
    trades = reconstruct_trades(deals, sl_tp_by_position=sl_tp_map)
    synced = storage.upsert_trades(trades)
    return SyncResult(deals_fetched=len(deals), trades_synced=synced)
