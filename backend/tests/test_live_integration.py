"""Live end-to-end Gemini (Live API + Multimodal) + Parallel ADK + NYC 311 integration tests."""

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
    assert "generate_civic_escalation_packet" not in tool_calls


@pytest.mark.parametrize(
    ("scenario_id", "expected_borough", "expected_ka"),
    [
        ("curb-cut-14th", "MANHATTAN", "KA-01986"),
        ("bike-lane-atlantic", "BROOKLYN", "KA-01986"),
        ("sidewalk-125th", "MANHATTAN", "KA-01980"),
    ],
)
def test_live_demo_scenario_unary_contract(
    scenario_id: str,
    expected_borough: str,
    expected_ka: str,
) -> None:
    """Execute each of the 3 multimodal Field Walk scenarios live against Gemini + Parallel ADK + NYC 311."""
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
    assert audit_311["relevant_count"] > 0
    assert audit_311["borough"].upper() == expected_borough
    assert audit_311["community_board"] and audit_311["community_board"] != "Unspecified"
    assert "Council District" in audit_311["council_district"]
    assert len(audit_311["recent_samples"]) >= 1

    assert escalation is not None, f"Missing escalation artifact for {scenario_id}"
    bundle = CivicActionBundle.model_validate(escalation)
    packet = IntakePacket311.model_validate(escalation["intake_packet"])
    brief = CivicEscalationBrief.model_validate(escalation["escalation_brief"])
    assert bundle.status == "ok"
    assert packet.packet_id.startswith("SIG-")
    assert expected_ka in packet.nyc_311_portal_url
    assert len(brief.recipients) == 3
    assert brief.mailto_url.startswith("mailto:?subject=")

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


def test_live_demo_scenario_ndjson_stream_parallel_contract() -> None:
    """Verify ?stream=true streams parallel ADK tool events live from Gemini + NYC 311."""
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


def test_live_gemini_4_live_websocket_smoke() -> None:
    """Unmocked smoke test against real Gemini Live API (/ws/live) streaming real 24kHz PCM audio."""
    _require_gemini_key()

    audio_bytes = 0
    saw_transcript = False
    saw_life_safety = False

    with client.websocket_connect(f"/ws/live/pytest-live-{uuid.uuid4().hex[:6]}") as ws:
        ready = ws.receive_json()
        assert ready["type"] == "session_ready"

        ws.send_json(
            {
                "type": "text",
                "text": "Help! I smell strong gas and see sparking downed power lines at 14th St and 6th Ave!",
            }
        )

        for _ in range(40):
            msg = ws.receive()
            if msg.get("bytes"):
                audio_bytes += len(msg["bytes"])
            elif msg.get("text"):
                ev = json.loads(msg["text"])
                if ev.get("type") == "life_safety_alert":
                    saw_life_safety = True
                elif ev.get("type") == "transcript" and ev.get("role") == "agent":
                    saw_transcript = True
                elif ev.get("type") == "turn_complete":
                    break
            elif msg.get("type") == "websocket.close":
                break

    assert saw_life_safety is True, "Deterministic life_safety_alert did not fire on live WS"
    assert audio_bytes > 1000, f"Expected real 24kHz PCM audio from gemini-4-live, got {audio_bytes} bytes"
    assert saw_transcript is True, "Expected live output_transcription from gemini-4-live"
