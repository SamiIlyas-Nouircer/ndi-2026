from __future__ import annotations

from app.logs import LogStore


def test_debug_error_is_logged_with_hint(client):
    res = client.post("/api/debug/fail?kind=error", headers={"X-Request-ID": "r-err"})
    assert res.status_code == 500
    logs = client.get("/api/admin/logs", params={"request_id": "r-err", "level": "ERROR"}).json()
    assert any(e["message"] == "simulated failure" and e["attrs"]["hint"] for e in logs)


def test_debug_db_failure(client):
    res = client.post("/api/debug/fail?kind=db")
    assert res.status_code == 503
    [entry] = client.get("/api/admin/logs", params={"component": "db"}).json()
    assert entry["message"] == "database unreachable"


def test_crash_is_recovered_with_stack(client):
    res = client.post("/api/debug/fail?kind=panic")
    assert res.status_code == 500
    assert res.json()["request_id"] == res.headers["x-request-id"]
    [crash] = client.get("/api/admin/logs", params={"q": "simulated crash", "component": "api"}).json()
    assert "Traceback" in crash["attrs"]["stack"]


def test_invalid_kind_is_rejected(client):
    assert client.post("/api/debug/fail?kind=boom").status_code == 422


def test_stats_count_levels_and_error_components(client):
    client.post("/api/debug/fail?kind=db")
    stats = client.get("/api/admin/logs/stats").json()
    assert stats["error_components"]["db"] == 1
    assert stats["levels"]["ERROR"] >= 1


def test_log_viewer_polling_is_not_logged(client, logger):
    client.get("/api/admin/logs")
    assert logger.store.search(query="/api/admin/logs") == []


def test_store_filters_and_limits():
    store = LogStore(max_entries=3)
    for i in range(5):
        store.add("INFO" if i % 2 else "ERROR", "api", f"m{i}", None, {"n": i})
    assert [e.message for e in store.search()] == ["m4", "m3", "m2"]  # bounded, newest first
    assert [e.message for e in store.search(level="error")] == ["m4", "m2"]
    assert [e.message for e in store.search(query="n=3")] == ["m3"]
    assert len(store.search(limit=1)) == 1
    assert len(store.search(limit=9999)) == 3  # out-of-range limit falls back to the default
    assert store.search(component="db") == []


def test_request_filter_skips_other_requests_before_hitting_limit():
    store = LogStore()
    store.add("INFO", "api", "older match", "target", {})
    store.add("INFO", "api", "newer match", "target", {})
    store.add("INFO", "api", "unrelated", "other", {})

    assert [entry.message for entry in store.search(request_id="target", limit=1)] == ["newer match"]
    assert len(store.search(limit=0)) == 3
