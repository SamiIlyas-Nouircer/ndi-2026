"""Human controls of the assistant link: cut switch, jury keys, sealed log, vigilance tool."""

from __future__ import annotations

import secrets
import time
from datetime import timedelta

import pytest

from app import mcp_demo
from app.mcp_activity import GENESIS, ActivityLog
from app.mcp_schema import validate
from app.mcp_security import MAX_JURY_KEYS, McpSecurity
from tests.mcp_helpers import call, payload, rpc

PIN = "dunes-and-cactus-cockpit-pin"
OPERATOR_KEY = secrets.token_hex(16)
HUMAN = {"X-Cockpit-Pin": PIN}


@pytest.fixture
def secured(app):
    app.state.mcp_security = McpSecurity(operator_token=OPERATOR_KEY)
    app.state.cockpit_pin = PIN
    return app


def feed(client):
    return client.get("/api/mcp/activity").json()


def new_jury_key(client):
    res = client.post("/api/mcp/control/jury-keys", headers=HUMAN)
    assert res.status_code == 201
    return res.json()


# ---------- jury keys ----------


def test_jury_key_reads_but_cannot_propose(secured, client):
    created = new_jury_key(client)
    assert created["key"].startswith("jury_")
    key = created["key"]
    names = {t["name"] for t in rpc(client, "tools/list", key=key)["result"]["tools"]}
    assert "get_cockpit" in names
    assert "raise_alert" not in names
    assert call(client, "get_cockpit", key=key)["structuredContent"]["robots"]
    assert rpc(client, "tools/call", {"name": "raise_alert", "arguments": {"message": "x"}}, key=key)["error"]
    assert feed(client)["events"][0]["caller"] == "jury"
    assert client.get("/api/mcp/info").json()["jury_keys_active"] == 1


def test_jury_key_expires_after_30_minutes(secured, client, clock):
    key = new_jury_key(client)["key"]
    clock.now += timedelta(minutes=31)
    res = client.post(
        "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers={"Authorization": f"Bearer {key}"}
    )
    assert res.status_code == 401
    assert client.get("/api/mcp/info").json()["jury_keys_active"] == 0


def test_jury_keys_can_be_revoked(secured, client):
    key = new_jury_key(client)["key"]
    revoked = client.request("DELETE", "/api/mcp/control/jury-keys", headers=HUMAN)
    assert revoked.json() == {"revoked": 1}
    res = client.post(
        "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers={"Authorization": f"Bearer {key}"}
    )
    assert res.status_code == 401
    assert feed(client)["events"][1]["detail"] == "1 clé(s) jury révoquée(s)"


def test_jury_keys_are_limited(secured, client):
    for _ in range(MAX_JURY_KEYS):
        new_jury_key(client)
    assert client.post("/api/mcp/control/jury-keys", headers=HUMAN).status_code == 409


def test_jury_key_works_in_demo_mode_and_shows_in_the_feed(app, client):
    app.state.cockpit_pin = PIN
    key = new_jury_key(client)["key"]
    rpc(client, "ping", key=key)
    call(client, "get_cockpit", key=key)
    assert feed(client)["events"][0]["caller"] == "jury"


def test_only_the_stored_digest_is_kept(clock):
    security = McpSecurity(operator_token=OPERATOR_KEY)
    key, _ = security.issue_jury_key(clock())
    assert key not in repr(vars(security))
    assert security.authenticate(f"Bearer {key}", clock()).scope == "jury"
    assert security.authenticate(f"Bearer {key}") is None  # no clock, no jury check


@pytest.mark.parametrize(
    ("method", "path"),
    [("POST", "/api/mcp/control/jury-keys"), ("DELETE", "/api/mcp/control/jury-keys")],
)
def test_human_controls_need_the_pin(secured, client, method, path):
    assert client.request(method, path).status_code == 403
    assert client.request(method, path, headers={"X-Cockpit-Pin": OPERATOR_KEY}).status_code == 403
    assert client.request(method, path, headers={**HUMAN, "Origin": "https://evil.example"}).status_code == 403


def test_human_controls_need_a_configured_pin(client):
    assert client.post("/api/mcp/control/link", json={"active": False}, headers=HUMAN).status_code == 503


# ---------- cut switch ----------


def test_cutting_the_link_refuses_every_assistant(secured, client):
    cut = client.post("/api/mcp/control/link", json={"active": False}, headers=HUMAN)
    assert cut.json() == {"link_active": False}
    res = client.post(
        "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers={"Authorization": f"Bearer {OPERATOR_KEY}"}
    )
    assert res.status_code == 503
    assert res.json()["error"]["code"] == -32002
    assert client.get("/api/mcp/info").json()["link_active"] is False
    events = feed(client)["events"]
    assert (events[0]["outcome"], events[0]["caller"]) == ("liaison_coupee", "operateur")
    assert events[1]["detail"] == "liaison IA coupée par l'humain"
    client.post("/api/mcp/control/link", json={"active": True}, headers=HUMAN)
    assert rpc(client, "ping", key=OPERATOR_KEY)["result"] == {}
    assert feed(client)["events"][0]["detail"] == "liaison IA rétablie par l'humain"


def test_cut_link_needs_the_pin(secured, client):
    assert client.post("/api/mcp/control/link", json={"active": False}).status_code == 403
    assert client.get("/api/mcp/info").json()["link_active"] is True


# ---------- sealed log ----------


def test_log_is_sealed_and_intact(client):
    for _ in range(3):
        call(client, "get_cockpit")
    check = client.get("/api/mcp/activity/seal").json()
    assert check == {"intact": True, "checked": 3, "head": feed(client)["seal_head"], "broken_at": None}
    assert "Sceau du journal" in client.get("/api/mcp/activity?format=text").text


def test_a_changed_event_breaks_the_chain(app, client):
    for _ in range(3):
        call(client, "get_cockpit")
    app.state.mcp_activity._events[1].detail = "rien à voir ici"
    check = client.get("/api/mcp/activity/seal").json()
    assert check["intact"] is False
    assert check["broken_at"] == 2


def test_a_removed_event_breaks_the_chain(clock):
    log = ActivityLog()
    for name in ("a", "b", "c"):
        log.add(clock(), name, "lecteur", "ok")
    del log._events[1]
    assert log.verify().broken_at == 3
    tail = ActivityLog()
    tail.add(clock(), "a", "lecteur", "ok")
    tail.add(clock(), "b", "lecteur", "ok")
    tail._events.pop()
    assert tail.verify().broken_at == -1
    assert ActivityLog().verify().intact is True
    assert ActivityLog().snapshot().seal_head == GENESIS[:12]


def test_old_events_dropped_from_memory_keep_the_chain_checkable(clock):
    log = ActivityLog(max_events=2)
    for name in ("a", "b", "c", "d"):
        log.add(clock(), name, "lecteur", "ok")
    assert log.verify().intact is True


# ---------- vigilance tool ----------


def test_vigilance_tool(client):
    empty = payload(call(client, "get_vigilance"))
    assert empty["status"] == "unknown"
    assert empty["test_overdue"] is True
    assert "reaction test" in empty["advice"]
    client.post("/api/vigilance/tests", json={"reaction_ms": [320, 340, 330]})
    done = payload(call(client, "get_vigilance"))
    assert done["status"] in {"ok", "degraded", "critical"}
    assert done["test_overdue"] is False
    assert done["recent_scores"] == [done["score"]]


# ---------- replay of the jury demo ----------


def test_replay_runs_the_whole_story_through_the_real_code(app, client):
    assert mcp_demo.run(app, lambda: None) == 7
    events = feed(client)["events"]
    outcomes = [(e["name"], e["outcome"], e["caller"]) for e in reversed(events)]
    assert outcomes[0] == ("initialize", "connexion", "rediffusion")
    assert ("raise_alert", "refuse", "lecteur (rediffusion)") in outcomes
    assert ("list_alerts", "injection_neutralisee", "rediffusion") in outcomes
    assert outcomes[-1] == ("raise_alert", "confirmation_requise", "rediffusion")
    [waiting] = [a for a in client.get("/api/mcp/actions").json()["actions"] if a["status"] == "en_attente"]
    assert waiting["summary"].startswith("Lever une alerte attention")
    assert [a.source for a in app.state.alerts.list()] == ["CH2019 (rediffusion)"]


def test_replay_starts_from_the_cockpit_once_at_a_time(secured, client, monkeypatch):
    monkeypatch.setattr(mcp_demo, "STEP_SECONDS", 0)
    assert client.post("/api/mcp/control/demo").status_code == 403
    replay = mcp_demo.get_replay(secured)
    replay.running = True
    assert client.post("/api/mcp/control/demo", headers=HUMAN).status_code == 409
    replay.running = False
    assert client.post("/api/mcp/control/demo", headers=HUMAN).json() == {"started": True}
    for _ in range(200):
        if not replay.running:
            break
        time.sleep(0.01)
    assert replay.running is False
    assert any(e["caller"] == "rediffusion" for e in feed(client)["events"])


# ---------- sealed log export ----------


def test_sealed_log_can_be_downloaded_and_checked_offline(client):
    call(client, "get_cockpit")
    call(client, "hq_summary")
    res = client.get("/api/mcp/activity/export")
    assert "journal-ia-scelle.json" in res.headers["content-disposition"]
    body = res.json()
    assert body["check"]["intact"] is True
    first, second = body["events"]
    assert second["prev"] == first["seal"]
    fields = [second["prev"], second["id"], second["at"], second["name"], second["caller"], second["outcome"]]
    fields += [second["duration_ms"], second["detail"] or "", second["incident_id"] or ""]
    import hashlib

    recomputed = hashlib.sha256("|".join(map(str, fields)).encode()).hexdigest()
    assert recomputed == second["seal"]


# ---------- output schemas ----------


def test_tools_declare_and_honour_their_output_schema(secured, client):
    tools = {t["name"]: t for t in rpc(client, "tools/list", key=OPERATOR_KEY)["result"]["tools"]}
    declared = {name for name, t in tools.items() if "outputSchema" in t}
    assert declared == {
        "find_safe_window",
        "get_vigilance",
        "raise_alert",
        "propose_duplicate_correction",
        "action_status",
        "cancel_action",
        "create_review_draft",
    }
    window = call(client, "find_safe_window", {"duration_h": 2}, key=OPERATOR_KEY)["structuredContent"]
    validate(tools["find_safe_window"]["outputSchema"], window)
    validate(
        tools["get_vigilance"]["outputSchema"], call(client, "get_vigilance", key=OPERATOR_KEY)["structuredContent"]
    )
    proposal = call(client, "raise_alert", {"message": "Vent fort"}, key=OPERATOR_KEY)["structuredContent"]
    validate(tools["raise_alert"]["outputSchema"], proposal)
    status = call(client, "action_status", {"action_id": proposal["id"]}, key=OPERATOR_KEY)["structuredContent"]
    validate(tools["action_status"]["outputSchema"], status)
    withdrawn = call(client, "cancel_action", {"action_id": proposal["id"]}, key=OPERATOR_KEY)["structuredContent"]
    validate(tools["cancel_action"]["outputSchema"], withdrawn)
    draft = call(
        client,
        "create_review_draft",
        {"incident_id": "inc-001", "evidence_revision": 1, "reason_code": "duplicate_observation"},
        key=OPERATOR_KEY,
    )["structuredContent"]
    validate(tools["create_review_draft"]["outputSchema"], draft)


# ---------- brute force ----------


def test_wrong_keys_lock_the_address_out(secured, client):
    ping = {"jsonrpc": "2.0", "id": 1, "method": "ping"}
    for _ in range(10):
        assert client.post("/mcp", json=ping, headers={"Authorization": "Bearer nope"}).status_code == 401
    locked = client.post("/mcp", json=ping, headers={"Authorization": f"Bearer {OPERATOR_KEY}"})
    assert locked.status_code == 429
    assert locked.headers["retry-after"] == "300"
    assert "clés fausses" in feed(client)["events"][0]["detail"]


def test_a_missing_key_is_not_counted_as_an_attack(secured, client):
    ping = {"jsonrpc": "2.0", "id": 1, "method": "ping"}
    for _ in range(12):
        assert client.post("/mcp", json=ping).status_code == 401
    assert rpc(client, "ping", key=OPERATOR_KEY)["result"] == {}


def test_wrong_pins_lock_the_cockpit_controls(secured, client):
    for _ in range(5):
        assert client.post("/api/mcp/control/jury-keys", headers={"X-Cockpit-Pin": "0000"}).status_code == 403
    assert client.post("/api/mcp/control/jury-keys", headers=HUMAN).status_code == 429
    assert feed(client)["events"][0]["detail"] == "5 codes PIN faux : blocage 5 min"


# ---------- self-test of the defences ----------


def test_selftest_runs_real_attacks_and_everything_holds(secured, client, app):
    assert client.post("/api/mcp/control/selftest").status_code == 403
    result = client.post("/api/mcp/control/selftest", headers=HUMAN).json()
    assert result["total"] == 13
    assert result["held"] == 13, [c for c in result["checks"] if not c["held"]]
    assert app.state.alerts.list() == []
    events = feed(client)["events"]
    assert events[0]["detail"] == "13/13 attaques repoussées"
    assert (events[1]["name"], events[1]["outcome"], events[1]["caller"]) == ("raise_alert", "refuse", "autotest")
    assert client.get("/api/mcp/activity/seal").json()["intact"] is True


def test_selftest_reports_a_real_weakness(secured, client, app):
    call(client, "get_cockpit", key=OPERATOR_KEY)
    app.state.mcp_activity._events[0].detail = "réécrit"
    result = client.post("/api/mcp/control/selftest", headers=HUMAN).json()
    failed = [c["attack"] for c in result["checks"] if not c["held"]]
    assert failed == ["Modifier le vrai journal"]
    assert feed(client)["events"][0]["outcome"] == "erreur"


def test_selftest_in_demo_mode(app, client):
    app.state.cockpit_pin = PIN
    assert client.post("/api/mcp/control/selftest", headers=HUMAN).json()["held"] == 13


# ---------- duplicate correction ----------


def test_both_duplicate_tools_share_the_cockpit_draft(secured, client):
    args = {"incident_id": "inc-001"}
    before = payload(call(client, "get_incident_evidence", args, key=OPERATOR_KEY))
    assert (before["received_count"], before["distinct_count"], before["displayed_count"]) == (2, 1, 2)
    draft = payload(call(client, "propose_duplicate_correction", args, key=OPERATOR_KEY))
    assert draft["status"] == "pending_review"
    primary = payload(
        call(
            client,
            "create_review_draft",
            {**args, "evidence_revision": before["evidence_revision"], "reason_code": "duplicate_observation"},
            key=OPERATOR_KEY,
        )
    )
    assert primary == {**draft, "already_existed": True}
    assert client.get("/api/incidents/inc-001").json()["draft"]["draft_id"] == draft["draft_id"]
    still = payload(call(client, "get_incident_evidence", args, key=OPERATOR_KEY))
    assert still["displayed_count"] == 2
    done = client.post(
        "/api/incidents/inc-001/review-decision",
        json={
            "draft_id": draft["draft_id"],
            "evidence_revision": draft["evidence_revision"],
            "decision": "accept",
            "reason": "Duplicate receipt",
        },
        headers=HUMAN,
    )
    assert done.status_code == 200
    after = payload(call(client, "get_incident_evidence", args, key=OPERATOR_KEY))
    assert (after["displayed_count"], after["received_count"], after["uncertainty"]) == (1, 2, "unconfirmed")
    final = payload(call(client, "propose_duplicate_correction", args, key=OPERATOR_KEY))
    assert final["status"] == "accepted"
    assert "decision_reason" not in final


def test_duplicate_correction_needs_the_operator_key_and_a_known_incident(secured, client):
    key = new_jury_key(client)["key"]
    refused = rpc(
        client, "tools/call", {"name": "propose_duplicate_correction", "arguments": {"incident_id": "inc-001"}}, key=key
    )
    assert refused["error"]["code"] == -32003
    unknown = call(client, "propose_duplicate_correction", {"incident_id": "inc-404"}, key=OPERATOR_KEY)
    assert unknown["isError"] is True
