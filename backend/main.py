"""FastAPI server for Mamdani Signal (Voice-First NYC Civic Field Agent).

Exposes:
  - WS   /ws/live/{session_id}    : Bidirectional Gemini Live API + Google ADK streaming
                                    (16kHz PCM audio in, 24kHz PCM audio out, live camera JPEG
                                    frames, 1-click multimodal demo injection, barge-in,
                                    deterministic 911 alerts, and real-time parallel Agent Trace)
  - POST /api/demo/{scenario_id}  : Streaming/unary multimodal fallback endpoint with automatic
                                    retry + fallback model resilience on transient 503/429
  - GET  /api/scenarios           : Metadata + photo URLs + barge-in prompts for all scenarios
  - GET  /api/health              : Health & runtime configuration diagnostics
  - GET  / (when frontend/dist)   : Single-origin production SPA serving for Cloud Run / Docker
"""

from __future__ import annotations

import asyncio
import base64
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import time
from typing import Any
import uuid

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from google.adk.agents import LiveRequestQueue
from google.adk.agents.run_config import RunConfig, StreamingMode
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from agents.coordinator import (
    DEMO_SCENARIOS,
    FALLBACK_DEMO_MODELS,
    build_demo_coordinator,
    build_live_coordinator,
    get_demo_model,
    get_live_model,
    load_scenario_image_bytes,
)
from agents.tools.parallel_triage import reset_trace_emitter, set_trace_emitter
from agents.tools.safety import detect_life_safety_emergency

load_dotenv()

# Ensure google-genai / ADK picks up either GOOGLE_API_KEY or GEMINI_API_KEY
if not os.getenv("GOOGLE_API_KEY") and os.getenv("GEMINI_API_KEY"):
    os.environ["GOOGLE_API_KEY"] = os.environ["GEMINI_API_KEY"]

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("mamdani_signal")

LIVE_APP_NAME = "mamdani-signal-live"
DEMO_APP_NAME = "mamdani-signal-demo"

TOOL_ARTIFACT_MAP = {
    "geocode_and_compute_detour": "detour",
    "audit_nyc_311_history": "audit_311",
    "generate_civic_escalation_packet": "escalation",
}

TOOL_LABELS = {
    "triage_nyc_street_hazard": "Parallel NYC Street Hazard Triage",
    "geocode_and_compute_detour": "Maps & NYC GIS Accessible Detour",
    "audit_nyc_311_history": "NYC Open Data 311 Chronic Audit (erm2-nwe9)",
    "generate_civic_escalation_packet": "311 Intake Packet & Civic Escalation Brief",
}

session_service = InMemorySessionService()
live_agent = build_live_coordinator()
demo_agent = build_demo_coordinator()

live_runner = Runner(
    app_name=LIVE_APP_NAME,
    agent=live_agent,
    session_service=session_service,
    auto_create_session=True,
)
demo_runner = Runner(
    app_name=DEMO_APP_NAME,
    agent=demo_agent,
    session_service=session_service,
    auto_create_session=True,
)

app = FastAPI(
    title="Mamdani Signal API",
    description="Voice-First Multimodal NYC Civic Field Agent powered by Gemini Live API & Google ADK",
    version="0.2.0",
)

cors_origins_raw = os.getenv("CORS_ORIGINS", "*").strip()
cors_origins = [origin.strip() for origin in cors_origins_raw.split(",") if origin.strip()] or ["*"]
# Never pair wildcard '*' origins with allow_credentials=True (CORS spec compliance)
cors_allow_credentials = "*" not in cors_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=cors_allow_credentials,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _has_gemini_api_key() -> bool:
    return bool((os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY") or "").strip())


def _is_transient_gemini_error(exc: Exception) -> bool:
    msg = str(exc).upper()
    return any(tok in msg for tok in ("503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED", "DEADLINE_EXCEEDED", "OVERLOADED"))


def _build_live_run_config() -> RunConfig:
    return RunConfig(
        streaming_mode=StreamingMode.BIDI,
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name="Aoede")
            )
        ),
        input_audio_transcription=types.AudioTranscriptionConfig(),
        output_audio_transcription=types.AudioTranscriptionConfig(),
        session_resumption=types.SessionResumptionConfig(),
    )


def _extract_adk_events_payloads(event: Any) -> tuple[list[bytes], list[dict[str, Any]]]:
    """Convert an ADK Event into raw audio chunks and JSON trace messages for the UI."""
    audio_chunks: list[bytes] = []
    json_messages: list[dict[str, Any]] = []
    ts = _utc_now()

    if getattr(event, "error_code", None):
        json_messages.append(
            {
                "type": "error",
                "timestamp": ts,
                "code": str(event.error_code),
                "message": str(getattr(event, "error_message", None) or "Live model error"),
            }
        )

    if getattr(event, "interrupted", False):
        json_messages.append(
            {
                "type": "interrupted",
                "timestamp": ts,
            }
        )

    input_tx = getattr(event, "input_transcription", None)
    if input_tx and getattr(input_tx, "text", None):
        json_messages.append(
            {
                "type": "transcript",
                "timestamp": ts,
                "role": "user",
                "text": input_tx.text,
                "finished": bool(getattr(input_tx, "finished", False)),
            }
        )
        safety = detect_life_safety_emergency(str(input_tx.text))
        if safety["is_emergency"]:
            json_messages.append(
                {
                    "type": "life_safety_alert",
                    "timestamp": ts,
                    "trigger": safety["trigger"],
                    "directive": safety["directive"],
                }
            )

    output_tx = getattr(event, "output_transcription", None)
    if output_tx and getattr(output_tx, "text", None):
        json_messages.append(
            {
                "type": "transcript",
                "timestamp": ts,
                "role": "agent",
                "text": output_tx.text,
                "finished": bool(getattr(output_tx, "finished", False)),
            }
        )
        if "call 911 right now" in str(output_tx.text).lower():
            json_messages.append(
                {
                    "type": "life_safety_alert",
                    "timestamp": ts,
                    "trigger": "voice_coordinator_911_directive",
                    "directive": "Please move to a safe distance and call 911 right now — this is an active life-safety emergency.",
                }
            )

    content = getattr(event, "content", None)
    parts = getattr(content, "parts", None) if content else None
    if parts:
        for part in parts:
            inline_data = getattr(part, "inline_data", None)
            if inline_data and getattr(inline_data, "data", None):
                mime = str(getattr(inline_data, "mime_type", "") or "")
                if mime.startswith("audio/") or mime == "":
                    audio_chunks.append(inline_data.data)

            fn_call = getattr(part, "function_call", None)
            if fn_call:
                tool_name = str(getattr(fn_call, "name", "unknown_tool"))
                # Sub-tools inside triage_nyc_street_hazard emit their own real-time events
                if tool_name != "triage_nyc_street_hazard":
                    json_messages.append(
                        {
                            "type": "tool_call",
                            "timestamp": ts,
                            "tool_call_id": str(getattr(fn_call, "id", "") or uuid.uuid4().hex[:8]),
                            "tool_name": tool_name,
                            "tool_label": TOOL_LABELS.get(tool_name, tool_name),
                            "args": dict(getattr(fn_call, "args", None) or {}),
                        }
                    )

            fn_resp = getattr(part, "function_response", None)
            if fn_resp:
                tool_name = str(getattr(fn_resp, "name", "unknown_tool"))
                raw_resp = getattr(fn_resp, "response", None)
                response_data: Any = raw_resp
                if isinstance(raw_resp, dict) and "result" in raw_resp and len(raw_resp) == 1:
                    response_data = raw_resp["result"]
                if tool_name == "triage_nyc_street_hazard":
                    # Preserve composite payload for artifact extraction without duplicate trace rows
                    json_messages.append(
                        {
                            "type": "composite_triage_result",
                            "timestamp": ts,
                            "response": response_data,
                        }
                    )
                else:
                    json_messages.append(
                        {
                            "type": "tool_result",
                            "timestamp": ts,
                            "tool_call_id": str(getattr(fn_resp, "id", "") or ""),
                            "tool_name": tool_name,
                            "tool_label": TOOL_LABELS.get(tool_name, tool_name),
                            "artifact_kind": TOOL_ARTIFACT_MAP.get(tool_name),
                            "response": response_data,
                        }
                    )

            text = getattr(part, "text", None)
            is_thought = bool(getattr(part, "thought", False))
            if text and not is_thought:
                json_messages.append(
                    {
                        "type": "agent_text",
                        "timestamp": ts,
                        "text": text,
                        "partial": bool(getattr(event, "partial", False)),
                    }
                )
                if "call 911 right now" in text.lower():
                    json_messages.append(
                        {
                            "type": "life_safety_alert",
                            "timestamp": ts,
                            "trigger": "coordinator_911_directive",
                            "directive": "Please move to a safe distance and call 911 right now — this is an active life-safety emergency.",
                        }
                    )

    if getattr(event, "turn_complete", False):
        json_messages.append(
            {
                "type": "turn_complete",
                "timestamp": ts,
            }
        )

    return audio_chunks, json_messages


def _annotate_tool_timings(
    messages: list[dict[str, Any]],
    tool_start_times: dict[str, float],
) -> None:
    """Attach honest server-measured duration_ms, verified, and fallback flags to tool_result events."""
    now = time.perf_counter()
    for msg in messages:
        msg_type = msg.get("type")
        if msg_type == "tool_call":
            key = str(msg.get("tool_call_id") or "")
            if key:
                tool_start_times[key] = now
            tool_name = str(msg.get("tool_name") or "")
            if tool_name:
                tool_start_times[f"name:{tool_name}"] = now
        elif msg_type == "tool_result":
            key = str(msg.get("tool_call_id") or "")
            tool_name = str(msg.get("tool_name") or "")
            started = tool_start_times.pop(key, None) if key else None
            if started is None and tool_name:
                started = tool_start_times.pop(f"name:{tool_name}", None)
            if "duration_ms" not in msg and started is not None:
                msg["duration_ms"] = max(1, int(round((now - started) * 1000)))
            resp = msg.get("response")
            is_error = isinstance(resp, dict) and resp.get("status") == "error"
            is_fallback = isinstance(resp, dict) and resp.get("mode") in {"nyc_corridor_fallback", "gps_street_grid"}
            msg.setdefault("fallback", is_fallback)
            msg.setdefault("verified", (not is_error) and (not is_fallback))


def _build_demo_user_content(scenario: dict[str, Any]) -> types.Content:
    parts: list[types.Part] = []
    img_bytes = load_scenario_image_bytes(scenario["id"])
    if img_bytes:
        parts.append(types.Part.from_bytes(data=img_bytes, mime_type="image/jpeg"))
    parts.append(types.Part(text=scenario["prompt"]))
    return types.Content(role="user", parts=parts)


def _demo_model_candidates() -> list[str]:
    primary = get_demo_model()
    candidates = [primary]
    for fb in FALLBACK_DEMO_MODELS:
        if fb != primary:
            candidates.append(fb)
    return candidates


def _get_runner_for_demo_model(model_name: str) -> Runner:
    if model_name == get_demo_model():
        return demo_runner
    return Runner(
        app_name=DEMO_APP_NAME,
        agent=build_demo_coordinator(model=model_name),
        session_service=session_service,
        auto_create_session=True,
    )


@app.get("/health")
@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "mamdani-signal",
        "live_model": get_live_model(),
        "demo_model": get_demo_model(),
        "gemini_api_key_configured": _has_gemini_api_key(),
        "google_maps_api_key_configured": bool(os.getenv("GOOGLE_MAPS_API_KEY", "").strip()),
        "nyc_app_token_configured": bool(os.getenv("NYC_APP_TOKEN", "").strip()),
        "demo_scenarios": list(DEMO_SCENARIOS.keys()),
    }


@app.get("/api/scenarios")
async def list_scenarios() -> dict[str, Any]:
    return {
        "scenarios": [
            {
                "id": sc["id"],
                "title": sc["title"],
                "subtitle": sc["subtitle"],
                "borough": sc["borough"],
                "mobility_profile": sc["mobility_profile"],
                "hazard_type": sc["hazard_type"],
                "location_query": sc["location_query"],
                "latitude": sc["latitude"],
                "longitude": sc["longitude"],
                "image_url": sc["image_url"],
                "resident_quote": sc["resident_quote"],
                "barge_in_prompt": sc["barge_in_prompt"],
                "barge_in_label": sc["barge_in_label"],
            }
            for sc in DEMO_SCENARIOS.values()
        ]
    }


@app.post("/api/demo/{scenario_id}")
async def run_demo_scenario(
    scenario_id: str,
    stream: bool = Query(default=False, description="Stream ADK events live as NDJSON"),
) -> Any:
    """Execute one of the 3 NYC Field Walk scenarios via multimodal Gemini + parallel ADK.

    Attaches the curated street-corner JPEG frame directly into Gemini for real
    visual hazard inspection, runs Detour + NYC 311 (`erm2-nwe9`) concurrently,
    and automatically retries / fails over on transient Gemini 503/429 errors.
    """
    scenario = DEMO_SCENARIOS.get(scenario_id)
    if not scenario:
        raise HTTPException(
            status_code=404,
            detail=f"Unknown scenario '{scenario_id}'. Available: {list(DEMO_SCENARIOS.keys())}",
        )

    if not _has_gemini_api_key():
        raise HTTPException(
            status_code=503,
            detail="GOOGLE_API_KEY is not configured on the backend server. Set GOOGLE_API_KEY in backend/.env.",
        )

    user_id = "demo-judge"
    base_session_id = f"demo-{scenario_id}-{uuid.uuid4().hex[:8]}"
    user_content = _build_demo_user_content(scenario)

    started_event = {
        "type": "demo_started",
        "timestamp": _utc_now(),
        "session_id": base_session_id,
        "model": get_demo_model(),
        "scenario_id": scenario["id"],
        "title": f"{scenario['title']} — {scenario['subtitle']}",
        "resident_quote": scenario["resident_quote"],
        "image_url": scenario["image_url"],
        "barge_in_prompt": scenario["barge_in_prompt"],
        "barge_in_label": scenario["barge_in_label"],
    }

    if stream:
        async def ndjson_generator():
            yield json.dumps(started_event) + "\n"
            queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

            async def emit_to_queue(msg: dict[str, Any]) -> None:
                await queue.put(msg)

            async def producer() -> None:
                token = set_trace_emitter(emit_to_queue)
                tool_start_times: dict[str, float] = {}
                candidates = _demo_model_candidates()
                last_exc: Exception | None = None
                try:
                    for idx, model_name in enumerate(candidates):
                        attempt_session_id = f"{base_session_id}-m{idx}"
                        await session_service.create_session(
                            app_name=DEMO_APP_NAME,
                            user_id=user_id,
                            session_id=attempt_session_id,
                        )
                        runner = _get_runner_for_demo_model(model_name)
                        try:
                            async for event in runner.run_async(
                                user_id=user_id,
                                session_id=attempt_session_id,
                                new_message=user_content,
                            ):
                                _, messages = _extract_adk_events_payloads(event)
                                _annotate_tool_timings(messages, tool_start_times)
                                for msg in messages:
                                    if msg["type"] in {
                                        "tool_call",
                                        "tool_result",
                                        "agent_text",
                                        "life_safety_alert",
                                        "error",
                                    }:
                                        await queue.put(msg)
                            last_exc = None
                            break
                        except Exception as exc:
                            last_exc = exc
                            if _is_transient_gemini_error(exc) and idx + 1 < len(candidates):
                                logger.warning(
                                    "Transient Gemini error on %s (%s); failing over to %s",
                                    model_name,
                                    exc,
                                    candidates[idx + 1],
                                )
                                await asyncio.sleep(0.6)
                                continue
                            raise
                    if last_exc is not None:
                        raise last_exc
                except Exception as exc:
                    logger.exception("Streaming demo scenario '%s' failed", scenario_id)
                    code = "MODEL_UNAVAILABLE" if _is_transient_gemini_error(exc) else "DEMO_STREAM_ERROR"
                    await queue.put(
                        {
                            "type": "error",
                            "timestamp": _utc_now(),
                            "code": code,
                            "message": str(exc),
                        }
                    )
                finally:
                    reset_trace_emitter(token)
                    await queue.put({"type": "turn_complete", "timestamp": _utc_now()})
                    await queue.put(None)

            prod_task = asyncio.create_task(producer())
            try:
                while True:
                    item = await queue.get()
                    if item is None:
                        break
                    yield json.dumps(item, default=str) + "\n"
            finally:
                if not prod_task.done():
                    prod_task.cancel()
                await asyncio.gather(prod_task, return_exceptions=True)

        return StreamingResponse(ndjson_generator(), media_type="application/x-ndjson")

    # Non-streaming JSON contract (with automatic 503 failover)
    trace_events: list[dict[str, Any]] = [started_event]
    tool_start_times: dict[str, float] = {}
    artifacts: dict[str, Any] = {
        "detour": None,
        "audit_311": None,
        "escalation": None,
    }
    reply_segments: list[str] = []
    used_model = get_demo_model()

    async def collect_subtool_event(msg: dict[str, Any]) -> None:
        msg_type = msg.get("type")
        if msg_type in {"tool_call", "tool_result", "life_safety_alert", "error"}:
            trace_events.append(msg)
        if msg_type == "tool_result" and msg.get("artifact_kind"):
            artifacts[msg["artifact_kind"]] = msg.get("response")

    token = set_trace_emitter(collect_subtool_event)
    try:
        candidates = _demo_model_candidates()
        last_exc: Exception | None = None
        for idx, model_name in enumerate(candidates):
            used_model = model_name
            attempt_session_id = f"{base_session_id}-u{idx}"
            await session_service.create_session(
                app_name=DEMO_APP_NAME,
                user_id=user_id,
                session_id=attempt_session_id,
            )
            runner = _get_runner_for_demo_model(model_name)
            try:
                async for event in runner.run_async(
                    user_id=user_id,
                    session_id=attempt_session_id,
                    new_message=user_content,
                ):
                    _, messages = _extract_adk_events_payloads(event)
                    _annotate_tool_timings(messages, tool_start_times)
                    for msg in messages:
                        msg_type = msg["type"]
                        if msg_type in {"tool_call", "tool_result", "life_safety_alert", "error"}:
                            trace_events.append(msg)
                        if msg_type == "tool_result" and msg.get("artifact_kind"):
                            artifacts[msg["artifact_kind"]] = msg.get("response")
                        elif msg_type == "composite_triage_result" and isinstance(msg.get("response"), dict):
                            comp = msg["response"]
                            for k in ("detour", "audit_311", "escalation"):
                                if comp.get(k) is not None and artifacts[k] is None:
                                    artifacts[k] = comp[k]
                        if msg_type == "agent_text" and not msg.get("partial"):
                            reply_segments.append(msg["text"])
                last_exc = None
                break
            except Exception as exc:
                last_exc = exc
                if _is_transient_gemini_error(exc) and idx + 1 < len(candidates):
                    logger.warning("Unary demo failover %s -> %s (%s)", model_name, candidates[idx + 1], exc)
                    trace_events = [started_event]
                    artifacts = {"detour": None, "audit_311": None, "escalation": None}
                    reply_segments = []
                    await asyncio.sleep(0.6)
                    continue
                raise
        if last_exc is not None:
            raise last_exc
    except Exception as exc:
        logger.exception("Demo scenario '%s' failed", scenario_id)
        raise HTTPException(
            status_code=502,
            detail=f"Gemini ADK live execution failed: {exc}",
        ) from exc
    finally:
        reset_trace_emitter(token)

    agent_reply = "\n\n".join(seg.strip() for seg in reply_segments if seg.strip())
    trace_events.append({"type": "turn_complete", "timestamp": _utc_now()})

    return {
        "status": "ok",
        "session_id": base_session_id,
        "model": used_model,
        "scenario": {
            "id": scenario["id"],
            "title": scenario["title"],
            "subtitle": scenario["subtitle"],
            "borough": scenario["borough"],
            "mobility_profile": scenario["mobility_profile"],
            "image_url": scenario["image_url"],
            "resident_quote": scenario["resident_quote"],
            "barge_in_prompt": scenario["barge_in_prompt"],
        },
        "agent_reply": agent_reply,
        "trace_events": trace_events,
        "artifacts": artifacts,
    }


@app.websocket("/ws/live/{session_id}")
async def websocket_live_agent(websocket: WebSocket, session_id: str) -> None:
    """Bidirectional WebSocket bridging browser audio/vision/text with ADK run_live()."""
    await websocket.accept()

    if not _has_gemini_api_key():
        await websocket.send_text(
            json.dumps(
                {
                    "type": "error",
                    "timestamp": _utc_now(),
                    "code": "MISSING_API_KEY",
                    "message": "GOOGLE_API_KEY is not configured on the backend server.",
                }
            )
        )
        await websocket.close(code=1011, reason="GOOGLE_API_KEY not configured")
        return

    user_id = f"resident-{session_id[:12]}"
    existing = await session_service.get_session(
        app_name=LIVE_APP_NAME,
        user_id=user_id,
        session_id=session_id,
    )
    if not existing:
        await session_service.create_session(
            app_name=LIVE_APP_NAME,
            user_id=user_id,
            session_id=session_id,
        )

    live_request_queue = LiveRequestQueue()
    run_config = _build_live_run_config()
    ws_send_lock = asyncio.Lock()

    async def safe_send_json(payload: dict[str, Any]) -> None:
        async with ws_send_lock:
            await websocket.send_text(json.dumps(payload, default=str))

    async def safe_send_bytes(data: bytes) -> None:
        async with ws_send_lock:
            await websocket.send_bytes(data)

    await safe_send_json(
        {
            "type": "session_ready",
            "timestamp": _utc_now(),
            "session_id": session_id,
            "model": get_live_model(),
        }
    )

    async def upstream_client_to_adk() -> None:
        try:
            while True:
                message = await websocket.receive()
                if message["type"] == "websocket.disconnect":
                    break

                raw_bytes = message.get("bytes")
                if raw_bytes:
                    live_request_queue.send_realtime(
                        types.Blob(mime_type="audio/pcm;rate=16000", data=raw_bytes)
                    )
                    continue

                raw_text = message.get("text")
                if not raw_text:
                    continue

                try:
                    payload = json.loads(raw_text)
                except json.JSONDecodeError:
                    safety = detect_life_safety_emergency(raw_text)
                    if safety["is_emergency"]:
                        await safe_send_json(
                            {
                                "type": "life_safety_alert",
                                "timestamp": _utc_now(),
                                "trigger": safety["trigger"],
                                "directive": safety["directive"],
                            }
                        )
                    live_request_queue.send_content(
                        types.Content(role="user", parts=[types.Part(text=raw_text)])
                    )
                    continue

                msg_type = payload.get("type")
                if msg_type == "ping":
                    await safe_send_json({"type": "pong", "timestamp": _utc_now()})
                elif msg_type == "text":
                    text_value = str(payload.get("text") or "").strip()
                    if text_value:
                        # Deterministic 911 pre-LLM guardrail before Gemini even responds
                        safety = detect_life_safety_emergency(text_value)
                        if safety["is_emergency"]:
                            await safe_send_json(
                                {
                                    "type": "life_safety_alert",
                                    "timestamp": _utc_now(),
                                    "trigger": safety["trigger"],
                                    "directive": safety["directive"],
                                }
                            )
                        live_request_queue.send_content(
                            types.Content(role="user", parts=[types.Part(text=text_value)])
                        )
                elif msg_type == "demo":
                    scenario_id = str(payload.get("scenario_id") or "")
                    scenario = DEMO_SCENARIOS.get(scenario_id)
                    if scenario:
                        img_bytes = load_scenario_image_bytes(scenario_id)
                        await safe_send_json(
                            {
                                "type": "demo_started",
                                "timestamp": _utc_now(),
                                "scenario_id": scenario["id"],
                                "title": f"{scenario['title']} — {scenario['subtitle']}",
                                "resident_quote": scenario["resident_quote"],
                                "image_url": scenario["image_url"],
                                "barge_in_prompt": scenario["barge_in_prompt"],
                                "barge_in_label": scenario["barge_in_label"],
                                "vision_injected": bool(img_bytes),
                            }
                        )
                        # Stream real NYC street-hazard JPEG directly into Gemini Live API!
                        if img_bytes:
                            live_request_queue.send_realtime(
                                types.Blob(mime_type="image/jpeg", data=img_bytes)
                            )
                        live_request_queue.send_content(
                            types.Content(role="user", parts=[types.Part(text=scenario["prompt"])])
                        )
                    else:
                        await safe_send_json(
                            {
                                "type": "error",
                                "timestamp": _utc_now(),
                                "code": "UNKNOWN_SCENARIO",
                                "message": f"Unknown demo scenario: {scenario_id}",
                            }
                        )
                elif msg_type == "image":
                    b64_data = str(payload.get("data") or "")
                    mime_type = str(payload.get("mime_type") or "image/jpeg")
                    if b64_data:
                        try:
                            image_bytes = base64.b64decode(b64_data)
                        except ValueError:
                            continue
                        live_request_queue.send_realtime(
                            types.Blob(mime_type=mime_type, data=image_bytes)
                        )
                elif msg_type == "gps":
                    lat = payload.get("latitude")
                    lng = payload.get("longitude")
                    if lat is not None and lng is not None:
                        try:
                            lat_f = float(lat)
                            lng_f = float(lng)
                        except (TypeError, ValueError):
                            continue
                        gps_note = (
                            f"[Resident GPS Update] Current coordinates: {lat_f:.6f}, {lng_f:.6f}. "
                            "Pass these exact latitude and longitude into triage_nyc_street_hazard "
                            "so detour and 311 checks run in parallel."
                        )
                        live_request_queue.send_content(
                            types.Content(role="user", parts=[types.Part(text=gps_note)])
                        )
        except WebSocketDisconnect:
            logger.info("Client disconnected WebSocket session=%s", session_id)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Upstream WebSocket error session=%s", session_id)
        finally:
            live_request_queue.close()

    async def downstream_adk_to_client() -> None:
        tool_start_times: dict[str, float] = {}
        token = set_trace_emitter(safe_send_json)
        try:
            async for event in live_runner.run_live(
                user_id=user_id,
                session_id=session_id,
                live_request_queue=live_request_queue,
                run_config=run_config,
            ):
                audio_chunks, json_messages = _extract_adk_events_payloads(event)
                _annotate_tool_timings(json_messages, tool_start_times)
                for chunk in audio_chunks:
                    await safe_send_bytes(chunk)
                for msg in json_messages:
                    if msg["type"] == "composite_triage_result":
                        continue
                    await safe_send_json(msg)
                    if msg["type"] == "error" and msg.get("code") in {
                        "SAFETY",
                        "PROHIBITED_CONTENT",
                        "BLOCKLIST",
                        "MAX_TOKENS",
                        "CANCELLED",
                    }:
                        return
        except WebSocketDisconnect:
            logger.info("Client closed during downstream stream session=%s", session_id)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.exception("Downstream run_live error session=%s", session_id)
            code = "MODEL_UNAVAILABLE" if _is_transient_gemini_error(exc) else "LIVE_STREAM_ERROR"
            try:
                await safe_send_json(
                    {
                        "type": "error",
                        "timestamp": _utc_now(),
                        "code": code,
                        "message": str(exc),
                    }
                )
            except Exception:
                pass
        finally:
            reset_trace_emitter(token)

    upstream_task = asyncio.create_task(upstream_client_to_adk(), name=f"ws-upstream-{session_id}")
    downstream_task = asyncio.create_task(downstream_adk_to_client(), name=f"ws-downstream-{session_id}")
    try:
        done, pending = await asyncio.wait(
            {upstream_task, downstream_task},
            return_when=asyncio.FIRST_COMPLETED,
        )
        if upstream_task in done and downstream_task in pending:
            live_request_queue.close()
            await asyncio.sleep(0)
            if not downstream_task.done():
                downstream_task.cancel()
            await asyncio.gather(downstream_task, return_exceptions=True)
        elif downstream_task in done and upstream_task in pending:
            # Downstream Live API stream ended or errored: NEVER leave a zombie socket
            # swallowing client audio forever — close cleanly after flushing pending error frame.
            upstream_task.cancel()
            await asyncio.gather(upstream_task, return_exceptions=True)
            try:
                await websocket.close(code=1000, reason="Live agent stream ended")
            except Exception:
                pass
    except asyncio.CancelledError:
        logger.info("WebSocket session cancelled during teardown session=%s", session_id)
    finally:
        live_request_queue.close()
        for task in (upstream_task, downstream_task):
            if not task.done():
                task.cancel()
        try:
            await asyncio.gather(upstream_task, downstream_task, return_exceptions=True)
        except asyncio.CancelledError:
            pass
        try:
            await session_service.delete_session(
                app_name=LIVE_APP_NAME,
                user_id=user_id,
                session_id=session_id,
            )
        except Exception:
            pass


# Production Single-Origin SPA Static Mounting (when frontend/dist is built)
FRONTEND_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if FRONTEND_DIST_DIR.is_dir():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="frontend-assets")
    scenarios_dir = FRONTEND_DIST_DIR / "scenarios"
    if scenarios_dir.is_dir():
        app.mount("/scenarios", StaticFiles(directory=scenarios_dir), name="frontend-scenarios")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str) -> Any:
        if full_path in {"api", "ws"} or full_path.startswith(("api/", "ws/", "health")):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and FRONTEND_DIST_DIR in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST_DIR / "index.html")
