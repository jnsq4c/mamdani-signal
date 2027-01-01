import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AgentVoiceState,
  Audit311Artifact,
  CivicArtifacts,
  DetourArtifact,
  EscalationArtifact,
  GpsPosition,
  TraceItem,
  TranscriptEntry,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? '';

function buildWebSocketUrl(sessionId: string): string {
  if (API_BASE) {
    const wsBase = API_BASE.replace(/^http/, 'ws');
    return `${wsBase}/ws/live/${sessionId}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/live/${sessionId}`;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function summarizeToolResult(toolName: string, response: Record<string, unknown>): string {
  if (toolName === 'audit_nyc_311_history') {
    const total = Number(response.total_complaints ?? 0);
    const closed = Number(response.closed_count ?? 0);
    const cb = String(response.community_board ?? 'Unspecified');
    const cd = String(response.council_district ?? 'Unspecified');
    const chronic = response.chronic_issue_detected ? 'CHRONIC SIGNAL' : 'Verified';
    return `${chronic}: ${total} complaints in 90d (${closed} Closed) · ${cb} · ${cd}`;
  }
  if (toolName === 'geocode_and_compute_detour') {
    const intersection = String(response.intersection ?? response.resolved_address ?? 'NYC');
    const dist = Number(response.detour_distance_meters ?? 0);
    const mins = Number(response.detour_duration_minutes ?? 0);
    return `Pinned ${intersection} · Accessible bypass ~${dist}m (${mins} min)`;
  }
  if (toolName === 'generate_civic_escalation_packet') {
    const pkt = (response.intake_packet as Record<string, unknown> | undefined) ?? {};
    const brief = (response.escalation_brief as Record<string, unknown> | undefined) ?? {};
    return `Packet ${String(pkt.packet_id ?? '')} · ${String(brief.escalation_level ?? 'Compiled')}`;
  }
  return 'Tool completed';
}

export function useLiveAudio() {
  const [voiceState, setVoiceState] = useState<AgentVoiceState>('idle');
  const [wsConnected, setWsConnected] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [gps, setGps] = useState<GpsPosition | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [demoRunning, setDemoRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [traceEvents, setTraceEvents] = useState<TraceItem[]>([]);
  const [artifacts, setArtifacts] = useState<CivicArtifacts>({
    detour: null,
    audit311: null,
    escalation: null,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string>(`sig-${Math.random().toString(36).slice(2, 10)}`);

  // Audio capture refs
  const micStreamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);

  // Audio playback refs (24kHz 16-bit PCM)
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  // Camera refs
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const cameraTimerRef = useRef<number | null>(null);

  const flushPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((source) => {
      try {
        source.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
  }, []);

  const schedulePcm24kPlayback = useCallback(
    (arrayBuffer: ArrayBuffer) => {
      if (arrayBuffer.byteLength < 2) return;
      if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
        playbackCtxRef.current = new AudioContext({ sampleRate: 24000 });
      }
      const ctx = playbackCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const pcm16 = new Int16Array(arrayBuffer);
      const float32 = new Float32Array(pcm16.length);
      for (let i = 0; i < pcm16.length; i++) {
        float32[i] = pcm16[i] / 32768;
      }

      const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
      audioBuffer.copyToChannel(float32, 0);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.02, nextPlayTimeRef.current);
      nextPlayTimeRef.current = startAt + audioBuffer.duration;

      activeSourcesRef.current.add(source);
      setVoiceState('speaking');

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0) {
          setVoiceState((prev) => (prev === 'speaking' ? 'listening' : prev));
        }
      };

      source.start(startAt);
    },
    [],
  );

  const appendTranscript = useCallback(
    (role: 'user' | 'agent', text: string, finished: boolean) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      setTranscripts((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === role && !last.finished) {
          const next = [...prev];
          next[next.length - 1] = {
            ...last,
            text: finished ? cleaned : `${last.text}${text}`,
            finished,
          };
          return next;
        }
        return [
          ...prev,
          {
            id: makeId('tx'),
            role,
            text: cleaned,
            finished,
            timestamp: nowTimeLabel(),
          },
        ];
      });
    },
    [],
  );

  const handleServerJsonEvent = useCallback(
    (msg: Record<string, unknown>) => {
      const type = String(msg.type ?? '');
      const timestamp = nowTimeLabel();

      if (type === 'session_ready') {
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'session',
            timestamp,
            title: 'Gemini Live Session Connected',
            detail: `Model: ${String(msg.model ?? 'gemini-4-live')} · Bidirectional 16kHz/24kHz PCM ready`,
            status: 'info',
          },
        ]);
        return;
      }

      if (type === 'demo_started') {
        const quote = String(msg.resident_quote ?? '');
        if (quote) {
          appendTranscript('user', quote, true);
        }
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'demo',
            timestamp,
            title: `Field Walk Triggered: ${String(msg.title ?? msg.scenario_id ?? '')}`,
            detail: 'Dispatching live Gemini + Google ADK coordinator with parallel civic tools',
            status: 'info',
          },
        ]);
        setVoiceState('thinking');
        return;
      }

      if (type === 'tool_call') {
        const toolCallId = String(msg.tool_call_id ?? makeId('tc'));
        const toolName = String(msg.tool_name ?? 'tool');
        const toolLabel = String(msg.tool_label ?? toolName);
        const args = (msg.args as Record<string, unknown> | undefined) ?? {};
        setVoiceState('thinking');
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'tool',
            timestamp,
            title: toolLabel,
            detail: `Invoking ${toolName}(...)`,
            status: 'running',
            toolCallId,
            toolName,
            startedAtMs: Date.now(),
            args,
          },
        ]);
        return;
      }

      if (type === 'tool_result') {
        const toolCallId = String(msg.tool_call_id ?? '');
        const toolName = String(msg.tool_name ?? 'tool');
        const toolLabel = String(msg.tool_label ?? toolName);
        const artifactKind = String(msg.artifact_kind ?? '');
        const response = (msg.response as Record<string, unknown> | undefined) ?? {};
        const summary = summarizeToolResult(toolName, response);
        const serverDuration =
          typeof msg.duration_ms === 'number' && Number.isFinite(msg.duration_ms)
            ? Math.round(msg.duration_ms)
            : undefined;
        const verified =
          typeof msg.verified === 'boolean'
            ? msg.verified
            : String(response.status ?? 'ok').toLowerCase() === 'ok';

        setTraceEvents((prev) => {
          const idx = prev.findIndex(
            (item) =>
              item.type === 'tool' &&
              item.status === 'running' &&
              ((toolCallId && item.toolCallId === toolCallId) || item.toolName === toolName),
          );
          if (idx >= 0) {
            const copy = [...prev];
            const elapsed =
              serverDuration ??
              (copy[idx].startedAtMs ? Math.max(1, Date.now() - copy[idx].startedAtMs!) : undefined);
            copy[idx] = {
              ...copy[idx],
              status: verified ? 'done' : 'error',
              detail: summary,
              durationMs: elapsed,
              verified,
              response,
            };
            return copy;
          }
          return [
            ...prev,
            {
              id: makeId('trace'),
              type: 'tool',
              timestamp,
              title: toolLabel,
              detail: summary,
              status: verified ? 'done' : 'error',
              toolCallId,
              toolName,
              durationMs: serverDuration,
              verified,
              response,
            },
          ];
        });

        if (artifactKind === 'detour') {
          setArtifacts((prev) => ({ ...prev, detour: response as unknown as DetourArtifact }));
        } else if (artifactKind === 'audit_311') {
          setArtifacts((prev) => ({ ...prev, audit311: response as unknown as Audit311Artifact }));
        } else if (artifactKind === 'escalation') {
          setArtifacts((prev) => ({
            ...prev,
            escalation: response as unknown as EscalationArtifact,
          }));
        }
        return;
      }

      if (type === 'transcript') {
        const role = msg.role === 'user' ? 'user' : 'agent';
        appendTranscript(role, String(msg.text ?? ''), Boolean(msg.finished));
        return;
      }

      if (type === 'agent_text') {
        const text = String(msg.text ?? '');
        if (text.trim()) {
          appendTranscript('agent', text, !Boolean(msg.partial));
        }
        return;
      }

      if (type === 'interrupted') {
        flushPlayback();
        setVoiceState('interrupted');
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'interrupted',
            timestamp,
            title: 'Barge-In Detected',
            detail: 'Flushed agent playback queue — listening to resident interruption',
            status: 'info',
          },
        ]);
        window.setTimeout(() => {
          setVoiceState((prev) => (prev === 'interrupted' ? 'listening' : prev));
        }, 900);
        return;
      }

      if (type === 'turn_complete') {
        setDemoRunning(false);
        setVoiceState((prev) => {
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            return activeSourcesRef.current.size > 0 ? 'speaking' : 'listening';
          }
          return prev === 'error' ? 'error' : 'idle';
        });
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'complete',
            timestamp,
            title: 'Civic Verification Turn Complete',
            detail: 'Detour, 311 audit, and escalation packet synced to Field Brief',
            status: 'done',
          },
        ]);
        return;
      }

      if (type === 'error') {
        const message = String(msg.message ?? 'Unexpected error');
        setErrorMessage(message);
        setDemoRunning(false);
        setVoiceState('error');
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'error',
            timestamp,
            title: `Error (${String(msg.code ?? 'AGENT')})`,
            detail: message,
            status: 'error',
          },
        ]);
      }
    },
    [appendTranscript, flushPlayback],
  );

  const stopCamera = useCallback(() => {
    if (cameraTimerRef.current !== null) {
      window.clearInterval(cameraTimerRef.current);
      cameraTimerRef.current = null;
    }
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    if (videoElRef.current) {
      videoElRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const stopVoiceSession = useCallback(() => {
    flushPlayback();
    stopCamera();

    workletNodeRef.current?.disconnect();
    workletNodeRef.current = null;
    if (captureCtxRef.current && captureCtxRef.current.state !== 'closed') {
      void captureCtxRef.current.close();
    }
    captureCtxRef.current = null;

    micStreamRef.current?.getTracks().forEach((track) => track.stop());
    micStreamRef.current = null;

    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }

    setMicActive(false);
    setWsConnected(false);
    setAudioLevel(0);
    setVoiceState('idle');
  }, [flushPlayback, stopCamera]);

  const startVoiceSession = useCallback(async () => {
    setErrorMessage(null);
    setVoiceState('connecting');

    sessionIdRef.current = `sig-${Math.random().toString(36).slice(2, 10)}`;
    const ws = new WebSocket(buildWebSocketUrl(sessionIdRef.current));
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    ws.onopen = async () => {
      setWsConnected(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        micStreamRef.current = stream;

        const audioCtx = new AudioContext({ sampleRate: 16000 });
        captureCtxRef.current = audioCtx;
        await audioCtx.audioWorklet.addModule('/pcm-processor.js');

        const source = audioCtx.createMediaStreamSource(stream);
        const worklet = new AudioWorkletNode(audioCtx, 'pcm-16k-processor');
        workletNodeRef.current = worklet;

        worklet.port.onmessage = (event: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
          const { pcm, rms } = event.data;
          setAudioLevel(Math.min(1, rms * 5.5));
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(pcm);
          }
        };

        source.connect(worklet);
        setMicActive(true);
        setVoiceState('listening');

        if (gps) {
          ws.send(JSON.stringify({ type: 'gps', latitude: gps.latitude, longitude: gps.longitude }));
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? `Microphone unavailable (${err.message}). You can still use text input or 1-Click Field Walk demos.`
            : 'Microphone permission denied.';
        setErrorMessage(msg);
        setMicActive(false);
        setVoiceState('listening');
      }
    };

    ws.onmessage = (event: MessageEvent) => {
      if (event.data instanceof ArrayBuffer) {
        schedulePcm24kPlayback(event.data);
        return;
      }
      if (typeof event.data === 'string') {
        try {
          const parsed = JSON.parse(event.data) as Record<string, unknown>;
          handleServerJsonEvent(parsed);
        } catch {
          // Ignore malformed text frame
        }
      }
    };

    ws.onerror = () => {
      setErrorMessage('Could not connect to Mamdani Signal live backend WebSocket.');
      setVoiceState('error');
    };

    ws.onclose = () => {
      setWsConnected(false);
      setMicActive(false);
      setAudioLevel(0);
      setVoiceState((prev) => (prev === 'error' ? 'error' : 'idle'));
    };
  }, [gps, handleServerJsonEvent, schedulePcm24kPlayback]);

  const sendCameraSnapshot = useCallback(() => {
    const video = videoElRef.current;
    const ws = wsRef.current;
    if (!video || !ws || ws.readyState !== WebSocket.OPEN || video.videoWidth === 0) {
      return;
    }
    const canvas = document.createElement('canvas');
    const maxW = 512;
    const scale = Math.min(1, maxW / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    const base64 = dataUrl.split(',')[1];
    if (base64) {
      ws.send(JSON.stringify({ type: 'image', mime_type: 'image/jpeg', data: base64 }));
    }
  }, []);

  const toggleCamera = useCallback(async () => {
    if (cameraActive) {
      stopCamera();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      cameraStreamRef.current = stream;
      if (videoElRef.current) {
        videoElRef.current.srcObject = stream;
        await videoElRef.current.play();
      }
      setCameraActive(true);
      cameraTimerRef.current = window.setInterval(() => {
        sendCameraSnapshot();
      }, 1500);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? `Camera unavailable: ${err.message}` : 'Camera permission denied.',
      );
    }
  }, [cameraActive, sendCameraSnapshot, stopCamera]);

  const attachGps = useCallback(() => {
    if (!navigator.geolocation) {
      setErrorMessage('Browser geolocation is unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: GpsPosition = {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        };
        setGps(next);
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'gps',
              latitude: next.latitude,
              longitude: next.longitude,
            }),
          );
        }
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'session',
            timestamp: nowTimeLabel(),
            title: 'GPS Coordinates Locked',
            detail: `${next.latitude}, ${next.longitude} (±${next.accuracy ?? 0}m)`,
            status: 'info',
          },
        ]);
      },
      (err) => {
        setErrorMessage(`GPS unavailable (${err.message}). Use 1-Click Field Walk or speak your intersection.`);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }, []);

  const sendTextMessage = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        appendTranscript('user', cleaned, true);
        wsRef.current.send(JSON.stringify({ type: 'text', text: cleaned }));
        setVoiceState('thinking');
      } else {
        setErrorMessage('Start a Live Voice Session first, or click a 1-Click Field Walk scenario above.');
      }
    },
    [appendTranscript],
  );

  const runDemoScenario = useCallback(
    async (scenarioId: string) => {
      setErrorMessage(null);
      setActiveScenarioId(scenarioId);
      setArtifacts({ detour: null, audit311: null, escalation: null });
      setTraceEvents([]);
      setTranscripts([]);

      // If live WebSocket voice session is open, inject scenario directly into Gemini Live API!
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        setDemoRunning(true);
        wsRef.current.send(JSON.stringify({ type: 'demo', scenario_id: scenarioId }));
        return;
      }

      // Otherwise run streaming HTTP POST /api/demo/{scenarioId}?stream=true (zero mic/GPS needed)
      setDemoRunning(true);
      setVoiceState('thinking');
      try {
        const resp = await fetch(`${API_BASE}/api/demo/${encodeURIComponent(scenarioId)}?stream=true`, {
          method: 'POST',
        });

        if (!resp.ok) {
          let detail = `Server returned HTTP ${resp.status}`;
          try {
            const errJson = (await resp.json()) as { detail?: string };
            if (errJson.detail) detail = errJson.detail;
          } catch {
            // Keep default status text
          }
          throw new Error(detail);
        }

        if (!resp.body) {
          throw new Error('Streaming response body unavailable');
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const evt = JSON.parse(trimmed) as Record<string, unknown>;
              handleServerJsonEvent(evt);
            } catch {
              // Skip malformed chunk
            }
          }
        }
        buffer += decoder.decode();
        const trailing = buffer.trim();
        if (trailing) {
          try {
            const evt = JSON.parse(trailing) as Record<string, unknown>;
            handleServerJsonEvent(evt);
          } catch {
            // Skip malformed trailing chunk
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to run demo scenario.';
        setErrorMessage(message);
        setVoiceState('error');
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'error',
            timestamp: nowTimeLabel(),
            title: 'Field Walk Demo Error',
            detail: message,
            status: 'error',
          },
        ]);
      } finally {
        setDemoRunning(false);
      }
    },
    [handleServerJsonEvent],
  );

  useEffect(() => {
    return () => {
      stopVoiceSession();
      if (playbackCtxRef.current && playbackCtxRef.current.state !== 'closed') {
        void playbackCtxRef.current.close();
      }
    };
  }, [stopVoiceSession]);

  return {
    voiceState,
    wsConnected,
    micActive,
    cameraActive,
    audioLevel,
    gps,
    activeScenarioId,
    demoRunning,
    errorMessage,
    transcripts,
    traceEvents,
    artifacts,
    videoElRef,
    startVoiceSession,
    stopVoiceSession,
    toggleCamera,
    sendCameraSnapshot,
    attachGps,
    sendTextMessage,
    runDemoScenario,
    clearError: () => setErrorMessage(null),
  };
}
