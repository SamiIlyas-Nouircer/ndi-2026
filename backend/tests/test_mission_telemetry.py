from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from time import monotonic, sleep

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import main
from app.mission_telemetry import MissionRun, RobotPacket, RobotReading


def kinds(view):
    return [event["kind"] for event in view["events"]]


def test_start_replay_and_share_events(client, app, clock):
    assert client.get("/api/mission").json() is None
    assert client.post("/api/mission/pause", params={"paused": True}).status_code == 409
    start = client.post("/api/mission/start").json()
    assert start["mode"] == "simulation"
    assert start["devices"]["wearable"]["reading"]["position"] == start["track"][0]
    assert client.post("/api/mission/start").json()["run_id"] == start["run_id"]

    clock.now += timedelta(seconds=21)
    app.state.mission.advance(clock())
    view = client.get("/api/mission").json()
    assert kinds(view) == ["link_lost", "hydration", "duplicate", "wildlife"]
    lost, hydration, duplicate, wildlife = view["events"]
    assert wildlife["evidence_id"] == duplicate["evidence_id"] == "inc-001"
    assert wildlife["observed_at"] == duplicate["observed_at"]
    assert wildlife["position"] == view["track"][4]
    assert wildlife["explorer_position"] != wildlife["position"]
    assert hydration["measurement_pct"] == 55
    assert view["health"]["risk"] == "warning"
    assert view["health"]["zones"]["corps"] == "warning"
    assert lost["source"] == "QrX16"
    assert view["devices"]["QrX16"]["stale"]
    assert not view["devices"]["CH2019"]["stale"]
    assert client.get("/api/bodyhealth/sos").json() == []

    clock.now += timedelta(seconds=12)
    app.state.mission.advance(clock())
    final = client.get("/api/mission").json()
    assert final["status"] == "complete"
    assert kinds(final)[:2] == ["hydration_recovered", "link_restored"]
    assert final["devices"]["wearable"]["reading"]["position"] == final["track"][-1]

    assert client.delete("/api/mission").status_code == 200
    assert client.get("/api/mission").json() is None
    assert client.post(f"/api/mission/events/{hydration['id']}/ack").status_code == 404
    assert client.post("/api/mission/start").json()["run_id"] != start["run_id"]


def test_pause_and_resume_preserve_the_run(client, app, clock):
    client.post("/api/mission/start")
    clock.now += timedelta(seconds=3)
    paused = client.post("/api/mission/pause", params={"paused": True}).json()
    assert paused["elapsed_seconds"] == 3
    assert paused["status"] == "paused"
    clock.now += timedelta(seconds=40)
    app.state.mission.advance(clock())
    assert client.get("/api/mission").json() == paused
    resumed = client.post("/api/mission/pause", params={"paused": False}).json()
    assert resumed["status"] == "running"
    clock.now += timedelta(seconds=2)
    app.state.mission.advance(clock())
    assert kinds(client.get("/api/mission").json()) == ["wildlife"]


def test_invalid_and_out_of_order_robot_packets(clock):
    noon = clock()
    with pytest.raises(ValidationError):
        RobotReading(battery_pct=101, signal_dbm=-62)
    with pytest.raises(ValidationError):
        RobotReading(battery_pct=74, signal_dbm=-200, water_l=1)
    run = MissionRun(noon)
    at = noon + timedelta(seconds=5)
    run.advance(at)
    previous = run.devices["CH2019"]

    def packet(**update):
        fields = {
            "run_id": run.id,
            "source": "CH2019",
            "sequence": 6,
            "observed_at": at,
            "position": (0, 0),
            "reading": {"battery_pct": 42, "signal_dbm": -60},
        }
        return RobotPacket.model_validate(fields | update)

    for bad in (
        packet(run_id="old-run"),
        packet(sequence=2),
        packet(observed_at=at + timedelta(seconds=1)),
        packet(observed_at=noon),
    ):
        run.ingest(bad, at)
        assert run.devices["CH2019"] == previous
    run.ingest(packet(), at)
    assert run.devices["CH2019"].reading.reading.battery_pct == 42


def test_concurrent_tick_and_ack_are_idempotent(client, app, clock):
    store = app.state.mission
    client.post("/api/mission/start")
    clock.now += timedelta(seconds=12)
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda _: store.advance(clock()), range(4)))
    assert kinds(client.get("/api/mission").json()).count("hydration") == 1
    event_id = client.get("/api/mission").json()["events"][0]["id"]
    first = client.post(f"/api/mission/events/{event_id}/ack").json()
    clock.now += timedelta(seconds=1)
    assert client.post(f"/api/mission/events/{event_id}/ack").json() == first
    assert first["acknowledged_at"]
    assert first["hq_acknowledged_at"] is None
    qg = client.post(f"/api/mission/events/{event_id}/ack-hq").json()
    assert qg["acknowledged_at"] == first["acknowledged_at"]
    assert qg["hq_acknowledged_at"] != first["acknowledged_at"]


def test_lifespan_receives_packets_with_no_browser_polling(app, clock, monkeypatch):
    monkeypatch.setattr(main, "BODYHEALTH_POLL_SECONDS", 0.01)
    with TestClient(app) as client:
        client.post("/api/mission/start")
        clock.now += timedelta(seconds=13)
        deadline = monotonic() + 2
        while app.state.mission.view().elapsed_seconds < 13 and monotonic() < deadline:
            sleep(0.01)
        view = client.get("/api/mission").json()
        assert view["elapsed_seconds"] == 13
        assert kinds(view) == ["hydration", "duplicate", "wildlife"]


def test_only_confirmed_critical_sos_reaches_the_shared_run(client, app, clock):
    run = client.post("/api/mission/start", params={"scenario": "critical"}).json()
    assert run["scenario"] == "critical"
    clock.now += timedelta(seconds=13)
    app.state.mission.advance(clock())
    view = client.get("/api/mission").json()
    critical = next(event for event in view["events"] if event["kind"] == "hydration")
    wildlife = next(event for event in view["events"] if event["kind"] == "wildlife")
    assert critical["severity"] == "critical"
    assert client.post(f"/api/mission/events/{wildlife['id']}/sos").status_code == 409
    assert client.post("/api/mission/events/missing/sos").status_code == 404
    assert client.get("/api/bodyhealth/sos").json() == []
    assert "sos" not in kinds(view)

    path = f"/api/mission/events/{critical['id']}/sos"
    first = client.post(path).json()
    assert first["kind"] == "sos"
    assert first["related_event_id"] == critical["id"]
    assert first["position"] == view["devices"]["wearable"]["reading"]["position"]
    assert client.post(path).json() == first
    assert kinds(client.get("/api/mission").json()).count("sos") == 1
    assert client.get("/api/bodyhealth/sos").json() == []
