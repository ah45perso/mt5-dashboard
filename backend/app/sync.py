"""Synchronisation MT5 et reconstitution des trades fermés depuis les deals."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from pydantic import BaseModel, ConfigDict

from app.sources.base import DataSource, Deal
from app.storage import Storage, TradeUpsert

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


def reconstruct_trades(deals: Sequence[Deal]) -> list[TradeUpsert]:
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

    reconstructed: list[TradeUpsert] = []
    for position_id, group in grouped.items():
        ordered = sorted(group, key=lambda d: (d.time, d.ticket))
        entry_deals = [d for d in ordered if d.entry in _ENTRY_KINDS]
        exit_deals = [d for d in ordered if d.entry in _EXIT_KINDS]

        # On ne retient que les trades complets (au moins une entrée et une sortie)
        if not entry_deals or not exit_deals:
            continue

        volume = sum(d.volume for d in entry_deals)
        gross_profit = sum(d.profit for d in ordered)
        swap = sum(d.swap for d in ordered)
        commission = sum(d.commission for d in ordered)
        net_pnl = gross_profit + swap + commission

        reconstructed.append(
            TradeUpsert(
                position_id=position_id,
                symbol=entry_deals[0].symbol,
                direction=entry_deals[0].type,
                volume=volume,
                open_time=entry_deals[0].time,
                close_time=exit_deals[-1].time,
                open_price=_weighted_average_price(entry_deals),
                close_price=_weighted_average_price(exit_deals),
                gross_profit=gross_profit,
                swap=swap,
                commission=commission,
                net_pnl=net_pnl,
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
    trades = reconstruct_trades(deals)
    synced = storage.upsert_trades(trades)
    return SyncResult(deals_fetched=len(deals), trades_synced=synced)
