"""Hybrid detection service combining telemetry, reported symptoms, manual reports, and environment."""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass

from app.alerts import (
    DEHYDRATION_CRITICAL_PCT,
    DEHYDRATION_WARNING_PCT,
    HEAT_STROKE_CRITICAL_C,
    HEAT_STROKE_WARNING_C,
)
from app.bodyguard.core.config import (
    HEATSTROKE_C,
    RESP_RATE_CRITICAL_HIGH,
    RESP_RATE_CRITICAL_LOW,
    RESP_RATE_WARNING_HIGH,
    RESP_RATE_WARNING_LOW,
)
from app.bodyguard.core.repository import DetectedSignal
from app.bodyguard.data.incidents import IncidentType, Severity, Zone
from app.bodyguard.data.scenarios import Scenario
from app.bodyguard.schemas.health import ManualReport, Metric, MetricId, Status
from app.simulator import Environment, Vitals


@dataclass(frozen=True)
class MetricSpec:
    label: str
    unit: str
    zone: Zone
    field: str
    critical: Callable[[float], bool]
    warning: Callable[[float], bool]

    def classify(self, value: float | None) -> Status:
        if value is None:
            return "unavailable"
        if self.critical(value):
            return "critical"
        if self.warning(value):
            return "warning"
        return "normal"


SPECS: dict[MetricId, MetricSpec] = {
    "heart_rate": MetricSpec(
        "Pouls", "bpm", "coeur", "heart_rate_bpm", lambda v: v >= 135 or v <= 45, lambda v: v >= 105 or v <= 52
    ),
    "body_temp": MetricSpec(
        "Température",
        "°C",
        "corps",
        "body_temp_c",
        lambda v: v >= HEAT_STROKE_CRITICAL_C or v <= 34.5,
        lambda v: v >= HEAT_STROKE_WARNING_C or v <= 35.6,
    ),
    "spo2": MetricSpec("SpO2", "%", "poumons", "spo2_pct", lambda v: v <= 89, lambda v: v <= 94),
    "hydration": MetricSpec(
        "Hydratation",
        "%",
        "corps",
        "hydration_pct",
        lambda v: v < DEHYDRATION_CRITICAL_PCT,
        lambda v: v < DEHYDRATION_WARNING_PCT,
    ),
}


def assess_vitals(vitals: Vitals, connected: bool = True, missing: frozenset[str] = frozenset()) -> list[Metric]:
    """Classify the four primary vital channels; missing channels never resolve to normal."""
    metrics = []
    for metric_id, spec in SPECS.items():
        value = getattr(vitals, spec.field) if connected and metric_id not in missing else None
        metrics.append(
            Metric(
                id=metric_id,
                label=spec.label,
                value=value,
                unit=spec.unit,
                status=spec.classify(value),
                zone=spec.zone,
            )
        )
    return metrics


def derive_resp_rate(vitals: Vitals) -> int:
    """Compute a deterministic respiratory rate (br/m) from effort, temperature, and SpO2."""
    base = 18 if vitals.activity == "marche" else 14
    heat_boost = max(0, round((vitals.body_temp_c - 38.6) * 4.0))
    hypoxia_boost = max(0, round((95 - vitals.spo2_pct) * 1.3))
    return max(10, min(42, base + heat_boost + hypoxia_boost))


def assess_resp_rate(resp_rate: int | None, connected: bool = True) -> Status:
    if not connected or resp_rate is None:
        return "unavailable"
    if resp_rate >= RESP_RATE_CRITICAL_HIGH or resp_rate <= RESP_RATE_CRITICAL_LOW:
        return "critical"
    if resp_rate >= RESP_RATE_WARNING_HIGH or resp_rate <= RESP_RATE_WARNING_LOW:
        return "warning"
    return "normal"


def derive_activity_score(vitals: Vitals) -> int:
    """Return a 0-100 movement intensity score compatible with Active/Inactive display."""
    if vitals.activity == "marche":
        return min(100, max(50, round(60 + max(0, vitals.heart_rate_bpm - 90) * 0.4)))
    return 14


def _worst_sev(a: Severity, b: Severity) -> Severity:
    return "critical" if a == "critical" or b == "critical" else "warning"


def detect_hybrid(
    statuses: Mapping[str, str],
    body_temp: float | None,
    *,
    resp_status: Status = "normal",
    resp_rate: int | None = None,
    scenario: Scenario | None = None,
    reports: Sequence[ManualReport] = (),
    env: Environment | None = None,
) -> dict[IncidentType, DetectedSignal]:
    """Run hybrid detection across telemetry, scenario overrides, manual reports, and environment."""
    found: dict[IncidentType, DetectedSignal] = {}

    if "unavailable" in statuses.values() or resp_status == "unavailable":
        found["telemetry_unavailable"] = DetectedSignal(
            severity="warning",
            source="capteurs",
            basis_detail="Canaux télémétriques absents ou bracelet déconnecté",
        )

    if scenario is not None:
        for kind, sev in scenario.incidents:
            found[kind] = DetectedSignal(
                severity=sev,
                source="scenario",
                basis_detail=f"Scénario actif : {scenario.name}",
            )
    else:
        if body_temp is not None and body_temp >= HEATSTROKE_C:
            found["heatstroke"] = DetectedSignal(
                severity="critical",
                source="capteurs",
                basis_detail=f"Température corporelle critique ({body_temp:.1f} °C)",
            )
        elif statuses["body_temp"] in ("warning", "critical"):
            sev = statuses["body_temp"]
            env_note = f" sous {env.air_temp_c:.1f} °C d'air ambiant" if env and env.air_temp_c >= 38 else ""
            found["heat_exhaustion"] = DetectedSignal(
                severity=sev,  # type: ignore[arg-type]
                source="capteurs",
                basis_detail=f"Hyperthermie détectée ({body_temp:.1f} °C){env_note}" if body_temp else "",
            )

        if statuses["hydration"] in ("warning", "critical"):
            found["dehydration"] = DetectedSignal(
                severity=statuses["hydration"],  # type: ignore[arg-type]
                source="capteurs",
                basis_detail="Hydratation inférieure aux seuils de sécurité",
            )

        spo2_bad = statuses["spo2"] in ("warning", "critical")
        resp_bad = resp_status in ("warning", "critical")
        if spo2_bad or resp_bad:
            sev: Severity = "critical" if (statuses["spo2"] == "critical" or resp_status == "critical") else "warning"
            parts = []
            if spo2_bad:
                parts.append(f"SpO2 {statuses['spo2']}")
            if resp_bad and resp_rate is not None:
                parts.append(f"fréquence respiratoire {resp_rate}/min")
            if env and env.sandstorm:
                parts.append("tempête de sable active")
            found["respiratory_distress"] = DetectedSignal(
                severity=sev,
                source="environnement" if (env and env.sandstorm and not spo2_bad) else "capteurs",
                basis_detail=", ".join(parts).capitalize(),
            )

        if statuses["heart_rate"] == "critical":
            found["cardiovascular_emergency"] = DetectedSignal(
                severity="warning",
                source="capteurs",
                basis_detail="Fréquence cardiaque critique isolée",
            )

    # Merge manually reported symptoms and 3D structure reports
    for report in reports:
        kind = report.incident_type
        if kind in found:
            existing = found[kind]
            existing.severity = _worst_sev(existing.severity, report.severity)
            existing.source = "hybride"
            existing.structures = list(dict.fromkeys([*existing.structures, *report.structure_keys]))
            existing.report_ids.append(report.id)
            suffix = f" + symptôme signalé : {report.symptom}"
            existing.basis_detail = (existing.basis_detail + suffix).strip()
        else:
            desc = report.notes or f"Symptôme signalé par l'explorateur : {report.symptom}."
            found[kind] = DetectedSignal(
                severity=report.severity,
                source="symptomes",
                structures=list(report.structure_keys),
                basis_detail=f"Signalement manuel : {report.symptom}",
                description=desc if kind == "manual_injury" else None,
                report_ids=[report.id],
            )

    return found


def detect(
    statuses: Mapping[str, str], body_temp: float | None, scenario: Scenario | None
) -> dict[IncidentType, Severity]:
    """Compatibility wrapper returning `{incident_type: severity}` for sensor/scenario checks."""
    return {kind: sig.severity for kind, sig in detect_hybrid(statuses, body_temp, scenario=scenario).items()}
