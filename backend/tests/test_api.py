"""Tests for FastAPI endpoints and ADK Coordinator wiring."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from agents.coordinator import DEMO_SCENARIOS, build_demo_coordinator, build_live_coordinator
from main import app

client = TestClient(app)


@pytest.mark.parametrize("path", ["/health", "/api/health"])
def test_health_endpoints(path: str) -> None:
    """Verify both /health and /api/health return consistent runtime diagnostics."""
    resp = client.get(path)
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "mamdani-signal"
    assert body["live_model"]
    assert body["demo_model"]
    assert isinstance(body["gemini_api_key_configured"], bool)
    assert isinstance(body["google_maps_api_key_configured"], bool)
    assert isinstance(body["nyc_app_token_configured"], bool)
    assert set(body["demo_scenarios"]) == {"curb-cut-14th", "bike-lane-atlantic", "sidewalk-125th"}


def test_scenarios_endpoint() -> None:
    resp = client.get("/api/scenarios")
    assert resp.status_code == 200
    scenarios = resp.json()["scenarios"]
    assert len(scenarios) == 3
    ids = {item["id"] for item in scenarios}
    assert ids == set(DEMO_SCENARIOS.keys())
    for item in scenarios:
        assert item["title"]
        assert item["subtitle"]
        assert item["borough"]
        assert item["mobility_profile"] in {"wheelchair", "cyclist", "stroller", "pedestrian"}
        assert isinstance(item["latitude"], float)
        assert isinstance(item["longitude"], float)
        assert item["resident_quote"]
        assert item["image_url"].startswith("/scenarios/")
        assert item["barge_in_prompt"]


def test_demo_unknown_scenario_404() -> None:
    resp = client.post("/api/demo/nonexistent-scenario")
    assert resp.status_code == 404
    assert "Unknown scenario" in resp.json()["detail"]


def test_demo_missing_gemini_key_returns_503(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    resp = client.post("/api/demo/curb-cut-14th")
    assert resp.status_code == 503
    assert "GOOGLE_API_KEY" in resp.json()["detail"]


def test_adk_coordinators_register_parallel_and_atomic_tools() -> None:
    live_agent = build_live_coordinator()
    demo_agent = build_demo_coordinator()
    assert len(live_agent.tools) == 4
    assert len(demo_agent.tools) == 4
    assert "911" in live_agent.instruction
    assert "triage_nyc_street_hazard" in live_agent.instruction
    assert "visual_evidence" in live_agent.instruction
