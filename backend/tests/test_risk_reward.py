"""Tests du calcul Risk/Reward (R:R prévu, R-multiple réalisé) et de la migration SQLite."""

from __future__ import annotations

import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.sources.base import AccountInfo, DataSource, Deal, Position
from app.storage import (
    Storage,
    compute_planned_rr,
    compute_realized_r,
    estimate_risk_amount,
)

TEST_TOKEN = "rr-test-token"
AUTH_HEADERS = {"Authorization": f"Bearer {TEST_TOKEN}"}


def test_planned_rr_and_realized_r_formulas() -> None:
    # BUY : open 100, SL 95 (dist 5), TP 115 (dist 15) => R:R = 3.0
    assert compute_planned_rr(100.0, 95.0, 115.0) == pytest.approx(3.0)
    # SELL : open 2650, SL 2660 (dist 10), TP 2625 (dist 25) => R:R = 2.5
    assert compute_planned_rr(2650.0, 2660.0, 2625.0) == pytest.approx(2.5)
    # SL == open_price -> pas de division par zéro
    assert compute_planned_rr(100.0, 100.0, 110.0) is None
    assert compute_planned_rr(100.0, None, 110.0) is None

    # Estimation du risque : open 100, close 110 (+10 pts = +200 USD), SL 95 (5 pts) => risque = 100 USD
    risk = estimate_risk_amount(100.0, 110.0, 200.0, 95.0)
    assert risk == pytest.approx(100.0)

    # R réalisé : +250 / 100 = +2.5R ; -100 / 100 = -1.0R
    assert compute_realized_r(250.0, 100.0) == pytest.approx(2.5)
    assert compute_realized_r(-100.0, 100.0) == pytest.approx(-1.0)
    assert compute_realized_r(250.0, 0.0) is None
    assert compute_realized_r(250.0, None) is None


def test_sqlite_migration_preserves_existing_trades(tmp_path: Path) -> None:
    """Crée une ancienne base SQLite sans les colonnes R:R puis vérifie la migration."""
    db_path = tmp_path / "data.db"
    with sqlite3.connect(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE trades (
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
                tags_json TEXT NOT NULL DEFAULT '[]'
            );

            INSERT INTO trades VALUES (
                501, 'XAUUSD.p', 'BUY', 1.0,
                '2026-01-10T09:00:00+00:00', '2026-01-10T11:00:00+00:00',
                2650.0, 2660.0, 1000.0, 0.0, -5.0, 995.0,
                'Note existante', '["BOS"]'
            );
            """
        )

    storage = Storage(data_dir=tmp_path)

    with sqlite3.connect(db_path) as conn:
        columns = {row[1] for row in conn.execute("PRAGMA table_info(trades)").fetchall()}

    for expected in ("initial_sl", "take_profit", "risk_amount", "planned_rr", "realized_r"):
        assert expected in columns

    trade = storage.get_trade(501)
    assert trade is not None
    assert trade.symbol == "XAUUSD.p"
    assert trade.notes == "Note existante"
    assert trade.tags == ["BOS"]
    assert trade.initial_sl is None
    assert trade.realized_r is None


class _RiskFakeSource(DataSource):
    def get_account(self) -> AccountInfo:
        return AccountInfo(
            login=1,
            name="Demo",
            server="Srv",
            currency="USD",
            balance=10000.0,
            equity=10000.0,
            margin=0.0,
            margin_free=10000.0,
            profit=0.0,
            leverage=100,
        )

    def get_open_positions(self) -> list[Position]:
        return []

    def get_closed_deals(self, from_dt: datetime, to_dt: datetime) -> list[Deal]:
        _ = (from_dt, to_dt)
        return [
            Deal(
                ticket=1,
                order=10,
                position_id=701,
                symbol="XAUUSD.p",
                type="BUY",
                entry="IN",
                volume=1.0,
                price=2600.0,
                profit=0.0,
                commission=0.0,
                swap=0.0,
                fee=0.0,
                time=datetime(2026, 2, 1, 9, 0, tzinfo=UTC),
                magic=0,
                comment="",
            ),
            Deal(
                ticket=2,
                order=11,
                position_id=701,
                symbol="XAUUSD.p",
                type="SELL",
                entry="OUT",
                volume=1.0,
                price=2620.0,
                profit=200.0,
                commission=0.0,
                swap=0.0,
                fee=0.0,
                time=datetime(2026, 2, 1, 11, 0, tzinfo=UTC),
                magic=0,
                comment="",
            ),
            Deal(
                ticket=3,
                order=12,
                position_id=702,
                symbol="NAS100.fs",
                type="SELL",
                entry="IN",
                volume=1.0,
                price=20000.0,
                profit=0.0,
                commission=0.0,
                swap=0.0,
                fee=0.0,
                time=datetime(2026, 2, 2, 14, 0, tzinfo=UTC),
                magic=0,
                comment="",
            ),
            Deal(
                ticket=4,
                order=13,
                position_id=702,
                symbol="NAS100.fs",
                type="BUY",
                entry="OUT",
                volume=1.0,
                price=20050.0,
                profit=-100.0,
                commission=0.0,
                swap=0.0,
                fee=0.0,
                time=datetime(2026, 2, 2, 15, 0, tzinfo=UTC),
                magic=0,
                comment="",
            ),
        ]

    def get_position_sl_tp(
        self,
        from_dt: datetime,
        to_dt: datetime,
    ) -> dict[int, tuple[float | None, float | None]]:
        _ = (from_dt, to_dt)
        # Trade 701 : SL 2590 (10 pts = 100 USD), TP 2630 (30 pts => R:R 3.0)
        return {701: (2590.0, 2630.0)}


def test_patch_risk_preserves_manual_values_and_updates_stats(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MT5DASH_DATA_DIR", str(tmp_path))
    app = create_app(token=TEST_TOKEN, data_source=_RiskFakeSource())

    with TestClient(app) as client:
        # Vérifie l'extraction automatique pour le trade 701
        t701 = client.get("/trades/701", headers=AUTH_HEADERS).json()
        assert t701["initial_sl"] == pytest.approx(2590.0)
        assert t701["take_profit"] == pytest.approx(2630.0)
        assert t701["planned_rr"] == pytest.approx(3.0)
        assert t701["risk_amount"] == pytest.approx(100.0)
        assert t701["realized_r"] == pytest.approx(2.0)

        # Modifie manuellement le trade 702 via PATCH /trades/702/risk
        patch_resp = client.patch(
            "/trades/702/risk",
            json={"initial_sl": 20050.0, "take_profit": 19900.0, "risk_amount": 100.0},
            headers=AUTH_HEADERS,
        )
        assert patch_resp.status_code == 200
        t702 = patch_resp.json()
        assert t702["planned_rr"] == pytest.approx(2.0)
        assert t702["realized_r"] == pytest.approx(-1.0)

        # Relance la sync et vérifie que les valeurs manuelles ne sont pas écrasées
        assert client.post("/trades/sync", headers=AUTH_HEADERS).status_code == 200
        t702_after = client.get("/trades/702", headers=AUTH_HEADERS).json()
        assert t702_after["initial_sl"] == pytest.approx(20050.0)
        assert t702_after["realized_r"] == pytest.approx(-1.0)

        # Vérifie GET /stats : avg_planned_rr = (3.0 + 2.0)/2 = 2.5, total_r = +2.0 - 1.0 = +1.0, avg_realized_r = +0.5
        stats = client.get("/stats", headers=AUTH_HEADERS).json()
        assert stats["avg_planned_rr"] == pytest.approx(2.5)
        assert stats["total_r"] == pytest.approx(1.0)
        assert stats["avg_realized_r"] == pytest.approx(0.5)
