"""Write tools only propose: nothing happens until a person clicks « Valider » on the cockpit."""

from __future__ import annotations

import secrets
from datetime import timedelta

import pytest

from app.mcp_actions import MAX_HISTORY, MAX_PENDING, ActionConflict, ActionDesk, ActionError
from app.mcp_security import McpSecurity
from tests.mcp_helpers import call, payload, rpc

OPERATOR_KEY = secrets.token_hex(16)
COCKPIT_PIN = "independent-test-cockpit-pin"
STORM = {"message": "Tempête de sable dans 2 h", "severity": "critical", "kind": "sandstorm"}


@pytest.fixture
def operator(app):
    app.state.mcp_security = McpSecurity(operator_token=OPERATOR_KEY)
    app.state.cockpit_pin = COCKPIT_PIN
    return OPERATOR_KEY


def propose(client, key, args=STORM):
    return payload(call(client, "raise_alert", args, key=key))


def decide(client, action_id, decision="valider", headers=None):
    decision_headers = {"X-Cockpit-Pin": COCKPIT_PIN} if headers is None else headers
    return client.post(f"/api/mcp/actions/{action_id}/decision", json={"decision": decision}, headers=decision_headers)


def test_raise_alert_only_files_a_proposal(client, app, operator):
    proposal = propose(client, operator)
    assert proposal["status"] == "en_attente"
    assert proposal["id"].startswith("A-")
    assert "alert (critical, sandstorm)" in proposal["summary"]
    assert "cannot approve it yourself" in proposal["next_step"]
    assert app.state.alerts.list() == []
    listed = client.get("/api/mcp/actions").json()
    assert listed["pin_required"] is True
    assert [a["id"] for a in listed["actions"]] == [proposal["id"]]
    assert client.get("/api/mcp/activity").json()["events"][0]["outcome"] == "confirmation_requise"


def test_the_assistant_has_no_tool_to_validate(client, operator):
    names = {t["name"] for t in rpc(client, "tools/list", key=OPERATOR_KEY)["result"]["tools"]}
    assert {"raise_alert", "action_status", "cancel_action"} <= names
    assert not {n for n in names if "confirm" in n or "valid" in n or "approve" in n}


def test_human_validation_raises_the_alert_once(client, app, operator, logger):
    action_id = propose(client, operator)["id"]
    done = decide(client, action_id.lower())
    assert done.status_code == 200
    [alert] = app.state.alerts.list()
    assert done.json()["status"] == "validee"
    assert done.json()["result_ref"] == f"#{alert.id}"
    assert alert.source == "assistant IA"
    event = client.get("/api/mcp/activity").json()["events"][0]
    assert (event["caller"], event["outcome"]) == ("humain", "confirme")
    assert decide(client, action_id).status_code == 409
    assert len(app.state.alerts.list()) == 1
    status = payload(call(client, "action_status", {"action_id": action_id}, key=operator))
    assert status["status"] == "validee"
    assert logger.store.search(component="mcp")[0].attrs["tool"] == "action_status"


def test_human_refusal(client, app, operator):
    action_id = propose(client, operator)["id"]
    refused = decide(client, action_id, "refuser")
    assert refused.json()["status"] == "refusee"
    assert app.state.alerts.list() == []
    assert client.get("/api/mcp/activity").json()["events"][0]["outcome"] == "annule"


def test_assistant_can_withdraw_but_not_twice(client, app, operator):
    action_id = propose(client, operator)["id"]
    withdrawn = payload(call(client, "cancel_action", {"action_id": action_id}, key=operator))
    assert withdrawn["status"] == "retiree"
    again = call(client, "cancel_action", {"action_id": action_id}, key=operator)
    assert again["isError"] is True
    assert decide(client, action_id).status_code == 409
    assert app.state.alerts.list() == []


def test_unknown_action(client, operator):
    assert decide(client, "A-NOPE").status_code == 404
    assert call(client, "action_status", {"action_id": "A-NOPE"}, key=operator)["isError"] is True


def test_proposals_expire(client, app, clock, operator):
    action_id = propose(client, operator)["id"]
    clock.now += timedelta(minutes=11)
    assert decide(client, action_id).status_code == 409
    assert client.get("/api/mcp/actions").json()["actions"][0]["status"] == "expiree"
    assert app.state.alerts.list() == []


def test_cockpit_pin(client, app, operator):
    app.state.cockpit_pin = COCKPIT_PIN
    action_id = propose(client, operator)["id"]
    assert client.get("/api/mcp/actions").json()["pin_required"] is True
    assert decide(client, action_id, headers={}).status_code == 403
    assert decide(client, action_id, headers={"X-Cockpit-Pin": OPERATOR_KEY}).status_code == 403
    assert app.state.alerts.list() == []
    assert decide(client, action_id, headers={"X-Cockpit-Pin": COCKPIT_PIN}).status_code == 200


@pytest.mark.parametrize("pin", ["", "4821", OPERATOR_KEY])
def test_approval_fails_closed_without_an_independent_pin(client, app, operator, pin):
    app.state.cockpit_pin = pin
    action_id = propose(client, operator)["id"]
    denied = decide(client, action_id, headers={"X-Cockpit-Pin": OPERATOR_KEY})
    assert denied.status_code == 503
    assert app.state.alerts.list() == []
    assert payload(call(client, "action_status", {"action_id": action_id}, key=operator))["status"] == "en_attente"


def test_cockpit_pin_from_environment(client, app, monkeypatch, operator):
    del app.state.cockpit_pin
    monkeypatch.setenv("NAMIB_COCKPIT_PIN", COCKPIT_PIN)
    action_id = propose(client, operator)["id"]
    assert decide(client, action_id).status_code == 200


def test_decision_from_another_site_is_refused(client, app, operator):
    action_id = propose(client, operator)["id"]
    denied = decide(client, action_id, headers={"Origin": "https://evil.example", "X-Cockpit-Pin": COCKPIT_PIN})
    accepted = decide(client, action_id, headers={"Origin": "http://testserver", "X-Cockpit-Pin": COCKPIT_PIN})
    assert denied.status_code == 403
    assert accepted.status_code == 200


def test_bad_decision_value(client, operator):
    action_id = propose(client, operator)["id"]
    assert decide(client, action_id, "peut-être").status_code == 422


def test_invalid_alert_is_refused_before_any_proposal(client, operator):
    bad = call(client, "raise_alert", {"message": "x", "severity": "apocalypse"}, key=operator)
    assert bad["isError"] is True
    assert call(client, "raise_alert", {"message": "x" * 281}, key=operator)["isError"] is True
    assert client.get("/api/mcp/actions").json()["actions"] == []


def test_desk_limits_waiting_proposals_and_history(clock):
    desk = ActionDesk()
    ids = [desk.propose("raise_alert", "s", lambda: None, clock()).id for _ in range(MAX_PENDING)]
    with pytest.raises(ActionError):
        desk.propose("raise_alert", "s", lambda: None, clock())
    for action_id in ids:
        desk.decide(action_id, False, clock())
    extra = desk.propose("raise_alert", "s", lambda: None, clock())
    desk.decide(extra.id, True, clock())
    desk.propose("raise_alert", "s", lambda: None, clock())
    recent = desk.recent(clock())
    assert recent[0].status == "en_attente"
    assert len(recent) == MAX_HISTORY + 1
    with pytest.raises(ActionConflict):
        desk.withdraw(ids[-1], clock())
