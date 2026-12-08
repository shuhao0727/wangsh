import importlib
import sys

from fastapi.routing import iter_route_contexts


def _load_app(monkeypatch):
    monkeypatch.setenv("DEBUG", "false")
    sys.modules.pop("main", None)
    module = importlib.import_module("main")
    return module.app


def _collect_http_route_map(app) -> set[tuple[str, str]]:
    pairs: set[tuple[str, str]] = set()
    for route in iter_route_contexts(app.routes):
        path = route.path
        methods = route.methods
        if not path or not path.startswith("/api/v2/pythonlab") or not methods:
            continue
        for method in methods:
            pairs.add((path, method))
    return pairs


def _collect_route_paths(app) -> set[str]:
    return {
        path
        for path in (route.path for route in iter_route_contexts(app.routes))
        if path and path.startswith("/api/v2/pythonlab")
    }


def _collect_legacy_debug_paths(app) -> set[str]:
    return {
        path
        for path in (route.path for route in iter_route_contexts(app.routes))
        if path and path.startswith("/api/v1/debug")
    }


def test_pythonlab_v2_http_routes_registered(monkeypatch):
    app = _load_app(monkeypatch)
    route_map = _collect_http_route_map(app)

    expected = {
        ("/api/v2/pythonlab/flow/prompt_template", "GET"),
        ("/api/v2/pythonlab/flow/prompt_template", "POST"),
        ("/api/v2/pythonlab/flow/test_agent_connection", "POST"),
        ("/api/v2/pythonlab/ai/chat", "POST"),
        ("/api/v2/pythonlab/optimize/code", "POST"),
        ("/api/v2/pythonlab/optimize/apply/{log_id}", "POST"),
        ("/api/v2/pythonlab/optimize/rollback/{log_id}", "GET"),
    }

    assert route_map == expected, f"unexpected v2 HTTP route diff: missing={sorted(expected - route_map)}, extra={sorted(route_map - expected)}"


def test_pythonlab_v2_websocket_and_sandbox_routes_removed(monkeypatch):
    app = _load_app(monkeypatch)
    paths = _collect_route_paths(app)

    retired = {
        "/api/v2/pythonlab/sessions",
        "/api/v2/pythonlab/sessions/{session_id}",
        "/api/v2/pythonlab/sessions/{session_id}/stop",
        "/api/v2/pythonlab/sessions/cleanup",
        "/api/v2/pythonlab/sessions/{session_id}/ws",
        "/api/v2/pythonlab/sessions/{session_id}/terminal",
        "/api/v2/pythonlab/syntax/check",
        "/api/v2/pythonlab/cfg/parse",
        "/api/v2/pythonlab/flow/parse",
        "/api/v2/pythonlab/flow/generate_code",
    }

    present = retired & paths
    assert not present, f"retired v2 routes still registered: {sorted(present)}"


def test_pythonlab_v1_debug_routes_removed(monkeypatch):
    app = _load_app(monkeypatch)
    assert _collect_legacy_debug_paths(app) == set()
