"""Risk scoring, 3D structure highlighting, and coarse body-zone mapping."""

from __future__ import annotations

from collections.abc import Sequence

from app.bodyguard.core.config import SYSTEMIC_INCIDENT_TYPES, ZONES
from app.bodyguard.data.incidents import IncidentType, Severity, Zone
from app.bodyguard.schemas.health import Incident, Metric, Risk, Status

RANK: dict[Status, int] = {"normal": 0, "unavailable": 1, "warning": 2, "critical": 3}


def _worst_severity(a: Severity | None, b: Severity) -> Severity:
    return "critical" if a == "critical" or b == "critical" else "warning"


def overall_risk(metrics: Sequence[Metric], incidents: Sequence[Incident] = (), resp_status: Status = "normal") -> Risk:
    """Compute overall risk; missing/unavailable sensor channels are never classified as normal."""
    statuses = {m.status for m in metrics} | {i.severity for i in incidents} | {resp_status}
    if "critical" in statuses:
        return "critical"
    if statuses & {"warning", "unavailable"}:
        return "warning"
    return "normal"


def compute_zones(metrics: Sequence[Metric], incidents: Sequence[Incident] = ()) -> dict[Zone, Status]:
    """Compute worst status per coarse body zone (used for 2D fallback and legacy compatibility)."""
    out: dict[Zone, Status] = dict.fromkeys(ZONES, "normal")  # type: ignore[arg-type]
    marks = [(m.zone, m.status) for m in metrics] + [(z, i.severity) for i in incidents for z in i.zones]
    for zone, status in marks:
        if RANK[status] > RANK[out[zone]]:
            out[zone] = status
    return out


def compute_structures(incidents: Sequence[Incident], metrics: Sequence[Metric] = ()) -> dict[str, Severity]:
    """Compute severity-colored 3D structure highlight keys across all active incidents & metrics."""
    highlights: dict[str, Severity] = {}
    for inc in incidents:
        for key in inc.structures:
            highlights[key] = _worst_severity(highlights.get(key), inc.severity)
    # Also surface telemetry-derived metric locations when no higher-severity incident already covers them
    metric_map: dict[str, tuple[str, ...]] = {
        "heart_rate": ("heart",),
        "spo2": ("lung_l", "lung_r"),
    }
    for m in metrics:
        if m.status in ("warning", "critical") and m.id in metric_map:
            sev: Severity = m.status  # type: ignore[assignment]
            for key in metric_map[m.id]:
                highlights[key] = _worst_severity(highlights.get(key), sev)
    return highlights


def compute_systemic(
    incidents: Sequence[Incident], zone_map: dict[Zone, Status]
) -> tuple[Severity | None, list[IncidentType]]:
    """Return systemic whole-body Fresnel severity and active systemic incident types."""
    systemic_types: list[IncidentType] = []
    worst: Severity | None = None
    for inc in incidents:
        if inc.systemic or inc.type in SYSTEMIC_INCIDENT_TYPES:
            systemic_types.append(inc.type)
            worst = _worst_severity(worst, inc.severity)
    corps_status = zone_map.get("corps")
    if corps_status in ("warning", "critical"):
        worst = _worst_severity(worst, corps_status)  # type: ignore[arg-type]
    return worst, systemic_types
