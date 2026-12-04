from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from time import monotonic, sleep

import pytest
from fastapi.testclient import TestClient

from app import bodyhealth, main
from app.bodyhealth_care import detect
from app.bodyhealth_data import INCIDENTS, SCENARIOS

OK = {"heart_rate": "normal", "body_temp": "normal", "spo2": "normal", "hydration": "normal"}


def start(client, scenario_id):
    return client.post("/api/bodyhealth/scenario", json={"scenario_id": scenario_id})


@pytest.mark.parametrize(
    ("changes", "temp", "expected"),
    [
        ({}, 36.8, {}),
        ({"body_temp": "warning"}, 38.2, {"heat_exhaustion": "warning"}),
        ({"body_temp": "critical"}, 38.7, {"heat_exhaustion": "critical"}),
        ({"body_temp": "critical"}, 40.2, {"heatstroke": "critical"}),
        ({"hydration": "critical"}, 36.8, {"dehydration": "critical"}),
        ({"spo2": "warning"}, 36.8, {"respiratory_distress": "warning"}),
        ({"heart_rate": "critical"}, 36.8, {"cardiovascular_emergency": "warning"}),
        ({"heart_rate": "warning"}, 36.8, {}),
        ({"spo2": "unavailable"}, 36.8, {"telemetry_unavailable": "warning"}),
    ],
)
def test_detect_from_sensors(changes, temp, expected):
    assert detect({**OK, **changes}, temp, None) == expected


def test_a_scenario_declares_its_incidents():
    statuses = {**OK, "body_temp": "critical", "spo2": "unavailable"}
    found = detect(statuses, 40.4, SCENARIOS["snakebite"])
    assert found == {"snakebite": "critical", "telemetry_unavailable": "warning"}


def test_every_incident_has_complete_first_aid():
    for d in INCIDENTS.values():
        assert d.title and d.summary and d.steps and d.do_not and d.escalate_if


def test_scenarios_list(client):
    body = client.get("/api/bodyhealth/scenarios").json()
    assert len(body) == len(SCENARIOS) == 11
    assert body[0] == {
        "id": "normal_expedition",
        "name": "Marche normale",
        "description": SCENARIOS["normal_expedition"].description,
        "risk": "normal",
    }


@pytest.mark.parametrize("scenario_id", list(SCENARIOS))
def test_each_scenario_shows_its_expected_risk(client, scenario_id):
    body = start(client, scenario_id).json()
    assert body["scenario_id"] == scenario_id
    assert body["risk"] == SCENARIOS[scenario_id].risk
    assert [i["type"] for i in body["incidents"]] == [k for k, _ in SCENARIOS[scenario_id].incidents]


def test_snakebite_marks_the_left_leg_with_first_aid(client):
    [incident] = start(client, "snakebite").json()["incidents"]
    assert incident["zones"] == ["jambe_g"] and incident["source"] == "scenario"
    assert any("JAMAIS inciser" in d for d in incident["advice"]["do_not"])
    assert client.get("/api/bodyhealth").json()["zones"]["jambe_g"] == "critical"


def test_unknown_scenario(client):
    assert start(client, "zombie").status_code == 404


def test_stop_and_reset_go_back_to_live_sensors(client, clock):
    clock.now = clock.now.replace(hour=0)
    start(client, "heatstroke")
    assert start(client, None).json()["scenario_id"] is None
    start(client, "fall_fracture")
    client.post("/api/bodyhealth/sensor", json={"connected": False})
    body = client.post("/api/bodyhealth/reset").json()
    assert body["scenario_id"] is None and body["connected"] is True
    assert body["risk"] == "normal" and body["incidents"] == []


def test_live_heat_is_detected_from_the_sensors(client):
    [incident] = client.get("/api/bodyhealth").json()["incidents"]
    assert incident["type"] == "heat_exhaustion" and incident["source"] == "capteurs"
    assert incident["severity"] == "warning" and incident["id"] == "INC-0001"


def test_incident_closes_when_its_cause_disappears(client, clock):
    assert client.get("/api/bodyhealth").json()["incidents"]
    clock.now = clock.now.replace(hour=0)
    assert client.get("/api/bodyhealth").json()["incidents"] == []


def test_a_critical_incident_reaches_the_shared_alert_banner(client):
    start(client, "snakebite")
    [alert] = client.get("/api/alerts?active_only=true").json()
    assert alert["kind"] == "snake" and alert["source"] == "bodyHealth"
    client.get("/api/bodyhealth")  # still the same incident: no duplicate
    assert len(client.get("/api/alerts?active_only=true").json()) == 1


def test_acknowledge_stops_the_countdown(client, clock):
    incident_id = start(client, "seizure").json()["incidents"][0]["id"]
    clock.now += timedelta(seconds=5)
    esc = client.get("/api/bodyhealth").json()["escalation"]
    assert esc == {"status": "awaiting_confirmation", "incident_id": incident_id, "remaining_s": 10, "sos_id": None}
    assert client.post(f"/api/bodyhealth/incidents/{incident_id}/ack").json()["status"] == "acknowledged"
    clock.now += timedelta(seconds=30)
    body = client.get("/api/bodyhealth").json()
    assert body["escalation"]["status"] == "idle"
    assert body["risk"] == "critical"  # acknowledged is not cured
    assert client.get("/api/bodyhealth/sos").json() == []


def test_no_answer_sends_an_sos_automatically(client, clock):
    incident_id = start(client, "heatstroke").json()["incidents"][0]["id"]
    clock.now += timedelta(seconds=15)
    esc = client.get("/api/bodyhealth").json()["escalation"]
    assert esc["status"] == "escalated" and esc["sos_id"] == "SOS-0001"
    [sos] = client.get("/api/bodyhealth/sos").json()
    assert sos["trigger"] == "automatique" and sos["incident_id"] == incident_id
    assert sos["vitals"]["body_temp"] == 40.4 and sos["status"] == "transmis"
    client.get("/api/bodyhealth")  # only one SOS per incident
    assert len(client.get("/api/bodyhealth/sos").json()) == 1
    alerts = client.get("/api/alerts?active_only=true").json()
    assert any(a["message"].startswith("SOS automatique transmis au QG : Coup de chaleur") for a in alerts)


def test_lifespan_escalates_without_dashboard_traffic(app, clock, monkeypatch):
    monkeypatch.setattr(main, "BODYHEALTH_POLL_SECONDS", 0.01)
    with TestClient(app) as client:
        incident_id = start(client, "heatstroke").json()["incidents"][0]["id"]
        assert client.get("/api/bodyhealth/sos").json() == []
        clock.now += timedelta(seconds=15)
        deadline = monotonic() + 2
        while True:
            alerts = client.get("/api/alerts?active_only=true").json()
            if any(a["message"].startswith("SOS automatique") for a in alerts) or monotonic() >= deadline:
                break
            sleep(0.01)
        [sos] = client.get("/api/bodyhealth/sos").json()
        assert sos["trigger"] == "automatique" and sos["incident_id"] == incident_id
        assert sum(a["message"].startswith("SOS automatique") for a in alerts) == 1


def test_parallel_evaluations_publish_one_automatic_sos(client, app, clock):
    start(client, "heatstroke")
    clock.now += timedelta(seconds=15)
    start_together = Barrier(4)

    def evaluate():
        start_together.wait(timeout=2)
        return bodyhealth.build(app.state, clock(), app.state.log).escalation.sos_id

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = [pool.submit(evaluate) for _ in range(4)]
        assert {result.result(timeout=3) for result in results} == {"SOS-0001"}
    assert len(client.get("/api/bodyhealth/sos").json()) == 1
    alerts = client.get("/api/alerts?active_only=true").json()
    assert sum(a["message"].startswith("SOS automatique") for a in alerts) == 1


def test_resolve_hides_the_incident_until_it_comes_back(client, clock):
    incident_id = client.get("/api/bodyhealth").json()["incidents"][0]["id"]
    assert client.post(f"/api/bodyhealth/incidents/{incident_id}/resolve").status_code == 200
    assert client.get("/api/bodyhealth").json()["incidents"] == []  # still hot, but resolved
    clock.now = clock.now.replace(hour=0)
    client.get("/api/bodyhealth")  # cause gone
    clock.now = clock.now.replace(hour=12)
    [again] = client.get("/api/bodyhealth").json()["incidents"]
    assert again["type"] == "heat_exhaustion" and again["id"] != incident_id


def test_unknown_incident(client):
    assert client.post("/api/bodyhealth/incidents/INC-9999/ack").status_code == 404
    assert client.post("/api/bodyhealth/incidents/INC-9999/resolve").status_code == 404
    assert client.post("/api/bodyhealth/sos", json={"incident_id": "INC-9999"}).status_code == 404


def test_manual_sos_then_acknowledge(client):
    sos = client.post("/api/bodyhealth/sos", json={}).json()
    assert sos["id"] == "SOS-0001" and sos["trigger"] == "manuel" and sos["incident_title"] is None
    assert sos["lat"] < 0 and sos["vitals"]["heart_rate"] > 0
    assert client.post("/api/bodyhealth/sos/SOS-0001/ack").json()["acknowledged"] is True
    assert client.post("/api/bodyhealth/sos/SOS-0002/ack").status_code == 404


def test_manual_sos_for_an_incident_escalates_it(client):
    incident_id = start(client, "severe_bleeding").json()["incidents"][0]["id"]
    sos = client.post("/api/bodyhealth/sos", json={"incident_id": incident_id}).json()
    assert sos["incident_title"] == "Hémorragie"
    assert client.get("/api/bodyhealth").json()["escalation"]["status"] == "escalated"


def test_history_follows_the_scenario(client, clock):
    clock.now -= timedelta(minutes=15)
    start(client, "respiratory_distress")
    clock.now += timedelta(minutes=15)
    points = client.get("/api/bodyhealth/history?points=3").json()
    assert points[0]["values"]["spo2"] > 90  # before the scenario: live sensors
    assert [p["values"]["spo2"] for p in points[1:]] == [85, 85]


def test_text_lists_incidents(client):
    start(client, "fall_fracture")
    assert "Chute / fracture possible" in client.get("/api/bodyhealth?format=text").text
