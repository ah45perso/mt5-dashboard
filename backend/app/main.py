"""Point d'entrée FastAPI du backend local MT5Dash."""

from __future__ import annotations

import argparse
import os
import secrets
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta

import uvicorn
from fastapi import FastAPI, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.sources.base import (
    AccountInfo,
    DataSource,
    DataSourceUnavailableError,
    Deal,
    Position,
)
from app.sources.mt5_source import MT5Source

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765
DEFAULT_DEALS_LOOKBACK_DAYS = 30


class HealthResponse(BaseModel):
    """Réponse du endpoint de santé."""

    status: str


def create_app(
    token: str | None = None,
    data_source: DataSource | None = None,
) -> FastAPI:
    """Construit et configure l'application FastAPI MT5Dash."""
    expected_token = token if token is not None else os.environ.get("MT5DASH_TOKEN", "")
    source: DataSource = data_source if data_source is not None else MT5Source()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        yield
        if isinstance(source, MT5Source):
            source.shutdown()

    application = FastAPI(
        title="MT5Dash Local Backend",
        version="0.1.0",
        telemetry={"tracing": False, "metrics": False, "logs": False},
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )

    @application.middleware("http")
    async def bearer_auth_middleware(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        auth_header = request.headers.get("Authorization")
        if (
            not expected_token
            or not auth_header
            or not auth_header.startswith("Bearer ")
        ):
            return JSONResponse(
                status_code=status.HTTP_401_UNAUTHORIZED,
                content={"detail": "Jeton d'authentification manquant ou invalide."},
                headers={"WWW-Authenticate": "Bearer"},
            )

        provided_token = auth_header.removeprefix("Bearer ")
        if not secrets.compare_digest(provided_token, expected_token):
            return JSONResponse(
                status_code=status.HTTP_401_UNAUTHORIZED,
                content={"detail": "Jeton d'authentification manquant ou invalide."},
                headers={"WWW-Authenticate": "Bearer"},
            )

        return await call_next(request)

    @application.exception_handler(DataSourceUnavailableError)
    async def data_source_unavailable_handler(
        _request: Request,
        exc: DataSourceUnavailableError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": str(exc)},
        )

    @application.get("/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        """Vérifie que le backend local est en ligne."""
        return HealthResponse(status="ok")

    @application.get("/account", response_model=AccountInfo)
    def get_account() -> AccountInfo:
        """Retourne les informations du compte MT5 en lecture seule."""
        return source.get_account()

    @application.get("/positions", response_model=list[Position])
    def get_positions() -> list[Position]:
        """Retourne les positions actuellement ouvertes sur MT5."""
        return source.get_open_positions()

    @application.get("/deals", response_model=list[Deal])
    def get_deals(
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
    ) -> list[Deal]:
        """Retourne les transactions clôturées sur la période demandée."""
        end = to_dt if to_dt is not None else datetime.now(tz=UTC)
        start = (
            from_dt
            if from_dt is not None
            else end - timedelta(days=DEFAULT_DEALS_LOOKBACK_DAYS)
        )
        if start > end:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Le paramètre from_dt doit être antérieur ou égal à to_dt.",
            )
        return source.get_closed_deals(start, end)

    return application


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    """Analyse les arguments CLI (--port, --token) avec fallback sur l'environnement."""
    env_port_raw = os.environ.get("MT5DASH_PORT", str(DEFAULT_PORT))
    try:
        default_port = int(env_port_raw)
    except ValueError:
        default_port = DEFAULT_PORT

    parser = argparse.ArgumentParser(description="Backend local MT5Dash (lecture seule)")
    parser.add_argument(
        "--port",
        type=int,
        default=default_port,
        help="Port d'écoute local sur 127.0.0.1 (fallback: MT5DASH_PORT).",
    )
    parser.add_argument(
        "--token",
        type=str,
        default=os.environ.get("MT5DASH_TOKEN", ""),
        help="Jeton Bearer requis sur toutes les routes (fallback: MT5DASH_TOKEN).",
    )
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> None:
    """Lance le serveur uvicorn uniquement sur 127.0.0.1."""
    args = parse_args(argv)
    token: str = args.token or secrets.token_urlsafe(32)
    application = create_app(token=token)
    uvicorn.run(application, host=DEFAULT_HOST, port=args.port)


app = create_app()

if __name__ == "__main__":
    main()
