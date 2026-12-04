"""Thread-safe in-memory state repository preserving SOS and emergency history across resets."""

from __future__ import annotations

import os
import secrets
import threading
from collections.abc import Mapping
from datetime import datetime, timedelta

from app.bodyguard.core.config import ESCALATION_COUNTDOWN
from app.bodyguard.data.incidents import INCIDENTS, ZONE_STRUCTURES, IncidentType, Severity, Zone
from app.bodyguard.data.scenarios import SCENARIOS, Scenario
from app.bodyguard.schemas.health import (
    Advice,
    EmergencyEvent,
    Escalation,
    Incident,
    ManualReport,
    Risk,
    SensorIn,
    Sos,
    Source,
    TelemetryIn,
)

MAX_EMERGENCY_HISTORY = 200

_SYMPTOM_TO_INCIDENT: tuple[tuple[tuple[str, ...], IncidentType], ...] = (
    (("serpent", "morsure", "snake", "bite", "venin"), "snakebite"),
    (("saign", "hémorrag", "hemorrag", "sang", "bleed"), "severe_bleeding"),
    (("fract", "chute", "entorse", "os", "fall", "twist", "cheville", "genou"), "fall_fracture"),
    (("poitrine", "thorax", "coeur", "cœur", "chest", "card", "palpit"), "cardiovascular_emergency"),
    (("respir", "souffle", "étouff", "asthme", "breath", "dyspn"), "respiratory_distress"),
    (("allerg", "gonfl", "urtic", "anaphyl"), "anaphylaxis"),
    (("convuls", "crise", "spasme", "seizure"), "seizure"),
    (("coup de chaleur", "hypertherm", "heatstroke"), "heatstroke"),
    (("chaleur", "insol", "heat"), "heat_exhaustion"),
    (("soif", "déshydr", "deshydr", "dehydr"), "dehydration"),
)


def infer_incident_type(symptom: str, explicit: IncidentType | None = None) -> IncidentType:
    """Resolve an incident type from an explicit override or symptom text."""
    if explicit is not None:
        return explicit
    lower = symptom.lower()
    for keywords, kind in _SYMPTOM_TO_INCIDENT:
        if any(kw in lower for kw in keywords):
            return kind
    return "manual_injury"


def zones_for_structures(structure_keys: list[str]) -> list[Zone]:
    """Infer coarse 2D body zones touched by a list of 3D open-anatomy-3d structure keys."""
    found: list[Zone] = []
    for zone, keys in ZONE_STRUCTURES.items():
        if any(k in structure_keys for k in keys):
            found.append(zone)  # type: ignore[arg-type]
    for key in structure_keys:
        if key in {"skull", "mandible", "eye_l", "eye_r", "tongue", "larynx", "pharynx"} and "tete" not in found:
            found.append("tete")
        elif ("arm" in key or "hand" in key or "elbow" in key or "wrist" in key or "shoulder" in key) and (
            key.endswith("_l") and "bras_g" not in found
        ):
            found.append("bras_g")
        elif ("arm" in key or "hand" in key or "elbow" in key or "wrist" in key or "shoulder" in key) and (
            key.endswith("_r") and "bras_d" not in found
        ):
            found.append("bras_d")
        elif ("leg" in key or "femur" in key or "calf" in key or "knee" in key or "ankle" in key or "foot" in key) and (
            key.endswith("_l") and "jambe_g" not in found
        ):
            found.append("jambe_g")
        elif ("leg" in key or "femur" in key or "calf" in key or "knee" in key or "ankle" in key or "foot" in key) and (
            key.endswith("_r") and "jambe_d" not in found
        ):
            found.append("jambe_d")
    return found


def make_incident(
    incident_id: str,
    kind: IncidentType,
    severity: Severity,
    source: Source,
    at: datetime,
    *,
    extra_structures: list[str] | None = None,
    basis_detail: str = "",
    custom_description: str | None = None,
) -> Incident:
    """Create a populated Incident object with conservative first-aid advice."""
    d = INCIDENTS[kind]
    structures = list(dict.fromkeys([*d.structures, *(extra_structures or [])]))
    zones = list(dict.fromkeys([*d.zones, *zones_for_structures(extra_structures or [])]))
    return Incident(
        id=incident_id,
        type=kind,
        title=d.title,
        description=custom_description or d.description,
        severity=severity,
        status="active",
        source=source,
        detected_at=at,
        zones=zones,
        structures=structures,
        systemic=d.systemic,
        basis_detail=basis_detail,
        advice=Advice(summary=d.summary, steps=list(d.steps), do_not=list(d.do_not), escalate_if=d.escalate_if),
    )


class DetectedSignal:
    """Intermediate detection record combining severity, source, structures, and explanation."""

    __slots__ = ("basis_detail", "description", "report_ids", "severity", "source", "structures")

    def __init__(
        self,
        severity: Severity,
        source: Source = "capteurs",
        structures: list[str] | None = None,
        basis_detail: str = "",
        description: str | None = None,
        report_ids: list[str] | None = None,
    ) -> None:
        self.severity = severity
        self.source = source
        self.structures = structures or []
        self.basis_detail = basis_detail
        self.description = description
        self.report_ids = report_ids or []


class InMemoryStateRepository:
    """Central thread-safe repository for wearable link, custom telemetry, reports, incidents, and SOS."""

    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.connected = True
        self.missing: frozenset[str] = frozenset()
        self.custom_telemetry: TelemetryIn | None = None
        self.scenario_id: str | None = None
        self.scenario_since: datetime | None = None
        raw_auto = os.getenv("BODYGUARD_AUTO_SIM", "").strip()
        self.auto_simulation: bool = raw_auto == "1" if raw_auto else not bool(os.getenv("PYTEST_CURRENT_TEST"))
        self.auto_interval_s: int = 25
        self.next_random_at: datetime | None = None
        self.reports: dict[str, ManualReport] = {}
        self.active: dict[str, Incident] = {}
        self.resolved: set[str] = set()
        self.sos: list[Sos] = []
        self.emergency_events: list[EmergencyEvent] = []
        self._incident_seq = 0
        self._report_seq = 0
        self._event_seq = 0

    # -- wearable & custom telemetry -----------------------------------------
    def set_sensor(self, data: SensorIn) -> None:
        with self.lock:
            self.connected = data.connected
            self.missing = frozenset(data.missing)

    def read_sensor(self) -> tuple[bool, frozenset[str]]:
        with self.lock:
            return self.connected, self.missing

    def set_custom_telemetry(self, data: TelemetryIn) -> None:
        with self.lock:
            if data.clear:
                self.custom_telemetry = None
                return
            current = self.custom_telemetry or TelemetryIn()
            merged = current.model_dump()
            for field, val in data.model_dump(exclude={"clear"}).items():
                if val is not None:
                    merged[field] = val
            self.custom_telemetry = TelemetryIn(**merged)

    def read_custom_telemetry(self) -> TelemetryIn | None:
        with self.lock:
            return self.custom_telemetry

    # -- scenario & reset ----------------------------------------------------
    def scenario(self) -> Scenario | None:
        with self.lock:
            return SCENARIOS[self.scenario_id] if self.scenario_id else None

    def start(self, scenario_id: str | None, at: datetime) -> None:
        with self.lock:
            self.scenario_id = scenario_id
            self.scenario_since = at if scenario_id else None
            self.active.clear()
            self.resolved.clear()
            if self.auto_simulation:
                self.next_random_at = at + timedelta(seconds=self.auto_interval_s)

    def start_random_scenario(self, at: datetime) -> str:
        """Pick and start a random scenario (different from current when possible)."""
        with self.lock:
            choices = [k for k in SCENARIOS if k != self.scenario_id] or list(SCENARIOS)
            chosen = secrets.choice(choices)
            self.start(chosen, at)
            return chosen

    def set_auto_simulation(self, enabled: bool, interval_s: int, at: datetime) -> None:
        with self.lock:
            self.auto_simulation = enabled
            self.auto_interval_s = interval_s
            self.next_random_at = (at + timedelta(seconds=interval_s)) if enabled else None

    def maybe_advance_auto_simulation(self, at: datetime) -> str | None:
        """Advance to a random scenario when the auto-simulation timer elapses."""
        with self.lock:
            if not self.auto_simulation or self.custom_telemetry is not None:
                return None
            if self.next_random_at is None:
                self.next_random_at = at + timedelta(seconds=self.auto_interval_s)
                return None
            if at >= self.next_random_at:
                return self.start_random_scenario(at)
            return None

    def next_scenario_in_s(self, at: datetime) -> int | None:
        with self.lock:
            if not self.auto_simulation or self.next_random_at is None:
                return None
            return max(0, int((self.next_random_at - at).total_seconds() + 0.999))

    def reset(self, at: datetime, lat: float, lon: float) -> None:
        """Reset transient demo/manual state while keeping SOS and emergency history."""
        with self.lock:
            self.scenario_id = None
            self.scenario_since = None
            self.connected = True
            self.missing = frozenset()
            self.custom_telemetry = None
            self.reports.clear()
            self.active.clear()
            self.resolved.clear()
            if self.auto_simulation:
                self.next_random_at = at + timedelta(seconds=self.auto_interval_s)
            self.add_emergency_event(
                at=at,
                kind="reset",
                title="Réinitialisation de la session",
                severity="normal",
                detail="Retour aux capteurs simulés en direct ; historique d'urgence conservé.",
                lat=lat,
                lon=lon,
            )

    # -- manual reports ------------------------------------------------------
    def add_report(self, data, at: datetime, lat: float, lon: float) -> ManualReport:
        with self.lock:
            self._report_seq += 1
            kind = infer_incident_type(data.symptom, data.incident_type)
            report = ManualReport(
                id=f"REP-{self._report_seq:04d}",
                reported_at=at,
                symptom=data.symptom.strip(),
                structure_keys=list(data.structure_keys),
                severity=data.severity,
                incident_type=kind,
                notes=data.notes.strip(),
            )
            self.reports[report.id] = report
            # Re-open if a previously resolved incident type is freshly reported
            self.resolved.discard(kind)
            self.add_emergency_event(
                at=at,
                kind="report",
                title=f"Signalement : {report.symptom}",
                severity=report.severity,
                detail=f"Structures : {', '.join(report.structure_keys)}",
                lat=lat,
                lon=lon,
            )
            return report

    def list_reports(self) -> list[ManualReport]:
        with self.lock:
            return list(self.reports.values())

    # -- incidents -----------------------------------------------------------
    def sync(
        self,
        detected: Mapping[IncidentType, Severity | DetectedSignal],
        default_source: Source,
        at: datetime,
        *,
        lat: float = 0.0,
        lon: float = 0.0,
    ) -> list[Incident]:
        """Align active incidents with current detections; returns newly opened ones."""
        opened: list[Incident] = []
        with self.lock:
            for kind in list(self.active):
                if kind not in detected:
                    del self.active[kind]
            self.resolved &= set(detected)
            for kind, raw in detected.items():
                if kind in self.resolved:
                    continue
                signal = raw if isinstance(raw, DetectedSignal) else DetectedSignal(severity=raw, source=default_source)
                if kind in self.active:
                    inc = self.active[kind]
                    inc.severity = signal.severity
                    inc.source = signal.source
                    if signal.structures:
                        inc.structures = list(dict.fromkeys([*INCIDENTS[kind].structures, *signal.structures]))
                        inc.zones = list(
                            dict.fromkeys([*INCIDENTS[kind].zones, *zones_for_structures(signal.structures)])
                        )
                    if signal.basis_detail:
                        inc.basis_detail = signal.basis_detail
                    continue
                self._incident_seq += 1
                incident = make_incident(
                    f"INC-{self._incident_seq:04d}",
                    kind,
                    signal.severity,
                    signal.source,
                    at,
                    extra_structures=signal.structures,
                    basis_detail=signal.basis_detail,
                    custom_description=signal.description,
                )
                self.active[kind] = incident
                opened.append(incident)
                self.add_emergency_event(
                    at=at,
                    kind="incident",
                    title=incident.title,
                    severity=incident.severity,
                    detail=incident.basis_detail or incident.description,
                    lat=lat,
                    lon=lon,
                )
        return opened

    def incidents(self) -> list[Incident]:
        with self.lock:
            return sorted(self.active.values(), key=lambda i: (i.severity != "critical", i.id))

    def find(self, incident_id: str) -> Incident | None:
        return next((i for i in self.incidents() if i.id == incident_id), None)

    def acknowledge(self, incident_id: str) -> Incident | None:
        with self.lock:
            incident = self.find(incident_id)
            if incident is not None:
                incident.status = "acknowledged"
            return incident

    def resolve(self, incident_id: str) -> Incident | None:
        with self.lock:
            incident = self.find(incident_id)
            if incident is not None:
                del self.active[incident.type]
                self.resolved.add(incident.type)
                # Clear matching manual reports so 3D highlights also clear on Resolve.
                to_remove = [rid for rid, r in self.reports.items() if r.incident_type == incident.type]
                for rid in to_remove:
                    del self.reports[rid]
            return incident

    # -- escalation & SOS ----------------------------------------------------
    def escalation(self, at: datetime) -> Escalation:
        primary = next((i for i in self.incidents() if i.severity == "critical" and i.status == "active"), None)
        if primary is None:
            return Escalation(status="idle")
        sos = next((s for s in self.sos if s.incident_id == primary.id), None)
        if sos is not None:
            return Escalation(status="escalated", incident_id=primary.id, sos_id=sos.id)
        left = ESCALATION_COUNTDOWN - (at - primary.detected_at)
        remaining = max(0, int(left.total_seconds() + 0.999))
        return Escalation(status="awaiting_confirmation", incident_id=primary.id, remaining_s=remaining)

    def add_sos(self, sos: Sos) -> Sos:
        with self.lock:
            sos.id = f"SOS-{len(self.sos) + 1:04d}"
            self.sos.append(sos)
            self.add_emergency_event(
                at=sos.at,
                kind="sos",
                title=f"SOS {sos.trigger} : {sos.incident_title or 'alerte manuelle'}",
                severity="critical",
                detail=f"Statut : {sos.status} ({sos.lat:.4f}, {sos.lon:.4f})",
                lat=sos.lat,
                lon=sos.lon,
            )
            return sos

    def history(self) -> list[Sos]:
        with self.lock:
            return list(reversed(self.sos))

    def acknowledge_sos(self, sos_id: str) -> Sos | None:
        with self.lock:
            sos = next((s for s in self.sos if s.id == sos_id), None)
            if sos is not None:
                sos.acknowledged = True
            return sos

    # -- emergency history ---------------------------------------------------
    def add_emergency_event(
        self,
        *,
        at: datetime,
        kind: str,
        title: str,
        severity: Risk,
        detail: str,
        lat: float,
        lon: float,
    ) -> EmergencyEvent:
        with self.lock:
            self._event_seq += 1
            event = EmergencyEvent(
                id=f"EVT-{self._event_seq:04d}",
                at=at,
                kind=kind,  # type: ignore[arg-type]
                title=title,
                severity=severity,
                detail=detail,
                lat=lat,
                lon=lon,
            )
            self.emergency_events.append(event)
            if len(self.emergency_events) > MAX_EMERGENCY_HISTORY:
                self.emergency_events = self.emergency_events[-MAX_EMERGENCY_HISTORY:]
            return event

    def emergency_history_list(self) -> list[EmergencyEvent]:
        with self.lock:
            return list(reversed(self.emergency_events))
