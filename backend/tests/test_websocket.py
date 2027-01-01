"""WebSocket /ws/live/{session_id} lifecycle, deterministic 911 alert, error handling, and cleanup tests."""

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


def test_websocket_deterministic_911_alert_and_clean_disconnect(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify deterministic life_safety_alert fires immediately before LLM even responds."""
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

        ws.send_json({"type": "ping"})
        pong = ws.receive_json()
        assert pong["type"] == "pong"

        # Deterministic pre-LLM 911 alert must fire immediately!
        ws.send_json({"type": "text", "text": "I smell gas and see sparking downed wires!"})
        alert = ws.receive_json()
        assert alert["type"] == "life_safety_alert"
        assert "911" in alert["directive"]

        ws.send_json({"type": "demo", "scenario_id": "nonexistent-scenario"})
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "UNKNOWN_SCENARIO"

    assert lifecycle_state["run_live_started"] is True
    assert lifecycle_state["queue_closed"] is True
    assert lifecycle_state["run_live_exited"] is True


def test_websocket_downstream_exit_closes_socket_no_zombie(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """If downstream run_live crashes/exits first, server must close WS cleanly (no zombie)."""
    monkeypatch.setenv("GOOGLE_API_KEY", "test-ws-zombie-key")

    async def crashing_run_live(**kwargs: Any) -> AsyncIterator[Any]:
        raise RuntimeError("503 UNAVAILABLE upstream test error")
        if False:
            yield None

    monkeypatch.setattr(main.live_runner, "run_live", crashing_run_live)

    with client.websocket_connect("/ws/live/test-no-zombie") as ws:
        ready = ws.receive_json()
        assert ready["type"] == "session_ready"
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "MODEL_UNAVAILABLE"
        with pytest.raises(WebSocketDisconnect):
            ws.receive_text()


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
