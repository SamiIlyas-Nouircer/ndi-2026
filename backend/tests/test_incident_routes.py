from __future__ import annotations

from app.mcp_security import McpSecurity

PIN = "desert-operator-pin-1234"


def create_draft(client):
    return client.app.state.incidents.create_review_draft("inc-001", 1, "duplicate_observation")


def test_public_incident_view_shares_evidence_and_draft(client):
    before = client.get("/api/incidents/inc-001").json()
    assert before["evidence"]["received_count"] == 2
    assert before["evidence"]["distinct_count"] == 1
    assert before["draft"] is None

    draft = create_draft(client)
    after = client.get("/api/incidents/inc-001").json()
    assert after["draft"]["draft_id"] == draft["draft_id"]
    assert after["draft"]["created_via"] == "mcp"
    assert after["decision_status"] == "pending_review"


def test_operator_accept_and_defer_decisions_are_separate_and_final(client, app, clock):
    app.state.cockpit_pin = PIN
    draft = create_draft(client)
    accepted = client.post(
        "/api/incidents/inc-001/review-decision",
        json={"draft_id": draft["draft_id"], "evidence_revision": 1, "decision": "accept", "reason": "Duplicate relay"},
        headers={"X-Cockpit-Pin": PIN},
    )
    assert accepted.status_code == 200
    assert accepted.json()["displayed_count"] == 1
    assert accepted.json()["uncertainty"] == "unconfirmed"
    assert accepted.json()["retained_receipt_ids"] == ["rx-001", "rx-002"]
    assert accepted.json()["draft"]["decision_reason"] == "Duplicate relay"
    assert app.state.incidents.mission_status(clock())["active_incident_count"] == 1
    public_draft = client.get("/api/incidents/inc-001").json()["draft"]
    assert "decision_reason" not in public_draft

    repeat = client.post(
        "/api/incidents/inc-001/review-decision",
        json={"draft_id": draft["draft_id"], "evidence_revision": 1, "decision": "defer", "reason": "Too late"},
        headers={"X-Cockpit-Pin": PIN},
    )
    assert repeat.status_code == 409

    app.state.incidents = type(app.state.incidents)()
    deferred_draft = create_draft(client)
    deferred = client.post(
        "/api/incidents/inc-001/review-decision",
        json={
            "draft_id": deferred_draft["draft_id"],
            "evidence_revision": 1,
            "decision": "defer",
            "reason": "Need ranger confirmation",
        },
        headers={"X-Cockpit-Pin": PIN},
    )
    assert deferred.status_code == 200
    assert deferred.json()["displayed_count"] == 2
    assert deferred.json()["draft"]["status"] == "deferred"
    assert app.state.incidents.mission_status(clock())["active_incident_count"] == 1
    assert clock() is not None


def test_review_decision_requires_separate_pin_and_same_origin(client, app):
    app.state.cockpit_pin = PIN
    draft = create_draft(client)
    payload = {"draft_id": draft["draft_id"], "evidence_revision": 1, "decision": "accept", "reason": "ok"}
    assert client.post("/api/incidents/inc-001/review-decision", json=payload).status_code == 403

    app.state.mcp_security = McpSecurity(operator_token=PIN)
    assert (
        client.post("/api/incidents/inc-001/review-decision", json=payload, headers={"X-Cockpit-Pin": PIN}).status_code
        == 503
    )

    app.state.mcp_security = McpSecurity()
    assert (
        client.post(
            "/api/incidents/inc-001/review-decision",
            json=payload,
            headers={"X-Cockpit-Pin": PIN, "Origin": "https://evil.example"},
        ).status_code
        == 403
    )
    assert client.get("/api/incidents/inc-001").json()["draft"]["status"] == "pending_review"


def test_stale_revision_conflicts_without_mutating_the_draft(client, app):
    app.state.cockpit_pin = PIN
    draft = create_draft(client)
    response = client.post(
        "/api/incidents/inc-001/review-decision",
        json={"draft_id": draft["draft_id"], "evidence_revision": 2, "decision": "accept", "reason": "ok"},
        headers={"X-Cockpit-Pin": PIN},
    )
    assert response.status_code == 409
    assert client.get("/api/incidents/inc-001").json()["draft"]["status"] == "pending_review"


def test_unknown_incident_returns_404(client):
    assert client.get("/api/incidents/inc-999").status_code == 404


def test_review_decision_respects_cockpit_pin_lockout(client, app):
    app.state.cockpit_pin = PIN
    draft = create_draft(client)
    path = "/api/incidents/inc-001/review-decision"
    body = {"draft_id": draft["draft_id"], "evidence_revision": 1, "decision": "accept", "reason": "Duplicate receipt"}
    for _ in range(5):
        assert client.post("/api/mcp/control/jury-keys", headers={"X-Cockpit-Pin": "wrong"}).status_code == 403

    assert client.post(path, json=body, headers={"X-Cockpit-Pin": PIN}).status_code == 429
    assert client.get("/api/incidents/inc-001").json()["decision_status"] == "pending_review"
