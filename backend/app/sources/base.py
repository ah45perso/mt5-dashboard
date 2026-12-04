"""Interface abstraite DataSource et modèles Pydantic pour MT5Dash."""

from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class DataSourceUnavailableError(RuntimeError):
    """Levée lorsque la source de données (terminal MT5) est fermée ou déconnectée."""


class AccountInfo(BaseModel):
    """Informations en lecture seule du compte de trading."""

    model_config = ConfigDict(frozen=True)

    login: int
    name: str
    server: str
    currency: str
    balance: float
    equity: float
    margin: float
    margin_free: float
    profit: float
    leverage: int


class Position(BaseModel):
    """Position actuellement ouverte sur le compte."""

    model_config = ConfigDict(frozen=True)

    ticket: int
    symbol: str
    type: str
    volume: float
    price_open: float
    price_current: float
    sl: float
    tp: float
    profit: float
    swap: float
    time: datetime
    magic: int
    comment: str


class Deal(BaseModel):
    """Transaction clôturée issue de l'historique."""

    model_config = ConfigDict(frozen=True)

    ticket: int
    order: int
    position_id: int
    symbol: str
    type: str
    entry: str
    volume: float
    price: float
    profit: float
    commission: float
    swap: float
    fee: float
    time: datetime
    magic: int
    comment: str
    sl: float = 0.0
    tp: float = 0.0


class DataSource(ABC):
    """Interface abstraite stricte en lecture seule pour la lecture des données de trading."""

    @abstractmethod
    def get_account(self) -> AccountInfo:
        """Retourne les informations du compte actif."""

    @abstractmethod
    def get_open_positions(self) -> list[Position]:
        """Retourne la liste des positions ouvertes."""

    @abstractmethod
    def get_closed_deals(self, from_dt: datetime, to_dt: datetime) -> list[Deal]:
        """Retourne la liste des transactions clôturées sur la période demandée."""

    def get_position_sl_tp(
        self,
        from_dt: datetime,
        to_dt: datetime,
    ) -> dict[int, tuple[float | None, float | None]]:
        """Retourne (initial_sl, take_profit) par position_id depuis l'historique si disponible."""
        _ = (from_dt, to_dt)
        return {}
