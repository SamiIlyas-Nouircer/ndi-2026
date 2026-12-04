from __future__ import annotations

import io
import json

import pytest
from fastapi.testclient import TestClient

from app.logs import Logger, LogStore
from app.main import built_files, create_app


def test_health(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_request_id_is_generated_and_echoed(client):
    generated = client.get("/api/health").headers["x-request-id"]
    assert len(generated) == 12
    assert client.get("/api/health", headers={"X-Request-ID": "abc"}).headers["x-request-id"] == "abc"


def test_access_log_is_correlated(client, logger):
    client.get("/api/health", headers={"X-Request-ID": "rid-1"})
    [entry] = logger.store.search(request_id="rid-1")
    assert entry.component == "http"
    assert entry.attrs["status"] == 200


def test_logs_are_json_lines_on_the_stream():
    stream = io.StringIO()
    Logger(LogStore(), stream=stream).warn("chaud", component="sensors", temp=47)
    line = json.loads(stream.getvalue())
    assert line["level"] == "WARN"
    assert line["attrs"] == {"temp": 47}


def test_unknown_api_route_is_json_404(client):
    res = client.get("/api/nope")
    assert res.status_code == 404
    assert res.json() == {"error": "not found"}


def test_spa_index_assets_and_fallback(client):
    assert "SPA" in client.get("/").text
    assert "SPA" in client.get("/admin/logs").text  # deep link -> index.html
    asset = client.get("/assets/app.js")
    assert asset.text == "console.log(1)"
    assert "immutable" in asset.headers["cache-control"]


@pytest.mark.parametrize(
    "path", ["/..%2F..%2Fetc%2Fpasswd", "/assets/..%2F..%2F..%2Fetc%2Fhostname", "/%2Fetc%2Fpasswd"]
)
def test_spa_does_not_escape_web_dir(client, path):
    res = client.get(path)
    assert res.status_code == 200
    assert "SPA" in res.text  # unknown path -> index.html, never a file outside the build


def test_built_files_lists_the_build(web_dir):
    assert set(built_files(web_dir)) == {"index.html", "assets/app.js"}
    assert built_files(web_dir / "missing") == {}


def test_placeholder_when_front_not_built(tmp_path, logger):
    client = TestClient(create_app(logger=logger, web_dir=tmp_path / "missing"))
    assert "Frontend not built" in client.get("/").text


def test_default_app_clock_is_utc():
    from datetime import UTC, datetime

    app = create_app()
    before = datetime.now(UTC)
    read = app.state.clock()
    assert read.tzinfo is UTC
    assert before <= read <= datetime.now(UTC)


def test_debug_message_is_logged_and_available_for_search():
    stream = io.StringIO()
    logger = Logger(LogStore(), stream=stream)
    logger.debug("fix acquired", component="sensors", samples=3)
    [entry] = logger.store.search(level="DEBUG", component="sensors")
    result = json.loads(stream.getvalue())
    assert result["level"] == entry.level == "DEBUG"
    assert result["attrs"] == {"samples": 3}


@pytest.mark.parametrize(("path", "component"), [("/mcp", "mcp"), ("/api/probe", "api"), ("/overview", "web")])
def test_middleware_classifies_handler_errors(path, component, logger):
    from fastapi.routing import APIRoute

    app = create_app(logger=logger)

    def broken_handler():
        raise RuntimeError("test sentinel failure")

    app.router.routes.insert(0, APIRoute(path, broken_handler, methods=["GET"]))
    response = TestClient(app).get(path, headers={"X-Request-ID": "test-failure"})
    assert response.status_code == 500
    [failure] = logger.store.search(request_id="test-failure", component=component)
    assert failure.message == "unhandled exception"
    assert failure.attrs["path"] == path
