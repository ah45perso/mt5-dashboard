"""Stockage local SQLite et gestion des captures d'écran dans %APPDATA%\\MT5Dash\\."""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field

ALLOWED_IMAGE_EXTENSIONS: dict[str, str] = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
}

EXTENSION_TO_MEDIA_TYPE: dict[str, str] = {
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
}

MAX_SCREENSHOT_BYTES = 15 * 1024 * 1024  # 15 Mo


def validate_image_magic_bytes(content: bytes, extension: str) -> bool:
    """Vérifie la signature binaire réelle (magic bytes) d'une image PNG, JPG ou WEBP."""
    ext = extension.lower().lstrip(".")
    if ext == "png":
        return content.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in {"jpg", "jpeg"}:
        return content.startswith(b"\xff\xd8\xff")
    if ext == "webp":
        return len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP"
    return False

_TRADES_RISK_MIGRATIONS: tuple[tuple[str, str], ...] = (
    ("initial_sl", "REAL"),
    ("take_profit", "REAL"),
    ("risk_amount", "REAL"),
    ("planned_rr", "REAL"),
    ("realized_r", "REAL"),
)


def compute_planned_rr(
    open_price: float,
    initial_sl: float | None,
    take_profit: float | None,
) -> float | None:
    """Calcule le ratio Risk/Reward prévu : |TP - open| / |open - SL|."""
    if initial_sl is None or take_profit is None:
        return None
    risk_distance = abs(open_price - initial_sl)
    if risk_distance == 0.0:
        return None
    return abs(take_profit - open_price) / risk_distance


def estimate_risk_amount(
    open_price: float,
    close_price: float,
    gross_profit: float,
    initial_sl: float | None,
) -> float | None:
    """Estime le risque en devise du compte à partir de la distance SL et du trade réalisé."""
    if initial_sl is None:
        return None
    sl_distance = abs(open_price - initial_sl)
    if sl_distance == 0.0:
        return None
    price_move = abs(close_price - open_price)
    if price_move == 0.0 or gross_profit == 0.0:
        return None
    value_per_price_unit = abs(gross_profit) / price_move
    estimated = sl_distance * value_per_price_unit
    return estimated if estimated > 0.0 else None


def compute_realized_r(net_pnl: float, risk_amount: float | None) -> float | None:
    """Calcule le R-multiple réalisé : net_pnl / risk_amount lorsque risk_amount > 0."""
    if risk_amount is None or risk_amount <= 0.0:
        return None
    return net_pnl / risk_amount


def resolve_data_dir() -> Path:
    """Résout le dossier de données local (MT5DASH_DATA_DIR ou %APPDATA%\\MT5Dash)."""
    override = os.environ.get("MT5DASH_DATA_DIR", "").strip()
    if override:
        return Path(override)

    appdata = os.environ.get("APPDATA", "").strip()
    if appdata:
        return Path(appdata) / "MT5Dash"

    return Path.home() / "AppData" / "Roaming" / "MT5Dash"


def _to_utc_iso(dt: datetime) -> str:
    """Normalise un datetime en chaîne ISO-8601 UTC."""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    else:
        dt = dt.astimezone(UTC)
    return dt.isoformat()


def _from_iso(value: str) -> datetime:
    """Parse une chaîne ISO-8601 en datetime UTC."""
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def _opt_float(value: object) -> float | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    return None


class TradeUpsert(BaseModel):
    """Données d'un trade fermé prêt à être inséré ou mis à jour depuis MT5."""

    model_config = ConfigDict(frozen=True)

    position_id: int
    symbol: str
    direction: str
    volume: float
    open_time: datetime
    close_time: datetime
    open_price: float
    close_price: float
    gross_profit: float
    swap: float
    commission: float
    net_pnl: float
    initial_sl: float | None = None
    take_profit: float | None = None
    risk_amount: float | None = None
    planned_rr: float | None = None
    realized_r: float | None = None


class ScreenshotRecord(BaseModel):
    """Métadonnées d'une capture d'écran associée à un trade."""

    model_config = ConfigDict(frozen=True)

    id: str
    position_id: int
    filename: str
    caption: str
    created_at: datetime


class TradeRecord(BaseModel):
    """Trade fermé stocké dans SQLite avec ses notes, tags et métriques de risque."""

    model_config = ConfigDict(frozen=True)

    position_id: int
    symbol: str
    direction: str
    volume: float
    open_time: datetime
    close_time: datetime
    open_price: float
    close_price: float
    gross_profit: float
    swap: float
    commission: float
    net_pnl: float
    notes: str = ""
    tags: list[str] = Field(default_factory=list)
    initial_sl: float | None = None
    take_profit: float | None = None
    risk_amount: float | None = None
    planned_rr: float | None = None
    realized_r: float | None = None


class TradeDetail(TradeRecord):
    """Détail complet d'un trade incluant ses captures d'écran."""

    screenshots: list[ScreenshotRecord] = Field(default_factory=list)


class Storage:
    """Couche de persistance locale SQLite + fichiers de captures d'écran."""

    def __init__(self, data_dir: Path | None = None) -> None:
        self.data_dir: Path = data_dir if data_dir is not None else resolve_data_dir()
        self.shots_dir: Path = self.data_dir / "shots"
        self.db_path: Path = self.data_dir / "data.db"
        self.initialize()

    def initialize(self) -> None:
        """Crée l'arborescence locale, initialise le schéma SQLite et applique les migrations."""
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.shots_dir.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS trades (
                    position_id INTEGER PRIMARY KEY,
                    symbol TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    volume REAL NOT NULL,
                    open_time TEXT NOT NULL,
                    close_time TEXT NOT NULL,
                    open_price REAL NOT NULL,
                    close_price REAL NOT NULL,
                    gross_profit REAL NOT NULL,
                    swap REAL NOT NULL,
                    commission REAL NOT NULL,
                    net_pnl REAL NOT NULL,
                    notes TEXT NOT NULL DEFAULT '',
                    tags_json TEXT NOT NULL DEFAULT '[]',
                    initial_sl REAL,
                    take_profit REAL,
                    risk_amount REAL,
                    planned_rr REAL,
                    realized_r REAL
                );

                CREATE INDEX IF NOT EXISTS idx_trades_symbol
                    ON trades(symbol);
                CREATE INDEX IF NOT EXISTS idx_trades_close_time
                    ON trades(close_time);

                CREATE TABLE IF NOT EXISTS screenshots (
                    id TEXT PRIMARY KEY,
                    position_id INTEGER NOT NULL,
                    filename TEXT NOT NULL,
                    caption TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (position_id) REFERENCES trades(position_id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_screenshots_position_id
                    ON screenshots(position_id);
                """
            )
            self._migrate_trades_table(conn)

    @staticmethod
    def _migrate_trades_table(conn: sqlite3.Connection) -> None:
        """Ajoute les colonnes de gestion du risque sans perte de données si absentes."""
        rows = conn.execute("PRAGMA table_info(trades)").fetchall()
        existing_columns = {str(row["name"]) for row in rows}
        for column_name, column_type in _TRADES_RISK_MIGRATIONS:
            if column_name not in existing_columns:
                conn.execute(
                    f"ALTER TABLE trades ADD COLUMN {column_name} {column_type}"
                )

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA busy_timeout = 10000;")
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA synchronous = NORMAL;")
        return conn

    @staticmethod
    def _row_to_trade(row: sqlite3.Row) -> TradeRecord:
        raw_tags = json.loads(str(row["tags_json"]))
        tags = [str(item) for item in raw_tags] if isinstance(raw_tags, list) else []
        return TradeRecord(
            position_id=int(row["position_id"]),
            symbol=str(row["symbol"]),
            direction=str(row["direction"]),
            volume=float(row["volume"]),
            open_time=_from_iso(str(row["open_time"])),
            close_time=_from_iso(str(row["close_time"])),
            open_price=float(row["open_price"]),
            close_price=float(row["close_price"]),
            gross_profit=float(row["gross_profit"]),
            swap=float(row["swap"]),
            commission=float(row["commission"]),
            net_pnl=float(row["net_pnl"]),
            notes=str(row["notes"]),
            tags=tags,
            initial_sl=_opt_float(row["initial_sl"]),
            take_profit=_opt_float(row["take_profit"]),
            risk_amount=_opt_float(row["risk_amount"]),
            planned_rr=_opt_float(row["planned_rr"]),
            realized_r=_opt_float(row["realized_r"]),
        )

    @staticmethod
    def _row_to_screenshot(row: sqlite3.Row) -> ScreenshotRecord:
        return ScreenshotRecord(
            id=str(row["id"]),
            position_id=int(row["position_id"]),
            filename=str(row["filename"]),
            caption=str(row["caption"]),
            created_at=_from_iso(str(row["created_at"])),
        )

    def upsert_trades(self, trades: Sequence[TradeUpsert]) -> int:
        """Insère ou met à jour les trades sans écraser notes, tags ni valeurs R:R manuelles."""
        if not trades:
            return 0

        rows = [
            (
                trade.position_id,
                trade.symbol,
                trade.direction,
                trade.volume,
                _to_utc_iso(trade.open_time),
                _to_utc_iso(trade.close_time),
                trade.open_price,
                trade.close_price,
                trade.gross_profit,
                trade.swap,
                trade.commission,
                trade.net_pnl,
                trade.initial_sl,
                trade.take_profit,
                trade.risk_amount,
                trade.planned_rr,
                trade.realized_r,
            )
            for trade in trades
        ]

        with self._connect() as conn:
            conn.executemany(
                """
                INSERT INTO trades (
                    position_id, symbol, direction, volume,
                    open_time, close_time, open_price, close_price,
                    gross_profit, swap, commission, net_pnl,
                    initial_sl, take_profit, risk_amount, planned_rr, realized_r
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(position_id) DO UPDATE SET
                    symbol = excluded.symbol,
                    direction = excluded.direction,
                    volume = excluded.volume,
                    open_time = excluded.open_time,
                    close_time = excluded.close_time,
                    open_price = excluded.open_price,
                    close_price = excluded.close_price,
                    gross_profit = excluded.gross_profit,
                    swap = excluded.swap,
                    commission = excluded.commission,
                    net_pnl = excluded.net_pnl,
                    initial_sl = COALESCE(trades.initial_sl, excluded.initial_sl),
                    take_profit = COALESCE(trades.take_profit, excluded.take_profit),
                    risk_amount = COALESCE(trades.risk_amount, excluded.risk_amount),
                    planned_rr = COALESCE(trades.planned_rr, excluded.planned_rr),
                    realized_r = CASE
                        WHEN COALESCE(trades.risk_amount, excluded.risk_amount) > 0
                        THEN excluded.net_pnl / COALESCE(trades.risk_amount, excluded.risk_amount)
                        ELSE COALESCE(trades.realized_r, excluded.realized_r)
                    END
                """,
                rows,
            )
        return len(rows)

    def list_trades(
        self,
        symbol: str | None = None,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
    ) -> list[TradeRecord]:
        """Liste les trades fermés filtrables par symbole et période de clôture."""
        clauses: list[str] = []
        params: list[object] = []

        if symbol is not None and symbol.strip():
            clauses.append("UPPER(symbol) = UPPER(?)")
            params.append(symbol.strip())
        if from_dt is not None:
            clauses.append("close_time >= ?")
            params.append(_to_utc_iso(from_dt))
        if to_dt is not None:
            clauses.append("close_time <= ?")
            params.append(_to_utc_iso(to_dt))

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        query = f"""
            SELECT * FROM trades
            {where_sql}
            ORDER BY close_time ASC, position_id ASC
        """

        with self._connect() as conn:
            rows = conn.execute(query, params).fetchall()
        return [self._row_to_trade(row) for row in rows]

    def get_trade(self, position_id: int) -> TradeDetail | None:
        """Retourne un trade complet avec ses notes, tags et captures d'écran."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM trades WHERE position_id = ?",
                (position_id,),
            ).fetchone()
            if row is None:
                return None

            shot_rows = conn.execute(
                """
                SELECT * FROM screenshots
                WHERE position_id = ?
                ORDER BY created_at ASC, id ASC
                """,
                (position_id,),
            ).fetchall()

        trade = self._row_to_trade(row)
        screenshots = [self._row_to_screenshot(shot) for shot in shot_rows]
        return TradeDetail(**trade.model_dump(), screenshots=screenshots)

    def trade_exists(self, position_id: int) -> bool:
        """Indique si un trade existe en base pour ce position_id."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT 1 FROM trades WHERE position_id = ?",
                (position_id,),
            ).fetchone()
        return row is not None

    def update_trade_notes(
        self,
        position_id: int,
        notes: str,
        tags: list[str],
    ) -> TradeDetail | None:
        """Met à jour les notes et tags d'un trade existant."""
        cleaned_tags = [tag.strip() for tag in tags if tag.strip()]
        tags_json = json.dumps(cleaned_tags, ensure_ascii=False)

        with self._connect() as conn:
            cursor = conn.execute(
                """
                UPDATE trades
                SET notes = ?, tags_json = ?
                WHERE position_id = ?
                """,
                (notes, tags_json, position_id),
            )
            if cursor.rowcount == 0:
                return None

        return self.get_trade(position_id)

    def update_trade_risk(
        self,
        position_id: int,
        *,
        initial_sl: float | None = None,
        take_profit: float | None = None,
        risk_amount: float | None = None,
        fields_set: set[str],
    ) -> TradeDetail | None:
        """Met à jour SL initial, TP et/ou risque en devise puis recalcule planned_rr et realized_r."""
        current = self.get_trade(position_id)
        if current is None:
            return None

        new_sl = initial_sl if "initial_sl" in fields_set else current.initial_sl
        new_tp = take_profit if "take_profit" in fields_set else current.take_profit

        if "risk_amount" in fields_set:
            if risk_amount is not None:
                new_risk: float | None = risk_amount
            else:
                # Si risk_amount est explicitement vidé, on tente une estimation depuis initial_sl
                new_risk = estimate_risk_amount(
                    current.open_price,
                    current.close_price,
                    current.gross_profit,
                    new_sl,
                )
        elif "initial_sl" in fields_set and current.risk_amount is None:
            new_risk = estimate_risk_amount(
                current.open_price,
                current.close_price,
                current.gross_profit,
                new_sl,
            )
        else:
            new_risk = current.risk_amount

        planned_rr = compute_planned_rr(current.open_price, new_sl, new_tp)
        realized_r = compute_realized_r(current.net_pnl, new_risk)

        with self._connect() as conn:
            conn.execute(
                """
                UPDATE trades
                SET initial_sl = ?,
                    take_profit = ?,
                    risk_amount = ?,
                    planned_rr = ?,
                    realized_r = ?
                WHERE position_id = ?
                """,
                (new_sl, new_tp, new_risk, planned_rr, realized_r, position_id),
            )

        return self.get_trade(position_id)

    def save_screenshot(
        self,
        position_id: int,
        content: bytes,
        extension: str,
        caption: str = "",
    ) -> ScreenshotRecord:
        """Enregistre une image sur disque et crée l'entrée SQLite correspondante."""
        ext = extension.lower().lstrip(".")
        if ext not in EXTENSION_TO_MEDIA_TYPE:
            raise ValueError(f"Extension d'image non prise en charge : {extension}")

        screenshot_id = str(uuid.uuid4())
        filename = f"{screenshot_id}.{ext}"
        file_path = self.shots_dir / filename
        tmp_path = self.shots_dir / f".{screenshot_id}.tmp"
        created_at = datetime.now(tz=UTC)

        try:
            tmp_path.write_bytes(content)
            os.replace(tmp_path, file_path)
        except Exception:
            tmp_path.unlink(missing_ok=True)
            raise

        try:
            with self._connect() as conn:
                conn.execute(
                    """
                    INSERT INTO screenshots (id, position_id, filename, caption, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        screenshot_id,
                        position_id,
                        filename,
                        caption,
                        _to_utc_iso(created_at),
                    ),
                )
        except Exception:
            file_path.unlink(missing_ok=True)
            raise

        return ScreenshotRecord(
            id=screenshot_id,
            position_id=position_id,
            filename=filename,
            caption=caption,
            created_at=created_at,
        )

    def get_screenshot(self, screenshot_id: str) -> tuple[ScreenshotRecord, Path] | None:
        """Retourne les métadonnées et le chemin local d'une capture d'écran."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM screenshots WHERE id = ?",
                (screenshot_id,),
            ).fetchone()
        if row is None:
            return None

        record = self._row_to_screenshot(row)
        resolved_shots = self.shots_dir.resolve()
        candidate = (self.shots_dir / record.filename).resolve()
        if candidate.parent != resolved_shots:
            return None
        return record, candidate

    def delete_screenshot(self, screenshot_id: str) -> bool:
        """Supprime la capture d'écran de SQLite et du disque."""
        found = self.get_screenshot(screenshot_id)
        if found is None:
            return False

        _record, file_path = found
        with self._connect() as conn:
            conn.execute("DELETE FROM screenshots WHERE id = ?", (screenshot_id,))
        file_path.unlink(missing_ok=True)
        return True
