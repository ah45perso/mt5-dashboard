"""Tests de sécurité et d'analyse statique pour le backend MT5Dash."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.sources.base import (
    AccountInfo,
    DataSource,
    DataSourceUnavailableError,
    Deal,
    Position,
)

TEST_TOKEN = "secret-test-token-mt5dash"
FORBIDDEN_MT5_CALLS = ("order_" + "send", "order_" + "check")


class UnavailableDataSource(DataSource):
    """Fausse source simulant un terminal MT5 fermé ou déconnecté."""

    def get_account(self) -> AccountInfo:
        raise DataSourceUnavailableError("Terminal MT5 fermé.")

    def get_open_positions(self) -> list[Position]:
        raise DataSourceUnavailableError("Terminal MT5 fermé.")

    def get_closed_deals(self, from_dt: datetime, to_dt: datetime) -> list[Deal]:
        raise DataSourceUnavailableError("Terminal MT5 fermé.")


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("MT5DASH_DATA_DIR", str(tmp_path))
    app = create_app(token=TEST_TOKEN, data_source=UnavailableDataSource())
    return TestClient(app)


@pytest.mark.parametrize("path", ["/health", "/account", "/positions", "/deals"])
def test_rejects_request_without_token(client: TestClient, path: str) -> None:
    response = client.get(path)
    assert response.status_code == 401


@pytest.mark.parametrize(
    "auth_header",
    [
        "Bearer mauvais-token",
        "Bearer ",
        "Basic dXNlcjpwYXNz",
        TEST_TOKEN,
    ],
)
def test_rejects_request_with_invalid_token(
    client: TestClient,
    auth_header: str,
) -> None:
    response = client.get("/health", headers={"Authorization": auth_header})
    assert response.status_code == 401


def test_health_succeeds_with_valid_token(client: TestClient) -> None:
    response = client.get(
        "/health",
        headers={"Authorization": f"Bearer {TEST_TOKEN}"},
    )
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize("path", ["/account", "/positions", "/deals"])
def test_returns_503_when_mt5_unavailable(client: TestClient, path: str) -> None:
    response = client.get(
        path,
        headers={"Authorization": f"Bearer {TEST_TOKEN}"},
    )
    assert response.status_code == 503


def test_static_analysis_no_forbidden_mt5_write_calls() -> None:
    """Vérifie qu'aucun fichier .py dans backend/ ne contient d'appel interdit MT5."""
    backend_root = Path(__file__).resolve().parents[1]
    python_files = sorted(backend_root.rglob("*.py"))
    assert python_files, "Aucun fichier Python trouvé dans backend/."

    violations: list[str] = []
    for py_file in python_files:
        content = py_file.read_text(encoding="utf-8")
        for forbidden in FORBIDDEN_MT5_CALLS:
            if forbidden in content:
                rel_path = py_file.relative_to(backend_root)
                violations.append(f"{rel_path}: contient '{forbidden}'")

    assert not violations, "Appels MT5 interdits détectés :\n" + "\n".join(violations)
