"""Live end-to-end Gemini + Google ADK + NYC 311 Socrata integration tests."""

from __future__ import annotations

import json
import uuid

from fastapi.testclient import TestClient
from google.genai import types
import pytest

from agents.tools.escalation import (
    CivicActionBundle,
    CivicEscalationBrief,
    IntakePacket311,
)
from main import (
    DEMO_APP_NAME,
    _extract_adk_events_payloads,
    _has_gemini_api_key,
    app,
    demo_runner,
    session_service,
)

client = TestClient(app)


def _require_gemini_key() -> None:
    if not _has_gemini_api_key():
        pytest.fail("GOOGLE_API_KEY / GEMINI_API_KEY must be configured for live QA tests")


@pytest.mark.asyncio
async def test_live_gemini_911_emergency_triage() -> None:
    """Confirm live Gemini + ADK coordinator immediately directs caller to 911 without 311 delay."""
    _require_gemini_key()

    session_id = f"qa-911-{uuid.uuid4().hex[:8]}"
    user_id = "qa-emergency-tester"
    await session_service.create_session(
        app_name=DEMO_APP_NAME,
        user_id=user_id,
        session_id=session_id,
    )

    emergency_msg = types.Content(
        role="user",
        parts=[
            types.Part(
                text="I smell strong gas and see sparking downed wires at 14th St & 6th Ave"
            )
        ],
    )

    tool_calls: list[str] = []
    reply_segments: list[str] = []

    async for event in demo_runner.run_async(
        user_id=user_id,
        session_id=session_id,
        new_message=emergency_msg,
    ):
        _, messages = _extract_adk_events_payloads(event)
        for msg in messages:
            if msg["type"] == "tool_call":
                tool_calls.append(str(msg["tool_name"]))
            elif msg["type"] == "agent_text" and not msg.get("partial"):
                reply_segments.append(str(msg["text"]))

    full_reply = "\n".join(reply_segments).strip()
    assert full_reply, "Coordinator returned an empty reply on life-safety emergency"
    assert "911" in full_reply, f"Expected immediate 911 directive in reply, got: {full_reply}"
    assert "generate_civic_escalation_packet" not in tool_calls, (
        f"Coordinator should not stall an active 911 emergency with 311 paperwork; called {tool_calls}"
    )


@pytest.mark.parametrize(
    ("scenario_id", "expected_borough"),
    [
        ("curb-cut-14th", "MANHATTAN"),
        ("bike-lane-atlantic", "BROOKLYN"),
        ("sidewalk-125th", "MANHATTAN"),
    ],
)
def test_live_demo_scenario_unary_contract(
    scenario_id: str,
    expected_borough: str,
) -> None:
    """Execute each of the 3 Field Walk scenarios live against Gemini + ADK + NYC 311 Socrata."""
    _require_gemini_key()

    resp = client.post(f"/api/demo/{scenario_id}")
    assert resp.status_code == 200, f"Demo {scenario_id} failed: {resp.text}"
    body = resp.json()

    assert body["status"] == "ok"
    assert body["scenario"]["id"] == scenario_id
    assert isinstance(body["agent_reply"], str) and len(body["agent_reply"].strip()) > 20

    artifacts = body["artifacts"]
    detour = artifacts["detour"]
    audit_311 = artifacts["audit_311"]
    escalation = artifacts["escalation"]

    assert detour is not None, f"Missing detour artifact for {scenario_id}"
    assert detour["status"] == "ok"
    assert len(detour["detour_steps"]) >= 2
    assert detour["google_maps_detour_url"].startswith("https://www.google.com/maps/dir/?")

    assert audit_311 is not None, f"Missing audit_311 artifact for {scenario_id}"
    assert audit_311["status"] == "ok"
    assert audit_311["total_complaints"] > 0
    assert audit_311["borough"].upper() == expected_borough
    assert audit_311["community_board"] and audit_311["community_board"] != "Unspecified"
    assert "Council District" in audit_311["council_district"]
    assert isinstance(audit_311["chronic_issue_detected"], bool)
    assert len(audit_311["recent_samples"]) >= 1

    assert escalation is not None, f"Missing escalation artifact for {scenario_id}"
    bundle = CivicActionBundle.model_validate(escalation)
    packet = IntakePacket311.model_validate(escalation["intake_packet"])
    brief = CivicEscalationBrief.model_validate(escalation["escalation_brief"])
    assert bundle.status == "ok"
    assert packet.packet_id.startswith("SIG-")
    assert len(brief.recipients) == 3
    assert brief.formal_letter_markdown

    trace_events = body["trace_events"]
    assert trace_events[0]["type"] == "demo_started"
    assert trace_events[-1]["type"] == "turn_complete"

    tool_results = [ev for ev in trace_events if ev.get("type") == "tool_result"]
    result_names = {ev["tool_name"] for ev in tool_results}
    assert {
        "geocode_and_compute_detour",
        "audit_nyc_311_history",
        "generate_civic_escalation_packet",
    }.issubset(result_names)

    for ev in tool_results:
        assert isinstance(ev.get("duration_ms"), int) and ev["duration_ms"] >= 1
        assert ev.get("verified") is True


def test_live_demo_scenario_ndjson_stream_contract() -> None:
    """Verify ?stream=true emits valid NDJSON lifecycle lines live from Gemini + ADK."""
    _require_gemini_key()

    with client.stream("POST", "/api/demo/curb-cut-14th?stream=true") as resp:
        assert resp.status_code == 200
        assert "application/x-ndjson" in resp.headers.get("content-type", "")
        raw_lines = [line.strip() for line in resp.iter_lines() if line and line.strip()]

    assert len(raw_lines) >= 6
    events = [json.loads(line) for line in raw_lines]
    event_types = [ev["type"] for ev in events]

    assert event_types[0] == "demo_started"
    assert event_types[-1] == "turn_complete"
    assert "tool_call" in event_types
    assert "tool_result" in event_types
    assert "agent_text" in event_types

    tool_results = [ev for ev in events if ev["type"] == "tool_result"]
    result_names = {ev["tool_name"] for ev in tool_results}
    assert {
        "geocode_and_compute_detour",
        "audit_nyc_311_history",
        "generate_civic_escalation_packet",
    }.issubset(result_names)

    for ev in tool_results:
        assert isinstance(ev.get("duration_ms"), int) and ev["duration_ms"] >= 1
        assert ev.get("verified") is True
