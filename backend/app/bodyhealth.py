"""bodyHealth API routes & compatibility helpers (backed by app.bodyguard)."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from starlette.datastructures import State

from app import textmode
from app.bodyguard.core.config import HISTORY_STEP, MAX_HISTORY_POINTS, ZONES
from app.bodyguard.core.repository import InMemoryStateRepository
from app.bodyguard.schemas.health import (
    AutoSimIn,
    BodyHealth,
    HistoryPoint,
    Incident,
    ManualReportIn,
    Metric,
    MetricId,
    Risk,
    ScenarioIn,
    ScenarioOut,
    SensorIn,
    Sos,
    SosIn,
    Status,
    TelemetryIn,
    Weather,
)
from app.bodyguard.services.detection_service import SPECS, MetricSpec, assess_vitals
from app.bodyguard.services.risk_service import RANK, compute_zones, overall_risk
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
    scenario_vitals,
    send_sos,
)
from app.bodyguard.services.weather_service import get_weather_advisory
from app.deps import Log, Now
from app.logs import Logger

LABELS: dict[Status, str] = {
    "normal": "normal",
    "warning": "attention",
    "critical": "critique",
    "unavailable": "indisponible",
}

assess = assess_vitals
zones = compute_zones


class WearableStore:
    """Compatibility wrapper storing wearable link state inside InMemoryStateRepository."""

    def __init__(self, repo: InMemoryStateRepository | None = None) -> None:
        self._repo = repo or InMemoryStateRepository()

    def set(self, data: SensorIn) -> None:
        self._repo.set_sensor(data)

    def read(self) -> tuple[bool, frozenset[str]]:
        return self._repo.read_sensor()


router = APIRouter(prefix="/api/bodyhealth", tags=["bodyhealth"])


def get_care(request: Request) -> InMemoryStateRepository:
    return request.app.state.care


Care = Annotated[InMemoryStateRepository, Depends(get_care)]


def build(state: State, at: datetime, log: Logger) -> BodyHealth:
    return build_summary(state, at, log)


@router.get("")
def body_health(request: Request, now: Now, log: Log) -> BodyHealth:
    """Vital signs, overall risk, affected body zones, incidents with first aid, escalation."""
    result = build(request.app.state, now(), log)
    if textmode.is_terminal(request):
        return textmode.text(render(result))
    return result


@router.get("/history")
def history(
    request: Request,
    now: Now,
    points: Annotated[int, Query(ge=1, le=MAX_HISTORY_POINTS)] = 24,
) -> list[HistoryPoint]:
    """Readings every 10 minutes, oldest first, for the trend chart."""
    return build_history(request, now(), points=points)


@router.post("/sensor")
def set_sensor(data: SensorIn, request: Request, now: Now, log: Log) -> BodyHealth:
    """Connect / disconnect the wearable, or simulate missing channels."""
    return handle_sensor(data, request, now, log)


@router.post("/telemetry")
def set_telemetry(data: TelemetryIn, request: Request, now: Now, log: Log) -> BodyHealth:
    """Apply custom vital-sign overrides or clear back to simulator."""
    return handle_custom_telemetry(data, request, now, log)


@router.post("/report", status_code=201)
def submit_report(data: ManualReportIn, request: Request, now: Now, log: Log) -> BodyHealth:
    """Report a localized symptom or injury validated against open-anatomy-3d keys."""
    return handle_report(data, request, now, log)


@router.get("/weather")
def weather(request: Request, now: Now, log: Log) -> Weather:
    """Conditions where the explorer is, with storm and heat-rise alerts for the next 12 h."""
    result = get_weather_advisory(request.app.state.sim, now(), log)
    if textmode.is_terminal(request):
        return textmode.text(render_weather(result))
    return result


@router.get("/scenarios")
def scenarios() -> list[ScenarioOut]:
    """Demo situations for the jury."""
    return list_scenarios()


@router.post("/scenario")
def start_scenario(data: ScenarioIn, request: Request, now: Now, log: Log) -> BodyHealth:
    """Start a demo scenario, or stop it with `{"scenario_id": null}`."""
    return handle_scenario(data, request, now, log)


@router.post("/scenario/random")
def random_scenario(request: Request, now: Now, log: Log) -> BodyHealth:
    """Trigger a random demo scenario immediately."""
    return handle_random_scenario(request, now, log)


@router.post("/scenario/auto")
def auto_scenario(data: AutoSimIn, request: Request, now: Now, log: Log) -> BodyHealth:
    """Toggle automatic random scenario rotation."""
    return handle_auto_simulation(data, request, now, log)


@router.post("/reset")
def reset(request: Request, now: Now, log: Log) -> BodyHealth:
    """Back to live sensors: no scenario, wearable connected. The SOS and emergency logs are kept."""
    return handle_reset(request, now, log)


@router.post("/incidents/{incident_id}/ack")
def acknowledge_incident(incident_id: str, request: Request, log: Log) -> Incident:
    return handle_ack_incident(incident_id, request, log)


@router.post("/incidents/{incident_id}/resolve")
def resolve_incident(incident_id: str, request: Request, log: Log) -> Incident:
    return handle_resolve_incident(incident_id, request, log)


@router.get("/sos")
def sos_history(care: Care) -> list[Sos]:
    return care.history()


@router.post("/sos", status_code=201)
def trigger_sos(data: SosIn, request: Request, now: Now, log: Log) -> Sos:
    return handle_trigger_sos(data, request, now, log)


@router.post("/sos/{sos_id}/ack")
def acknowledge_sos(sos_id: str, request: Request) -> Sos:
    return handle_ack_sos(sos_id, request)


def render(bh: BodyHealth) -> str:
    rows = [
        textmode.row("Risque", LABELS[bh.risk].upper()),
        textmode.row("Capteur", "connecté" if bh.connected else "DÉCONNECTÉ"),
    ]
    for m in bh.metrics:
        value = "indisponible" if m.value is None else f"{m.value:g} {m.unit} ({LABELS[m.status]})"
        rows.append(textmode.row(m.label, value))
    if bh.resp_rate_bpm is not None:
        rows.append(textmode.row("Fréq. resp.", f"{bh.resp_rate_bpm} resp/min ({LABELS[bh.resp_rate_status]})"))
    for i in bh.incidents:
        rows.append(textmode.row("Incident", f"{i.title} ({LABELS[i.severity]}) : {i.advice.summary}"))
    return "\n".join(["BODYHEALTH", textmode.rule("="), *rows]) + "\n"


def render_weather(w: Weather) -> str:
    rows = [
        textmode.row("Lieu", w.location),
        textmode.row("Ciel", w.description),
        textmode.row("Air", f"{w.temp_c:g} °C (ressenti {w.feels_like_c:g} °C)"),
        textmode.row("Vent", f"{w.wind_kmh:g} km/h · humidité {w.humidity_pct:g} %"),
    ]
    rows += [textmode.row(LABELS[a.severity].capitalize(), f"{a.title} : {a.detail}") for a in w.alerts]
    return "\n".join(["MÉTÉO", textmode.rule("="), *rows]) + "\n"


__all__ = [
    "HISTORY_STEP",
    "LABELS",
    "MAX_HISTORY_POINTS",
    "RANK",
    "SPECS",
    "ZONES",
    "BodyHealth",
    "Metric",
    "MetricId",
    "MetricSpec",
    "Risk",
    "Status",
    "WearableStore",
    "assess",
    "build",
    "overall_risk",
    "render",
    "render_weather",
    "router",
    "scenario_vitals",
    "send_sos",
    "zones",
]
