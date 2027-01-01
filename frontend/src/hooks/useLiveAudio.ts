import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AgentVoiceState,
  Audit311Artifact,
  CivicArtifacts,
  DemoScenario,
  DetourArtifact,
  EscalationArtifact,
  GpsPosition,
  LifeSafetyAlert,
  TraceItem,
  TranscriptEntry,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? '';

export const FALLBACK_DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'curb-cut-14th',
    title: '14th St & 6th Ave',
    subtitle: 'Blocked ADA Curb Cut',
    borough: 'Manhattan',
    mobility_profile: 'wheelchair',
    hazard_type: 'blocked curb cut',
    location_query: 'W 14th St & 6th Ave, New York, NY',
    latitude: 40.7376,
    longitude: -73.9965,
    image_url: '/scenarios/curb-cut-14th.jpg',
    resident_quote:
      'Power wheelchair at 14th St & 6th Ave in Manhattan — my path to the crosswalk is blocked.',
    barge_in_prompt:
      'Hold on — I just rolled up toward West 15th Street and ConEd has the 15th St crosswalk fenced off too! Stop and reroute me south around 14th Street instead.',
    barge_in_label: 'Interrupt: 15th St blocked!',
  },
  {
    id: 'bike-lane-atlantic',
    title: 'Atlantic Ave & 4th Ave',
    subtitle: 'Blocked Bike Lane',
    borough: 'Brooklyn',
    mobility_profile: 'cyclist',
    hazard_type: 'blocked bike lane',
    location_query: 'Atlantic Ave & 4th Ave, Brooklyn, NY',
    latitude: 40.6844,
    longitude: -73.9788,
    image_url: '/scenarios/bike-lane-atlantic.jpg',
    resident_quote:
      'Cycling eastbound on Atlantic Ave near 4th Ave in Brooklyn — my lane ahead is completely obstructed.',
    barge_in_prompt:
      'Wait — Pacific Street is backed up with a sanitation truck blocking the lane! Give me an alternate cycling bypass south of Atlantic Ave instead.',
    barge_in_label: 'Interrupt: Pacific St blocked!',
  },
  {
    id: 'sidewalk-125th',
    title: '125th St & Lenox Ave',
    subtitle: 'Sidewalk Scaffolding Hazard',
    borough: 'Harlem',
    mobility_profile: 'stroller',
    hazard_type: 'sidewalk scaffolding hazard',
    location_query: 'W 125th St & Malcolm X Blvd, New York, NY',
    latitude: 40.8079,
    longitude: -73.9455,
    image_url: '/scenarios/sidewalk-125th.jpg',
    resident_quote:
      'Pushing a double stroller on W 125th St near Malcolm X Blvd in Harlem — the sidewalk passage is severely narrowed.',
    barge_in_prompt:
      'Wait — West 126th Street has scaffolding up on that corner too! Route me south toward West 124th Street instead.',
    barge_in_label: 'Interrupt: 126th St blocked!',
  },
];

// Client-side deterministic 911 mirror so emergency banners fire in 0ms even offline / WS-blocked
const CLIENT_LIFE_SAFETY_PATTERNS: Array<[string, RegExp]> = [
  ['gas_leak', /\b(smell(?:s|ing)?\s+\w*\s*gas|gas\s+(?:leak|odor|smell|fumes)|carbon monoxide)\b/i],
  ['sparking_electrical', /\b(downed\s+\w*\s*(?:wire|wires|line|lines|power)|sparking\s+\w*\s*(?:wire|wires|line|lines|pole|grate)|live\s+(?:wire|electricity)|electrocut)/i],
  ['active_fire', /\b(on fire|active fire|flames|heavy smoke|thick smoke|explosion)\b/i],
  ['collision_injury', /\b(struck by|hit by|car crash|vehicle crash|hit and run|bleeding|unconscious|unresponsive|not breathing|gunshot|stabbing|person trapped)\b/i],
];

function detectClientLifeSafety(text: string): { trigger: string; directive: string } | null {
  for (const [trigger, rx] of CLIENT_LIFE_SAFETY_PATTERNS) {
    if (rx.test(text)) {
      return {
        trigger,
        directive:
          'Please move to a safe distance and call 911 right now — this is an active life-safety emergency.',
      };
    }
  }
  return null;
}

function createAudioContextSafe(desiredSampleRate?: number): AudioContext | null {
  if (desiredSampleRate) {
    try {
      return new AudioContext({ sampleRate: desiredSampleRate });
    } catch {
      // Fall back to default hardware sample rate (Safari/iOS/Bluetooth drivers)
    }
  }
  try {
    return new AudioContext();
  } catch {
    return null;
  }
}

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
  if (response.status === 'error') {
    return String(response.error ?? 'Tool returned an error');
  }
  if (toolName === 'audit_nyc_311_history') {
    const rel = Number(response.relevant_count ?? response.street_infrastructure_count ?? 0);
    const relClosed = Number(response.relevant_closed_count ?? response.street_closed_count ?? 0);
    const noAction = Number(response.no_action_closed_count ?? 0);
    const cb = String(response.community_board ?? 'Unspecified');
    const cd = String(response.council_district ?? 'Unspecified');
    const chronic = response.chronic_issue_detected ? 'CHRONIC SIGNAL' : 'Verified';
    const noActionStr = noAction > 0 ? `, ${noAction} no-action` : '';
    return `${chronic}: ${rel} matching street/access 311s (${relClosed} Closed${noActionStr}) · ${cb} · ${cd}`;
  }
  if (toolName === 'geocode_and_compute_detour') {
    const intersection = String(response.intersection ?? response.resolved_address ?? 'NYC');
    const dist = Number(response.detour_distance_meters ?? 0);
    const mins = Number(response.detour_duration_minutes ?? 0);
    const src = response.data_source ? ` · ${String(response.data_source)}` : '';
    return `Pinned ${intersection} · Accessible bypass ~${dist}m (${mins} min)${src}`;
  }
  if (toolName === 'generate_civic_escalation_packet') {
    const pkt = (response.intake_packet as Record<string, unknown> | undefined) ?? {};
    const brief = (response.escalation_brief as Record<string, unknown> | undefined) ?? {};
    return `Packet ${String(pkt.packet_id ?? '')} · ${String(pkt.target_agency ?? '')} · ${String(brief.escalation_level ?? 'Compiled')}`;
  }
  return 'Tool completed';
}

export function useLiveAudio() {
  const [scenarios, setScenarios] = useState<DemoScenario[]>(FALLBACK_DEMO_SCENARIOS);
  const [voiceState, setVoiceState] = useState<AgentVoiceState>('idle');
  const [wsConnected, setWsConnected] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [gps, setGps] = useState<GpsPosition | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [activeVisionFrameUrl, setActiveVisionFrameUrl] = useState<string | null>(null);
  const [activeVisionCaption, setActiveVisionCaption] = useState<string>('');
  const [demoRunning, setDemoRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [lifeSafetyAlert, setLifeSafetyAlert] = useState<LifeSafetyAlert | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [traceEvents, setTraceEvents] = useState<TraceItem[]>([]);
  const [artifacts, setArtifacts] = useState<CivicArtifacts>({
    detour: null,
    audit311: null,
    escalation: null,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectTimerRef = useRef<number | null>(null);
  const demoSafetyTimerRef = useRef<number | null>(null);
  const sessionIdRef = useRef<string>(`sig-${Math.random().toString(36).slice(2, 10)}`);
  const sessionGenRef = useRef<number>(0);
  const cameraGenRef = useRef<number>(0);

  // Per-turn tool & completion tracking
  const inFlightToolCountRef = useRef<number>(0);
  const turnToolsCompletedRef = useRef<number>(0);
  const turnToolNamesRef = useRef<Set<string>>(new Set());
  const turnCompletionLoggedRef = useRef<boolean>(false);
  const turnEmergencyRef = useRef<boolean>(false);
  const activeScenarioRef = useRef<string | null>(null);
  const demoRunningRef = useRef<boolean>(false);
  const httpFallbackTriggeredRef = useRef<boolean>(false);

  const interruptedTimerRef = useRef<number | null>(null);
  const demoAbortRef = useRef<AbortController | null>(null);

  // Audio capture refs
  const micStreamRef = useRef<MediaStream | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micSilentGainRef = useRef<GainNode | null>(null);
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

  // Forward ref to HTTP fallback so WS MODEL_UNAVAILABLE can auto-failover seamlessly
  const httpFallbackFnRef = useRef<((scenarioId: string) => Promise<void>) | null>(null);

  const setDemoRunningSafe = useCallback((running: boolean) => {
    demoRunningRef.current = running;
    setDemoRunning(running);
    if (demoSafetyTimerRef.current !== null) {
      window.clearTimeout(demoSafetyTimerRef.current);
      demoSafetyTimerRef.current = null;
    }
    if (running) {
      demoSafetyTimerRef.current = window.setTimeout(() => {
        demoSafetyTimerRef.current = null;
        demoRunningRef.current = false;
        setDemoRunning(false);
      }, 22000);
    }
  }, []);

  const resetTurnTracking = useCallback(() => {
    inFlightToolCountRef.current = 0;
    turnToolsCompletedRef.current = 0;
    turnToolNamesRef.current.clear();
    turnCompletionLoggedRef.current = false;
    turnEmergencyRef.current = false;
  }, []);

  const closeOpenTranscriptBubbles = useCallback(() => {
    setTranscripts((prev) => {
      if (prev.length === 0 || prev[prev.length - 1].finished) return prev;
      const next = [...prev];
      next[next.length - 1] = {
        ...next[next.length - 1],
        text: next[next.length - 1].text.trim(),
        finished: true,
      };
      return next;
    });
  }, []);

  // Hydrate scenario catalog from live backend /api/scenarios
  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/scenarios`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { scenarios?: DemoScenario[] } | null) => {
        if (active && data?.scenarios && data.scenarios.length > 0) {
          setScenarios(data.scenarios);
        }
      })
      .catch(() => {
        // Keep FALLBACK_DEMO_SCENARIOS seamlessly
      });
    return () => {
      active = false;
    };
  }, []);

  /** Synchronously create & resume playback AudioContext inside a user click gesture (iOS Safari safe). */
  const ensurePlaybackAudioUnlocked = useCallback(() => {
    if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
      playbackCtxRef.current = createAudioContextSafe(24000);
    }
    if (playbackCtxRef.current && playbackCtxRef.current.state === 'suspended') {
      void playbackCtxRef.current.resume().catch(() => undefined);
    }
  }, []);

  const flushPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((source) => {
      try {
        source.onended = null;
        source.disconnect();
        source.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
  }, []);

  const schedulePcm24kPlayback = useCallback((arrayBuffer: ArrayBuffer) => {
    const evenByteLen = arrayBuffer.byteLength - (arrayBuffer.byteLength % 2);
    if (evenByteLen < 2) return;

    if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
      playbackCtxRef.current = createAudioContextSafe(24000);
    }
    const ctx = playbackCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const pcm16 = new Int16Array(arrayBuffer, 0, evenByteLen / 2);
    const float32 = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) {
      float32[i] = pcm16[i] / 32768;
    }

    // AudioBuffer is always tagged 24000Hz; Web Audio hardware resamples cleanly if ctx.sampleRate differs
    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = nextPlayTimeRef.current > now + 0.005 ? nextPlayTimeRef.current : now + 0.015;
    nextPlayTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    setVoiceState('speaking');

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setVoiceState((prev) =>
          prev === 'speaking'
            ? wsRef.current?.readyState === WebSocket.OPEN
              ? 'listening'
              : 'idle'
            : prev,
        );
      }
    };

    source.start(startAt);
  }, []);

  const appendTranscript = useCallback((role: 'user' | 'agent', text: string, finished: boolean) => {
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && !last.finished) {
        const next = [...prev];
        if (!text) {
          if (finished) {
            next[next.length - 1] = { ...last, text: last.text.trim(), finished: true };
            return next;
          }
          return prev;
        }
        let updatedText: string;
        if (finished) {
          const trimmedNew = text.trim();
          const trimmedPrev = last.text.trim();
          // Distinguish cumulative final transcript from incremental final delta chunk
          const isCumulative =
            trimmedPrev.length > 0 &&
            trimmedNew.length >= trimmedPrev.length &&
            trimmedNew.toLowerCase().startsWith(trimmedPrev.slice(0, Math.min(16, trimmedPrev.length)).toLowerCase());
          updatedText = isCumulative ? trimmedNew : `${last.text}${text}`.trim();
        } else {
          updatedText = `${last.text}${text}`;
        }
        next[next.length - 1] = {
          ...last,
          text: updatedText,
          finished,
        };
        return next;
      }

      if (!text || !text.trim()) return prev;
      return [
        ...prev,
        {
          id: makeId('tx'),
          role,
          text: finished ? text.trim() : text.replace(/^\s+/, ''),
          finished,
          timestamp: nowTimeLabel(),
        },
      ];
    });
  }, []);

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
            detail: `Model: ${String(msg.model ?? 'gemini-4-live')} · Bidirectional 16kHz/24kHz PCM + Vision ready`,
            status: 'info',
          },
        ]);
        return;
      }

      if (type === 'life_safety_alert') {
        turnEmergencyRef.current = true;
        setDemoRunningSafe(false);
        const trigger = String(msg.trigger ?? 'life_safety_emergency');
        const directive = String(
          msg.directive ??
            'Please move to a safe distance and call 911 right now — this is an active life-safety emergency.',
        );
        setLifeSafetyAlert({ trigger, directive, timestamp });
        setTraceEvents((prev) => {
          const alreadyLogged = prev.some(
            (ev) => ev.type === 'emergency' && ev.detail === directive,
          );
          if (alreadyLogged) return prev;
          return [
            ...prev,
            {
              id: makeId('trace'),
              type: 'emergency',
              timestamp,
              title: `911 Life-Safety Guardrail Triggered (${trigger})`,
              detail: directive,
              status: 'error',
            },
          ];
        });
        return;
      }

      if (type === 'demo_started') {
        resetTurnTracking();
        setLifeSafetyAlert(null);

        const quote = String(msg.resident_quote ?? '');
        if (quote) {
          appendTranscript('user', quote, true);
        }
        const imgUrl = msg.image_url ? String(msg.image_url) : null;
        if (imgUrl) {
          setActiveVisionFrameUrl(imgUrl);
          setActiveVisionCaption(
            `${String(msg.title ?? 'NYC Street Corner')} · Simulated Camera Frame`,
          );
        }
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'demo',
            timestamp,
            title: `Field Walk Triggered: ${String(msg.title ?? msg.scenario_id ?? '')}`,
            detail: msg.vision_injected
              ? 'Streaming simulated street JPEG + GPS into Gemini Live API for parallel civic triage'
              : 'Dispatching multimodal Gemini + parallel NYC civic tools',
            status: 'info',
          },
        ]);
        setVoiceState('thinking');
        return;
      }

      if (type === 'tool_call') {
        inFlightToolCountRef.current += 1;
        const toolCallId = String(msg.tool_call_id ?? makeId('tc'));
        const toolName = String(msg.tool_name ?? 'tool');
        const toolLabel = String(msg.tool_label ?? toolName);
        const args = (msg.args as Record<string, unknown> | undefined) ?? {};
        const parallel = Boolean(msg.parallel);
        setVoiceState('thinking');
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'tool',
            timestamp,
            title: toolLabel,
            detail: parallel
              ? `Running ${toolName}(...) concurrently`
              : `Invoking ${toolName}(...)`,
            status: 'running',
            toolCallId,
            toolName,
            parallel,
            startedAtMs: Date.now(),
            args,
          },
        ]);
        return;
      }

      if (type === 'tool_result') {
        inFlightToolCountRef.current = Math.max(0, inFlightToolCountRef.current - 1);
        turnToolsCompletedRef.current += 1;
        const toolCallId = String(msg.tool_call_id ?? '');
        const toolName = String(msg.tool_name ?? 'tool');
        turnToolNamesRef.current.add(toolName);
        const toolLabel = String(msg.tool_label ?? toolName);
        const artifactKind = String(msg.artifact_kind ?? '');
        const response = (msg.response as Record<string, unknown> | undefined) ?? {};
        const summary = summarizeToolResult(toolName, response);
        const serverDuration =
          typeof msg.duration_ms === 'number' && Number.isFinite(msg.duration_ms)
            ? Math.round(msg.duration_ms)
            : undefined;
        const modeVal = String(response.mode ?? '');
        const fallback =
          typeof msg.fallback === 'boolean'
            ? msg.fallback
            : modeVal === 'nyc_corridor_fallback' || modeVal === 'gps_street_grid';
        const isError = String(response.status ?? 'ok').toLowerCase() === 'error';
        const verified =
          typeof msg.verified === 'boolean' ? msg.verified : !isError && !fallback;
        const parallel = Boolean(msg.parallel);

        setTraceEvents((prev) => {
          const idx = prev.findIndex((item) => {
            if (item.type !== 'tool' || item.status !== 'running') return false;
            if (toolCallId) return item.toolCallId === toolCallId;
            return item.toolName === toolName;
          });
          if (idx >= 0) {
            const copy = [...prev];
            const elapsed =
              serverDuration ??
              (copy[idx].startedAtMs ? Math.max(1, Date.now() - copy[idx].startedAtMs!) : undefined);
            copy[idx] = {
              ...copy[idx],
              status: isError ? 'error' : 'done',
              detail: summary,
              durationMs: elapsed,
              verified,
              fallback,
              parallel: copy[idx].parallel || parallel,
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
              status: isError ? 'error' : 'done',
              toolCallId,
              toolName,
              durationMs: serverDuration,
              verified,
              fallback,
              parallel,
              response,
            },
          ];
        });

        if (artifactKind === 'detour') {
          setArtifacts((prev) => ({ ...prev, detour: response as unknown as DetourArtifact }));
        } else if (artifactKind === 'audit_311') {
          setArtifacts((prev) => ({ ...prev, audit311: response as unknown as Audit311Artifact }));
        } else if (artifactKind === 'escalation' && !isError && response.intake_packet && response.escalation_brief) {
          setArtifacts((prev) => ({
            ...prev,
            escalation: response as unknown as EscalationArtifact,
          }));
        }
        return;
      }

      if (type === 'transcript') {
        const role = msg.role === 'user' ? 'user' : 'agent';
        const finished = Boolean(msg.finished);
        const text = String(msg.text ?? '');
        if (role === 'user' && ((finished && text.trim()) || turnCompletionLoggedRef.current)) {
          resetTurnTracking();
        }
        appendTranscript(role, text, finished);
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
        closeOpenTranscriptBubbles();
        resetTurnTracking();
        setVoiceState('interrupted');
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'interrupted',
            timestamp,
            title: 'Barge-In Detected',
            detail: 'Flushed 24kHz audio playback immediately — listening to interruption',
            status: 'info',
          },
        ]);
        if (interruptedTimerRef.current !== null) {
          window.clearTimeout(interruptedTimerRef.current);
        }
        interruptedTimerRef.current = window.setTimeout(() => {
          interruptedTimerRef.current = null;
          setVoiceState((prev) => (prev === 'interrupted' ? 'listening' : prev));
        }, 900);
        return;
      }

      if (type === 'turn_complete') {
        closeOpenTranscriptBubbles();
        const toolsDone = inFlightToolCountRef.current === 0;
        const hasCompletedTurnWork =
          turnToolsCompletedRef.current >= 1 || turnEmergencyRef.current;

        if (toolsDone && hasCompletedTurnWork) {
          setDemoRunningSafe(false);
        }

        if (toolsDone) {
          setVoiceState((prev) => {
            if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              return activeSourcesRef.current.size > 0 ? 'speaking' : 'listening';
            }
            return prev === 'error' ? 'error' : 'idle';
          });
        }

        if (
          toolsDone &&
          !turnEmergencyRef.current &&
          turnToolsCompletedRef.current >= 1 &&
          !turnCompletionLoggedRef.current
        ) {
          turnCompletionLoggedRef.current = true;
          const isRerouteOnly =
            turnToolNamesRef.current.size === 1 &&
            turnToolNamesRef.current.has('geocode_and_compute_detour');
          setTraceEvents((prev) => [
            ...prev,
            {
              id: makeId('trace'),
              type: 'complete',
              timestamp,
              title: isRerouteOnly ? 'Barge-In Reroute Complete' : 'Civic Verification Turn Complete',
              detail: isRerouteOnly
                ? 'Updated accessible bypass synced to Field Brief'
                : 'Detour, filtered 311 audit, and grounded escalation packet synced to Field Brief',
              status: 'done',
            },
          ]);
        }
        return;
      }

      if (type === 'error') {
        const code = String(msg.code ?? 'AGENT');
        const message = String(msg.message ?? 'Unexpected error');

        // Auto-failover live WS 503 during an active 1-Click Demo run before tools finished!
        if (
          code === 'MODEL_UNAVAILABLE' &&
          demoRunningRef.current &&
          activeScenarioRef.current &&
          turnToolsCompletedRef.current === 0 &&
          !httpFallbackTriggeredRef.current &&
          httpFallbackFnRef.current
        ) {
          httpFallbackTriggeredRef.current = true;
          void httpFallbackFnRef.current(activeScenarioRef.current);
          return;
        }

        setErrorCode(code);
        setErrorMessage(
          code === 'MODEL_UNAVAILABLE'
            ? 'Gemini is experiencing brief high demand (503). Tap a Field Walk or Speak to retry.'
            : message,
        );
        setDemoRunningSafe(false);
        setVoiceState('error');
        setTraceEvents((prev) => [
          ...prev,
          {
            id: makeId('trace'),
            type: 'error',
            timestamp,
            title: `Error (${code})`,
            detail: message,
            status: 'error',
          },
        ]);
      }
    },
    [appendTranscript, closeOpenTranscriptBubbles, flushPlayback, resetTurnTracking, setDemoRunningSafe],
  );

  const stopCamera = useCallback(() => {
    cameraGenRef.current += 1;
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

  const cleanupMediaAndAudio = useCallback(() => {
    flushPlayback();
    stopCamera();

    if (interruptedTimerRef.current !== null) {
      window.clearTimeout(interruptedTimerRef.current);
      interruptedTimerRef.current = null;
    }

    micSourceRef.current?.disconnect();
    micSourceRef.current = null;
    workletNodeRef.current?.disconnect();
    workletNodeRef.current = null;
    micSilentGainRef.current?.disconnect();
    micSilentGainRef.current = null;

    if (captureCtxRef.current && captureCtxRef.current.state !== 'closed') {
      void captureCtxRef.current.close();
    }
    captureCtxRef.current = null;

    micStreamRef.current?.getTracks().forEach((track) => track.stop());
    micStreamRef.current = null;

    setMicActive(false);
    setAudioLevel(0);
  }, [flushPlayback, stopCamera]);

  const stopVoiceSession = useCallback(() => {
    sessionGenRef.current += 1;
    if (wsConnectTimerRef.current !== null) {
      window.clearTimeout(wsConnectTimerRef.current);
      wsConnectTimerRef.current = null;
    }
    demoAbortRef.current?.abort();
    demoAbortRef.current = null;

    resetTurnTracking();
    cleanupMediaAndAudio();

    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onerror = null;
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }

    setWsConnected(false);
    setDemoRunningSafe(false);
    setVoiceState('idle');
  }, [cleanupMediaAndAudio, resetTurnTracking, setDemoRunningSafe]);

  const attachMicrophoneToSocket = useCallback(async (ws: WebSocket, gen: number) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (sessionGenRef.current !== gen || ws.readyState !== WebSocket.OPEN) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      micStreamRef.current = stream;

      const audioCtx = createAudioContextSafe(16000);
      if (!audioCtx) {
        throw new Error('Web Audio API unavailable in this browser');
      }
      captureCtxRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      await audioCtx.audioWorklet.addModule('/pcm-processor.js');

      if (sessionGenRef.current !== gen || ws.readyState !== WebSocket.OPEN) {
        void audioCtx.close();
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const worklet = new AudioWorkletNode(audioCtx, 'pcm-16k-processor');
      // Zero-gain sink ensures Safari/iOS WebKit keeps AudioWorklet.process() scheduled
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;

      micSourceRef.current = source;
      workletNodeRef.current = worklet;
      micSilentGainRef.current = silentGain;

      worklet.port.onmessage = (event: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
        const { pcm, rms } = event.data;
        setAudioLevel(Math.min(1, rms * 5.5));
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(pcm);
        }
      };

      source.connect(worklet);
      worklet.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      setMicActive(true);
      setVoiceState('listening');
    } catch (err) {
      if (sessionGenRef.current !== gen || ws.readyState !== WebSocket.OPEN) return;
      const msg =
        err instanceof Error
          ? `Microphone unavailable (${err.message}). Live audio output, text input, and 1-Click Field Walk still work.`
          : 'Microphone permission denied. Live audio output and 1-Click Field Walk still work.';
      setErrorCode('MIC_UNAVAILABLE');
      setErrorMessage(msg);
      setMicActive(false);
      setVoiceState('listening');
    }
  }, []);

  /** Open `/ws/live/{session_id}` cleanly. Set `withMic=false` for zero-permission listen/demo mode. */
  const connectLiveSocket = useCallback(
    async (withMic: boolean, suppressErrorBanner = false): Promise<{ ws: WebSocket; gen: number }> => {
      ensurePlaybackAudioUnlocked();

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        if (withMic && !micActive) {
          await attachMicrophoneToSocket(wsRef.current, sessionGenRef.current);
        }
        return { ws: wsRef.current, gen: sessionGenRef.current };
      }

      if (wsConnectTimerRef.current !== null) {
        window.clearTimeout(wsConnectTimerRef.current);
        wsConnectTimerRef.current = null;
      }

      if (wsRef.current) {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }

      resetTurnTracking();
      cleanupMediaAndAudio();

      const gen = sessionGenRef.current + 1;
      sessionGenRef.current = gen;

      setErrorMessage(null);
      setErrorCode(null);
      setVoiceState('connecting');

      sessionIdRef.current = `sig-${Math.random().toString(36).slice(2, 10)}`;
      const ws = new WebSocket(buildWebSocketUrl(sessionIdRef.current));
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      return new Promise<{ ws: WebSocket; gen: number }>((resolve, reject) => {
        let settled = false;

        wsConnectTimerRef.current = window.setTimeout(() => {
          wsConnectTimerRef.current = null;
          if (!settled && sessionGenRef.current === gen) {
            settled = true;
            sessionGenRef.current += 1;
            ws.onopen = null;
            ws.onmessage = null;
            ws.onerror = null;
            ws.onclose = null;
            ws.close();
            if (wsRef.current === ws) wsRef.current = null;
            setWsConnected(false);
            if (!suppressErrorBanner) {
              setErrorCode('WS_TIMEOUT');
              setErrorMessage('Timed out connecting to Gemini Live WebSocket.');
              setVoiceState('error');
            }
            reject(new Error('Timed out connecting to Gemini Live WebSocket.'));
          }
        }, 6000);

        ws.onopen = async () => {
          if (sessionGenRef.current !== gen) {
            ws.close();
            return;
          }
          if (wsConnectTimerRef.current !== null) {
            window.clearTimeout(wsConnectTimerRef.current);
            wsConnectTimerRef.current = null;
          }
          setWsConnected(true);
          if (gps) {
            ws.send(JSON.stringify({ type: 'gps', latitude: gps.latitude, longitude: gps.longitude }));
          }
          if (withMic) {
            await attachMicrophoneToSocket(ws, gen);
          } else {
            setVoiceState('listening');
          }
          if (!settled) {
            settled = true;
            resolve({ ws, gen });
          }
        };

        ws.onmessage = (event: MessageEvent) => {
          if (sessionGenRef.current !== gen) return;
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
          if (sessionGenRef.current !== gen) return;
          if (wsConnectTimerRef.current !== null) {
            window.clearTimeout(wsConnectTimerRef.current);
            wsConnectTimerRef.current = null;
          }
          if (!suppressErrorBanner) {
            setErrorCode('WS_ERROR');
            setErrorMessage('Could not connect to Mamdani Signal live backend WebSocket.');
            setVoiceState('error');
          }
          if (!settled) {
            settled = true;
            reject(new Error('WebSocket connection error'));
          }
        };

        ws.onclose = () => {
          if (sessionGenRef.current !== gen) return;
          if (wsConnectTimerRef.current !== null) {
            window.clearTimeout(wsConnectTimerRef.current);
            wsConnectTimerRef.current = null;
          }
          // Bump gen so any pending getUserMedia rejection cannot mutate closed state
          sessionGenRef.current += 1;
          cleanupMediaAndAudio();
          wsRef.current = null;
          setWsConnected(false);
          if (!httpFallbackTriggeredRef.current) {
            setDemoRunningSafe(false);
            setVoiceState((prev) => (prev === 'error' ? 'error' : 'idle'));
          }
          if (!settled) {
            settled = true;
            reject(new Error('WebSocket closed before ready'));
          }
        };
      });
    },
    [
      attachMicrophoneToSocket,
      cleanupMediaAndAudio,
      ensurePlaybackAudioUnlocked,
      gps,
      handleServerJsonEvent,
      micActive,
      resetTurnTracking,
      schedulePcm24kPlayback,
      setDemoRunningSafe,
    ],
  );

  const startVoiceSession = useCallback(async () => {
    try {
      await connectLiveSocket(true, false);
    } catch {
      // Error surfaced cleanly via connectLiveSocket
    }
  }, [connectLiveSocket]);

  const enableMicInActiveSession = useCallback(async () => {
    ensurePlaybackAudioUnlocked();
    try {
      await connectLiveSocket(true, false);
    } catch {
      // Error surfaced cleanly via connectLiveSocket
    }
  }, [connectLiveSocket, ensurePlaybackAudioUnlocked]);

  const sendCameraSnapshot = useCallback(async () => {
    const video = videoElRef.current;
    if (!video || video.videoWidth === 0) return;

    let ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      try {
        const res = await connectLiveSocket(false, false);
        ws = res.ws;
      } catch {
        return;
      }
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
    if (base64 && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'image', mime_type: 'image/jpeg', data: base64 }));
    }
  }, [connectLiveSocket]);

  const toggleCamera = useCallback(async () => {
    if (cameraActive) {
      stopCamera();
      return;
    }
    const camGen = cameraGenRef.current + 1;
    cameraGenRef.current = camGen;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      if (cameraGenRef.current !== camGen) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      cameraStreamRef.current = stream;
      setActiveVisionFrameUrl(null);
      setActiveVisionCaption('');
      // Reveal <video> container BEFORE calling play() for iOS Safari compatibility
      setCameraActive(true);
      if (videoElRef.current) {
        videoElRef.current.srcObject = stream;
        await videoElRef.current.play().catch(() => undefined);
      }
      if (cameraTimerRef.current !== null) {
        window.clearInterval(cameraTimerRef.current);
      }
      cameraTimerRef.current = window.setInterval(() => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          void sendCameraSnapshot();
        }
      }, 1500);
    } catch (err) {
      if (cameraGenRef.current !== camGen) return;
      setCameraActive(false);
      setErrorCode('CAMERA_UNAVAILABLE');
      setErrorMessage(
        err instanceof Error ? `Camera unavailable: ${err.message}` : 'Camera permission denied.',
      );
    }
  }, [cameraActive, sendCameraSnapshot, stopCamera]);

  const attachGps = useCallback(() => {
    if (!navigator.geolocation) {
      setErrorCode('GPS_UNAVAILABLE');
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
        setErrorCode('GPS_UNAVAILABLE');
        setErrorMessage(
          `GPS unavailable (${err.message}). Use 1-Click Field Walk or speak your intersection.`,
        );
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }, []);

  /** Unlocked text dispatch with 0ms client-side deterministic 911 mirror + auto-connect WS. */
  const sendTextMessage = useCallback(
    async (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      ensurePlaybackAudioUnlocked();
      setErrorMessage(null);
      setErrorCode(null);

      // Fire deterministic 911 banner immediately even if offline or WS fails
      const localEmergency = detectClientLifeSafety(cleaned);
      if (localEmergency) {
        turnEmergencyRef.current = true;
        setLifeSafetyAlert({
          trigger: localEmergency.trigger,
          directive: localEmergency.directive,
          timestamp: nowTimeLabel(),
        });
      }

      try {
        const { ws } = await connectLiveSocket(false, false);
        resetTurnTracking();
        if (localEmergency) turnEmergencyRef.current = true;
        appendTranscript('user', cleaned, true);
        ws.send(JSON.stringify({ type: 'text', text: cleaned }));
        setVoiceState('thinking');
      } catch (err) {
        if (!localEmergency) {
          setErrorCode('WS_ERROR');
          setErrorMessage(
            err instanceof Error
              ? `Unable to reach Gemini Live session: ${err.message}`
              : 'Unable to reach Gemini Live session.',
          );
        }
      }
    },
    [appendTranscript, connectLiveSocket, ensurePlaybackAudioUnlocked, resetTurnTracking],
  );

  /** Fallback HTTP NDJSON streaming execution if WebSocket cannot be established or 503s. */
  const runDemoScenarioHttpFallback = useCallback(
    async (scenarioId: string) => {
      demoAbortRef.current?.abort();
      const controller = new AbortController();
      demoAbortRef.current = controller;

      // Clear any transient WS error banner before HTTP fallback runs cleanly
      setErrorMessage(null);
      setErrorCode(null);
      setVoiceState('thinking');
      setDemoRunningSafe(true);

      try {
        const resp = await fetch(
          `${API_BASE}/api/demo/${encodeURIComponent(scenarioId)}?stream=true`,
          {
            method: 'POST',
            signal: controller.signal,
          },
        );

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
        if ((err as Error)?.name === 'AbortError') return;
        const message = err instanceof Error ? err.message : 'Failed to run demo scenario.';
        setErrorCode('DEMO_HTTP_ERROR');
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
        httpFallbackTriggeredRef.current = false;
        setDemoRunningSafe(false);
      }
    },
    [handleServerJsonEvent, setDemoRunningSafe],
  );

  httpFallbackFnRef.current = runDemoScenarioHttpFallback;

  /**
   * 1-Click Multimodal Field Walk Demo:
   * Unlocks 24kHz audio playback synchronously, opens Gemini Live WS in listen/vision
   * mode (ZERO mic/GPS prompt), streams simulated street-hazard JPEG + GPS into
   * `gemini-4-live`, and transparently falls back to multimodal HTTP only if WS fails.
   */
  const runDemoScenario = useCallback(
    async (scenarioId: string) => {
      ensurePlaybackAudioUnlocked();
      flushPlayback();
      demoAbortRef.current?.abort();
      demoAbortRef.current = null;
      httpFallbackTriggeredRef.current = false;

      setErrorMessage(null);
      setErrorCode(null);
      setLifeSafetyAlert(null);
      setActiveScenarioId(scenarioId);
      activeScenarioRef.current = scenarioId;
      setArtifacts({ detour: null, audit311: null, escalation: null });
      setTraceEvents([]);
      setTranscripts([]);

      const matched = scenarios.find((s) => s.id === scenarioId);
      if (matched?.image_url) {
        setActiveVisionFrameUrl(matched.image_url);
        setActiveVisionCaption(`${matched.title} — ${matched.subtitle} · Simulated Camera Frame`);
      }

      resetTurnTracking();
      setDemoRunningSafe(true);
      setVoiceState('thinking');

      const launchGen = sessionGenRef.current + (wsRef.current?.readyState === WebSocket.OPEN ? 0 : 1);

      try {
        const { ws } = await connectLiveSocket(false, true);
        ws.send(JSON.stringify({ type: 'demo', scenario_id: scenarioId }));
      } catch {
        // Guard against stale Gen-1 connect timeout clobbering a newer session/911 run!
        if (sessionGenRef.current > launchGen + 1 || activeScenarioRef.current !== scenarioId) {
          return;
        }
        httpFallbackTriggeredRef.current = true;
        await runDemoScenarioHttpFallback(scenarioId);
      }
    },
    [
      connectLiveSocket,
      ensurePlaybackAudioUnlocked,
      flushPlayback,
      resetTurnTracking,
      runDemoScenarioHttpFallback,
      scenarios,
      setDemoRunningSafe,
    ],
  );

  /** 1-Click Mid-Sentence Barge-In Demo: flushes audio immediately & triggers alternate detour! */
  const triggerBargeIn = useCallback(async () => {
    const active = scenarios.find((s) => s.id === activeScenarioId) ?? scenarios[0];
    if (!active) return;

    ensurePlaybackAudioUnlocked();
    flushPlayback();
    closeOpenTranscriptBubbles();
    resetTurnTracking();
    setVoiceState('interrupted');
    setTraceEvents((prev) => [
      ...prev,
      {
        id: makeId('trace'),
        type: 'interrupted',
        timestamp: nowTimeLabel(),
        title: 'Live Barge-In Interrupt Sent',
        detail: 'Flushed 24kHz audio playback immediately — requesting alternate street bypass',
        status: 'info',
      },
    ]);

    try {
      const { ws } = await connectLiveSocket(false, false);
      appendTranscript('user', active.barge_in_prompt, true);
      ws.send(JSON.stringify({ type: 'text', text: active.barge_in_prompt }));
      setVoiceState('thinking');
    } catch (err) {
      setErrorCode('WS_ERROR');
      setErrorMessage(
        err instanceof Error ? `Barge-in failed: ${err.message}` : 'Barge-in failed.',
      );
    }
  }, [
    activeScenarioId,
    appendTranscript,
    closeOpenTranscriptBubbles,
    connectLiveSocket,
    ensurePlaybackAudioUnlocked,
    flushPlayback,
    resetTurnTracking,
    scenarios,
  ]);

  /** 1-Click 911 Life-Safety Triage Demo: triggers 0ms deterministic banner even offline + spoken 911 override! */
  const triggerEmergencyTest = useCallback(async () => {
    ensurePlaybackAudioUnlocked();
    flushPlayback();
    demoAbortRef.current?.abort();
    demoAbortRef.current = null;
    setDemoRunningSafe(false);
    resetTurnTracking();
    turnEmergencyRef.current = true;

    setErrorMessage(null);
    setErrorCode(null);
    setActiveScenarioId(null);
    activeScenarioRef.current = null;
    setActiveVisionFrameUrl(null);
    setActiveVisionCaption('');
    setArtifacts({ detour: null, audit311: null, escalation: null });
    setTraceEvents([]);
    setTranscripts([]);

    const emergencyText =
      'Help! I smell strong gas and see sparking downed power lines near the sidewalk at W 14th St & 6th Ave!';
    const nowTs = nowTimeLabel();
    const directive =
      'Please move to a safe distance and call 911 right now — this is an active life-safety emergency.';

    // Deterministic 0ms client-side override so 911 safety NEVER depends on WebSocket availability!
    setLifeSafetyAlert({
      trigger: 'gas_leak + sparking_wire',
      directive,
      timestamp: nowTs,
    });
    appendTranscript('user', emergencyText, true);
    setTraceEvents([
      {
        id: makeId('trace'),
        type: 'emergency',
        timestamp: nowTs,
        title: '911 Life-Safety Guardrail Triggered (gas_leak + sparking_wire)',
        detail: directive,
        status: 'error',
      },
    ]);

    try {
      const { ws } = await connectLiveSocket(false, true);
      turnEmergencyRef.current = true;
      ws.send(JSON.stringify({ type: 'text', text: emergencyText }));
      setVoiceState('thinking');
    } catch {
      // Offline / WS-blocked resilience: still deliver crisp emergency transcript without scary WS crash
      appendTranscript('agent', directive, true);
      setVoiceState('idle');
    }
  }, [
    appendTranscript,
    connectLiveSocket,
    ensurePlaybackAudioUnlocked,
    flushPlayback,
    resetTurnTracking,
    setDemoRunningSafe,
  ]);

  useEffect(() => {
    return () => {
      stopVoiceSession();
      if (playbackCtxRef.current && playbackCtxRef.current.state !== 'closed') {
        void playbackCtxRef.current.close();
      }
    };
  }, [stopVoiceSession]);

  return {
    scenarios,
    voiceState,
    wsConnected,
    micActive,
    cameraActive,
    audioLevel,
    gps,
    activeScenarioId,
    activeVisionFrameUrl,
    activeVisionCaption,
    demoRunning,
    errorMessage,
    errorCode,
    lifeSafetyAlert,
    transcripts,
    traceEvents,
    artifacts,
    videoElRef,
    startVoiceSession,
    enableMicInActiveSession,
    stopVoiceSession,
    toggleCamera,
    sendCameraSnapshot,
    attachGps,
    sendTextMessage,
    runDemoScenario,
    triggerBargeIn,
    triggerEmergencyTest,
    clearError: () => {
      setErrorMessage(null);
      setErrorCode(null);
    },
    clearLifeSafetyAlert: () => setLifeSafetyAlert(null),
  };
}
