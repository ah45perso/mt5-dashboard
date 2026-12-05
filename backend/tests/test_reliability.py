"""Tests de fiabilité, durcissement sécurité (DNS rebinding, headers, magic bytes) et reconnexion MT5."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.sources import mt5_source as mt5_source_mod
from app.sources.base import AccountInfo, DataSource, Deal, Position
from app.sources.mt5_source import MT5Source
from app.storage import Storage, TradeUpsert, validate_image_magic_bytes

TEST_TOKEN = "reliability-test-token"
AUTH_HEADERS = {"Authorization": f"Bearer {TEST_TOKEN}"}


class _DummySource(DataSource):
    def get_account(self) -> AccountInfo:
        return AccountInfo(
            login=1,
            name="Trader",
            server="Demo",
            currency="USD",
            balance=1000.0,
            equity=1000.0,
            margin=0.0,
            margin_free=1000.0,
            profit=0.0,
            leverage=100,
        )

    def get_open_positions(self) -> list[Position]:
        return []

    def get_closed_deals(self, from_dt: datetime, to_dt: datetime) -> list[Deal]:
        _ = (from_dt, to_dt)
        return []


def test_security_headers_and_dns_rebinding_protection(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MT5DASH_DATA_DIR", str(tmp_path))
    app = create_app(token=TEST_TOKEN, data_source=_DummySource())

    with TestClient(app) as client:
        # Host malveillant bloqué (protection DNS rebinding)
        evil = client.get("/health", headers={**AUTH_HEADERS, "Host": "evil.example.com"})
        assert evil.status_code == 403

        # Host 127.0.0.1 autorisé avec en-têtes de sécurité complets
        ok = client.get("/health", headers={**AUTH_HEADERS, "Host": "127.0.0.1:8765"})
        assert ok.status_code == 200
        assert ok.headers["x-content-type-options"] == "nosniff"
        assert ok.headers["x-frame-options"] == "DENY"
        assert ok.headers["cache-control"] == "no-store"
        assert ok.headers["referrer-policy"] == "no-referrer"


def test_screenshot_magic_bytes_validation(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert validate_image_magic_bytes(b"\x89PNG\r\n\x1a\n1234", "png")
    assert validate_image_magic_bytes(b"\xff\xd8\xff\xe01234", "jpg")
    assert validate_image_magic_bytes(b"RIFF\x00\x00\x00\x00WEBP1234", "webp")
    assert not validate_image_magic_bytes(b"plain text masquerading as png", "png")

    monkeypatch.setenv("MT5DASH_DATA_DIR", str(tmp_path))
    storage = Storage(data_dir=tmp_path)
    storage.upsert_trades(
        [
            TradeUpsert(
                position_id=901,
                symbol="EURUSD",
                direction="BUY",
                volume=1.0,
                open_time=datetime(2026, 2, 1, 9, 0, tzinfo=UTC),
                close_time=datetime(2026, 2, 1, 10, 0, tzinfo=UTC),
                open_price=1.10,
                close_price=1.11,
                gross_profit=100.0,
                swap=0.0,
                commission=0.0,
                net_pnl=100.0,
            )
        ]
    )

    app = create_app(token=TEST_TOKEN, data_source=_DummySource(), storage=storage)
    with TestClient(app) as client:
        spoofed = client.post(
            "/trades/901/screenshots",
            files={"file": ("fake.png", b"NOT_A_REAL_PNG", "image/png")},
            headers=AUTH_HEADERS,
        )
        assert spoofed.status_code == 400


def test_mt5_status_and_reconnect_endpoints(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MT5DASH_DATA_DIR", str(tmp_path))
    app = create_app(token=TEST_TOKEN, data_source=_DummySource())

    with TestClient(app) as client:
        assert client.get("/mt5/status").status_code == 401
        assert client.post("/mt5/reconnect").status_code == 401

        status_resp = client.get("/mt5/status", headers=AUTH_HEADERS)
        assert status_resp.status_code == 200
        assert status_resp.json()["connected"] is True

        reconn_resp = client.post("/mt5/reconnect", headers=AUTH_HEADERS)
        assert reconn_resp.status_code == 200
        assert reconn_resp.json()["connected"] is True


def test_mt5_source_auto_reconnect_after_ipc_drop(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Vérifie que MT5Source réinitialise proprement la connexion IPC après une coupure."""
    state = {"connected": False, "init_calls": 0, "shutdown_calls": 0}

    def fake_initialize(**_kwargs: object) -> bool:
        state["init_calls"] += 1
        return state["connected"]

    def fake_shutdown() -> None:
        state["shutdown_calls"] += 1

    def fake_terminal_info() -> object | None:
        if not state["connected"]:
            return None
        return SimpleNamespace(
            connected=True,
            company="MetaQuotes",
            name="MetaTrader 5",
            path=r"C:\Program Files\MetaTrader 5\terminal64.exe",
        )

    def fake_last_error() -> tuple[int, str]:
        return (-10004, "No IPC connection")

    fake_mt5 = SimpleNamespace(
        initialize=fake_initialize,
        shutdown=fake_shutdown,
        terminal_info=fake_terminal_info,
        last_error=fake_last_error,
    )
    monkeypatch.setattr(mt5_source_mod, "mt5", fake_mt5)
    monkeypatch.setattr(mt5_source_mod, "discover_mt5_terminal_paths", list)

    source = MT5Source()
    first = source.get_connection_status()
    assert first.connected is False
    assert first.terminal_installed is False
    assert first.last_error is not None

    # Le terminal MT5 est maintenant ouvert -> reconnect() force une reconnexion immédiate
    state["connected"] = True
    second = source.reconnect()
    assert second.connected is True
    assert second.terminal_installed is True
    assert second.company == "MetaQuotes"
    assert state["init_calls"] >= 2
