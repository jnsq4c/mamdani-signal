"""Tests for FastAPI endpoints and ADK Coordinator wiring."""

from __future__ import annotations

from fastapi.testclient import TestClient

from agents.coordinator import DEMO_SCENARIOS, build_demo_coordinator, build_live_coordinator
from main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "mamdani-signal"
    assert set(body["demo_scenarios"]) == {"curb-cut-14th", "bike-lane-atlantic", "sidewalk-125th"}


def test_scenarios_endpoint() -> None:
    resp = client.get("/api/scenarios")
    assert resp.status_code == 200
    scenarios = resp.json()["scenarios"]
    assert len(scenarios) == 3
    ids = {item["id"] for item in scenarios}
    assert ids == set(DEMO_SCENARIOS.keys())


def test_demo_unknown_scenario_404() -> None:
    resp = client.post("/api/demo/nonexistent-scenario")
    assert resp.status_code == 404


def test_adk_coordinators_register_all_three_tools() -> None:
    live_agent = build_live_coordinator()
    demo_agent = build_demo_coordinator()
    assert len(live_agent.tools) == 3
    assert len(demo_agent.tools) == 3
    assert "911" in live_agent.instruction
    assert "audit_nyc_311_history" in live_agent.instruction
