"""Data Detective — audit des données en direct du cockpit (lecture seule).

Chaque valeur affichée par le cockpit est recalculée ici de façon indépendante, ou confrontée
à une règle de cohérence. Rien n'est corrigé : l'audit constate et montre la valeur attendue
à côté de la valeur reçue. Un contrôle « ok » montre toujours les valeurs qu'il a vérifiées.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.checklist import Equipment
from app.mission_telemetry import MissionView, Source
from app.simulator import CAMP, HELIPAD, ForecastHour, Snapshot

AnomalyType = Literal["doublon", "manquant", "incoherent"]
Group = Literal["position", "environnement", "signes_vitaux", "robots", "prevision", "equipement"]

FORECAST_HOURS = 24
LOW_BATTERY_PCT = 25  # same threshold as Simulator.robots()
STORM_RISK_PCT = 90  # fixed value of Simulator.forecast() during a sandstorm


class AuditResult(BaseModel):
    rule_id: str
    group: Group
    type: AnomalyType
    status: Literal["ok", "anomalie"]
    field: str
    expected: str | None
    observed: str
    targets: list[str]


def _result(rule_id: str, group: Group, type_: AnomalyType, field: str, **kw) -> AuditResult:
    targets = list(kw.pop("targets", []))
    bad = kw.pop("bad")
    return AuditResult(
        rule_id=rule_id, group=group, type=type_, field=field, status="anomalie" if bad else "ok", targets=targets, **kw
    )


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Great-circle distance: an independent method (the simulator uses an equirectangular approximation)."""
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def distance_tolerance_km(km: float) -> float:
    """API rounding (5 decimals) and a different method: 0.1 km or 2 %."""
    return max(0.1, km * 0.02)


def _out_of_range(values: dict[str, float], ranges: dict[str, tuple[float, float]]) -> list[str]:
    return [f"{k}={values[k]}" for k, (lo, hi) in ranges.items() if not lo <= values[k] <= hi]


def _pairs(values: dict[str, float]) -> str:
    return ", ".join(f"{k}={v}" for k, v in values.items())


def audit_snapshot(s: Snapshot) -> list[AuditResult]:
    out: list[AuditResult] = []
    here = (s.position.lat, s.position.lon)
    for rule_id, field, target, got in (
        ("DD-POS-01", "position.distance_to_camp_km", CAMP, s.position.distance_to_camp_km),
        ("DD-POS-02", "position.distance_to_helipad_km", HELIPAD, s.position.distance_to_helipad_km),
    ):
        calc = round(haversine_km(here, target), 2)
        out.append(
            _result(
                rule_id,
                "position",
                "incoherent",
                field,
                bad=abs(calc - got) > distance_tolerance_km(calc),
                expected=f"{calc} km",
                observed=f"{got} km",
            )
        )

    e = s.environment
    out.append(
        _result(
            "DD-ENV-01",
            "environnement",
            "incoherent",
            "environment.ground_temp_c, environment.air_temp_c",
            bad=e.ground_temp_c < e.air_temp_c - 0.5,
            expected=f"≥ {e.air_temp_c} °C",
            observed=f"{e.ground_temp_c} °C",
        )
    )
    out.append(
        _result(
            "DD-ENV-02",
            "environnement",
            "incoherent",
            "environment.sandstorm, environment.wind_kmh",
            bad=e.wind_kmh < 50 if e.sandstorm else e.wind_kmh >= 60,
            expected="≥ 50 km/h" if e.sandstorm else "< 60 km/h",
            observed=f"sandstorm={e.sandstorm}, {e.wind_kmh} km/h",
        )
    )
    env = {"humidity_pct": e.humidity_pct, "uv_index": e.uv_index, "air_temp_c": e.air_temp_c, "wind_kmh": e.wind_kmh}
    bad_env = _out_of_range(
        env, {"humidity_pct": (0, 100), "uv_index": (0, 20), "air_temp_c": (-30, 60), "wind_kmh": (0, 200)}
    )
    out.append(
        _result(
            "DD-ENV-03",
            "environnement",
            "incoherent",
            "environment.*",
            bad=bool(bad_env),
            expected=None,
            observed=", ".join(bad_env) or _pairs(env),
            targets=bad_env,
        )
    )

    v = s.vitals
    vit = {
        "hydration_pct": v.hydration_pct,
        "spo2_pct": v.spo2_pct,
        "heart_rate_bpm": v.heart_rate_bpm,
        "body_temp_c": v.body_temp_c,
    }
    bad_vit = _out_of_range(
        vit, {"hydration_pct": (0, 100), "spo2_pct": (50, 100), "heart_rate_bpm": (20, 250), "body_temp_c": (30, 45)}
    )
    out.append(
        _result(
            "DD-VIT-01",
            "signes_vitaux",
            "incoherent",
            "vitals.*",
            bad=bool(bad_vit),
            expected=None,
            observed=", ".join(bad_vit) or _pairs(vit),
            targets=bad_vit,
        )
    )

    wrong = [
        r.id
        for r in s.robots
        if not 0 <= r.battery_pct <= 100
        or (r.battery_pct < LOW_BATTERY_PCT and r.status == "ok")
        or (r.status == "batterie faible" and r.battery_pct >= LOW_BATTERY_PCT)
    ]
    out.append(
        _result(
            "DD-ROB-01",
            "robots",
            "incoherent",
            "robots[].battery_pct, robots[].status",
            bad=bool(wrong),
            expected=None,
            observed=" | ".join(f"{r.id}: {r.battery_pct} % · {r.status}" for r in s.robots),
            targets=wrong,
        )
    )
    return out


def expected_storm_risk(wind_kmh: float) -> int:
    """The rule published by Simulator.forecast() outside a sandstorm."""
    return round(min(60, max(0, (wind_kmh - 15) * 2.5)))


def audit_forecast(hours: list[ForecastHour]) -> list[AuditResult]:
    out = [
        _result(
            "DD-PRV-01",
            "prevision",
            "manquant",
            "[]",
            bad=len(hours) != FORECAST_HOURS,
            expected=str(FORECAST_HOURS),
            observed=str(len(hours)),
        )
    ]
    late = [hours[i].time.isoformat() for i in range(1, len(hours)) if hours[i].time <= hours[i - 1].time]
    span = f"{len(hours)} h, {hours[0].time.isoformat()} → {hours[-1].time.isoformat()}" if hours else "0 h"
    out.append(
        _result(
            "DD-PRV-02",
            "prevision",
            "doublon",
            "[].time",
            bad=bool(late),
            expected=None,
            observed=", ".join(late) or span,
            targets=late,
        )
    )
    off = [
        h
        for h in hours
        if not 0 <= h.storm_risk_pct <= 100
        or (h.storm_risk_pct != STORM_RISK_PCT and abs(h.storm_risk_pct - expected_storm_risk(h.wind_kmh)) > 1)
    ]
    top = max((h.storm_risk_pct for h in hours), default=0)
    out.append(
        _result(
            "DD-PRV-03",
            "prevision",
            "incoherent",
            "[].storm_risk_pct, [].wind_kmh",
            bad=bool(off),
            expected=", ".join(f"{expected_storm_risk(h.wind_kmh)} %" for h in off) or None,
            observed=", ".join(f"{h.storm_risk_pct} % ({h.wind_kmh} km/h)" for h in off)
            or f"{len(hours)} h, max {top} %",
            targets=[h.time.isoformat() for h in off],
        )
    )
    return out


def audit_equipment(items: Iterable[Equipment]) -> list[AuditResult]:
    items = list(items)
    seen: set[str] = set()
    repeated: set[str] = set()
    for e in items:
        (repeated if e.id in seen else seen).add(e.id)
    dup = sorted(repeated)
    wrong = [e for e in items if e.weight_kg <= 0 or (e.battery_pct is not None and not 0 <= e.battery_pct <= 100)]

    def describe(rows: list[Equipment]) -> str:
        return " | ".join(
            f"{e.id}: {e.weight_kg} kg, {'—' if e.battery_pct is None else e.battery_pct} %" for e in rows
        )

    return [
        _result(
            "DD-EQP-01",
            "equipement",
            "doublon",
            "[].id",
            bad=bool(dup),
            expected=str(len(seen)),
            observed=str(len(items)),
            targets=dup,
        ),
        _result(
            "DD-EQP-02",
            "equipement",
            "incoherent",
            "[].battery_pct, [].weight_kg",
            bad=bool(wrong),
            expected=None,
            observed=describe(wrong) or describe(items),
            targets=[e.id for e in wrong],
        ),
    ]


def audit_mission(mission: MissionView) -> AuditResult:
    labels: dict[Source, str] = {"CH2019": "CH2019", "QrX16": "QrX16", "wearable": "Bracelet"}
    observed = []
    targets = []
    for source, label in labels.items():
        device = mission.devices.get(source)
        if device is None:
            observed.append(f"{label} : aucun paquet")
            targets.append(source)
            continue
        status = "liaison perdue" if device.stale else "liaison active"
        observed.append(f"{label} : {device.age_seconds} s · {status}")
        if device.stale:
            targets.append(source)
    return _result(
        "DD-MSN-01",
        "robots",
        "manquant",
        f"Mission Sesriem simulée · {mission.run_id}",
        bad=bool(targets),
        expected="Paquets récents pour CH2019, QrX16 et le bracelet",
        observed=" | ".join(observed),
        targets=targets,
    )


def audit(
    snapshot: Snapshot,
    forecast: list[ForecastHour],
    equipment: Iterable[Equipment],
    at: datetime,
    mission: MissionView | None = None,
) -> dict:
    results = [*audit_snapshot(snapshot), *audit_forecast(forecast), *audit_equipment(equipment)]
    if mission is not None:
        results.append(audit_mission(mission))
    return {
        "read_at": at.isoformat(),
        "results": [r.model_dump() for r in results],
        "anomalies": sum(r.status == "anomalie" for r in results),
    }
