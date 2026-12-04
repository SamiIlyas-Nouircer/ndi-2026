"""MCP server: protocol, tools, schema checks, prompts and resources (dev mode, no key)."""

from __future__ import annotations

import pytest

from tests.mcp_helpers import call, payload, rpc


def test_initialize_negotiates_the_version_and_announces_capabilities(client):
    init = rpc(client, "initialize", {"protocolVersion": "2025-11-25", "clientInfo": {"name": "Inspector"}})["result"]
    assert init["protocolVersion"] == "2025-11-25"
    assert init["serverInfo"]["name"] == "ndi-2026-namib"
    assert set(init["capabilities"]) == {"tools", "prompts", "resources"}
    assert "namib://manuel-assistant" in init["instructions"]
    older = rpc(client, "initialize", {"protocolVersion": "1999-01-01"})["result"]
    assert older["protocolVersion"] == "2025-06-18"


def test_initialize_shows_a_sanitized_client_name_in_the_feed(client):
    rpc(client, "initialize", {"clientInfo": {"name": "Cursor<script>alert(1)</script>"}})
    event = client.get("/api/mcp/activity").json()["events"][0]
    assert event["outcome"] == "connexion"
    assert "<" not in event["detail"]
    assert event["detail"].startswith("Cursorscript")


def test_ping_and_notifications(client):
    assert rpc(client, "ping")["result"] == {}
    res = client.post("/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"})
    assert res.status_code == 202


def test_without_key_only_read_tools_are_listed(client):
    tools = rpc(client, "tools/list")["result"]["tools"]
    names = {t["name"] for t in tools}
    assert {"get_cockpit", "find_safe_window", "check_sortie", "hq_summary"} <= names
    assert {"get_mission_status", "list_incidents", "get_incident_evidence"} <= names
    assert names.isdisjoint({"raise_alert", "confirm_action", "search_logs"})
    for tool in tools:
        assert tool["inputSchema"]["additionalProperties"] is False
        assert tool["annotations"]["readOnlyHint"] is True


def test_read_tools_return_text_and_structured_content(client):
    cockpit = call(client, "get_cockpit")
    assert cockpit["structuredContent"]["robots"][0]["id"] == "QrX16"
    assert payload(cockpit) == cockpit["structuredContent"]
    forecast = call(client, "get_forecast", {"hours": 72})
    assert len(forecast["structuredContent"]["items"]) == 72
    assert len(payload(call(client, "list_tasks"))) == 6
    assert payload(call(client, "hq_summary"))["status"] in {"nominal", "attention", "danger"}


def test_namib_tools_return_mission_incidents_and_evidence(client):
    mission = payload(call(client, "get_mission_status"))
    assert mission["simulation"] is True
    assert mission["mission_id"] == "namib-demo"
    assert "Sesriem" in mission["explorer"]["location"]
    assert mission["last_observation_at"] == "2026-12-03T14:26:14+02:00"
    assert mission["robots"][0] == {"id": "CH2019", "battery_percent": 74}

    incidents = payload(call(client, "list_incidents"))
    assert incidents["simulation"] is True
    assert incidents["incidents"][0]["id"] == "inc-001"
    assert incidents["incidents"][0]["uncertainty"] == "unconfirmed"
    assert incidents["incidents"][0]["review_status"] == "none"

    evidence = payload(call(client, "get_incident_evidence", {"incident_id": "inc-001"}))
    assert evidence["simulation"] is True
    assert evidence["incident_id"] == "inc-001"
    assert evidence["uncertainty"] == "unconfirmed"
    assert evidence["review_status"] == "none"
    assert evidence["received_count"] == 2
    assert evidence["distinct_count"] == 1
    assert [receipt["id"] for receipt in evidence["receipts"]] == ["rx-001", "rx-002"]


def test_find_safe_window_tool(client):
    window = payload(call(client, "find_safe_window", {"duration_h": 2}))
    assert window["found"] is True
    assert window["hottest_c"] <= 38
    assert "heure locale" in window["advice"]
    impossible = payload(call(client, "find_safe_window", {"duration_h": 12, "max_air_temp_c": 25, "within_hours": 6}))
    assert impossible["found"] is False


def test_check_sortie_tool(client):
    result = payload(call(client, "check_sortie", {"duration_h": 2, "packed": ["radio"], "water_l": 2}))
    assert result["ready"] is False
    assert "Balise de détresse" in result["missing"]


@pytest.mark.parametrize(
    ("name", "arguments", "message"),
    [
        ("get_forecast", {"hours": 500}, "between 1 and 72"),
        ("get_forecast", {"hours": "12"}, "must be an integer"),
        ("get_forecast", {"hours": True}, "must be an integer"),
        ("get_cockpit", {"surprise": 1}, "unknown argument 'surprise'"),
        ("get_incident_evidence", {}, "missing required argument 'incident_id'"),
        ("get_incident_evidence", {"incident_id": 42}, "'incident_id' must be a string"),
        ("find_safe_window", {}, "missing required argument 'duration_h'"),
        ("check_sortie", {"duration_h": 2, "mode": "chameau"}, "must be one of pied, robot"),
        ("check_sortie", {"duration_h": 2, "packed": "radio"}, "must be a list"),
        ("check_sortie", {"duration_h": 2, "packed": [1]}, "'packed[0]' must be a string"),
        ("check_sortie", {"duration_h": 2, "packed": ["x"] * 41}, "too many items"),
        ("check_sortie", {"duration_h": 2, "packed": ["   "]}, "must not be blank"),
    ],
)
def test_arguments_are_checked_against_the_schema(client, name, arguments, message):
    result = call(client, name, arguments)
    assert result["isError"] is True
    assert message in result["content"][0]["text"]


def test_arguments_must_be_an_object(client):
    res = rpc(client, "tools/call", {"name": "get_cockpit", "arguments": [1, 2]})["result"]
    assert res["isError"] is True


def test_unknown_incident_returns_a_tool_error(client):
    result = call(client, "get_incident_evidence", {"incident_id": "inc-999"})
    assert result["isError"] is True
    assert "unknown incident_id" in result["content"][0]["text"]


def test_review_draft_is_writer_only_idempotent_and_visible_in_browser(client, app):
    import secrets

    from app.mcp_security import McpSecurity

    reader = secrets.token_hex(16)
    writer = secrets.token_hex(16)
    app.state.mcp_security = McpSecurity(reader_token=reader, operator_token=writer)

    reader_tools = {tool["name"] for tool in rpc(client, "tools/list", key=reader)["result"]["tools"]}
    assert "create_review_draft" not in reader_tools
    denied = rpc(
        client,
        "tools/call",
        {
            "name": "create_review_draft",
            "arguments": {"incident_id": "inc-001", "evidence_revision": 1, "reason_code": "duplicate_observation"},
        },
        key=reader,
    )
    assert denied["error"]["code"] == -32003
    assert client.get("/api/incidents/inc-001").json()["draft"] is None

    writer_tools = {tool["name"] for tool in rpc(client, "tools/list", key=writer)["result"]["tools"]}
    assert "create_review_draft" in writer_tools
    args = {"incident_id": "inc-001", "evidence_revision": 1, "reason_code": "duplicate_observation"}
    first = call(client, "create_review_draft", args, key=writer)["structuredContent"]
    retry = call(client, "create_review_draft", args, key=writer)["structuredContent"]
    assert first["status"] == "pending_review"
    assert first["proposed_count"] == 1
    assert first["current_count"] == 2
    assert first["already_existed"] is False
    assert retry["draft_id"] == first["draft_id"]
    assert retry["already_existed"] is True
    view = client.get("/api/incidents/inc-001").json()
    assert view["draft"]["draft_id"] == first["draft_id"]
    assert view["evidence"]["displayed_count"] == 2
    assert view["evidence"]["uncertainty"] == "unconfirmed"
    filtered = client.get("/api/mcp/activity?incident_id=inc-001").json()
    assert filtered["events"][0]["name"] == "create_review_draft"
    assert filtered["events"][0]["incident_id"] == "inc-001"


@pytest.mark.parametrize(
    ("arguments", "message"),
    [
        (
            {"incident_id": "inc-001", "evidence_revision": 2, "reason_code": "duplicate_observation"},
            "stale evidence_revision",
        ),
        ({"incident_id": "inc-001", "evidence_revision": 1, "reason_code": "invented"}, "reason_code"),
        (
            {"incident_id": "inc-001", "reason_code": "duplicate_observation"},
            "missing required argument 'evidence_revision'",
        ),
    ],
)
def test_review_draft_rejects_bad_revision_reason_or_missing_fields(client, app, arguments, message):
    import secrets

    from app.mcp_security import McpSecurity

    writer = secrets.token_hex(16)
    app.state.mcp_security = McpSecurity(operator_token=writer)
    result = call(client, "create_review_draft", arguments, key=writer)
    assert result["isError"] is True
    assert message in result["content"][0]["text"]
    assert client.get("/api/incidents/inc-001").json()["draft"] is None


@pytest.mark.parametrize("decision", ["accept", "defer"])
def test_mcp_draft_retry_never_exposes_operator_reason(client, app, decision):
    import secrets

    from app.mcp_security import McpSecurity

    writer = secrets.token_hex(16)
    app.state.mcp_security = McpSecurity(operator_token=writer)
    arguments = {"incident_id": "inc-001", "evidence_revision": 1, "reason_code": "duplicate_observation"}
    draft = call(client, "create_review_draft", arguments, key=writer)["structuredContent"]
    private_reason = "operator-only: ranger identity and private context"
    app.state.incidents.decide_review("inc-001", draft["draft_id"], 1, decision, private_reason, app.state.clock())

    retry = call(client, "create_review_draft", arguments, key=writer)
    assert retry["structuredContent"]["draft_id"] == draft["draft_id"]
    assert retry["structuredContent"]["status"] == ("accepted" if decision == "accept" else "deferred")
    assert retry["structuredContent"]["already_existed"] is True
    assert "decision_reason" not in retry["structuredContent"]
    assert private_reason not in retry["content"][-1]["text"]


@pytest.mark.parametrize(
    ("method", "params", "code"),
    [
        ("tools/call", {"name": "nope"}, -32602),
        ("does/not/exist", None, -32601),
        ("prompts/get", {"name": "nope"}, -32602),
        ("resources/read", {"uri": "namib://nope"}, -32602),
    ],
)
def test_rpc_errors(client, method, params, code):
    assert rpc(client, method, params)["error"]["code"] == code


def test_malformed_requests(client):
    assert client.post("/mcp", content="{not json").json()["error"]["code"] == -32700
    assert client.post("/mcp", json=[1, 2]).json()["error"]["code"] == -32600


def test_transport_methods(client):
    assert client.get("/mcp").status_code == 405
    assert client.delete("/mcp").status_code == 204


def test_prompts(client):
    names = {p["name"] for p in rpc(client, "prompts/list")["result"]["prompts"]}
    assert names == {"briefing_du_matin", "preparer_sortie", "rapport_qg"}
    briefing = rpc(client, "prompts/get", {"name": "briefing_du_matin"})["result"]
    assert "find_safe_window" in briefing["messages"][0]["content"]["text"]
    sortie = rpc(client, "prompts/get", {"name": "preparer_sortie", "arguments": {"duree_h": "4", "mode": "robot"}})
    text = sortie["result"]["messages"][0]["content"]["text"]
    assert "sortir 4 h (robot)" in text
    default_mode = rpc(client, "prompts/get", {"name": "preparer_sortie", "arguments": {"duree_h": "2"}})["result"]
    assert "(pied)" in default_mode["messages"][0]["content"]["text"]


@pytest.mark.parametrize("arguments", [{}, {"duree_h": "deux"}, {"duree_h": "40"}, {"duree_h": "2", "mode": "vélo"}])
def test_prompt_arguments_are_checked(client, arguments):
    res = rpc(client, "prompts/get", {"name": "preparer_sortie", "arguments": arguments})
    assert res["error"]["code"] == -32602


def test_resources(client):
    uris = {r["uri"] for r in rpc(client, "resources/list")["result"]["resources"]}
    assert uris == {"namib://manuel-assistant", "namib://seuils-alertes"}
    manual = rpc(client, "resources/read", {"uri": "namib://manuel-assistant"})["result"]["contents"][0]
    assert manual["mimeType"] == "text/markdown"
    assert "L'humain décide" in manual["text"]
    seuils = rpc(client, "resources/read", {"uri": "namib://seuils-alertes"})["result"]["contents"][0]
    assert '"critique": 38.5' in seuils["text"]


def test_public_info_has_no_secret(client):
    info = client.get("/api/mcp/info").json()
    assert info["mode"] == "dev"
    access = {t["name"]: t["access"] for t in info["tools"]}
    assert access["raise_alert"] == "operateur"
    assert access["get_cockpit"] == "lecture"
    assert "briefing_du_matin" in info["prompts"]


def test_oauth_probes_get_json_not_the_spa(client):
    res = client.get("/.well-known/oauth-protected-resource/mcp")
    assert res.status_code == 404
    assert res.json()["auth"].startswith("static bearer key")
