from __future__ import annotations

import pytest

from app.bodyhealth import SPECS, assess, overall_risk, zones
from app.simulator import Vitals


def vitals(hr=70, temp=36.8, spo2=97, hydration=90) -> Vitals:
    return Vitals(heart_rate_bpm=hr, body_temp_c=temp, hydration_pct=hydration, spo2_pct=spo2, activity="repos")


@pytest.mark.parametrize(
    ("metric", "value", "status"),
    [
        ("heart_rate", 70, "normal"),
        ("heart_rate", 110, "warning"),
        ("heart_rate", 50, "warning"),
        ("heart_rate", 140, "critical"),
        ("heart_rate", 40, "critical"),
        ("body_temp", 37.2, "normal"),
        ("body_temp", 38.0, "warning"),
        ("body_temp", 35.0, "warning"),
        ("body_temp", 38.5, "critical"),
        ("body_temp", 34.0, "critical"),
        ("spo2", 97, "normal"),
        ("spo2", 92, "warning"),
        ("spo2", 88, "critical"),
        ("hydration", 75, "normal"),
        ("hydration", 55, "warning"),
        ("hydration", 40, "critical"),
        ("hydration", None, "unavailable"),
    ],
)
def test_classify(metric, value, status):
    assert SPECS[metric].classify(value) == status


def test_risk_is_the_worst_metric():
    assert overall_risk(assess(vitals())) == "normal"
    assert overall_risk(assess(vitals(spo2=92))) == "warning"
    assert overall_risk(assess(vitals(spo2=92, temp=39))) == "critical"


def test_missing_data_is_never_normal():
    assert overall_risk(assess(vitals(), missing=frozenset({"spo2"}))) == "warning"
    unplugged = assess(vitals(), connected=False)
    assert {m.status for m in unplugged} == {"unavailable"}
    assert overall_risk(unplugged) == "warning"
    # A critical reading still wins over a silent channel.
    assert overall_risk(assess(vitals(hr=150), missing=frozenset({"spo2"}))) == "critical"


def test_zones_keep_the_worst_status():
    found = zones(assess(vitals(temp=39, hydration=55), missing=frozenset({"spo2"})))
    assert found["coeur"] == "normal" and found["corps"] == "critical" and found["poumons"] == "unavailable"
    assert found["jambe_g"] == "normal" and len(found) == 8


def test_live_reading_under_the_afternoon_sun(client):
    body = client.get("/api/bodyhealth").json()
    assert body["time"].startswith("2026-12-03T12:00")
    assert body["connected"] is True and body["missing"] == []
    assert body["activity"] == "marche"
    assert [m["id"] for m in body["metrics"]] == ["heart_rate", "body_temp", "spo2", "hydration"]
    assert body["risk"] == "warning"
    assert body["zones"]["coeur"] == "warning"


def test_calm_night_at_camp(client, clock):
    clock.now = clock.now.replace(hour=0)
    body = client.get("/api/bodyhealth").json()
    assert body["risk"] == "normal"
    assert set(body["zones"].values()) == {"normal"}


def test_unplugging_the_wearable_raises_the_risk(client, clock, logger):
    clock.now = clock.now.replace(hour=0)
    body = client.post("/api/bodyhealth/sensor", json={"connected": False}).json()
    assert body["connected"] is False
    assert body["risk"] == "warning"
    assert body["missing"] == ["heart_rate", "body_temp", "spo2", "hydration"]
    assert all(m["value"] is None for m in body["metrics"])
    assert client.get("/api/bodyhealth").json()["connected"] is False
    entry = logger.store.search(component="bodyhealth", query="déconnecté")[0]
    assert entry.level == "WARN" and "hint" in entry.attrs


def test_a_missing_channel_then_reconnect(client, clock, logger):
    clock.now = clock.now.replace(hour=0)
    body = client.post("/api/bodyhealth/sensor", json={"missing": ["spo2"]}).json()
    assert body["missing"] == ["spo2"] and body["risk"] == "warning"
    assert body["zones"]["poumons"] == "unavailable"
    body = client.post("/api/bodyhealth/sensor", json={}).json()
    assert body["connected"] is True and body["risk"] == "normal"
    messages = [e.message for e in logger.store.search(component="bodyhealth")]
    assert "capteur santé connecté" in messages and "canaux santé manquants" in messages


def test_unknown_channel_is_rejected(client):
    assert client.post("/api/bodyhealth/sensor", json={"missing": ["mood"]}).status_code == 422


def test_history_every_ten_minutes(client):
    points = client.get("/api/bodyhealth/history?points=3").json()
    assert [p["time"][11:16] for p in points] == ["11:40", "11:50", "12:00"]
    assert set(points[-1]["values"]) == {"heart_rate", "body_temp", "spo2", "hydration"}
    assert all(p["risk"] in {"normal", "warning", "critical"} for p in points)
    assert len(client.get("/api/bodyhealth/history").json()) == 24


def test_history_bounds(client):
    assert client.get("/api/bodyhealth/history?points=0").status_code == 422
    assert client.get("/api/bodyhealth/history?points=73").status_code == 422


def test_text_for_curl(client):
    body = client.get("/api/bodyhealth", headers={"User-Agent": "curl/8"}).text
    assert "BODYHEALTH" in body and "ATTENTION" in body and "Pouls" in body
    assert max(len(line) for line in body.splitlines()) <= 80


def test_text_when_unplugged(client):
    client.post("/api/bodyhealth/sensor", json={"connected": False})
    body = client.get("/api/bodyhealth?format=text").text
    assert "DÉCONNECTÉ" in body and "indisponible" in body
