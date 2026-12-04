"""Server-driven Sesriem demonstration and its read-only telemetry projection."""

from __future__ import annotations

from collections import deque
from datetime import datetime, timedelta
from itertools import pairwise
from math import cos, hypot, radians
from threading import RLock
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app import bodyhealth, bodyhealth_care
from app.bodyhealth_data import Zone
from app.deps import Now
from app.simulator import Vitals

Source = Literal["CH2019", "QrX16", "wearable"]
EventKind = Literal["wildlife", "duplicate", "link_lost", "link_restored", "hydration", "hydration_recovered", "sos"]
Scenario = Literal["standard", "critical"]
Position = tuple[Annotated[float, Field(ge=-90, le=90)], Annotated[float, Field(ge=-180, le=180)]]
Percent = Annotated[float, Field(ge=0, le=100)]

SESRIEM_TRACK: tuple[Position, ...] = (
    (-24.48566, 15.8013),
    (-24.4873, 15.80123),
    (-24.489607, 15.80115),
    (-24.4924, 15.7942),
    (-24.4992, 15.7899),
    (-24.507847, 15.7809),
    (-24.513292, 15.7869),
    (-24.517647, 15.79815),
    (-24.517239, 15.8061),
)
DURATION = 32
STALE_AFTER = 4
OBSERVATION_SECOND = 5
OBSERVATION_POSITION = SESRIEM_TRACK[4]
TRACK_LONGITUDE_SCALE = cos(radians(sum(point[0] for point in SESRIEM_TRACK) / len(SESRIEM_TRACK)))
TRACK_LEGS = tuple(
    hypot(end[0] - start[0], (end[1] - start[1]) * TRACK_LONGITUDE_SCALE) for start, end in pairwise(SESRIEM_TRACK)
)


class Reading(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class RobotReading(Reading):
    battery_pct: Percent
    signal_dbm: Annotated[int, Field(ge=-150, le=0)]
    water_l: Annotated[float, Field(ge=0, le=100)] | None = None


class WearableReading(Reading):
    heart_rate_bpm: Annotated[int, Field(ge=0, le=300)]
    body_temp_c: Annotated[float, Field(ge=20, le=50)]
    hydration_pct: Percent
    spo2_pct: Annotated[int, Field(ge=0, le=100)]

    def vitals(self) -> Vitals:
        return Vitals(**self.model_dump(), activity="marche")


class Packet(Reading):
    run_id: str
    source: Source
    sequence: Annotated[int, Field(ge=0)]
    observed_at: AwareDatetime
    position: Position


class RobotPacket(Packet):
    source: Literal["CH2019", "QrX16"]
    reading: RobotReading


class WearablePacket(Packet):
    source: Literal["wearable"] = "wearable"
    reading: WearableReading


class ObservationPacket(Packet):
    source: Literal["CH2019"] = "CH2019"
    observation_id: str


class Event(Reading):
    id: str
    kind: EventKind
    source: Source
    observed_at: datetime
    received_at: datetime
    position: Position
    explorer_position: Position | None
    evidence_id: str | None = None
    measurement_pct: Percent | None = None
    severity: Literal["warning", "critical"] | None = None
    incident_id: str | None = None
    related_event_id: str | None = None
    acknowledged_at: datetime | None = None
    hq_acknowledged_at: datetime | None = None


class Device(Reading):
    reading: RobotPacket | WearablePacket
    received_at: datetime
    age_seconds: int
    stale: bool


class MissionHealth(Reading):
    metrics: tuple[bodyhealth.Metric, ...]
    risk: bodyhealth.Risk
    zones: dict[Zone, bodyhealth.Status]


class MissionView(Reading):
    run_id: str
    mode: Literal["simulation"] = "simulation"
    scenario: Scenario
    status: Literal["running", "paused", "complete"]
    elapsed_seconds: int
    duration_seconds: int = DURATION
    track: tuple[Position, ...] = SESRIEM_TRACK
    devices: dict[Source, Device]
    events: tuple[Event, ...]
    health: MissionHealth | None


def position_at(second: int) -> Position:
    offset = max(0, second) / DURATION * sum(TRACK_LEGS)
    for index, leg in enumerate(TRACK_LEGS):
        if offset < leg:
            start, end = SESRIEM_TRACK[index], SESRIEM_TRACK[index + 1]
            fraction = offset / leg
            return (start[0] + fraction * (end[0] - start[0]), start[1] + fraction * (end[1] - start[1]))
        offset -= leg
    return SESRIEM_TRACK[-1]


class MissionRun:
    def __init__(self, at: datetime, scenario: Scenario = "standard") -> None:
        self.id = uuid4().hex
        self.started_at = at
        self.scenario = scenario
        self.care = bodyhealth_care.CareStore()
        self.elapsed = -1
        self.paused_at: datetime | None = None
        self.paused_for = timedelta()
        self.devices: dict[Source, Device] = {}
        self.events: deque[Event] = deque(maxlen=64)
        self.observations: dict[str, datetime] = {}
        self.receipt_sequences: set[int] = set()
        self.health: MissionHealth | None = None
        self._event_sequence = 0
        self._hydration_severity: bodyhealth.Status = "normal"

    def event(
        self,
        kind: EventKind,
        packet: Packet,
        received_at: datetime,
        *,
        evidence_id: str | None = None,
        measurement_pct: float | None = None,
        severity: Literal["warning", "critical"] | None = None,
        incident_id: str | None = None,
        related_event_id: str | None = None,
    ) -> Event:
        self._event_sequence += 1
        explorer = self.devices.get("wearable")
        self.events.append(
            Event(
                id=f"{self.id}:{self._event_sequence}",
                kind=kind,
                source=packet.source,
                observed_at=packet.observed_at,
                received_at=received_at,
                position=packet.position,
                explorer_position=explorer.reading.position if explorer else None,
                evidence_id=evidence_id,
                measurement_pct=measurement_pct,
                severity=severity,
                incident_id=incident_id,
                related_event_id=related_event_id,
            )
        )
        return self.events[-1]

    def ingest(self, packet: RobotPacket | WearablePacket | ObservationPacket, received_at: datetime) -> None:
        if packet.run_id != self.id or packet.observed_at > received_at:
            return
        if isinstance(packet, ObservationPacket):
            if packet.sequence in self.receipt_sequences:
                return
            self.receipt_sequences.add(packet.sequence)
            first_observed_at = self.observations.get(packet.observation_id)
            if first_observed_at is not None:
                packet = packet.model_copy(update={"observed_at": first_observed_at})
            else:
                self.observations[packet.observation_id] = packet.observed_at
            kind = "duplicate" if first_observed_at is not None else "wildlife"
            self.event(kind, packet, received_at, evidence_id=packet.observation_id)
            return
        previous = self.devices.get(packet.source)
        if previous and (
            packet.sequence <= previous.reading.sequence or packet.observed_at < previous.reading.observed_at
        ):
            return
        self.devices[packet.source] = Device(reading=packet, received_at=received_at, age_seconds=0, stale=False)
        if previous and previous.stale:
            self.event("link_restored", packet, received_at)
        if isinstance(packet, WearablePacket):
            metrics = bodyhealth.assess_vitals(packet.reading.vitals())
            self.health = MissionHealth(
                metrics=tuple(metrics), risk=bodyhealth.overall_risk(metrics), zones=bodyhealth.compute_zones(metrics)
            )
            hydration = next(metric for metric in metrics if metric.id == "hydration")
            severity = hydration.status if hydration.status in ("warning", "critical") else None
            self.care.sync({"dehydration": severity} if severity else {}, "capteurs", packet.observed_at)
            if hydration.status != self._hydration_severity:
                self._hydration_severity = hydration.status
                incident = self.care.active.get("dehydration")
                self.event(
                    "hydration" if severity else "hydration_recovered",
                    packet,
                    received_at,
                    measurement_pct=packet.reading.hydration_pct,
                    severity=severity,
                    incident_id=incident.id if incident else None,
                )

    def sample(self, second: int, received_at: datetime) -> None:
        observed = self.started_at + timedelta(seconds=second) + self.paused_for
        elapsed = {"run_id": self.id, "sequence": second, "observed_at": observed}
        self.ingest(
            WearablePacket(
                **elapsed,
                position=position_at(second),
                reading=WearableReading(
                    heart_rate_bpm=74 + second // 2,
                    body_temp_c=37 + min(second, 20) / 20,
                    hydration_pct=(35 if self.scenario == "critical" else 55) if 12 <= second < 27 else 82,
                    spo2_pct=98,
                ),
            ),
            received_at,
        )
        self.ingest(
            RobotPacket(
                **elapsed,
                source="CH2019",
                position=(position_at(second * 4 + 1) if second < OBSERVATION_SECOND else OBSERVATION_POSITION),
                reading=RobotReading(battery_pct=74 - second // 8, signal_dbm=-64),
            ),
            received_at,
        )
        if not 16 <= second < 24:
            self.ingest(
                RobotPacket(
                    **elapsed,
                    source="QrX16",
                    position=position_at(second - 3),
                    reading=RobotReading(battery_pct=86 - second // 8, signal_dbm=-68, water_l=4.0),
                ),
                received_at,
            )
        if second in (OBSERVATION_SECOND, OBSERVATION_SECOND + 2):
            self.ingest(
                ObservationPacket(
                    **elapsed,
                    position=OBSERVATION_POSITION,
                    observation_id="inc-001",
                ),
                received_at,
            )
        for source, device in self.devices.items():
            age = second - device.reading.sequence
            stale = age >= STALE_AFTER
            if stale and not device.stale:
                self.event("link_lost", device.reading, received_at)
            self.devices[source] = device.model_copy(update={"age_seconds": age, "stale": stale})

    def advance(self, at: datetime) -> None:
        if self.paused_at is not None:
            return
        target = min(DURATION, int((at - self.started_at - self.paused_for).total_seconds()))
        for second in range(self.elapsed + 1, target + 1):
            self.sample(second, at)
            self.elapsed = second

    def view(self) -> MissionView:
        status = "complete" if self.elapsed == DURATION else "paused" if self.paused_at is not None else "running"
        return MissionView(
            run_id=self.id,
            scenario=self.scenario,
            status=status,
            elapsed_seconds=self.elapsed,
            devices=self.devices.copy(),
            events=tuple(reversed(self.events)),
            health=self.health,
        )


class MissionStore:
    """The lifespan tick and demo commands share the same run lock."""

    def __init__(self) -> None:
        self.lock = RLock()
        self.run: MissionRun | None = None

    def view(self) -> MissionView | None:
        with self.lock:
            return self.run.view() if self.run is not None else None

    def advance(self, at: datetime) -> None:
        with self.lock:
            if self.run is not None:
                self.run.advance(at)

    def start(self, at: datetime, scenario: Scenario = "standard") -> MissionView:
        with self.lock:
            if self.run is None:
                self.run = MissionRun(at, scenario)
            self.run.advance(at)
            return self.run.view()

    def clear(self) -> None:
        with self.lock:
            self.run = None

    def pause(self, at: datetime, paused: bool) -> MissionView:
        with self.lock:
            if self.run is None:
                raise HTTPException(409, "no active mission")
            if paused and self.run.paused_at is None:
                self.run.advance(at)
                self.run.paused_at = at
            elif not paused and self.run.paused_at is not None:
                self.run.paused_for += max(timedelta(), at - self.run.paused_at)
                self.run.paused_at = None
            return self.run.view()

    def acknowledge(self, event_id: str, at: datetime, *, hq: bool = False) -> Event:
        field = "hq_acknowledged_at" if hq else "acknowledged_at"
        with self.lock:
            if self.run is not None:
                for index, event in enumerate(self.run.events):
                    if event.id == event_id:
                        if getattr(event, field) is None:
                            event = event.model_copy(update={field: at})
                            self.run.events[index] = event
                        return event
            raise HTTPException(404, "mission event not found")

    def send_sos(self, event_id: str, at: datetime) -> Event:
        with self.lock:
            if self.run is None:
                raise HTTPException(404, "mission event not found")
            run = self.run
            for event in run.events:
                if event.kind == "sos" and event.related_event_id == event_id:
                    return event
            event = next((row for row in run.events if row.id == event_id), None)
            if event is None:
                raise HTTPException(404, "mission event not found")
            incident = run.care.find(event.incident_id or "")
            wearable = run.devices.get("wearable")
            if (
                event.kind != "hydration"
                or event.severity != "critical"
                or incident is None
                or incident.severity != "critical"
                or wearable is None
                or wearable.stale
                or run.health is None
            ):
                raise HTTPException(409, "no active critical simulated incident")
            lat, lon = wearable.reading.position
            run.care.add_sos(
                bodyhealth_care.Sos(
                    id="",
                    at=at,
                    trigger="manuel",
                    incident_id=incident.id,
                    incident_title=incident.title,
                    lat=lat,
                    lon=lon,
                    vitals={metric.id: metric.value for metric in run.health.metrics},
                )
            )
            return run.event(
                "sos", wearable.reading, at, severity="critical", incident_id=incident.id, related_event_id=event.id
            )


router = APIRouter(prefix="/api/mission", tags=["mission"])


@router.get("")
def mission(request: Request) -> MissionView | None:
    return request.app.state.mission.view()


@router.post("/start")
def start_mission(request: Request, now: Now, scenario: Scenario = "standard") -> MissionView:
    return request.app.state.mission.start(now(), scenario)


@router.post("/pause")
def pause_mission(request: Request, now: Now, paused: bool) -> MissionView:
    return request.app.state.mission.pause(now(), paused)


@router.delete("")
def reset_mission(request: Request) -> None:
    request.app.state.mission.clear()


@router.post("/events/{event_id}/ack")
def acknowledge_event(event_id: str, request: Request, now: Now) -> Event:
    return request.app.state.mission.acknowledge(event_id, now())


@router.post("/events/{event_id}/ack-hq")
def acknowledge_hq(event_id: str, request: Request, now: Now) -> Event:
    return request.app.state.mission.acknowledge(event_id, now(), hq=True)


@router.post("/events/{event_id}/sos")
def send_sos(event_id: str, request: Request, now: Now) -> Event:
    return request.app.state.mission.send_sos(event_id, now())
