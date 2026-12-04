"""Application factory. `create_app()` wires routers, middleware and state."""

from __future__ import annotations

import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path

from anyio import create_task_group, sleep, to_thread
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, Response

from app import (
    admin,
    alerts,
    bodyhealth,
    bodyhealth_care,
    checklist,
    cockpit,
    detective,
    escape,
    hq,
    incidents,
    mcp,
    middleware,
    mission_telemetry,
    textmode,
    vigilance,
)
from app.bodyguard.api.routes import health as bodyguard_v1
from app.deps import Clock
from app.detective_journal import DecisionJournal
from app.logs import Logger, LogStore
from app.simulator import Simulator

WEB_DIR = Path(__file__).resolve().parent.parent / "web" / "dist"
BODYHEALTH_POLL_SECONDS = 1.0

NOT_BUILT = (
    "<!doctype html><meta charset=utf-8><title>NDI</title>"
    "<p>API up. Frontend not built yet: <code>make build</code>.</p>"
)


def utc_now() -> datetime:
    return datetime.now(UTC)


async def monitor_bodyhealth(app: FastAPI) -> None:
    state = app.state
    while True:
        await sleep(BODYHEALTH_POLL_SECONDS)
        at = state.clock()
        await to_thread.run_sync(state.mission.advance, at)
        await to_thread.run_sync(bodyhealth.build, state, at, state.log)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with create_task_group() as tasks:
        tasks.start_soon(monitor_bodyhealth, app)
        try:
            yield
        finally:
            tasks.cancel_scope.cancel()
            app.state.detective.close()


def create_app(
    *,
    logger: Logger | None = None,
    clock: Clock = utc_now,
    sim: Simulator | None = None,
    web_dir: Path = WEB_DIR,
    detective_db: str = ":memory:",
) -> FastAPI:
    app = FastAPI(title="NDI 2026 — assistant de l'explorateur", version="0.1.0", lifespan=lifespan)
    app.state.log = logger or Logger(LogStore())
    app.state.clock = clock
    app.state.sim = sim or Simulator()
    app.state.mission = mission_telemetry.MissionStore()
    app.state.alerts = alerts.AlertStore()
    app.state.checklist = checklist.ChecklistStore()
    app.state.vigilance = vigilance.VigilanceStore()
    app.state.incidents = incidents.NamibStore()
    app.state.care = bodyhealth_care.CareStore()
    app.state.wearable = bodyhealth.WearableStore(app.state.care)
    app.state.detective = DecisionJournal(detective_db)
    app.state.escape = escape.EscapeStore()
    app.state.started = time.monotonic()

    middleware.install(app)
    # One router per workstream. Keep the SPA catch-all route below last.
    for module in (
        admin,
        cockpit,
        alerts,
        checklist,
        detective,
        vigilance,
        bodyhealth,
        bodyguard_v1,
        escape,
        hq,
        incidents,
        mcp,
        mission_telemetry,
    ):
        app.include_router(module.router)

    @app.get("/api/health", tags=["meta"])
    def health(request: Request):
        uptime = int(time.monotonic() - request.app.state.started)
        if textmode.is_terminal(request):
            return textmode.text(f"status: ok\nuptime: {uptime}s\n")
        return {"status": "ok", "uptime_s": uptime}

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(request: Request, path: str) -> Response:
        """Serve the built SPA; unknown paths fall back to index.html (hash router)."""
        if textmode.is_terminal(request):
            return terminal_page(request, path)
        if path.startswith("api/"):
            return Response('{"error":"not found"}', status_code=404, media_type="application/json")
        files = built_files(web_dir)
        # The URL is only used as a lookup key: the file path always comes from the
        # listing of the build folder, never from user input (no path traversal).
        found = files.get(path)
        if found is not None:
            immutable = path.startswith("assets/")  # Vite hashes asset names
            headers = {"Cache-Control": "public, max-age=31536000, immutable"} if immutable else {}
            return FileResponse(found, headers=headers)
        if "index.html" not in files:
            return HTMLResponse(NOT_BUILT)
        return FileResponse(files["index.html"])

    return app


def built_files(web_dir: Path) -> dict[str, Path]:
    """Every file of the front build, keyed by its URL path (e.g. "assets/index-abc.js")."""
    if not web_dir.is_dir():
        return {}
    return {f.relative_to(web_dir).as_posix(): f for f in web_dir.rglob("*") if f.is_file()}


def terminal_page(request: Request, path: str) -> Response:
    if path:
        return textmode.text("404 - introuvable\n", status_code=404)
    state = request.app.state
    at = state.clock()
    return textmode.text(
        textmode.render_home(state.sim.snapshot(at), state.alerts.list(active_only=True), state.sim.forecast(at, 6))
    )
