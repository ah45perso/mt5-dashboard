"""Implémentation MetaTrader 5 en lecture seule de DataSource, thread-safe et auto-reconnectable."""

from __future__ import annotations

import os
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import MetaTrader5 as mt5  # type: ignore[import-untyped]

from app.sources.base import (
    AccountInfo,
    ConnectionStatus,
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

_RECONNECT_COOLDOWN_SECONDS = 2.0


def discover_mt5_terminal_paths() -> list[str]:
    """Recherche les emplacements standards Windows de terminal64.exe (sans aucun identifiant)."""
    candidates: list[Path] = []

    env_path = os.environ.get("MT5DASH_TERMINAL_PATH", "").strip()
    if env_path:
        candidates.append(Path(env_path))

    program_files = os.environ.get("ProgramFiles", r"C:\Program Files")
    program_files_x86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")

    for root_dir in (Path(program_files), Path(program_files_x86)):
        if not root_dir.is_dir():
            continue
        direct = root_dir / "MetaTrader 5" / "terminal64.exe"
        if direct.is_file():
            candidates.append(direct)
        try:
            for entry in root_dir.iterdir():
                if entry.is_dir() and "metatrader" in entry.name.lower():
                    exe = entry / "terminal64.exe"
                    if exe.is_file():
                        candidates.append(exe)
        except OSError:
            continue

    seen: set[str] = set()
    unique: list[str] = []
    for candidate in candidates:
        try:
            resolved = str(candidate.resolve())
        except OSError:
            continue
        key = resolved.lower()
        if key not in seen and Path(resolved).is_file():
            seen.add(key)
            unique.append(resolved)
    return unique


class MT5Source(DataSource):
    """Source de données MT5 strictement en lecture seule, thread-safe et auto-reconnectable."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._initialized = False
        self._last_failed_at: float = 0.0
        self._last_error: str | None = None
        self._last_connected_at: datetime | None = None
        self._reconnect_attempts: int = 0
        self._detected_path: str = ""
        self._company: str = ""
        self._terminal_name: str = ""

    def _try_initialize_unlocked(self, force_reset: bool = False) -> Any:
        """Tente une connexion lecture seule à MT5 (auto-détection incluse), sous verrou."""
        if force_reset and self._initialized:
            mt5.shutdown()
            self._initialized = False

        # Vérifie d'abord si la session IPC existante est déjà active et connectée
        if self._initialized and not force_reset:
            terminal = mt5.terminal_info()
            if terminal is not None and bool(getattr(terminal, "connected", False)):
                return terminal
            # Session devenue invalide (ex. terminal redémarré) -> reset propre
            mt5.shutdown()
            self._initialized = False

        now = time.monotonic()
        if (
            not force_reset
            and self._last_failed_at > 0.0
            and (now - self._last_failed_at) < _RECONNECT_COOLDOWN_SECONDS
        ):
            raise DataSourceUnavailableError(
                self._last_error
                or "Le terminal MetaTrader 5 est fermé ou déconnecté du serveur."
            )

        self._reconnect_attempts += 1

        # 1. Initialisation standard (terminal déjà ouvert / par défaut)
        init_ok = bool(mt5.initialize())
        if not init_ok:
            # 2. Fallback : essai sur les chemins détectés de terminal64.exe (sans identifiants)
            for terminal_path in discover_mt5_terminal_paths():
                if mt5.initialize(path=terminal_path):
                    init_ok = True
                    self._detected_path = terminal_path
                    break

        if not init_ok:
            code, message = mt5.last_error()
            self._initialized = False
            self._last_failed_at = time.monotonic()
            self._last_error = (
                f"Impossible d'initialiser MetaTrader 5 (code {code}: {message})."
            )
            raise DataSourceUnavailableError(self._last_error)

        self._initialized = True
        terminal = mt5.terminal_info()
        if terminal is None or not bool(getattr(terminal, "connected", False)):
            self._last_failed_at = time.monotonic()
            self._last_error = (
                "Le terminal MetaTrader 5 est ouvert mais déconnecté du serveur courtier."
                if terminal is not None
                else "Le terminal MetaTrader 5 est fermé ou déconnecté."
            )
            raise DataSourceUnavailableError(self._last_error)

        self._last_failed_at = 0.0
        self._last_error = None
        self._last_connected_at = datetime.now(tz=UTC)
        self._company = str(getattr(terminal, "company", "") or "")
        self._terminal_name = str(getattr(terminal, "name", "") or "")
        if not self._detected_path:
            self._detected_path = str(getattr(terminal, "path", "") or "")
        return terminal

    def _ensure_connected(self, force_reset: bool = False) -> Any:
        with self._lock:
            return self._try_initialize_unlocked(force_reset=force_reset)

    def shutdown(self) -> None:
        """Ferme proprement la liaison avec le terminal MT5."""
        with self._lock:
            if self._initialized:
                mt5.shutdown()
                self._initialized = False

    def get_connection_status(self) -> ConnectionStatus:
        """Retourne l'état détaillé de la connexion MT5 (tente une reconnexion automatique si nécessaire)."""
        with self._lock:
            try:
                self._try_initialize_unlocked(force_reset=False)
                return ConnectionStatus(
                    connected=True,
                    terminal_installed=True,
                    terminal_running=True,
                    company=self._company,
                    terminal_name=self._terminal_name,
                    terminal_path=self._detected_path,
                    last_error=None,
                    last_connected_at=self._last_connected_at,
                    reconnect_attempts=self._reconnect_attempts,
                )
            except DataSourceUnavailableError as exc:
                terminal = mt5.terminal_info() if self._initialized else None
                installed = (
                    terminal is not None
                    or bool(self._detected_path)
                    or bool(discover_mt5_terminal_paths())
                )
                return ConnectionStatus(
                    connected=False,
                    terminal_installed=installed,
                    terminal_running=terminal is not None,
                    company=self._company,
                    terminal_name=self._terminal_name,
                    terminal_path=self._detected_path,
                    last_error=(
                        "MetaTrader 5 ne semble pas installé sur cet ordinateur."
                        if not installed
                        else str(exc)
                    ),
                    last_connected_at=self._last_connected_at,
                    reconnect_attempts=self._reconnect_attempts,
                )

    def reconnect(self) -> ConnectionStatus:
        """Force une réinitialisation complète du lien IPC avec MT5 (ignore le cooldown)."""
        with self._lock:
            self._last_failed_at = 0.0
            try:
                self._try_initialize_unlocked(force_reset=True)
                return ConnectionStatus(
                    connected=True,
                    terminal_installed=True,
                    terminal_running=True,
                    company=self._company,
                    terminal_name=self._terminal_name,
                    terminal_path=self._detected_path,
                    last_error=None,
                    last_connected_at=self._last_connected_at,
                    reconnect_attempts=self._reconnect_attempts,
                )
            except DataSourceUnavailableError as exc:
                terminal = mt5.terminal_info() if self._initialized else None
                installed = (
                    terminal is not None
                    or bool(self._detected_path)
                    or bool(discover_mt5_terminal_paths())
                )
                return ConnectionStatus(
                    connected=False,
                    terminal_installed=installed,
                    terminal_running=terminal is not None,
                    company=self._company,
                    terminal_name=self._terminal_name,
                    terminal_path=self._detected_path,
                    last_error=(
                        "MetaTrader 5 ne semble pas installé sur cet ordinateur."
                        if not installed
                        else str(exc)
                    ),
                    last_connected_at=self._last_connected_at,
                    reconnect_attempts=self._reconnect_attempts,
                )

    def get_account(self) -> AccountInfo:
        """Lit les informations du compte actuellement connecté dans MT5."""
        with self._lock:
            self._try_initialize_unlocked()
            raw: Any = mt5.account_info()
            if raw is None:
                # Tente une reconnexion propre une fois en cas de coupure IPC transitoire
                self._try_initialize_unlocked(force_reset=True)
                raw = mt5.account_info()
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
        with self._lock:
            self._try_initialize_unlocked()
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
        with self._lock:
            self._try_initialize_unlocked()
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
                    sl=float(getattr(deal, "sl", 0.0) or 0.0),
                    tp=float(getattr(deal, "tp", 0.0) or 0.0),
                )
                for deal in raw_deals
            ]

    def get_position_sl_tp(
        self,
        from_dt: datetime,
        to_dt: datetime,
    ) -> dict[int, tuple[float | None, float | None]]:
        """Lit en lecture seule les ordres historiques pour extraire le SL initial et le TP."""
        with self._lock:
            self._try_initialize_unlocked()
            raw_orders: Any = mt5.history_orders_get(from_dt, to_dt)
            if not raw_orders:
                return {}

            ordered = sorted(
                raw_orders,
                key=lambda o: (
                    int(getattr(o, "time_setup", 0) or 0),
                    int(getattr(o, "ticket", 0) or 0),
                ),
            )
            result: dict[int, tuple[float | None, float | None]] = {}
            for order in ordered:
                position_id = int(getattr(order, "position_id", 0) or 0)
                if position_id <= 0:
                    continue

                sl_val = float(getattr(order, "sl", 0.0) or 0.0)
                tp_val = float(getattr(order, "tp", 0.0) or 0.0)
                prev_sl, prev_tp = result.get(position_id, (None, None))

                next_sl = (
                    prev_sl if prev_sl is not None else (sl_val if sl_val > 0.0 else None)
                )
                next_tp = tp_val if tp_val > 0.0 else prev_tp
                result[position_id] = (next_sl, next_tp)

            return result
