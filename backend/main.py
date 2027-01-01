"""FastAPI server for Mamdani Signal (Voice-First NYC Civic Field Agent).

Exposes:
  - WS   /ws/live/{session_id}    : Bidirectional Gemini Live API + Google ADK streaming
                                    (16kHz PCM audio in, 24kHz PCM audio out, camera JPEG frames,
                                    interruption signals, and real-time JSON Agent Trace events)
  - POST /api/demo/{scenario_id}  : 1-Click "Simulate Field Walk" endpoint running the live
                                    Google ADK + Gemini API agent loop for judges without mic/GPS
  - GET  /api/scenarios           : Metadata for the 3 preloaded NYC field scenarios
  - GET  /api/health              : Health & runtime configuration check
"""

from __future__ import annotations

import asyncio
import base64
from datetime import datetime, timezone
import json
import logging
import os
import time
from typing import Any
import uuid

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from google.adk.agents import LiveRequestQueue
from google.adk.agents.run_config import RunConfig, StreamingMode
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from agents.coordinator import (
    DEMO_SCENARIOS,
    build_demo_coordinator,
    build_live_coordinator,
    get_demo_model,
    get_live_model,
)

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
    "geocode_and_compute_detour": "Google Maps Geocode & Accessible Detour",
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
    description="Voice-First NYC Civic Field Agent powered by Gemini Live API & Google ADK",
    version="0.1.0",
)

cors_origins_raw = os.getenv("CORS_ORIGINS", "*").strip()
cors_origins = [origin.strip() for origin in cors_origins_raw.split(",") if origin.strip()] or ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _has_gemini_api_key() -> bool:
    return bool((os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY") or "").strip())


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
    """Attach server-measured duration_ms and verified flag to tool_result events."""
    now = time.perf_counter()
    for msg in messages:
        msg_type = msg.get("type")
        if msg_type == "tool_call":
            key = str(msg.get("tool_call_id") or msg.get("tool_name") or "")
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
            if started is not None:
                msg["duration_ms"] = max(1, int(round((now - started) * 1000)))
            resp = msg.get("response")
            msg["verified"] = not (isinstance(resp, dict) and resp.get("status") == "error")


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
                "resident_quote": sc["resident_quote"],
            }
            for sc in DEMO_SCENARIOS.values()
        ]
    }


@app.post("/api/demo/{scenario_id}")
async def run_demo_scenario(
    scenario_id: str,
    stream: bool = Query(default=False, description="Stream ADK events live as NDJSON"),
) -> Any:
    """Execute one of the 3 preloaded NYC Field Walk scenarios via live Gemini + Google ADK.

    Allows judges to trigger the complete live Gemini API + ADK tool-calling pipeline
    (Google Maps detour + live NYC 311 erm2-nwe9 audit + Pydantic escalation brief)
    with a single click and zero mic or GPS permissions.
    Pass `?stream=true` to stream each ADK tool call and result live as NDJSON.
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
    session_id = f"demo-{scenario_id}-{uuid.uuid4().hex[:8]}"

    await session_service.create_session(
        app_name=DEMO_APP_NAME,
        user_id=user_id,
        session_id=session_id,
    )

    started_event = {
        "type": "demo_started",
        "timestamp": _utc_now(),
        "session_id": session_id,
        "model": get_demo_model(),
        "scenario_id": scenario["id"],
        "title": f"{scenario['title']} — {scenario['subtitle']}",
        "resident_quote": scenario["resident_quote"],
    }

    user_content = types.Content(
        role="user",
        parts=[types.Part(text=scenario["prompt"])],
    )

    if stream:
        async def ndjson_generator():
            tool_start_times: dict[str, float] = {}
            yield json.dumps(started_event) + "\n"
            try:
                async for event in demo_runner.run_async(
                    user_id=user_id,
                    session_id=session_id,
                    new_message=user_content,
                ):
                    _, messages = _extract_adk_events_payloads(event)
                    _annotate_tool_timings(messages, tool_start_times)
                    for msg in messages:
                        if msg["type"] in {"tool_call", "tool_result", "agent_text", "error"}:
                            yield json.dumps(msg, default=str) + "\n"
            except Exception as exc:
                logger.exception("Streaming demo scenario '%s' failed", scenario_id)
                yield json.dumps(
                    {
                        "type": "error",
                        "timestamp": _utc_now(),
                        "code": "DEMO_STREAM_ERROR",
                        "message": str(exc),
                    }
                ) + "\n"
            finally:
                yield json.dumps({"type": "turn_complete", "timestamp": _utc_now()}) + "\n"

        return StreamingResponse(ndjson_generator(), media_type="application/x-ndjson")

    trace_events: list[dict[str, Any]] = [started_event]
    tool_start_times: dict[str, float] = {}
    artifacts: dict[str, Any] = {
        "detour": None,
        "audit_311": None,
        "escalation": None,
    }
    reply_segments: list[str] = []

    try:
        async for event in demo_runner.run_async(
            user_id=user_id,
            session_id=session_id,
            new_message=user_content,
        ):
            _, messages = _extract_adk_events_payloads(event)
            _annotate_tool_timings(messages, tool_start_times)
            for msg in messages:
                msg_type = msg["type"]
                if msg_type in {"tool_call", "tool_result", "error"}:
                    trace_events.append(msg)
                if msg_type == "tool_result" and msg.get("artifact_kind"):
                    artifacts[msg["artifact_kind"]] = msg.get("response")
                if msg_type == "agent_text" and not msg.get("partial"):
                    reply_segments.append(msg["text"])
    except Exception as exc:
        logger.exception("Demo scenario '%s' failed", scenario_id)
        raise HTTPException(
            status_code=502,
            detail=f"Gemini ADK live execution failed: {exc}",
        ) from exc

    agent_reply = "\n\n".join(seg.strip() for seg in reply_segments if seg.strip())
    trace_events.append(
        {
            "type": "turn_complete",
            "timestamp": _utc_now(),
        }
    )

    return {
        "status": "ok",
        "session_id": session_id,
        "model": get_demo_model(),
        "scenario": {
            "id": scenario["id"],
            "title": scenario["title"],
            "subtitle": scenario["subtitle"],
            "borough": scenario["borough"],
            "mobility_profile": scenario["mobility_profile"],
            "resident_quote": scenario["resident_quote"],
        },
        "agent_reply": agent_reply,
        "trace_events": trace_events,
        "artifacts": artifacts,
    }


@app.websocket("/ws/live/{session_id}")
async def websocket_live_agent(websocket: WebSocket, session_id: str) -> None:
    """Bidirectional WebSocket bridging browser audio/camera/text with ADK run_live()."""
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

    await websocket.send_text(
        json.dumps(
            {
                "type": "session_ready",
                "timestamp": _utc_now(),
                "session_id": session_id,
                "model": get_live_model(),
            }
        )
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
                    live_request_queue.send_content(
                        types.Content(role="user", parts=[types.Part(text=raw_text)])
                    )
                    continue

                msg_type = payload.get("type")
                if msg_type == "ping":
                    await websocket.send_text(json.dumps({"type": "pong", "timestamp": _utc_now()}))
                elif msg_type == "text":
                    text_value = str(payload.get("text") or "").strip()
                    if text_value:
                        live_request_queue.send_content(
                            types.Content(role="user", parts=[types.Part(text=text_value)])
                        )
                elif msg_type == "demo":
                    scenario_id = str(payload.get("scenario_id") or "")
                    scenario = DEMO_SCENARIOS.get(scenario_id)
                    if scenario:
                        await websocket.send_text(
                            json.dumps(
                                {
                                    "type": "demo_started",
                                    "timestamp": _utc_now(),
                                    "scenario_id": scenario["id"],
                                    "title": f"{scenario['title']} — {scenario['subtitle']}",
                                    "resident_quote": scenario["resident_quote"],
                                }
                            )
                        )
                        live_request_queue.send_content(
                            types.Content(role="user", parts=[types.Part(text=scenario["prompt"])])
                        )
                    else:
                        await websocket.send_text(
                            json.dumps(
                                {
                                    "type": "error",
                                    "timestamp": _utc_now(),
                                    "code": "UNKNOWN_SCENARIO",
                                    "message": f"Unknown demo scenario: {scenario_id}",
                                }
                            )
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
                            "Use these coordinates if the resident describes a hazard right here."
                        )
                        live_request_queue.send_content(
                            types.Content(role="user", parts=[types.Part(text=gps_note)])
                        )
        except WebSocketDisconnect:
            logger.info("Client disconnected WebSocket session=%s", session_id)
        except Exception:
            logger.exception("Upstream WebSocket error session=%s", session_id)
        finally:
            live_request_queue.close()

    async def downstream_adk_to_client() -> None:
        tool_start_times: dict[str, float] = {}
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
                    await websocket.send_bytes(chunk)
                for msg in json_messages:
                    await websocket.send_text(json.dumps(msg, default=str))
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
            try:
                await websocket.send_text(
                    json.dumps(
                        {
                            "type": "error",
                            "timestamp": _utc_now(),
                            "code": "LIVE_STREAM_ERROR",
                            "message": str(exc),
                        }
                    )
                )
            except Exception:
                pass

    upstream_task = asyncio.create_task(upstream_client_to_adk(), name=f"ws-upstream-{session_id}")
    downstream_task = asyncio.create_task(downstream_adk_to_client(), name=f"ws-downstream-{session_id}")
    try:
        done, pending = await asyncio.wait(
            {upstream_task, downstream_task},
            return_when=asyncio.FIRST_COMPLETED,
        )
        if upstream_task in done and downstream_task in pending:
            # Client disconnected: close ADK queue, give downstream one turn to exit cleanly,
            # then cancel immediately since the client WebSocket is already closed.
            live_request_queue.close()
            await asyncio.sleep(0)
            if not downstream_task.done():
                downstream_task.cancel()
            await asyncio.gather(downstream_task, return_exceptions=True)
        elif downstream_task in done and upstream_task in pending:
            # Downstream finished first: keep upstream open until client disconnects
            await upstream_task
    finally:
        live_request_queue.close()
        for task in (upstream_task, downstream_task):
            if not task.done():
                task.cancel()
        await asyncio.gather(upstream_task, downstream_task, return_exceptions=True)
