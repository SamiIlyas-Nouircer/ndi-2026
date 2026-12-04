from __future__ import annotations

import asyncio
import io
import json
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.bodyguard.data.anatomy_catalog import ANATOMY_BY_KEY, ANATOMY_STRUCTURES, is_valid_structure
from app.bodyguard.data.incidents import INCIDENTS
from app.bodyguard.services import weather_service
from app.bodyguard.services.state_service import sse_stream


def test_catalog_has_all_147_structures_and_valid_incident_keys():
    assert len(ANATOMY_STRUCTURES) == 147
    systems = {s["system"] for s in ANATOMY_STRUCTURES}
    assert systems == {"skin", "skeleton", "joints", "muscles", "organs", "vessels", "nerves"}
    for inc in INCIDENTS.values():
        for key in inc.structures:
            assert is_valid_structure(key), f"Unknown structure key in incident: {key}"


def test_anatomy_structures_endpoint(client):
    all_items = client.get("/api/v1/anatomy/structures").json()
    assert len(all_items) == 147
    joints = client.get("/api/v1/anatomy/structures?system=joints").json()
    assert len(joints) == 12
    hearts = client.get("/api/v1/anatomy/structures?q=heart").json()
    assert any(item["key"] == "heart" for item in hearts)


def test_v1_health_summary_and_history_and_textmode(client):
    summary = client.get("/api/v1/health/summary").json()
    assert summary["explorer_id"] == "EXP-NAMIB"
    assert summary["resp_rate_bpm"] >= 10
    assert 0 <= summary["activity_score"] <= 100
    assert summary["systemic_alert"] == "warning"
    assert "heat_exhaustion" in summary["systemic_types"]

    history = client.get("/api/v1/health/history?points=4").json()
    assert len(history) == 4
    assert history[-1]["resp_rate"] is not None

    text_summary = client.get("/api/v1/health/summary?format=text").text
    assert "BODYHEALTH" in text_summary and "Fréq. resp." in text_summary
    text_weather = client.get("/api/v1/weather/current?format=text").text
    assert text_weather.startswith("MÉTÉO")


def test_custom_telemetry_and_clear(client, clock):
    clock.now = clock.now.replace(hour=0)
    resp = client.post(
        "/api/v1/telemetry/custom",
        json={
            "heart_rate_bpm": 145,
            "body_temp_c": 40.5,
            "resp_rate_bpm": 32,
            "activity_score": 12,
            "activity": "repos",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["custom_active"] is True
    assert body["risk"] == "critical"
    assert body["resp_rate_bpm"] == 32 and body["resp_rate_status"] == "critical"
    assert body["systemic_alert"] == "critical"
    assert "heatstroke" in body["systemic_types"]
    assert "brain" in body["structures"] and "lung_l" in body["structures"]

    cleared = client.post("/api/v1/telemetry/custom", json={"clear": True}).json()
    assert cleared["custom_active"] is False
    assert cleared["risk"] == "normal"


def test_manual_report_validation_hybrid_merge_and_resolve(client, clock):
    clock.now = clock.now.replace(hour=0)
    bad = client.post("/api/v1/reports", json={"symptom": "Douleur", "structure_keys": ["nonexistent_bone"]})
    assert bad.status_code == 422

    # Localized injury on knee_r (a joint hotspot)
    rep = client.post(
        "/api/v1/reports",
        json={
            "symptom": "Choc brutal et entorse au genou droit",
            "structure_keys": ["knee_r", "knee_r"],
            "severity": "warning",
            "notes": "Douleur à l'appui",
        },
    )
    assert rep.status_code == 201
    body = rep.json()
    assert body["risk"] == "warning"
    assert body["structures"]["knee_r"] == "warning"
    assert len(body["reports"]) == 1
    inc = next(i for i in body["incidents"] if i["type"] == "fall_fracture")
    assert inc["source"] == "symptomes" and "knee_r" in inc["structures"]

    # Resolve clears the 3D highlight and the manual report
    client.post(f"/api/v1/incidents/{inc['id']}/resolve")
    after = client.get("/api/v1/health/summary").json()
    assert "knee_r" not in after["structures"]
    assert after["reports"] == []

    # Hybrid merge: custom respiratory telemetry + manual breathing symptom -> source == "hybride"
    client.post("/api/v1/telemetry/custom", json={"spo2_pct": 88, "resp_rate_bpm": 28})
    merged = client.post(
        "/api/v1/reports",
        json={"symptom": "Essoufflement sévère", "structure_keys": ["trachea"], "severity": "critical"},
    ).json()
    resp_inc = next(i for i in merged["incidents"] if i["type"] == "respiratory_distress")
    assert resp_inc["source"] == "hybride"
    assert "trachea" in resp_inc["structures"] and "lung_l" in resp_inc["structures"]


def test_generic_manual_injury_and_zone_inference(client, clock):
    clock.now = clock.now.replace(hour=0)
    body = client.post(
        "/api/v1/reports",
        json={"symptom": "Brûlure localisée", "structure_keys": ["skull", "hand_l", "hand_r", "foot_l", "foot_r"]},
    ).json()
    [inc] = body["incidents"]
    assert inc["type"] == "manual_injury"
    assert set(inc["zones"]) == {"tete", "bras_g", "bras_d", "jambe_g", "jambe_d"}


def test_sensor_disconnect_never_normal_and_reset_preserves_history(client, clock):
    clock.now = clock.now.replace(hour=0)
    disconnected = client.post("/api/v1/telemetry/sensor", json={"connected": False, "missing": []}).json()
    assert disconnected["risk"] == "warning"
    assert disconnected["resp_rate_bpm"] is None and disconnected["resp_rate_status"] == "unavailable"

    client.post("/api/v1/scenarios", json={"scenario_id": "snakebite"})
    sos = client.post("/api/v1/sos", json={}).json()
    assert sos["status"] == "transmis"
    assert client.post(f"/api/v1/sos/{sos['id']}/ack").json()["acknowledged"] is True

    reset = client.post("/api/v1/demo/reset").json()
    assert reset["connected"] is True and reset["scenario_id"] is None and reset["risk"] == "normal"
    assert len(client.get("/api/v1/sos").json()) == 1
    events = client.get("/api/v1/health/emergencies").json()
    assert len(events) >= 3
    assert events[0]["kind"] == "reset"
    assert any(e["kind"] == "sos" for e in events)


def test_v1_scenarios_and_ack(client, clock):
    scenarios = client.get("/api/v1/scenarios").json()
    assert len(scenarios) == 11
    started = client.post("/api/v1/scenarios", json={"scenario_id": "anaphylaxis"}).json()
    assert started["systemic_alert"] == "critical"
    assert "anaphylaxis" in started["systemic_types"]
    inc_id = started["incidents"][0]["id"]
    clock.now += timedelta(seconds=4)
    assert client.post(f"/api/v1/incidents/{inc_id}/ack").json()["status"] == "acknowledged"


def test_sse_stream_emits_summary_history_and_emergency_history(client):
    with client.stream("GET", "/api/v1/health/stream?max_events=2&interval_s=0") as resp:
        assert resp.status_code == 200
        assert resp.headers["content-type"].startswith("text/event-stream")
        lines = [line for line in resp.iter_lines() if line.startswith("data: ")]
    assert len(lines) == 2
    payload = json.loads(lines[0].removeprefix("data: "))
    assert set(payload) >= {"summary", "history", "emergency_history", "sos", "weather"}
    assert payload["summary"]["explorer_id"] == "EXP-NAMIB"
    assert len(payload["history"]) == 24


def test_sse_stream_propagates_cancellation(app, clock, logger):
    request = SimpleNamespace(app=app, is_disconnected=AsyncMock(side_effect=asyncio.CancelledError))
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(anext(sse_stream(request, clock, logger)))


def test_random_scenarios_and_auto_simulation_engine(client, clock):
    from app.bodyguard.services.state_service import _live_jitter
    from app.simulator import Vitals

    # Trigger random scenario manually
    first = client.post("/api/v1/scenarios/random").json()
    assert first["scenario_id"] is not None
    second = client.post("/api/bodyhealth/scenario/random").json()
    assert second["scenario_id"] != first["scenario_id"]

    # Enable auto-simulation every 10 seconds and advance the clock
    auto_on = client.post("/api/v1/scenarios/auto", json={"enabled": True, "interval_s": 10}).json()
    assert auto_on["auto_simulation"] is True and auto_on["next_scenario_in_s"] == 10
    clock.now += timedelta(seconds=10)
    next_summary = client.get("/api/v1/health/summary").json()
    assert next_summary["scenario_id"] != second["scenario_id"]
    assert next_summary["next_scenario_in_s"] == 10

    auto_off = client.post("/api/bodyhealth/scenario/auto", json={"enabled": False}).json()
    assert auto_off["auto_simulation"] is False and auto_off["next_scenario_in_s"] is None

    v, r, sc = _live_jitter(Vitals(75, 36.8, 80, 98, "marche"), 18, 70)
    assert 35 <= v.heart_rate_bpm <= 210 and 8 <= r <= 44 and 0 <= sc <= 100


def test_weather_openweathermap_open_meteo_and_offline_fallback(client, monkeypatch, logger):
    class FakeResp:
        def __init__(self, obj):
            self._raw = json.dumps(obj).encode("utf-8")

        def read(self):
            return self._raw

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def fake_urlopen(req, timeout=3.0):
        url = req.full_url
        if "openweathermap.org/data/2.5/weather" in url:
            return FakeResp({"main": {"temp": 41.2, "humidity": 12}, "wind": {"speed": 5.0}, "weather": [{"id": 800}]})
        if "openweathermap.org/data/2.5/forecast" in url:
            return FakeResp(
                {"list": [{"main": {"temp": 43.0, "humidity": 10}, "wind": {"speed": 6.0}, "weather": [{"id": 800}]}]}
            )
        if "open-meteo.com" in url:
            return FakeResp(
                {
                    "current": {
                        "temperature_2m": 34.0,
                        "relative_humidity_2m": 15,
                        "wind_speed_10m": 46.0,
                        "weather_code": 0,
                    },
                    "hourly": {
                        "temperature_2m": [34.0, 36.0],
                        "relative_humidity_2m": [15, 14],
                        "wind_speed_10m": [46.0, 48.0],
                        "weather_code": [0, 0],
                    },
                }
            )
        raise OSError("unexpected url")

    monkeypatch.setattr(weather_service.urllib.request, "urlopen", fake_urlopen)
    monkeypatch.setenv("OPENWEATHER_API_KEY", "demo-key")
    w_owm = client.get("/api/v1/weather/current").json()
    assert w_owm["source"] == "openweathermap" and w_owm["temp_c"] == 41.2

    # OWM fails -> Open-Meteo fallback
    def fail_owm_only(req, timeout=3.0):
        if "openweathermap" in req.full_url:
            raise OSError("owm down")
        return fake_urlopen(req, timeout=timeout)

    monkeypatch.setattr(weather_service.urllib.request, "urlopen", fail_owm_only)
    w_om = client.get("/api/v1/weather/current").json()
    assert w_om["source"] == "open-meteo" and w_om["storm_approaching"] is True

    # Both fail -> simulator fallback
    monkeypatch.setattr(
        weather_service.urllib.request, "urlopen", lambda *a, **kw: (_ for _ in ()).throw(OSError("offline"))
    )
    w_sim = client.get("/api/v1/weather/current").json()
    assert w_sim["source"] == "simulator"

    # Live flag outside pytest & in-memory cache hit
    weather_service._WEATHER_CACHE.clear()
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    monkeypatch.delenv("OPENWEATHER_API_KEY", raising=False)
    monkeypatch.setenv("BODYGUARD_LIVE_WEATHER", "1")
    monkeypatch.setattr(weather_service.urllib.request, "urlopen", fake_urlopen)
    w_cached_1 = client.get("/api/v1/weather/current").json()
    monkeypatch.setattr(
        weather_service.urllib.request,
        "urlopen",
        lambda *a, **kw: (_ for _ in ()).throw(OSError("should use cache")),
    )
    w_cached_2 = client.get("/api/v1/weather/current").json()
    assert w_cached_1["source"] == "open-meteo" and w_cached_2["temp_c"] == 34.0
    assert weather_service._live_flag(True) is True
    monkeypatch.setenv("BODYGUARD_LIVE_WEATHER", "0")
    assert weather_service._live_flag(True) is False
    monkeypatch.delenv("BODYGUARD_LIVE_WEATHER", raising=False)
    assert weather_service._live_flag(True) is True
    weather_service._WEATHER_CACHE.clear()

    with pytest.raises(ValueError, match="HTTPS"):
        weather_service._fetch_json("http://example.com")
    assert ANATOMY_BY_KEY["shin_muscles_l"]["system"] == "muscles"
    assert isinstance(io.StringIO(), io.StringIO)
