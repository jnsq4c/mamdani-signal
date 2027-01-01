"""WebSocket /ws/live/{session_id} lifecycle, error handling, and cleanup tests."""

from __future__ import annotations

import asyncio
from typing import Any, AsyncIterator

from fastapi.testclient import TestClient
from google.adk.agents.run_config import StreamingMode
import pytest
from starlette.websockets import WebSocketDisconnect

import main
from main import _build_live_run_config, app

client = TestClient(app)


def test_live_run_config_validity() -> None:
    """Verify ADK RunConfig for Gemini Live API is validly constructed."""
    cfg = _build_live_run_config()
    assert cfg.streaming_mode == StreamingMode.BIDI
    assert cfg.response_modalities
    assert any(str(m).endswith("AUDIO") for m in cfg.response_modalities)
    assert cfg.speech_config is not None
    assert cfg.speech_config.voice_config is not None
    assert cfg.speech_config.voice_config.prebuilt_voice_config is not None
    assert cfg.speech_config.voice_config.prebuilt_voice_config.voice_name == "Aoede"
    assert cfg.input_audio_transcription is not None
    assert cfg.output_audio_transcription is not None
    assert cfg.session_resumption is not None


def test_websocket_missing_api_key_closes_1011(monkeypatch: pytest.MonkeyPatch) -> None:
    """Missing Gemini API key must emit MISSING_API_KEY error payload and close with code 1011."""
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    with client.websocket_connect("/ws/live/test-no-key") as ws:
        payload = ws.receive_json()
        assert payload["type"] == "error"
        assert payload["code"] == "MISSING_API_KEY"
        assert "GOOGLE_API_KEY" in payload["message"]

        with pytest.raises(WebSocketDisconnect) as exc_info:
            ws.receive_text()
        assert exc_info.value.code == 1011


def test_websocket_lifecycle_ping_unknown_demo_and_clean_disconnect(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify connect -> session_ready -> ping/pong -> unknown demo error -> clean disconnect."""
    monkeypatch.setenv("GOOGLE_API_KEY", "test-ws-lifecycle-key")

    lifecycle_state: dict[str, Any] = {
        "run_live_started": False,
        "run_live_exited": False,
        "queue_closed": False,
    }

    async def fake_run_live(
        *,
        user_id: str,
        session_id: str,
        live_request_queue: Any,
        run_config: Any,
    ) -> AsyncIterator[Any]:
        lifecycle_state["run_live_started"] = True
        lifecycle_state["run_config"] = run_config
        orig_close = live_request_queue.close

        def tracked_close() -> None:
            lifecycle_state["queue_closed"] = True
            orig_close()

        live_request_queue.close = tracked_close
        try:
            # Wait for queue messages until closed (matching real ADK LiveRequestQueue semantics)
            while True:
                req = await live_request_queue.get()
                if getattr(req, "close", False):
                    break
            if False:
                yield None
        finally:
            lifecycle_state["run_live_exited"] = True

    monkeypatch.setattr(main.live_runner, "run_live", fake_run_live)

    with client.websocket_connect("/ws/live/test-lifecycle-1") as ws:
        ready = ws.receive_json()
        assert ready["type"] == "session_ready"
        assert ready["session_id"] == "test-lifecycle-1"
        assert ready["model"]

        ws.send_json({"type": "ping"})
        pong = ws.receive_json()
        assert pong["type"] == "pong"
        assert pong["timestamp"]

        ws.send_json({"type": "demo", "scenario_id": "nonexistent-scenario"})
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "UNKNOWN_SCENARIO"
        assert "nonexistent-scenario" in err["message"]

    # After context exits (client disconnect), run_live and queue must have cleaned up cleanly
    assert lifecycle_state["run_live_started"] is True
    assert lifecycle_state["queue_closed"] is True
    assert lifecycle_state["run_live_exited"] is True
    assert lifecycle_state["run_config"].streaming_mode == StreamingMode.BIDI


def test_websocket_disconnect_cancels_stalled_downstream_task(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify even a stalled run_live stream is cleanly cancelled on client disconnect."""
    monkeypatch.setenv("GOOGLE_API_KEY", "test-ws-cancel-key")
    cancelled_flag = {"cancelled": False}

    async def stalled_run_live(**kwargs: Any) -> AsyncIterator[Any]:
        try:
            await asyncio.sleep(30)
            if False:
                yield None
        except asyncio.CancelledError:
            cancelled_flag["cancelled"] = True
            raise

    monkeypatch.setattr(main.live_runner, "run_live", stalled_run_live)

    with client.websocket_connect("/ws/live/test-stalled-disconnect") as ws:
        ready = ws.receive_json()
        assert ready["type"] == "session_ready"

    assert cancelled_flag["cancelled"] is True
