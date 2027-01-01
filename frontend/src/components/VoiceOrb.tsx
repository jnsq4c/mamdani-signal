import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type RefObject } from 'react';
import {
  Camera,
  CameraOff,
  LocateFixed,
  Mic,
  MicOff,
  Send,
  Volume2,
} from 'lucide-react';
import type { AgentVoiceState, GpsPosition, TranscriptEntry } from '../types';
import { renderInlineTokens } from '../utils/inlineText';

interface VoiceOrbProps {
  voiceState: AgentVoiceState;
  errorCode: string | null;
  wsConnected: boolean;
  micActive: boolean;
  cameraActive: boolean;
  lifeSafetyActive?: boolean;
  activeVisionFrameUrl: string | null;
  activeVisionCaption: string;
  audioLevel: number;
  gps: GpsPosition | null;
  transcripts: TranscriptEntry[];
  videoElRef: RefObject<HTMLVideoElement>;
  onStartVoice: () => void;
  onEnableMic: () => void;
  onStopVoice: () => void;
  onToggleCamera: () => void;
  onSnapCamera: () => void;
  onAttachGps: () => void;
  onSendText: (text: string) => void;
}

interface OrbVisualState {
  label: string;
  sublabel: string;
  stateTextColor: string;
  coreGradient: string;
  fieldColor: (rms: number) => string;
  ringStroke: string;
  ringWidth: number;
  ringDash?: string;
  ringClass?: string;
}

const ORB_STATES: Record<AgentVoiceState | '911', OrbVisualState> = {
  idle: {
    label: 'Standby',
    sublabel: 'Press Speak to report a blocked street aloud, type a hazard below, or click any street demo above.',
    stateTextColor: 'text-[#3E485C]',
    coreGradient: 'radial-gradient(circle at 34% 28%, #2A364E 0%, #141926 78%)',
    fieldColor: () => 'radial-gradient(circle, rgba(20, 25, 38, 0.11) 0%, rgba(20, 25, 38, 0) 72%)',
    ringStroke: '#D8D2C5',
    ringWidth: 1.5,
  },
  connecting: {
    label: 'Connecting…',
    sublabel: 'Opening Gemini Live bidirectional audio and vision stream.',
    stateTextColor: 'text-[#7E4500]',
    coreGradient: 'radial-gradient(circle at 34% 28%, #854A00 0%, #633600 78%)',
    fieldColor: () => 'radial-gradient(circle, rgba(0, 77, 158, 0.16) 0%, rgba(0, 77, 158, 0) 72%)',
    ringStroke: '#7E4500',
    ringWidth: 1.5,
    ringDash: '28 14',
    ringClass: 'orb-ring-connecting',
  },
  thinking: {
    label: 'Auditing NYC',
    sublabel: 'Inspecting street vision and running detour and NYC 311 checks concurrently.',
    stateTextColor: 'text-[#7E4500]',
    coreGradient: 'radial-gradient(circle at 34% 28%, #854A00 0%, #633600 78%)',
    fieldColor: () => 'radial-gradient(circle, rgba(0, 77, 158, 0.18) 0%, rgba(0, 77, 158, 0) 72%)',
    ringStroke: '#7E4500',
    ringWidth: 1.5,
    ringDash: '48 16 12 16',
    ringClass: 'orb-ring-thinking',
  },
  listening: {
    label: 'Listening',
    sublabel: 'Microphone live. Speak naturally or interrupt anytime while at the hazard.',
    stateTextColor: 'text-[#006633]',
    coreGradient: 'radial-gradient(circle at 34% 28%, #007339 0%, #004D26 78%)',
    fieldColor: (rms) =>
      `radial-gradient(circle, rgba(181, 116, 18, ${(0.14 + rms * 0.22).toFixed(3)}) 0%, rgba(181, 116, 18, 0) 74%)`,
    ringStroke: '#006633',
    ringWidth: 1.5,
    ringClass: 'orb-rms-ring',
  },
  speaking: {
    label: 'Speaking',
    sublabel: 'Delivering live audio detour and 311 audit. Interrupt anytime to reroute.',
    stateTextColor: 'text-[#004D9E]',
    coreGradient: 'radial-gradient(circle at 34% 28%, #0B5DB3 0%, #003C7A 78%)',
    fieldColor: (rms) =>
      `radial-gradient(circle, rgba(204, 119, 34, ${(0.14 + rms * 0.22).toFixed(3)}) 0%, rgba(204, 119, 34, 0) 74%)`,
    ringStroke: '#004D9E',
    ringWidth: 1.5,
    ringClass: 'orb-rms-ring',
  },
  interrupted: {
    label: 'Interrupted',
    sublabel: 'Audio flushed immediately. Rerouting on your interruption.',
    stateTextColor: 'text-[#962B19]',
    coreGradient: 'radial-gradient(circle at 34% 28%, #962B19 0%, #6E1E11 78%)',
    fieldColor: () => 'radial-gradient(circle, rgba(150, 43, 25, 0.18) 0%, rgba(150, 43, 25, 0) 72%)',
    ringStroke: '#962B19',
    ringWidth: 1.5,
    ringDash: '18 10',
  },
  error: {
    label: 'Service alert',
    sublabel: 'Upstream connection interrupted. Tap Speak or retry a field walk.',
    stateTextColor: 'text-[#962B19]',
    coreGradient: 'radial-gradient(circle at 34% 28%, #962B19 0%, #6E1E11 78%)',
    fieldColor: () => 'radial-gradient(circle, rgba(150, 43, 25, 0.18) 0%, rgba(150, 43, 25, 0) 72%)',
    ringStroke: '#962B19',
    ringWidth: 1.5,
    ringDash: '18 10',
  },
  '911': {
    label: '911 life-safety override',
    sublabel: 'Move to a safe distance and dial 911 immediately.',
    stateTextColor: 'text-[#B81A1A]',
    coreGradient: 'radial-gradient(circle at 34% 28%, #C21D1D 0%, #8C1212 78%)',
    fieldColor: () => 'radial-gradient(circle, rgba(184, 26, 26, 0.24) 0%, rgba(184, 26, 26, 0) 72%)',
    ringStroke: '#B81A1A',
    ringWidth: 2.5,
  },
};

export function VoiceOrb({
  voiceState,
  errorCode,
  wsConnected,
  micActive,
  cameraActive,
  lifeSafetyActive = false,
  activeVisionFrameUrl,
  activeVisionCaption,
  audioLevel,
  gps,
  transcripts,
  videoElRef,
  onStartVoice,
  onEnableMic,
  onStopVoice,
  onToggleCamera,
  onSnapCamera,
  onAttachGps,
  onSendText,
}: VoiceOrbProps) {
  const [draftText, setDraftText] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const clampedRms = wsConnected && !lifeSafetyActive ? Math.max(0, Math.min(1, audioLevel)) : 0;
  const effectiveKey: AgentVoiceState | '911' = lifeSafetyActive ? '911' : voiceState;
  const visual = ORB_STATES[effectiveKey];
  const visionActive = Boolean(cameraActive || activeVisionFrameUrl);

  // Distinguish listen-only demo session (mic off) from active mic session
  const isListenOnlyDemo = !lifeSafetyActive && wsConnected && !micActive && voiceState === 'listening';

  const effectiveStateLabel = lifeSafetyActive
    ? visual.label
    : voiceState === 'error' && errorCode === 'MODEL_UNAVAILABLE'
      ? 'Model busy (503)'
      : isListenOnlyDemo
        ? 'Live audio (mic off)'
        : visual.label;

  const effectiveSublabel = lifeSafetyActive
    ? visual.sublabel
    : voiceState === 'error' && errorCode === 'MODEL_UNAVAILABLE'
      ? 'Gemini is experiencing brief high demand. Retry in a moment.'
      : isListenOnlyDemo
        ? 'Live audio ready. Tap Enable mic to speak or interrupt, or type below.'
        : visual.sublabel;

  // Auto-scroll transcript log to newest entry on live updates & barge-in turns
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [transcripts]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!draftText.trim()) return;
    onSendText(draftText);
    setDraftText('');
  };

  const rmsStyle = { '--rms': clampedRms } as CSSProperties;

  return (
    <section aria-label="Field console" className="bg-[#FCFBF7]">
      {/* Console Header — Newsreader heading + plain sentence-case semantic state */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#D8D2C5] px-4 py-3.5 sm:px-6 lg:px-7">
        <h2 className="text-folio-heading text-[#141926]">Field console</h2>
        <span className={`text-folio-sm font-semibold ${visual.stateTextColor}`}>
          {effectiveStateLabel}
        </span>
      </div>

      {/* Sculptural 3-Layer Acoustic Stage */}
      <div className="flex flex-col items-center px-4 py-5 sm:px-6 lg:px-7">
        <div
          className="relative flex h-[148px] w-[148px] items-center justify-center"
          style={rmsStyle}
        >
          {/* Layer 1: Seurat / Rothko Feathered Chromatic Light-Field */}
          <div
            aria-hidden="true"
            className="orb-rms-field pointer-events-none absolute inset-0 rounded-full"
            style={{
              background: visual.fieldColor(clampedRms),
              boxShadow:
                visionActive && !lifeSafetyActive
                  ? '0 -4px 16px rgba(0, 77, 158, 0.16)'
                  : undefined,
            }}
          />

          {/* Layer 2: Single Calibrated Kandinsky / Bauhaus SVG Ring (+ Cardinal Vision Ticks) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 148 148"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <circle
              cx="74"
              cy="74"
              r="62"
              fill="none"
              stroke={visual.ringStroke}
              strokeWidth={visual.ringWidth}
              strokeDasharray={visual.ringDash}
              strokeLinecap="butt"
              className={visual.ringClass}
            />
            {visionActive && !lifeSafetyActive && (
              <g stroke="#004D9E" strokeWidth="1.5" strokeLinecap="butt">
                <line x1="74" y1="6" x2="74" y2="12" />
                <line x1="74" y1="136" x2="74" y2="142" />
                <line x1="6" y1="74" x2="12" y2="74" />
                <line x1="136" y1="74" x2="142" y2="74" />
              </g>
            )}
          </svg>

          {/* Layer 3: Sculptural Tactile 88x88 Daylight Core */}
          <button
            id="voice-orb-toggle"
            type="button"
            disabled={voiceState === 'connecting'}
            onClick={wsConnected ? onStopVoice : onStartVoice}
            aria-label={wsConnected ? 'End live voice session' : 'Start live voice session'}
            style={{ background: visual.coreGradient }}
            className="relative z-10 flex h-[88px] w-[88px] flex-col items-center justify-center rounded-full text-[#FCFBF7] transition-[transform,opacity] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.03] active:scale-[0.97] disabled:cursor-wait disabled:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#004D9E]"
          >
            {voiceState === 'speaking' ? (
              <Volume2 className="h-6 w-6" aria-hidden="true" />
            ) : wsConnected && micActive ? (
              <Mic className="h-6 w-6" aria-hidden="true" />
            ) : wsConnected ? (
              <MicOff className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Mic className="h-6 w-6" aria-hidden="true" />
            )}
            <span className="text-folio-sm mt-1 font-semibold text-[#FCFBF7]">
              {wsConnected ? 'End live' : 'Speak'}
            </span>
          </button>
        </div>

        <p className="text-folio-sm mt-3 max-w-[36ch] text-center text-[#3E485C]">
          {effectiveSublabel}
        </p>

        {/* Secondary Multimodal Field Controls — >= 44px outdoor touch targets */}
        <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-2">
          {wsConnected && !micActive && (
            <button
              id="enable-mic-btn"
              type="button"
              onClick={onEnableMic}
              className="text-folio-sm inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[2px] bg-[#006633] px-3.5 font-semibold text-[#FCFBF7] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#004D26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E] sm:flex-initial"
            >
              <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Enable mic</span>
            </button>
          )}

          <button
            id="toggle-camera-btn"
            type="button"
            onClick={onToggleCamera}
            className={`text-folio-sm inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[2px] border px-3.5 font-semibold transition-[background-color,color,border-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E] sm:flex-initial ${
              cameraActive
                ? 'border-[#141926] bg-[#141926] text-[#FCFBF7]'
                : 'border-[#7A766C] bg-[#FCFBF7] text-[#141926] hover:border-[#141926] hover:bg-[#EFECE3]'
            }`}
          >
            {cameraActive ? (
              <CameraOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{cameraActive ? 'Stop camera' : 'Street camera'}</span>
          </button>

          {cameraActive && (
            <button
              id="snap-camera-btn"
              type="button"
              onClick={onSnapCamera}
              className="text-folio-sm inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[2px] bg-[#004D9E] px-3.5 font-semibold text-[#FCFBF7] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#003C7A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
            >
              Send frame
            </button>
          )}

          <button
            id="attach-gps-btn"
            type="button"
            onClick={onAttachGps}
            className={`text-folio-sm inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[2px] border px-3.5 font-semibold transition-[background-color,color,border-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E] sm:flex-initial ${
              gps
                ? 'border-[#006633] bg-[#EDF6F0] text-[#006633]'
                : 'border-[#7A766C] bg-[#FCFBF7] text-[#141926] hover:border-[#141926] hover:bg-[#EFECE3]'
            }`}
          >
            <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className={gps ? 'tabular-nums-strict' : ''}>
              {gps ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)}` : 'Pin GPS'}
            </span>
          </button>
        </div>
      </div>

      {/* Frameless Degas Live Camera Plate */}
      <div
        className={
          cameraActive
            ? 'relative aspect-[16/9] max-h-[180px] w-full overflow-hidden border-y border-[#D8D2C5] bg-[#141926]'
            : 'hidden'
        }
      >
        <video
          ref={videoElRef}
          muted
          playsInline
          className="h-full w-full object-cover object-[50%_62%]"
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 px-4 pt-8 pb-2.5 sm:px-6"
          style={{
            background:
              'linear-gradient(to top, rgba(20, 25, 38, 0.86) 0%, rgba(20, 25, 38, 0.32) 52%, transparent 100%)',
          }}
        >
          <p className="text-folio-sm truncate font-medium text-[#FCFBF7]">
            {wsConnected
              ? 'Streaming live street frames to Gemini Live'
              : 'Camera preview ready — tap Send frame or Speak'}
          </p>
        </div>
      </div>

      {/* Frameless Degas Street-Photo Plate (Active Simulated Field Walk Vision Frame) */}
      {!cameraActive && activeVisionFrameUrl && (
        <div
          id="active-vision-frame"
          className="relative aspect-[16/9] max-h-[180px] w-full overflow-hidden border-y border-[#D8D2C5] bg-[#141926]"
        >
          <img
            src={activeVisionFrameUrl}
            alt={activeVisionCaption || 'Simulated NYC street hazard frame analyzed by Gemini Live'}
            className="h-full w-full object-cover object-[50%_62%]"
          />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 px-4 pt-8 pb-2.5 sm:px-6"
            style={{
              background:
                'linear-gradient(to top, rgba(20, 25, 38, 0.86) 0%, rgba(20, 25, 38, 0.32) 52%, transparent 100%)',
            }}
          >
            <p className="text-folio-sm truncate font-medium text-[#FCFBF7]">
              {activeVisionCaption || 'Street vision frame sent to Gemini Live'}
            </p>
          </div>
        </div>
      )}

      {/* Recessed Stone Transcript & Text Dispatch Band */}
      <div className="border-t border-[#D8D2C5] bg-[#EFECE3] px-4 py-4 sm:px-6 lg:px-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-folio-sm font-semibold text-[#141926]">Live transcript</span>
          <span className="text-folio-sm font-medium text-[#B81A1A]">
            Emergencies route to 911
          </span>
        </div>

        <div
          role="log"
          aria-live="polite"
          aria-label="Live field transcript"
          className="max-h-56 space-y-2.5 overflow-y-auto pr-0.5"
        >
          {transcripts.length === 0 ? (
            <p className="text-folio-sm py-3 text-[#3E485C]">
              Click any street demo above to hear Gemini Live inspect the street scene, or press{' '}
              <strong className="font-semibold text-[#141926]">Speak</strong> or type below.
            </p>
          ) : (
            transcripts.map((entry) => (
              <div
                key={entry.id}
                className={`border-l-2 px-3 py-2.5 ${
                  entry.role === 'user'
                    ? 'border-l-[#141926] bg-[#FCFBF7]'
                    : 'border-l-[#004D9E] bg-[#EDF3FA]'
                }`}
              >
                <div className="text-folio-sm tabular-nums-strict mb-1 flex items-center justify-between gap-2 text-[#3E485C]">
                  <span className="font-semibold text-[#141926]">
                    {entry.role === 'user' ? 'NYC resident' : 'Mamdani Signal'}
                  </span>
                  <span className="shrink-0 whitespace-nowrap">{entry.timestamp}</span>
                </div>
                <div className="text-folio-body space-y-1.5 text-[#141926]">
                  {entry.text.split('\n').map((rawLine, lineIdx) => {
                    const trimmed = rawLine.trim();
                    if (!trimmed) return null;
                    const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
                    if (bulletMatch) {
                      return (
                        <div key={lineIdx} className="flex items-start gap-2">
                          <span
                            aria-hidden="true"
                            className="mt-2.5 h-1.5 w-1.5 shrink-0 bg-[#004D9E]"
                          />
                          <span>{renderInlineTokens(bulletMatch[1])}</span>
                        </div>
                      );
                    }
                    const cleaned = trimmed.replace(/^#{1,4}\s+/, '');
                    return <p key={lineIdx}>{renderInlineTokens(cleaned)}</p>;
                  })}
                </div>
              </div>
            ))
          )}
          <div ref={transcriptEndRef} />
        </div>

        {/* Quiet-mode text dispatch */}
        <form onSubmit={handleSubmit} className="mt-3 flex items-stretch gap-2">
          <input
            id="live-text-input"
            type="text"
            aria-label="Report NYC street hazard or reroute"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder="Report a hazard or reroute…"
            className="text-folio-body min-h-[44px] w-full min-w-0 rounded-[2px] border border-[#7A766C] bg-[#FCFBF7] px-3 text-[#141926] placeholder:text-[#3E485C]/80 focus:border-[#004D9E] focus:ring-1 focus:ring-[#004D9E] focus:outline-none"
          />
          <button
            id="send-live-text-btn"
            type="submit"
            disabled={!draftText.trim()}
            className="text-folio-sm inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[2px] bg-[#141926] px-4 font-semibold text-[#FCFBF7] transition-[background-color,opacity] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#2A364E] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
          >
            <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </section>
  );
}
