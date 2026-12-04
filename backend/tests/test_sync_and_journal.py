"""Tests de synchronisation des trades, journal et captures d'écran locales."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.sources.base import AccountInfo, DataSource, Deal, Position
from app.storage import MAX_SCREENSHOT_BYTES
from app.sync import reconstruct_trades

TEST_TOKEN = "journal-test-token"
AUTH_HEADERS = {"Authorization": f"Bearer {TEST_TOKEN}"}

# Minimal valid PNG header bytes
SAMPLE_PNG = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"


class FakeDataSource(DataSource):
    """Source de données en mémoire pour les tests."""

    def __init__(self, deals: list[Deal]) -> None:
        self._deals = deals

    def get_account(self) -> AccountInfo:
        return AccountInfo(
            login=123456,
            name="Demo",
            server="Demo-Server",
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
        return [d for d in self._deals if from_dt <= d.time <= to_dt]


def _make_sample_deals() -> list[Deal]:
    return [
        # Opération de dépôt : doit être ignorée
        Deal(
            ticket=1,
            order=0,
            position_id=0,
            symbol="",
            type="BALANCE",
            entry="IN",
            volume=0.0,
            price=0.0,
            profit=10000.0,
            commission=0.0,
            swap=0.0,
            fee=0.0,
            time=datetime(2026, 1, 1, 8, 0, tzinfo=UTC),
            magic=0,
            comment="Initial deposit",
        ),
        # Trade 101 : EURUSD BUY entrée + sortie
        Deal(
            ticket=10,
            order=100,
            position_id=101,
            symbol="EURUSD",
            type="BUY",
            entry="IN",
            volume=1.0,
            price=1.1000,
            profit=0.0,
            commission=-3.5,
            swap=0.0,
            fee=0.0,
            time=datetime(2026, 1, 2, 9, 0, tzinfo=UTC),
            magic=0,
            comment="",
        ),
        Deal(
            ticket=11,
            order=101,
            position_id=101,
            symbol="EURUSD",
            type="SELL",
            entry="OUT",
            volume=1.0,
            price=1.1050,
            profit=500.0,
            commission=-3.5,
            swap=-2.0,
            fee=0.0,
            time=datetime(2026, 1, 2, 11, 30, tzinfo=UTC),
            magic=0,
            comment="",
        ),
        # Trade 202 : XAUUSD SELL entrée + 2 sorties partielles
        Deal(
            ticket=20,
            order=200,
            position_id=202,
            symbol="XAUUSD",
            type="SELL",
            entry="IN",
            volume=0.5,
            price=2650.0,
            profit=0.0,
            commission=-2.0,
            swap=0.0,
            fee=0.0,
            time=datetime(2026, 1, 3, 14, 0, tzinfo=UTC),
            magic=0,
            comment="",
        ),
        Deal(
            ticket=21,
            order=201,
            position_id=202,
            symbol="XAUUSD",
            type="BUY",
            entry="OUT",
            volume=0.25,
            price=2654.0,
            profit=-100.0,
            commission=-1.0,
            swap=-1.0,
            fee=0.0,
            time=datetime(2026, 1, 3, 15, 0, tzinfo=UTC),
            magic=0,
            comment="",
        ),
        Deal(
            ticket=22,
            order=202,
            position_id=202,
            symbol="XAUUSD",
            type="BUY",
            entry="OUT",
            volume=0.25,
            price=2658.0,
            profit=-200.0,
            commission=-1.0,
            swap=0.0,
            fee=0.0,
            time=datetime(2026, 1, 3, 16, 0, tzinfo=UTC),
            magic=0,
            comment="",
        ),
        # Position 303 encore ouverte (uniquement IN) : doit être ignorée
        Deal(
            ticket=30,
            order=300,
            position_id=303,
            symbol="GBPUSD",
            type="BUY",
            entry="IN",
            volume=0.2,
            price=1.2500,
            profit=0.0,
            commission=-1.0,
            swap=0.0,
            fee=0.0,
            time=datetime(2026, 1, 4, 8, 0, tzinfo=UTC),
            magic=0,
            comment="",
        ),
    ]


def test_reconstruct_trades_from_entry_and_exit_deals() -> None:
    trades = reconstruct_trades(_make_sample_deals())
    assert len(trades) == 2

    t1 = trades[0]
    assert t1.position_id == 101
    assert t1.symbol == "EURUSD"
    assert t1.direction == "BUY"
    assert t1.volume == pytest.approx(1.0)
    assert t1.open_price == pytest.approx(1.1000)
    assert t1.close_price == pytest.approx(1.1050)
    assert t1.gross_profit == pytest.approx(500.0)
    assert t1.swap == pytest.approx(-2.0)
    assert t1.commission == pytest.approx(-7.0)
    assert t1.net_pnl == pytest.approx(491.0)

    t2 = trades[1]
    assert t2.position_id == 202
    assert t2.symbol == "XAUUSD"
    assert t2.direction == "SELL"
    assert t2.volume == pytest.approx(0.5)
    assert t2.open_price == pytest.approx(2650.0)
    assert t2.close_price == pytest.approx(2656.0)
    assert t2.gross_profit == pytest.approx(-300.0)
    assert t2.swap == pytest.approx(-1.0)
    assert t2.commission == pytest.approx(-4.0)
    assert t2.net_pnl == pytest.approx(-305.0)


def test_sync_preserves_notes_tags_and_screenshots(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MT5DASH_DATA_DIR", str(tmp_path))
    source = FakeDataSource(_make_sample_deals())
    app = create_app(token=TEST_TOKEN, data_source=source)

    with TestClient(app) as client:
        # Vérifie la création automatique de data.db et shots/
        assert (tmp_path / "data.db").is_file()
        assert (tmp_path / "shots").is_dir()

        # La synchronisation initiale au démarrage a déjà inséré les 2 trades
        list_resp = client.get("/trades", headers=AUTH_HEADERS)
        assert list_resp.status_code == 200
        assert len(list_resp.json()) == 2

        # Filtre par symbole
        filtered = client.get("/trades", params={"symbol": "eurusd"}, headers=AUTH_HEADERS)
        assert filtered.status_code == 200
        assert [t["position_id"] for t in filtered.json()] == [101]

        # Ajoute des notes et tags
        patch_resp = client.patch(
            "/trades/101/notes",
            json={"notes": "Belle cassure de structure", "tags": ["BOS", "London"]},
            headers=AUTH_HEADERS,
        )
        assert patch_resp.status_code == 200
        assert patch_resp.json()["notes"] == "Belle cassure de structure"
        assert patch_resp.json()["tags"] == ["BOS", "London"]

        # Relance POST /trades/sync et vérifie que les notes/tags sont préservés
        sync_resp = client.post("/trades/sync", headers=AUTH_HEADERS)
        assert sync_resp.status_code == 200
        assert sync_resp.json()["trades_synced"] == 2

        detail_resp = client.get("/trades/101", headers=AUTH_HEADERS)
        assert detail_resp.status_code == 200
        detail = detail_resp.json()
        assert detail["notes"] == "Belle cassure de structure"
        assert detail["tags"] == ["BOS", "London"]


def test_screenshot_full_lifecycle(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MT5DASH_DATA_DIR", str(tmp_path))
    source = FakeDataSource(_make_sample_deals())
    app = create_app(token=TEST_TOKEN, data_source=source)

    with TestClient(app) as client:
        # Format non supporté -> 400
        bad_resp = client.post(
            "/trades/101/screenshots",
            files={"file": ("notes.txt", b"hello", "text/plain")},
            headers=AUTH_HEADERS,
        )
        assert bad_resp.status_code == 400

        # Fichier trop volumineux (> 15 Mo) -> 413
        oversized = b"\x89PNG\r\n\x1a\n" + (b"\x00" * MAX_SCREENSHOT_BYTES)
        big_resp = client.post(
            "/trades/101/screenshots",
            files={"file": ("huge.png", oversized, "image/png")},
            headers=AUTH_HEADERS,
        )
        assert big_resp.status_code == 413

        # Upload valide
        upload_resp = client.post(
            "/trades/101/screenshots",
            files={"file": ("setup.png", SAMPLE_PNG, "image/png")},
            data={"caption": "Entrée M15 après BOS"},
            headers=AUTH_HEADERS,
        )
        assert upload_resp.status_code == 201
        shot = upload_resp.json()
        shot_id = shot["id"]
        shot_file = tmp_path / "shots" / shot["filename"]
        assert shot_file.is_file()
        assert shot["caption"] == "Entrée M15 après BOS"

        # Vérifie que la capture apparaît dans GET /trades/101
        detail_resp = client.get("/trades/101", headers=AUTH_HEADERS)
        assert detail_resp.status_code == 200
        assert len(detail_resp.json()["screenshots"]) == 1
        assert detail_resp.json()["screenshots"][0]["id"] == shot_id

        # Lecture sans token -> 401
        unauth_resp = client.get(f"/screenshots/{shot_id}")
        assert unauth_resp.status_code == 401

        # Lecture avec token -> 200 + contenu identique
        get_resp = client.get(f"/screenshots/{shot_id}", headers=AUTH_HEADERS)
        assert get_resp.status_code == 200
        assert get_resp.headers["content-type"] == "image/png"
        assert get_resp.content == SAMPLE_PNG

        # Suppression -> 204 + fichier retiré du disque et de SQLite
        del_resp = client.delete(f"/screenshots/{shot_id}", headers=AUTH_HEADERS)
        assert del_resp.status_code == 204
        assert not shot_file.exists()

        missing_resp = client.get(f"/screenshots/{shot_id}", headers=AUTH_HEADERS)
        assert missing_resp.status_code == 404
