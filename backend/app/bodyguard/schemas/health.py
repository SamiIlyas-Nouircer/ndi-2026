"""Pydantic schemas shared across /api/bodyhealth and /api/v1 endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.bodyguard.data.anatomy_catalog import is_valid_structure
from app.bodyguard.data.incidents import DISCLAIMER, IncidentType, Severity, Zone

MetricId = Literal["heart_rate", "body_temp", "spo2", "hydration"]
Status = Literal["normal", "warning", "critical", "unavailable"]
Risk = Literal["normal", "warning", "critical"]
Source = Literal["capteurs", "scenario", "symptomes", "hybride", "environnement"]
SosStatus = Literal["en_attente", "transmis", "echec"]
WeatherSource = Literal["simulator", "openweathermap", "open-meteo"]


class Metric(BaseModel):
    id: MetricId
    label: str
    value: float | None
    unit: str
    status: Status
    zone: Zone


class Advice(BaseModel):
    summary: str
    steps: list[str]
    do_not: list[str]
    escalate_if: str
    disclaimer: str = DISCLAIMER


class Incident(BaseModel):
    id: str
    type: IncidentType
    title: str
    description: str
    severity: Severity
    status: Literal["active", "acknowledged"]
    source: Source
    detected_at: datetime
    zones: list[Zone]
    structures: list[str] = Field(default_factory=list)
    systemic: bool = False
    basis_detail: str = ""
    advice: Advice


class Escalation(BaseModel):
    status: Literal["idle", "awaiting_confirmation", "escalated"]
    incident_id: str | None = None
    remaining_s: int | None = None
    sos_id: str | None = None


class Sos(BaseModel):
    id: str
    at: datetime
    trigger: Literal["manuel", "automatique"]
    incident_id: str | None
    incident_title: str | None
    lat: float
    lon: float
    vitals: dict[str, float | None]
    status: SosStatus = "transmis"
    acknowledged: bool = False


class ManualReportIn(BaseModel):
    """Explorer-submitted manual symptom or anatomical injury report."""

    symptom: str = Field(min_length=2, max_length=120)
    structure_keys: list[str] = Field(min_length=1, max_length=12)
    severity: Severity = "warning"
    incident_type: IncidentType | None = None
    notes: str = Field(default="", max_length=280)

    @field_validator("structure_keys")
    @classmethod
    def validate_structure_keys(cls, keys: list[str]) -> list[str]:
        unknown = [k for k in keys if not is_valid_structure(k)]
        if unknown:
            raise ValueError(f"Unknown open-anatomy-3d structure key(s): {', '.join(unknown)}")
        return list(dict.fromkeys(keys))


class ManualReport(BaseModel):
    id: str
    reported_at: datetime
    symptom: str
    structure_keys: list[str]
    severity: Severity
    incident_type: IncidentType
    notes: str = ""


class EmergencyEvent(BaseModel):
    id: str
    at: datetime
    kind: Literal["incident", "sos", "report", "reset"]
    title: str
    severity: Risk
    detail: str
    lat: float
    lon: float


class BodyHealth(BaseModel):
    time: datetime
    risk: Risk
    connected: bool
    missing: list[MetricId]
    activity: str
    activity_score: int = 0
    resp_rate_bpm: int | None = None
    resp_rate_status: Status = "normal"
    explorer_id: str = "EXP-NAMIB"
    sector: str = "Sesriem, désert du Namib"
    lat: float
    lon: float
    scenario_id: str | None
    auto_simulation: bool = False
    next_scenario_in_s: int | None = None
    custom_active: bool = False
    metrics: list[Metric]
    zones: dict[Zone, Status]
    structures: dict[str, Severity] = Field(default_factory=dict)
    systemic_alert: Severity | None = None
    systemic_types: list[IncidentType] = Field(default_factory=list)
    incidents: list[Incident]
    reports: list[ManualReport] = Field(default_factory=list)
    emergency_history: list[EmergencyEvent] = Field(default_factory=list)
    escalation: Escalation


class HistoryPoint(BaseModel):
    time: datetime
    values: dict[str, float]
    resp_rate: int | None = None
    risk: Risk


class ScenarioOut(BaseModel):
    id: str
    name: str
    description: str
    risk: Risk


class SensorIn(BaseModel):
    """Demo switch: unplug the wearable or drop some of its channels."""

    connected: bool = True
    missing: list[MetricId] = Field(default_factory=list, max_length=4)


class TelemetryIn(BaseModel):
    """Custom telemetry input for testing/simulation without changing hardware."""

    heart_rate_bpm: int | None = Field(default=None, ge=25, le=230)
    body_temp_c: float | None = Field(default=None, ge=30.0, le=45.0)
    spo2_pct: int | None = Field(default=None, ge=50, le=100)
    hydration_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    resp_rate_bpm: int | None = Field(default=None, ge=4, le=60)
    activity_score: int | None = Field(default=None, ge=0, le=100)
    activity: Literal["repos", "marche"] | None = None
    clear: bool = False


class ScenarioIn(BaseModel):
    scenario_id: str | None = None


class AutoSimIn(BaseModel):
    enabled: bool
    interval_s: int = Field(default=25, ge=5, le=300)


class SosIn(BaseModel):
    incident_id: str | None = Field(default=None, max_length=24)


class WeatherAlert(BaseModel):
    type: Literal["storm", "heat"]
    severity: Literal["warning", "critical"]
    title: str
    detail: str


class Weather(BaseModel):
    location: str
    temp_c: float
    feels_like_c: float
    humidity_pct: float
    wind_kmh: float
    description: str
    storm_approaching: bool
    heat_rising: bool
    alerts: list[WeatherAlert]
    source: WeatherSource = "simulator"
