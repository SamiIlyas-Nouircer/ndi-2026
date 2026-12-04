from __future__ import annotations

import sqlite3
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import timedelta

import pytest

from app.checklist import DEFAULT_EQUIPMENT, Equipment, SortieIn
from app.detective import analyse_sortie
from app.detective_audit import audit_equipment, audit_forecast, audit_snapshot, expected_storm_risk
from app.detective_journal import DecisionJournal
from app.simulator import ForecastHour, Simulator

PIN = "desert-operator-pin-1234"
EQUIPMENT = {e.id: e for e in DEFAULT_EQUIPMENT}
PACK = ["radio", "gps", "balise", "trousse", "frontale"]
# Same physical pack, with the radio and the headlamp read twice by the scanner.
DOUBLE_SCAN = {"duration_h": 12, "mode": "pied", "packed": ["radio", "radio", *PACK[1:], "frontale"], "water_l": 9}


def decision(choice="accept", **extra):
    return {
        "input": DOUBLE_SCAN,
        "choice": choice,
        "reason": "Une seule radio dans le sac",
        "author": "Explorateur",
        "displayed_weight_kg": 13.1,
        **extra,
    }


def post(client, body, key="cle-test-0001", pin=PIN):
    headers = {"Idempotency-Key": key} if key else {}
    if pin:
        headers["X-Cockpit-Pin"] = pin
    return client.post("/api/detective/sortie/decisions", json=body, headers=headers)


@pytest.fixture
def human(app):
    app.state.cockpit_pin = PIN


# ------------------------------------------------------------- analysis


def test_double_scan_is_detected_and_corrected_with_the_checklist_function():
    a = analyse_sortie(SortieIn(**DOUBLE_SCAN), EQUIPMENT)
    assert [(x.rule_id, x.type, x.scans) for x in a.anomalies] == [
        ("DD-SOR-01", "doublon", [1, 2]),
        ("DD-SOR-01", "doublon", [6, 7]),
    ]
    assert a.anomalies[0].message == "« Radio satellite » scanné 2 fois (scans 1, 2)."
    assert a.anomalies[0].fix == "Garder le scan 1, retirer le scan 2."
    # Numbers are those of checklist.check_sortie, before and after the correction.
    assert a.initial.total_weight_kg == 13.1
    assert [b.id for b in a.initial.low_battery] == ["frontale", "frontale"]
    assert a.corrected.total_weight_kg == 12.0
    assert [b.id for b in a.corrected.low_battery] == ["frontale"]
    assert a.corrected_input.packed == PACK
    assert a.effect.weight_delta_kg == -1.1
    assert a.effect.warnings_removed == ["Lampe frontale chargé à 35 % (besoin 68 %)"]
    assert [s.position for s in a.scans if s.excluded] == [2, 7]
    assert [s.position for s in a.scans if s.flagged] == [1, 2, 6, 7]
    assert [r.id for r in a.rules] == ["DD-SOR-01"]


def test_unknown_tag_is_excluded_with_a_probable_certainty():
    a = analyse_sortie(
        SortieIn(duration_h=3, packed=["radio", "gps", "balise", "trousse", "xx-42"], water_l=3), EQUIPMENT
    )
    assert [(x.rule_id, x.certainty, x.scans) for x in a.anomalies] == [("DD-SOR-02", "probable", [5])]
    assert a.scans[4].name is None and a.scans[4].weight_kg is None
    assert not a.initial.ready and "Équipement inconnu : xx-42" in a.initial.warnings
    assert a.corrected.ready
    assert a.effect.ready_changed


def test_clean_pack_has_no_anomaly_and_no_change():
    a = analyse_sortie(SortieIn(duration_h=12, packed=PACK, water_l=9), EQUIPMENT)
    assert a.anomalies == [] and a.rules == []
    assert a.initial == a.corrected
    assert a.effect.weight_delta_kg == 0 and not a.effect.ready_changed


def test_analyse_route_reads_the_live_equipment(client):
    client.patch("/api/equipment/frontale", json={"battery_pct": 90})
    body = client.post("/api/detective/sortie/analyse", json=DOUBLE_SCAN).json()
    assert body["initial"]["total_weight_kg"] == 13.1
    assert body["initial"]["low_battery"] == []  # recharged headlamp: uses the store, not the defaults
    assert body["corrected"]["total_weight_kg"] == 12.0


# ------------------------------------------------------------- decisions


def test_decision_needs_the_cockpit_pin(client, app):
    assert post(client, decision(), pin=None).status_code == 503  # no PIN configured on the server
    app.state.cockpit_pin = PIN
    assert post(client, decision(), pin="wrong-pin").status_code == 403
    assert client.get("/api/detective/decisions").json() == []


def test_accepted_correction_is_recomputed_sealed_and_listed(client, human, clock, logger):
    r = post(client, decision())
    assert r.status_code == 201
    d = r.json()["decision"]
    assert d["retained"] == {"total_weight_kg": 12.0, "ready": False}
    assert d["initial"] == {"total_weight_kg": 13.1, "ready": False}
    assert d["rules"] == [{"id": "DD-SOR-01", "version": "v1"}]
    assert d["request"]["reason"] == "Une seule radio dans le sac"
    assert d["created_at"] == clock.now.isoformat()
    assert d["previous"] is None and len(d["hash"]) == 64
    assert client.get("/api/detective/decisions").json() == [d]
    assert logger.store.search(component="detective")[0].attrs["choice"] == "accept"


def test_deferred_decision_keeps_the_displayed_value(client, human):
    d = post(client, decision("defer")).json()["decision"]
    assert d["retained"]["total_weight_kg"] == 13.1


def test_same_request_replayed_is_not_recorded_twice(client, human):
    first = post(client, decision()).json()["decision"]
    again = post(client, decision())
    assert again.status_code == 200 and again.json() == {"decision": first, "replayed": True}
    assert len(client.get("/api/detective/decisions").json()) == 1
    reused = post(client, decision("defer"))
    assert reused.status_code == 422 and "idempotency" in reused.json()["detail"]


def test_decisions_are_chained_and_verified(client, human):
    a = post(client, decision(), key="cle-chaine-01").json()["decision"]
    b = post(client, decision("defer"), key="cle-chaine-02").json()["decision"]
    assert b["previous"] == a["hash"]
    assert client.get("/api/detective/decisions/verify").json() == {
        "valid": True,
        "count": 2,
        "broken_at": None,
        "reason": None,
    }


@pytest.mark.parametrize(
    ("body", "key", "status", "detail"),
    [
        (decision(), None, 400, "Idempotency-Key"),
        (decision(), "short", 400, "Idempotency-Key"),
        (decision(reason="  ok  "), "cle-test-0001", 422, "at least 5"),
        (decision(author="   "), "cle-test-0001", 422, "author"),
        (decision(displayed_weight_kg=12.0), "cle-test-0001", 409, "reload"),
        (decision(input={**DOUBLE_SCAN, "packed": PACK}, displayed_weight_kg=12.0), "cle-test-0001", 422, "nothing"),
    ],
)
def test_refused_decisions_record_nothing(client, human, body, key, status, detail):
    r = post(client, body, key=key)
    assert r.status_code == status
    assert detail in r.json()["detail"]
    assert client.get("/api/detective/decisions").json() == []


def test_invalid_choice_is_rejected_by_the_schema(client, human):
    assert post(client, decision("maybe")).status_code == 422


# ------------------------------------------------------------- journal


def test_journal_is_append_only():
    j = DecisionJournal()
    j.append("cle-append-01", {"id": "d1", "request": {"x": 1}})
    db = j._conn()
    with pytest.raises(sqlite3.IntegrityError, match="append-only"):
        db.execute("UPDATE detective_decisions SET content = '{}'")
    with pytest.raises(sqlite3.IntegrityError, match="append-only"):
        db.execute("DELETE FROM detective_decisions")


def test_tampering_by_an_admin_who_drops_the_triggers_is_detected():
    j = DecisionJournal()
    j.append("cle-falsif-01", {"id": "d1", "request": {"reason": "vrai"}})
    j.append("cle-falsif-02", {"id": "d2", "request": {"reason": "vrai"}})
    db = j._conn()
    db.execute("DROP TRIGGER detective_decisions_no_update")
    db.execute("UPDATE detective_decisions SET content = replace(content, '\"vrai\"', '\"faux\"') WHERE id = 'd1'")
    assert j.verify() == {"valid": False, "count": 2, "broken_at": "d1", "reason": "content"}
    db.execute("UPDATE detective_decisions SET content = replace(content, '\"faux\"', '\"vrai\"') WHERE id = 'd1'")
    db.execute("UPDATE detective_decisions SET content = replace(content, previous, 'x') WHERE id = 'd2'")
    assert j.verify()["reason"] == "chain"


def test_decisions_survive_a_restart(tmp_path):
    path = str(tmp_path / "detective.sqlite3")
    first = DecisionJournal(path)
    d, _ = first.append("cle-restart-01", {"id": "d1", "request": {"reason": "persisté"}})
    first.close()
    second = DecisionJournal(path)
    assert second.list() == [d]
    assert second.verify()["valid"]
    second.close()
    second.close()  # closing twice is harmless


def test_concurrent_journal_connections_share_one_chain(tmp_path):
    path = str(tmp_path / "detective.sqlite3")

    def append(index):
        journal = DecisionJournal(path)
        try:
            return journal.append(f"cle-concurrent-{index % 8}", {"id": str(index), "request": {"slot": index % 8}})
        finally:
            journal.close()

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(append, range(16)))
    assert sum(replayed for _, replayed in results) == 8
    journal = DecisionJournal(path)
    assert journal.verify() == {"valid": True, "count": 8, "broken_at": None, "reason": None}
    journal.close()


def test_entrypoint_uses_detective_db(monkeypatch, tmp_path):
    from app import __main__ as entry

    seen = {}
    monkeypatch.setenv("DETECTIVE_DB", str(tmp_path / "x.sqlite3"))
    monkeypatch.setattr("sys.argv", ["app"])
    monkeypatch.setattr("uvicorn.run", lambda app, **kw: seen.update(path=app.state.detective.path))
    entry.main()
    assert seen["path"] == str(tmp_path / "x.sqlite3")


def test_entrypoint_keeps_decisions_in_memory_without_detective_db(monkeypatch):
    from app import __main__ as entry

    seen = {}
    monkeypatch.delenv("DETECTIVE_DB", raising=False)
    monkeypatch.setattr("sys.argv", ["app"])
    monkeypatch.setattr("uvicorn.run", lambda app, **kw: seen.update(path=app.state.detective.path))
    entry.main()
    assert seen["path"] == ":memory:"


# ------------------------------------------------------------- live audit


def test_live_audit_of_the_simulator_is_clean_and_shows_its_evidence(client, clock):
    body = client.get("/api/detective/audit").json()
    assert body["read_at"] == clock.now.isoformat()
    assert body["anomalies"] == 0
    assert len(body["results"]) == 12
    assert all(r["observed"] for r in body["results"])  # "ok" always shows what was checked


def test_live_audit_reads_the_same_sesriem_run_as_the_map(client, app, clock):
    run = client.post("/api/mission/start").json()

    def audit_entry():
        audit = client.get("/api/detective/audit").json()
        return next(result for result in audit["results"] if result["rule_id"] == "DD-MSN-01")

    fresh = audit_entry()
    assert run["run_id"] in fresh["field"]
    assert fresh["status"] == "ok"
    clock.now += timedelta(seconds=21)
    app.state.mission.advance(clock())
    current = client.get("/api/mission").json()["devices"]["QrX16"]
    stale = audit_entry()
    assert stale["status"] == "anomalie"
    assert stale["targets"] == ["QrX16"]
    assert f"QrX16 : {current['age_seconds']} s · liaison perdue" in stale["observed"]


def snap(clock):
    return Simulator().snapshot(clock.now)


def statuses(results):
    return {r.rule_id: r.status for r in results if r.status == "anomalie"}


def test_snapshot_rules_catch_inconsistent_values(clock):
    s = snap(clock)
    wrong = replace(
        s,
        position=replace(s.position, distance_to_camp_km=s.position.distance_to_camp_km + 3),
        environment=replace(s.environment, ground_temp_c=s.environment.air_temp_c - 5, humidity_pct=140),
        vitals=replace(s.vitals, spo2_pct=104),
        robots=(replace(s.robots[0], battery_pct=12, status="ok"),),
    )
    assert statuses(audit_snapshot(wrong)) == {
        "DD-POS-01": "anomalie",
        "DD-ENV-01": "anomalie",
        "DD-ENV-03": "anomalie",
        "DD-VIT-01": "anomalie",
        "DD-ROB-01": "anomalie",
    }


@pytest.mark.parametrize(("storm", "wind", "bad"), [(True, 20, True), (False, 75, True), (True, 75, False)])
def test_storm_and_wind_must_agree(clock, storm, wind, bad):
    s = snap(clock)
    s = replace(s, environment=replace(s.environment, sandstorm=storm, wind_kmh=wind))
    assert ("DD-ENV-02" in statuses(audit_snapshot(s))) is bad


def test_low_battery_status_needs_a_low_battery(clock):
    s = snap(clock)
    s = replace(s, robots=(replace(s.robots[0], battery_pct=80, status="batterie faible"),))
    assert [r.targets for r in audit_snapshot(s) if r.rule_id == "DD-ROB-01"] == [[s.robots[0].id]]


def test_forecast_rules(clock):
    hours = Simulator().forecast(clock.now, 24)
    assert statuses(audit_forecast(hours)) == {}
    assert statuses(audit_forecast(hours[:23])) == {"DD-PRV-01": "anomalie"}
    repeated = [*hours[:5], hours[4], *hours[5:23]]
    assert statuses(audit_forecast(repeated)) == {"DD-PRV-02": "anomalie"}
    at = clock.now + timedelta(hours=1)
    off = [ForecastHour(time=at, air_temp_c=30, wind_kmh=20, storm_risk_pct=55)]
    assert expected_storm_risk(20) == 12
    result = audit_forecast(off)
    assert result[2].status == "anomalie" and result[2].expected == "12 %"
    storm = [ForecastHour(time=at, air_temp_c=30, wind_kmh=75, storm_risk_pct=90)]
    assert audit_forecast(storm)[2].status == "ok"
    assert audit_forecast([])[1].observed == "0 h"


def test_equipment_rules():
    items = list(DEFAULT_EQUIPMENT)
    assert statuses(audit_equipment(items)) == {}
    bad = [*items, items[1], Equipment(id="x", name="x", category="technique", weight_kg=1, battery_pct=120)]
    results = audit_equipment(bad)
    assert results[0].targets == ["gps"]
    assert results[1].targets == ["x"]
