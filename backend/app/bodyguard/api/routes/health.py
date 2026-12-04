"""BODYGUARD `/api/v1` router: health summary, SSE stream, reports, custom telemetry, SOS, and weather."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query, Request
from fastapi.responses import StreamingResponse

from app import textmode
from app.bodyguard.core.config import MAX_HISTORY_POINTS
from app.bodyguard.data.anatomy_catalog import search_structures
from app.bodyguard.schemas.health import (
    AutoSimIn,
    BodyHealth,
    EmergencyEvent,
    HistoryPoint,
    Incident,
    ManualReportIn,
    ScenarioIn,
    ScenarioOut,
    SensorIn,
    Sos,
    SosIn,
    TelemetryIn,
    Weather,
)
from app.bodyguard.services.state_service import (
    build_history,
    build_summary,
    handle_ack_incident,
    handle_ack_sos,
    handle_auto_simulation,
    handle_custom_telemetry,
    handle_random_scenario,
    handle_report,
    handle_reset,
    handle_resolve_incident,
    handle_scenario,
    handle_sensor,
    handle_trigger_sos,
    list_scenarios,
    sse_stream,
)
from app.bodyguard.services.weather_service import get_weather_advisory
from app.deps import Log, Now

router = APIRouter(prefix="/api/v1", tags=["bodyguard-v1"])


@router.get("/health/summary")
def health_summary(request: Request, now: Now, log: Log) -> BodyHealth:
    """Unified explorer health summary with vitals, 3D structures, incidents, and escalation."""
    result = build_summary(request.app.state, now(), log)
    if textmode.is_terminal(request):
        from app.bodyhealth import render

        return textmode.text(render(result))
    return result


@router.get("/health/history")
def health_history(
    request: Request,
    now: Now,
    points: Annotated[int, Query(ge=1, le=MAX_HISTORY_POINTS)] = 24,
) -> list[HistoryPoint]:
    return build_history(request, now(), points=points)


@router.get("/health/stream")
def health_stream(
    request: Request,
    now: Now,
    log: Log,
    interval_s: Annotated[float, Query(ge=0.0, le=10.0)] = 1.0,
    max_events: Annotated[int | None, Query(ge=1, le=100)] = None,
) -> StreamingResponse:
    """Server-Sent Events stream pushing `summary`, `history`, and `emergency_history` every 1.0 s."""
    return StreamingResponse(
        sse_stream(request, now, log, interval_s=interval_s, max_events=max_events),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/health/emergencies")
def emergency_history(request: Request) -> list[EmergencyEvent]:
    """Chronological emergency log preserved across resets."""
    return request.app.state.care.emergency_history_list()


@router.post("/telemetry/sensor")
def set_sensor(data: SensorIn, request: Request, now: Now, log: Log) -> BodyHealth:
    return handle_sensor(data, request, now, log)


@router.post("/telemetry/custom")
def set_custom_telemetry(data: TelemetryIn, request: Request, now: Now, log: Log) -> BodyHealth:
    return handle_custom_telemetry(data, request, now, log)


@router.post("/reports", status_code=201)
def create_report(data: ManualReportIn, request: Request, now: Now, log: Log) -> BodyHealth:
    """Report a symptom or localized injury validated against the 147 open-anatomy-3d keys."""
    return handle_report(data, request, now, log)


@router.get("/scenarios")
def get_scenarios() -> list[ScenarioOut]:
    return list_scenarios()


@router.post("/scenarios")
def start_scenario(data: ScenarioIn, request: Request, now: Now, log: Log) -> BodyHealth:
    return handle_scenario(data, request, now, log)


@router.post("/scenarios/random")
def start_random_scenario(request: Request, now: Now, log: Log) -> BodyHealth:
    return handle_random_scenario(request, now, log)


@router.post("/scenarios/auto")
def toggle_auto_simulation(data: AutoSimIn, request: Request, now: Now, log: Log) -> BodyHealth:
    return handle_auto_simulation(data, request, now, log)


@router.post("/demo/reset")
def reset_demo(request: Request, now: Now, log: Log) -> BodyHealth:
    return handle_reset(request, now, log)


@router.post("/incidents/{incident_id}/ack")
def ack_incident(incident_id: str, request: Request, log: Log) -> Incident:
    return handle_ack_incident(incident_id, request, log)


@router.post("/incidents/{incident_id}/resolve")
def resolve_incident(incident_id: str, request: Request, log: Log) -> Incident:
    return handle_resolve_incident(incident_id, request, log)


@router.get("/sos")
def sos_list(request: Request) -> list[Sos]:
    return request.app.state.care.history()


@router.post("/sos", status_code=201)
def sos_send(data: SosIn, request: Request, now: Now, log: Log) -> Sos:
    return handle_trigger_sos(data, request, now, log)


@router.post("/sos/{sos_id}/ack")
def sos_ack(sos_id: str, request: Request) -> Sos:
    return handle_ack_sos(sos_id, request)


@router.get("/weather/current")
def weather_current(request: Request, now: Now, log: Log) -> Weather:
    """Namib Desert conditions & alerts (live OpenWeatherMap / Open-Meteo with offline fallback)."""
    result = get_weather_advisory(request.app.state.sim, now(), log, default_live=True)
    if textmode.is_terminal(request):
        from app.bodyhealth import render_weather

        return textmode.text(render_weather(result))
    return result


@router.get("/anatomy/structures")
def anatomy_structures(q: str = "", system: str | None = None) -> list[dict]:
    """Search across the 147 open-anatomy-3d structures."""
    return search_structures(q, system)
