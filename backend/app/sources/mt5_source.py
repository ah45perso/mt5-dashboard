"""Implémentation MetaTrader 5 en lecture seule de DataSource."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import MetaTrader5 as mt5  # type: ignore[import-untyped]

from app.sources.base import (
    AccountInfo,
    DataSource,
    DataSourceUnavailableError,
    Deal,
    Position,
)

_POSITION_TYPE_MAP: dict[int, str] = {
    0: "BUY",
    1: "SELL",
}

_DEAL_TYPE_MAP: dict[int, str] = {
    0: "BUY",
    1: "SELL",
    2: "BALANCE",
    3: "CREDIT",
    4: "CHARGE",
    5: "CORRECTION",
    6: "BONUS",
    7: "COMMISSION",
    8: "COMMISSION_DAILY",
    9: "COMMISSION_MONTHLY",
    10: "COMMISSION_AGENT_DAILY",
    11: "COMMISSION_AGENT_MONTHLY",
    12: "INTEREST",
}

_DEAL_ENTRY_MAP: dict[int, str] = {
    0: "IN",
    1: "OUT",
    2: "INOUT",
    3: "OUT_BY",
}


class MT5Source(DataSource):
    """Source de données MT5 strictement en lecture seule (aucun identifiant stocké)."""

    def _ensure_connected(self) -> None:
        """Initialise la connexion au terminal MT5 local sans identifiants et vérifie son état."""
        if not mt5.initialize():
            code, message = mt5.last_error()
            raise DataSourceUnavailableError(
                f"Impossible d'initialiser le terminal MetaTrader 5 (code {code}: {message})."
            )

        terminal = mt5.terminal_info()
        if terminal is None or not bool(getattr(terminal, "connected", False)):
            raise DataSourceUnavailableError(
                "Le terminal MetaTrader 5 est fermé ou déconnecté du serveur."
            )

    def shutdown(self) -> None:
        """Ferme proprement la liaison avec le terminal MT5."""
        mt5.shutdown()

    def get_account(self) -> AccountInfo:
        """Lit les informations du compte actuellement connecté dans MT5."""
        self._ensure_connected()
        raw: Any = mt5.account_info()
        if raw is None:
            code, message = mt5.last_error()
            raise DataSourceUnavailableError(
                f"Impossible de lire les informations du compte MT5 (code {code}: {message})."
            )

        return AccountInfo(
            login=int(raw.login),
            name=str(raw.name),
            server=str(raw.server),
            currency=str(raw.currency),
            balance=float(raw.balance),
            equity=float(raw.equity),
            margin=float(raw.margin),
            margin_free=float(raw.margin_free),
            profit=float(raw.profit),
            leverage=int(raw.leverage),
        )

    def get_open_positions(self) -> list[Position]:
        """Lit les positions ouvertes depuis le terminal MT5."""
        self._ensure_connected()
        raw_positions: Any = mt5.positions_get()
        if raw_positions is None:
            code, message = mt5.last_error()
            if code != 0:
                raise DataSourceUnavailableError(
                    f"Erreur lors de la lecture des positions MT5 (code {code}: {message})."
                )
            return []

        return [
            Position(
                ticket=int(pos.ticket),
                symbol=str(pos.symbol),
                type=_POSITION_TYPE_MAP.get(int(pos.type), str(pos.type)),
                volume=float(pos.volume),
                price_open=float(pos.price_open),
                price_current=float(pos.price_current),
                sl=float(pos.sl),
                tp=float(pos.tp),
                profit=float(pos.profit),
                swap=float(pos.swap),
                time=datetime.fromtimestamp(int(pos.time), tz=UTC),
                magic=int(pos.magic),
                comment=str(pos.comment),
            )
            for pos in raw_positions
        ]

    def get_closed_deals(self, from_dt: datetime, to_dt: datetime) -> list[Deal]:
        """Lit l'historique des transactions entre from_dt et to_dt."""
        self._ensure_connected()
        raw_deals: Any = mt5.history_deals_get(from_dt, to_dt)
        if raw_deals is None:
            code, message = mt5.last_error()
            if code != 0:
                raise DataSourceUnavailableError(
                    f"Erreur lors de la lecture de l'historique MT5 (code {code}: {message})."
                )
            return []

        return [
            Deal(
                ticket=int(deal.ticket),
                order=int(deal.order),
                position_id=int(deal.position_id),
                symbol=str(deal.symbol),
                type=_DEAL_TYPE_MAP.get(int(deal.type), str(deal.type)),
                entry=_DEAL_ENTRY_MAP.get(int(deal.entry), str(deal.entry)),
                volume=float(deal.volume),
                price=float(deal.price),
                profit=float(deal.profit),
                commission=float(deal.commission),
                swap=float(deal.swap),
                fee=float(deal.fee),
                time=datetime.fromtimestamp(int(deal.time), tz=UTC),
                magic=int(deal.magic),
                comment=str(deal.comment),
            )
            for deal in raw_deals
        ]
