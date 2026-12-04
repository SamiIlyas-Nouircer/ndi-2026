from __future__ import annotations

from datetime import UTC, datetime

import pytest

from app.incidents import IncidentConflict, IncidentNotFound, NamibStore


def make_draft(store: NamibStore):
    return store.create_review_draft("inc-001", 1, "duplicate_observation")


def test_evidence_counts_unique_robot_observation_pairs():
    evidence = NamibStore().incident_evidence("inc-001")
    assert evidence["received_count"] == 2
    assert evidence["distinct_count"] == 1
    assert evidence["duplicate_ids"] == ["rx-002"]
    assert evidence["uncertainty"] == "unconfirmed"


def test_draft_is_server_computed_idempotent_and_visible():
    store = NamibStore()
    first = make_draft(store)
    second = make_draft(store)
    assert first["draft_id"] == second["draft_id"]
    assert first["proposed_count"] == 1
    assert first["status"] == "pending_review"
    assert first["created_via"] == "mcp"
    assert first["already_existed"] is False
    assert second["already_existed"] is True
    assert store.incident_view("inc-001")["draft"]["draft_id"] == first["draft_id"]
    assert store.incident_view("inc-001")["evidence"]["displayed_count"] == 2
    assert store.incident_view("inc-001")["incident"]["review_status"] == "pending_review"


def test_accept_is_atomic_and_keeps_uncertainty_and_receipts():
    store = NamibStore()
    draft = make_draft(store)
    result = store.decide_review(
        "inc-001",
        draft["draft_id"],
        1,
        "accept",
        "Duplicate relay",
        datetime(2026, 12, 3, 12, 30, tzinfo=UTC),
    )
    assert result["displayed_count"] == 1
    assert result["uncertainty"] == "unconfirmed"
    assert result["received_count"] == 2
    assert result["retained_receipt_ids"] == ["rx-001", "rx-002"]
    assert result["draft"]["status"] == "accepted"
    assert result["draft"]["decision_reason"] == "Duplicate relay"
    assert result["draft"]["decided_at"] == "2026-12-03T12:30:00+00:00"
    with pytest.raises(IncidentConflict, match="already been decided"):
        store.decide_review(
            "inc-001",
            draft["draft_id"],
            1,
            "defer",
            "retry",
            datetime(2026, 12, 3, 12, 31, tzinfo=UTC),
        )
    status = store.mission_status(datetime(2026, 12, 3, 12, 31, tzinfo=UTC))
    assert status["active_incident_count"] == 1
    assert store.incident_evidence("inc-001")["received_count"] == 2
    assert store.incident_evidence("inc-001")["uncertainty"] == "unconfirmed"


def test_defer_keeps_displayed_count_and_retry_returns_decided_draft():
    store = NamibStore()
    draft = make_draft(store)
    result = store.decide_review(
        "inc-001",
        draft["draft_id"],
        1,
        "defer",
        "Need ranger confirmation",
        datetime(2026, 12, 3, 12, 30, tzinfo=UTC),
    )
    assert result["displayed_count"] == 2
    assert result["draft"]["status"] == "deferred"
    retry = make_draft(store)
    assert retry["draft_id"] == draft["draft_id"]
    assert retry["status"] == "deferred"
    assert retry["already_existed"] is True
    assert "decision_reason" not in retry
    assert store.mission_status(datetime(2026, 12, 3, 12, 31, tzinfo=UTC))["active_incident_count"] == 1
    assert store.incident_evidence("inc-001")["displayed_count"] == 2
    assert store.incident_evidence("inc-001")["uncertainty"] == "unconfirmed"


def test_accepted_draft_retry_projection_never_contains_operator_reason():
    store = NamibStore()
    draft = make_draft(store)
    store.decide_review(
        "inc-001",
        draft["draft_id"],
        1,
        "accept",
        "Private operator note",
        datetime(2026, 12, 3, 12, 30, tzinfo=UTC),
    )
    retry = make_draft(store)
    assert retry["draft_id"] == draft["draft_id"]
    assert retry["status"] == "accepted"
    assert retry["already_existed"] is True
    assert "decision_reason" not in retry


def test_stale_revision_and_unknown_ids_do_not_mutate_store():
    store = NamibStore()
    with pytest.raises(IncidentConflict, match="stale evidence_revision"):
        store.create_review_draft("inc-001", 2, "duplicate_observation")
    with pytest.raises(IncidentNotFound, match="unknown incident_id"):
        store.incident_evidence("inc-999")
    with pytest.raises(ValueError, match="reason_code"):
        store.create_review_draft("inc-001", 1, "invented")
    assert store.incident_view("inc-001")["draft"] is None
