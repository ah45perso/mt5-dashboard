"""Point d'entrée FastAPI du backend local MT5Dash."""

from __future__ import annotations

import argparse
import logging
import os
import secrets
import sys
import threading
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, Request, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from app.sources.base import (
    AccountInfo,
    ConnectionStatus,
    DataSource,
    DataSourceUnavailableError,
    Deal,
    Position,
)
from app.sources.mt5_source import MT5Source
from app.stats import TradingStats, compute_stats
from app.storage import (
    ALLOWED_IMAGE_EXTENSIONS,
    EXTENSION_TO_MEDIA_TYPE,
    MAX_SCREENSHOT_BYTES,
    ScreenshotRecord,
    Storage,
    TradeDetail,
    TradeRecord,
    validate_image_magic_bytes,
)
from app.sync import SyncResult, sync_trades

logger = logging.getLogger(__name__)

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765
DEFAULT_DEALS_LOOKBACK_DAYS = 30


class HealthResponse(BaseModel):
    """Réponse du endpoint de santé."""

    status: str


class TradeNotesUpdate(BaseModel):
    """Corps de requête pour la mise à jour des notes et tags d'un trade."""

    notes: str = ""
    tags: list[str] = Field(default_factory=list)


class TradeRiskUpdate(BaseModel):
    """Corps de requête pour la mise à jour des paramètres de risque (R:R)."""

    initial_sl: float | None = None
    take_profit: float | None = None
    risk_amount: float | None = None


def _validate_date_range(from_dt: datetime | None, to_dt: datetime | None) -> None:
    if from_dt is not None and to_dt is not None and from_dt > to_dt:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Le paramètre from_dt doit être antérieur ou égal à to_dt.",
        )


def _resolve_upload_extension(upload: UploadFile) -> str | None:
    content_type = (upload.content_type or "").lower().split(";")[0].strip()
    if content_type in ALLOWED_IMAGE_EXTENSIONS:
        return ALLOWED_IMAGE_EXTENSIONS[content_type]

    if upload.filename:
        suffix = Path(upload.filename).suffix.lower().lstrip(".")
        if suffix in EXTENSION_TO_MEDIA_TYPE:
            return "jpg" if suffix == "jpeg" else suffix

    return None


def _is_allowed_host(host_header: str | None) -> bool:
    """Protège le serveur local contre les attaques par DNS rebinding."""
    if not host_header:
        return True
    hostname = host_header.split(":")[0].strip().lower()
    return hostname in {"127.0.0.1", "testserver"}


def create_app(
    token: str | None = None,
    data_source: DataSource | None = None,
    storage: Storage | None = None,
) -> FastAPI:
    """Construit et configure l'application FastAPI MT5Dash."""
    expected_token = token if token is not None else os.environ.get("MT5DASH_TOKEN", "")
    source: DataSource = data_source if data_source is not None else MT5Source()
    store: Storage = storage if storage is not None else Storage()
    sync_lock = threading.Lock()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        store.initialize()

        def _initial_sync() -> None:
            with sync_lock:
                try:
                    sync_trades(source, store)
                except DataSourceUnavailableError:
                    logger.info(
                        "Synchronisation initiale ignorée : terminal MT5 non connecté."
                    )

        if isinstance(source, MT5Source):
            threading.Thread(
                target=_initial_sync,
                name="mt5dash-initial-sync",
                daemon=True,
            ).start()
        else:
            _initial_sync()
        yield
        if isinstance(source, MT5Source):
            source.shutdown()

    application = FastAPI(
        title="MT5Dash Local Backend",
        version="0.2.0",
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
        if not _is_allowed_host(request.headers.get("Host")):
            return JSONResponse(
                status_code=status.HTTP_403_FORBIDDEN,
                content={"detail": "En-tête Host non autorisé (accès local 127.0.0.1 uniquement)."},
            )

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

        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    application.add_middleware(
        CORSMiddleware,
        allow_origins=["null"],
        allow_origin_regex=r"^http://127\.0\.0\.1(:\d+)?$",
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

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

    @application.get("/mt5/status", response_model=ConnectionStatus)
    def get_mt5_status() -> ConnectionStatus:
        """Retourne l'état détaillé de la connexion lecture seule à MT5."""
        return source.get_connection_status()

    @application.post("/mt5/reconnect", response_model=ConnectionStatus)
    def post_mt5_reconnect() -> ConnectionStatus:
        """Force une réinitialisation et reconnexion immédiate au terminal MT5."""
        return source.reconnect()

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
        _validate_date_range(start, end)
        return source.get_closed_deals(start, end)

    @application.post("/trades/sync", response_model=SyncResult)
    def post_trades_sync(
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
    ) -> SyncResult:
        """Synchronise les deals MT5 vers SQLite en conservant notes, tags et captures."""
        _validate_date_range(from_dt, to_dt)
        with sync_lock:
            return sync_trades(source, store, from_dt=from_dt, to_dt=to_dt)

    @application.get("/trades", response_model=list[TradeRecord])
    def list_trades(
        symbol: str | None = None,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
    ) -> list[TradeRecord]:
        """Retourne la liste des trades fermés enregistrés dans SQLite."""
        _validate_date_range(from_dt, to_dt)
        return store.list_trades(symbol=symbol, from_dt=from_dt, to_dt=to_dt)

    @application.get("/trades/{position_id}", response_model=TradeDetail)
    def get_trade_detail(position_id: int) -> TradeDetail:
        """Retourne le détail d'un trade avec ses notes, tags et captures."""
        trade = store.get_trade(position_id)
        if trade is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Trade {position_id} introuvable.",
            )
        return trade

    @application.patch("/trades/{position_id}/notes", response_model=TradeDetail)
    def patch_trade_notes(
        position_id: int,
        payload: TradeNotesUpdate,
    ) -> TradeDetail:
        """Met à jour les notes et les tags d'un trade."""
        updated = store.update_trade_notes(
            position_id=position_id,
            notes=payload.notes,
            tags=payload.tags,
        )
        if updated is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Trade {position_id} introuvable.",
            )
        return updated

    @application.patch("/trades/{position_id}/risk", response_model=TradeDetail)
    def patch_trade_risk(
        position_id: int,
        payload: TradeRiskUpdate,
    ) -> TradeDetail:
        """Met à jour SL initial, TP et/ou risque en devise puis recalcule R:R et R réalisé."""
        if payload.risk_amount is not None and payload.risk_amount < 0.0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Le montant de risque (risk_amount) doit être positif.",
            )
        updated = store.update_trade_risk(
            position_id=position_id,
            initial_sl=payload.initial_sl,
            take_profit=payload.take_profit,
            risk_amount=payload.risk_amount,
            fields_set=set(payload.model_fields_set),
        )
        if updated is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Trade {position_id} introuvable.",
            )
        return updated

    @application.post(
        "/trades/{position_id}/screenshots",
        response_model=ScreenshotRecord,
        status_code=status.HTTP_201_CREATED,
    )
    async def upload_trade_screenshot(
        position_id: int,
        file: Annotated[UploadFile, File(...)],
        caption: Annotated[str, Form()] = "",
    ) -> ScreenshotRecord:
        """Enregistre une capture d'écran (PNG/JPG/WEBP, max 15 Mo) pour un trade."""
        if not store.trade_exists(position_id):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Trade {position_id} introuvable.",
            )

        ext = _resolve_upload_extension(file)
        if ext is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Format d'image non supporté. Formats acceptés : PNG, JPG, WEBP.",
            )

        content = await file.read(MAX_SCREENSHOT_BYTES + 1)
        if not content:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Le fichier image est vide.",
            )
        if len(content) > MAX_SCREENSHOT_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail="La taille maximale d'une capture d'écran est de 15 Mo.",
            )
        if not validate_image_magic_bytes(content, ext):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Le contenu binaire du fichier ne correspond pas à une image PNG, JPG ou WEBP valide.",
            )

        return store.save_screenshot(
            position_id=position_id,
            content=content,
            extension=ext,
            caption=caption,
        )

    @application.get("/screenshots/{screenshot_id}")
    def get_screenshot(screenshot_id: str) -> FileResponse:
        """Renvoie le fichier image local correspondant à une capture."""
        found = store.get_screenshot(screenshot_id)
        if found is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Capture d'écran introuvable.",
            )

        record, file_path = found
        if not file_path.is_file():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Fichier de capture introuvable sur le disque.",
            )

        suffix = file_path.suffix.lower().lstrip(".")
        media_type = EXTENSION_TO_MEDIA_TYPE.get(suffix, "application/octet-stream")
        return FileResponse(
            path=file_path,
            media_type=media_type,
            filename=record.filename,
        )

    @application.delete(
        "/screenshots/{screenshot_id}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def delete_screenshot(screenshot_id: str) -> Response:
        """Supprime une capture d'écran de SQLite et du disque."""
        deleted = store.delete_screenshot(screenshot_id)
        if not deleted:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Capture d'écran introuvable.",
            )
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    @application.get("/stats", response_model=TradingStats)
    def get_stats(
        symbol: str | None = None,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
    ) -> TradingStats:
        """Calcule les statistiques de trading sur les trades fermés filtrés."""
        _validate_date_range(from_dt, to_dt)
        trades = store.list_trades(symbol=symbol, from_dt=from_dt, to_dt=to_dt)
        return compute_stats(trades)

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
    # Sous PyInstaller --noconsole, sys.stdout/sys.stderr peuvent être None
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")  # noqa: SIM115
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")  # noqa: SIM115

    args = parse_args(argv)
    token: str = args.token or secrets.token_urlsafe(32)
    application = create_app(token=token)
    uvicorn.run(
        application,
        host=DEFAULT_HOST,
        port=args.port,
        log_config=None,
        use_colors=False,
    )


if __name__ == "__main__":
    main()
