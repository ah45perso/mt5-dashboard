"""Tests unitaires et API du moteur de statistiques (stats.py)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.sources.base import AccountInfo, DataSource, Deal, Position
from app.stats import compute_stats
from app.storage import Storage, TradeRecord, TradeUpsert

TEST_TOKEN = "stats-test-token"
AUTH_HEADERS = {"Authorization": f"Bearer {TEST_TOKEN}"}


def _make_trade(
    position_id: int,
    symbol: str,
    net_pnl: float,
    day_offset: int,
) -> TradeRecord:
    open_time = datetime(2026, 2, 1, 9, 0, tzinfo=UTC) + timedelta(days=day_offset)
    close_time = open_time + timedelta(hours=2)
    return TradeRecord(
        position_id=position_id,
        symbol=symbol,
        direction="BUY",
        volume=1.0,
        open_time=open_time,
        close_time=close_time,
        open_price=1.1000,
        close_price=1.1050,
        gross_profit=net_pnl,
        swap=0.0,
        commission=0.0,
        net_pnl=net_pnl,
    )


def test_stats_with_zero_trades() -> None:
    stats = compute_stats([])
    assert stats.total_trades == 0
    assert stats.net_pnl == 0.0
    assert stats.gross_profit == 0.0
    assert stats.gross_loss == 0.0
    assert stats.win_rate == 0.0
    assert stats.profit_factor == 0.0
    assert stats.expectancy == 0.0
    assert stats.avg_win == 0.0
    assert stats.avg_loss == 0.0
    assert stats.max_drawdown == 0.0
    assert stats.max_drawdown_pct == 0.0
    assert stats.best_trade == 0.0
    assert stats.worst_trade == 0.0
    assert stats.equity_curve == []
    assert stats.by_symbol == {}


def test_stats_with_100_percent_wins_no_division_by_zero() -> None:
    trades = [
        _make_trade(1, "EURUSD", 100.0, 0),
        _make_trade(2, "EURUSD", 250.0, 1),
    ]
    stats = compute_stats(trades)
    assert stats.total_trades == 2
    assert stats.net_pnl == pytest.approx(350.0)
    assert stats.gross_profit == pytest.approx(350.0)
    assert stats.gross_loss == pytest.approx(0.0)
    assert stats.win_rate == pytest.approx(100.0)
    assert stats.profit_factor is None
    assert stats.expectancy == pytest.approx(175.0)
    assert stats.avg_win == pytest.approx(175.0)
    assert stats.avg_loss == pytest.approx(0.0)
    assert stats.max_drawdown == pytest.approx(0.0)
    assert stats.max_drawdown_pct == pytest.approx(0.0)
    assert stats.best_trade == pytest.approx(250.0)
    assert stats.worst_trade == pytest.approx(100.0)
    assert [p.cumulative_pnl for p in stats.equity_curve] == [100.0, 350.0]


def test_stats_mixed_trades_drawdown_and_by_symbol() -> None:
    # Séquence PnL : +200 (cum 200, peak 200)
    #                -80  (cum 120, dd 80, dd% 40%)
    #                -40  (cum 80,  dd 120, dd% 60%)
    #                +120 (cum 200, dd 0)
    trades = [
        _make_trade(1, "EURUSD", 200.0, 0),
        _make_trade(2, "EURUSD", -80.0, 1),
        _make_trade(3, "XAUUSD", -40.0, 2),
        _make_trade(4, "XAUUSD", 120.0, 3),
    ]
    stats = compute_stats(trades)

    assert stats.total_trades == 4
    assert stats.net_pnl == pytest.approx(200.0)
    assert stats.gross_profit == pytest.approx(320.0)
    assert stats.gross_loss == pytest.approx(-120.0)
    assert stats.win_rate == pytest.approx(50.0)
    assert stats.profit_factor == pytest.approx(320.0 / 120.0)
    assert stats.expectancy == pytest.approx(50.0)
    assert stats.avg_win == pytest.approx(160.0)
    assert stats.avg_loss == pytest.approx(-60.0)
    assert stats.max_drawdown == pytest.approx(120.0)
    assert stats.max_drawdown_pct == pytest.approx(60.0)
    assert stats.best_trade == pytest.approx(200.0)
    assert stats.worst_trade == pytest.approx(-80.0)
    assert [p.cumulative_pnl for p in stats.equity_curve] == [200.0, 120.0, 80.0, 200.0]

    assert set(stats.by_symbol.keys()) == {"EURUSD", "XAUUSD"}
    assert stats.by_symbol["EURUSD"].net_pnl == pytest.approx(120.0)
    assert stats.by_symbol["EURUSD"].profit_factor == pytest.approx(2.5)
    assert stats.by_symbol["XAUUSD"].net_pnl == pytest.approx(80.0)
    assert stats.by_symbol["XAUUSD"].profit_factor == pytest.approx(3.0)


class _EmptySource(DataSource):
    def get_account(self) -> AccountInfo:
        raise NotImplementedError

    def get_open_positions(self) -> list[Position]:
        return []

    def get_closed_deals(self, from_dt: datetime, to_dt: datetime) -> list[Deal]:
        return []


def test_stats_endpoint_filters(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MT5DASH_DATA_DIR", str(tmp_path))
    storage = Storage(data_dir=tmp_path)
    storage.upsert_trades(
        [
            TradeUpsert(
                position_id=1,
                symbol="EURUSD",
                direction="BUY",
                volume=1.0,
                open_time=datetime(2026, 2, 1, 9, 0, tzinfo=UTC),
                close_time=datetime(2026, 2, 1, 11, 0, tzinfo=UTC),
                open_price=1.10,
                close_price=1.11,
                gross_profit=150.0,
                swap=0.0,
                commission=-5.0,
                net_pnl=145.0,
            ),
            TradeUpsert(
                position_id=2,
                symbol="XAUUSD",
                direction="SELL",
                volume=0.5,
                open_time=datetime(2026, 2, 5, 9, 0, tzinfo=UTC),
                close_time=datetime(2026, 2, 5, 11, 0, tzinfo=UTC),
                open_price=2650.0,
                close_price=2655.0,
                gross_profit=-50.0,
                swap=0.0,
                commission=-2.0,
                net_pnl=-52.0,
            ),
        ]
    )

    app = create_app(token=TEST_TOKEN, data_source=_EmptySource(), storage=storage)
    with TestClient(app) as client:
        all_resp = client.get("/stats", headers=AUTH_HEADERS)
        assert all_resp.status_code == 200
        assert all_resp.json()["total_trades"] == 2
        assert all_resp.json()["net_pnl"] == pytest.approx(93.0)

        sym_resp = client.get("/stats", params={"symbol": "EURUSD"}, headers=AUTH_HEADERS)
        assert sym_resp.status_code == 200
        assert sym_resp.json()["total_trades"] == 1
        assert sym_resp.json()["win_rate"] == pytest.approx(100.0)
        assert sym_resp.json()["profit_factor"] is None
