from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime

import pytest

from app.alerts import evaluate
from app.simulator import Simulator

NIGHT = datetime(2026, 12, 3, 0, 0, tzinfo=UTC)


@pytest.fixture
def calm():
    """A quiet night in camp: no rule should fire."""
    snap = Simulator(seed=7).snapshot(NIGHT)
    env = replace(snap.environment, sandstorm=False, wind_kmh=10)
    robots = tuple(replace(r, status="ok", battery_pct=90) for r in snap.robots)
    return replace(snap, environment=env, robots=robots)


def kinds(alerts):
    return [(a.kind, a.severity) for a in alerts]


def test_calm_night_has_no_alert(calm):
    assert evaluate(calm) == []


def test_heat_stroke_levels(calm):
    hot = replace(calm, environment=replace(calm.environment, air_temp_c=45))
    assert kinds(evaluate(replace(hot, vitals=replace(calm.vitals, body_temp_c=38.2)))) == [("heat_stroke", "warning")]
    assert kinds(evaluate(replace(hot, vitals=replace(calm.vitals, body_temp_c=38.9)))) == [("heat_stroke", "critical")]
    # 38.2 °C at night is not flagged: the warning needs the heat as well
    assert evaluate(replace(calm, vitals=replace(calm.vitals, body_temp_c=38.2))) == []


def test_dehydration_levels(calm):
    assert kinds(evaluate(replace(calm, vitals=replace(calm.vitals, hydration_pct=55)))) == [("dehydration", "warning")]
    assert kinds(evaluate(replace(calm, vitals=replace(calm.vitals, hydration_pct=40)))) == [
        ("dehydration", "critical")
    ]


def test_sandstorm_and_strong_wind(calm):
    assert kinds(evaluate(replace(calm, environment=replace(calm.environment, sandstorm=True)))) == [
        ("sandstorm", "critical")
    ]
    assert kinds(evaluate(replace(calm, environment=replace(calm.environment, wind_kmh=65)))) == [
        ("sandstorm", "critical")
    ]


def test_robot_alerts(calm):
    mule, guard = calm.robots
    robots = (replace(mule, battery_pct=10), replace(guard, status="alerte", detail="serpent détecté"))
    found = evaluate(replace(calm, robots=robots))
    assert kinds(found) == [("robot_battery", "warning"), ("snake", "critical")]
    assert found[1].source == "CH2019"


def test_manual_alert_lifecycle(client):
    created = client.post("/api/alerts", json={"message": "Cheville tordue", "severity": "critical"})
    assert created.status_code == 201
    alert = created.json()
    assert alert["kind"] == "manual" and alert["acknowledged"] is False
    assert [a["id"] for a in client.get("/api/alerts?active_only=true").json()] == [alert["id"]]

    assert client.post(f"/api/alerts/{alert['id']}/ack").json()["acknowledged"] is True
    assert client.get("/api/alerts?active_only=true").json() == []
    assert len(client.get("/api/alerts").json()) == 1


def test_alerts_are_logged(client, logger):
    client.post("/api/alerts", json={"message": "Serpent !", "kind": "snake", "severity": "critical"})
    client.post("/api/alerts", json={"message": "Vent qui forcit"})
    levels = {e.message: e.level for e in logger.store.search(component="alerts")}
    assert levels == {"Serpent !": "ERROR", "Vent qui forcit": "WARN"}


def test_invalid_alerts_are_rejected(client):
    assert client.post("/api/alerts", json={"message": ""}).status_code == 422
    assert client.post("/api/alerts", json={"message": "x", "kind": "alien"}).status_code == 422
    assert client.post("/api/alerts/999/ack").status_code == 404


def test_evaluate_creates_alerts_once(client):
    # 14:00 local, 47 °C: the walking explorer gets at least a heat warning
    first = client.post("/api/alerts/evaluate").json()
    assert "heat_stroke" in {a["kind"] for a in first}
    assert client.post("/api/alerts/evaluate").json() == []  # still active: not duplicated

    for alert in first:
        client.post(f"/api/alerts/{alert['id']}/ack")
    assert client.post("/api/alerts/evaluate").json() != []  # acknowledged, condition persists


def test_acknowledge_leaves_other_alerts_active(client):
    first = client.post("/api/alerts", json={"message": "Premier contrôle"}).json()
    second = client.post("/api/alerts", json={"message": "Second contrôle"}).json()

    assert client.post(f"/api/alerts/{second['id']}/ack").json()["acknowledged"] is True
    assert [alert["id"] for alert in client.get("/api/alerts?active_only=true").json()] == [first["id"]]
