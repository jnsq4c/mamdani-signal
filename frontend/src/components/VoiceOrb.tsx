import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Eye,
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

// #9A5700 achieves 5.2:1 WCAG 2.1 AA contrast with white text
const STATE_META: Record<
  AgentVoiceState,
  {
    label: string;
    sublabel: string;
    ringColor: string;
    coreBg: string;
    badgeBg: string;
    badgeText: string;
    dotBg: string;
  }
> = {
  idle: {
    label: 'Standby',
    sublabel: 'Tap Speak for hands-free voice, type below, or run a Live Field Walk above.',
    ringColor: 'border-[#D5D2C9]',
    coreBg: 'bg-[#111315]',
    badgeBg: 'bg-[#F0EFEA] border-[#D5D2C9]',
    badgeText: 'text-[#111315]',
    dotBg: 'bg-[#42464D]',
  },
  connecting: {
    label: 'Connecting…',
    sublabel: 'Opening Gemini Live API bidirectional audio & vision stream',
    ringColor: 'border-[#9A5700]',
    coreBg: 'bg-[#9A5700]',
    badgeBg: 'bg-[#FEF7E6] border-[#9A5700]/40',
    badgeText: 'text-[#7A4400]',
    dotBg: 'bg-[#9A5700]',
  },
  listening: {
    label: 'Listening',
    sublabel: 'Mic live — speak naturally or interrupt anytime while at the hazard',
    ringColor: 'border-[#007A3D]',
    coreBg: 'bg-[#007A3D]',
    badgeBg: 'bg-[#EBF7F0] border-[#007A3D]/40',
    badgeText: 'text-[#006130]',
    dotBg: 'bg-[#007A3D]',
  },
  thinking: {
    label: 'Auditing NYC',
    sublabel: 'Inspecting street vision + running Detour & NYC 311 checks concurrently',
    ringColor: 'border-[#9A5700]',
    coreBg: 'bg-[#9A5700]',
    badgeBg: 'bg-[#FEF7E6] border-[#9A5700]/40',
    badgeText: 'text-[#7A4400]',
    dotBg: 'bg-[#9A5700]',
  },
  speaking: {
    label: 'Speaking',
    sublabel: 'Delivering live audio detour & 311 audit — interrupt anytime to reroute',
    ringColor: 'border-[#0052A5]',
    coreBg: 'bg-[#0052A5]',
    badgeBg: 'bg-[#EBF3FB] border-[#0052A5]/40',
    badgeText: 'text-[#004082]',
    dotBg: 'bg-[#0052A5]',
  },
  interrupted: {
    label: 'Interrupted',
    sublabel: '24kHz audio flushed immediately — rerouting on your interruption',
    ringColor: 'border-[#C81E1E]',
    coreBg: 'bg-[#C81E1E]',
    badgeBg: 'bg-[#FDF0F0] border-[#C81E1E]/40',
    badgeText: 'text-[#9B1616]',
    dotBg: 'bg-[#C81E1E]',
  },
  error: {
    label: 'Service Alert',
    sublabel: 'Upstream connection interrupted — tap Speak or retry a Field Walk',
    ringColor: 'border-[#C81E1E]',
    coreBg: 'bg-[#C81E1E]',
    badgeBg: 'bg-[#FDF0F0] border-[#C81E1E]/50',
    badgeText: 'text-[#9B1616]',
    dotBg: 'bg-[#C81E1E]',
  },
};

export function VoiceOrb({
  voiceState,
  errorCode,
  wsConnected,
  micActive,
  cameraActive,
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
  const meta = STATE_META[voiceState];
  const dynamicScale = wsConnected ? 1 + Math.min(0.16, audioLevel * 0.2) : 1;

  // Distinguish listen-only demo session (mic off) from active mic session!
  const isListenOnlyDemo = wsConnected && !micActive && voiceState === 'listening';

  const effectiveBadgeLabel =
    voiceState === 'error' && errorCode === 'MODEL_UNAVAILABLE'
      ? 'Model Busy (503)'
      : isListenOnlyDemo
        ? 'Live Audio (Mic Off)'
        : meta.label;

  const effectiveSublabel =
    voiceState === 'error' && errorCode === 'MODEL_UNAVAILABLE'
      ? 'Gemini is experiencing brief high demand — retry in a moment.'
      : isListenOnlyDemo
        ? 'Live 24kHz audio ready — tap Enable Mic to speak/barge-in, or type below.'
        : meta.sublabel;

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

  return (
    <section aria-label="Voice Field Agent Console" className="civic-card rounded-sm p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-2 border-b border-[#D5D2C9] pb-2.5">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-[-0.015em] text-[#111315]">
            Field Voice &amp; Vision Console
          </h2>
          <p className="mono-code mt-0.5 text-[11px] text-[#42464D]">
            Gemini Live · 16kHz In / 24kHz Out + JPEG Vision
          </p>
        </div>

        <span
          className={`mono-code inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${meta.badgeBg} ${meta.badgeText}`}
        >
          <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dotBg}`} />
          <span>{effectiveBadgeLabel}</span>
        </span>
      </div>

      {/* Central Interactive Acoustic Signal Control */}
      <div className="my-3 flex flex-col items-center">
        <div className="relative flex h-28 w-28 items-center justify-center sm:h-32 sm:w-32">
          {(voiceState === 'listening' || voiceState === 'speaking' || voiceState === 'thinking') && (
            <span
              className={`animate-signal-ring absolute inset-0 rounded-full border-2 ${meta.ringColor}`}
            />
          )}

          <div
            className={`absolute inset-1.5 rounded-full border-2 transition-transform duration-100 ${meta.ringColor}`}
            style={{ transform: `scale(${dynamicScale})` }}
          />

          <button
            id="voice-orb-toggle"
            type="button"
            disabled={voiceState === 'connecting'}
            onClick={wsConnected ? onStopVoice : onStartVoice}
            aria-label={wsConnected ? 'End live voice session' : 'Start live voice session'}
            className={`relative z-10 flex h-24 w-24 flex-col items-center justify-center rounded-full border-2 border-[#111315]/10 text-white transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0052A5] sm:h-26 sm:w-26 ${meta.coreBg} ${
              voiceState === 'speaking' ? 'animate-orb-breathe' : ''
            }`}
          >
            {voiceState === 'speaking' ? (
              <Volume2 className="h-7 w-7" />
            ) : wsConnected && micActive ? (
              <Mic className="h-7 w-7" />
            ) : wsConnected ? (
              <MicOff className="h-7 w-7" />
            ) : (
              <Mic className="h-7 w-7" />
            )}
            <span className="mono-code mt-1 text-[11px] font-bold uppercase tracking-[0.12em]">
              {wsConnected ? 'End Live' : 'Speak'}
            </span>
          </button>
        </div>

        <p className="mt-2 max-w-sm text-center text-xs font-medium leading-relaxed text-[#42464D]">
          {effectiveSublabel}
        </p>

        {/* Secondary Multimodal Field Controls — >= 44px outdoor touch targets */}
        <div className="mt-3 flex w-full flex-wrap items-center justify-center gap-2">
          {/* Unlock Mic seamlessly inside an active listen-only demo session! */}
          {wsConnected && !micActive && (
            <button
              id="enable-mic-btn"
              type="button"
              onClick={onEnableMic}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border border-[#007A3D] bg-[#007A3D] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#006130] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007A3D] sm:flex-initial"
            >
              <Mic className="h-4 w-4 shrink-0" />
              <span>Enable Mic</span>
            </button>
          )}

          <button
            id="toggle-camera-btn"
            type="button"
            onClick={onToggleCamera}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border px-3.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5] sm:flex-initial ${
              cameraActive
                ? 'border-[#111315] bg-[#111315] text-white'
                : 'border-[#111315]/30 bg-[#F7F6F2] text-[#111315] hover:border-[#111315] hover:bg-[#ECEAE2]'
            }`}
          >
            {cameraActive ? <CameraOff className="h-4 w-4 shrink-0" /> : <Camera className="h-4 w-4 shrink-0" />}
            <span>{cameraActive ? 'Stop Camera' : 'Street Camera'}</span>
          </button>

          {cameraActive && (
            <button
              id="snap-camera-btn"
              type="button"
              onClick={onSnapCamera}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border border-[#0052A5] bg-[#0052A5] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#003F80] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5]"
            >
              Send Frame Now
            </button>
          )}

          <button
            id="attach-gps-btn"
            type="button"
            onClick={onAttachGps}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border px-3.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5] sm:flex-initial ${
              gps
                ? 'border-[#007A3D] bg-[#EBF7F0] text-[#006130]'
                : 'border-[#111315]/30 bg-[#F7F6F2] text-[#111315] hover:border-[#111315] hover:bg-[#ECEAE2]'
            }`}
          >
            <LocateFixed className="h-4 w-4 shrink-0" />
            <span className={gps ? 'mono-code text-[11px]' : ''}>
              {gps ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)}` : 'Pin GPS'}
            </span>
          </button>
        </div>
      </div>

      {/* Live Street Camera Feed */}
      <div className={cameraActive ? 'mb-3 overflow-hidden rounded-sm border border-[#111315]' : 'hidden'}>
        <video
          ref={videoElRef}
          muted
          playsInline
          className="h-40 w-full bg-[#111315] object-cover"
        />
        <div className="mono-code flex items-center justify-between bg-[#111315] px-3 py-1.5 text-[11px] text-white">
          <span>
            {wsConnected
              ? 'Streaming JPEG frames to Gemini Live'
              : 'Camera Preview (Tap Send Frame or Speak)'}
          </span>
          <span>{wsConnected ? '1 frame / 1.5s' : 'Standby'}</span>
        </div>
      </div>

      {/* Active Simulated Field Walk Vision Frame (curated JPEG sent into Gemini Live) */}
      {!cameraActive && activeVisionFrameUrl && (
        <div
          id="active-vision-frame"
          className="mb-3 overflow-hidden rounded-sm border border-[#111315]"
        >
          <img
            src={activeVisionFrameUrl}
            alt={activeVisionCaption || 'Simulated NYC street hazard frame analyzed by Gemini Live'}
            className="h-40 w-full bg-[#111315] object-cover"
          />
          <div className="mono-code flex items-center justify-between gap-2 bg-[#111315] px-3 py-1.5 text-[10px] font-bold text-white">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <Eye className="h-3.5 w-3.5 shrink-0 text-[#4ADE80]" />
              <span className="truncate">{activeVisionCaption}</span>
            </span>
            <span className="shrink-0 whitespace-nowrap text-[#4ADE80]">JPEG → LIVE</span>
          </div>
        </div>
      )}

      {/* Live Voice / Text Transcript */}
      <div className="border-t-2 border-[#111315] bg-[#F7F6F2] p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
          <span className="mono-code text-[11px] font-bold uppercase tracking-[0.1em] text-[#111315]">
            Live Field Transcript
          </span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-[#C81E1E]">
            <AlertTriangle className="h-3 w-3 shrink-0" />
            <span>Emergencies route to 911</span>
          </span>
        </div>

        <div
          role="log"
          aria-live="polite"
          aria-label="Live field transcript"
          className="max-h-48 space-y-2 overflow-y-auto pr-0.5"
        >
          {transcripts.length === 0 ? (
            <p className="border border-dashed border-[#D5D2C9] bg-white px-3 py-3 text-center text-xs leading-relaxed text-[#42464D]">
              Tap any <strong className="text-[#111315]">Live Field Walk</strong> above to hear
              Gemini Live inspect a simulated NYC street frame, or press{' '}
              <strong className="text-[#111315]">Speak</strong> / type below.
            </p>
          ) : (
            transcripts.map((entry) => (
              <div
                key={entry.id}
                className={`rounded-sm border px-3 py-2 text-xs leading-relaxed ${
                  entry.role === 'user'
                    ? 'border-[#D5D2C9] border-l-3 border-l-[#111315] bg-white text-[#111315]'
                    : 'border-[#0052A5]/25 border-l-3 border-l-[#0052A5] bg-[#EBF3FB]/60 text-[#111315]'
                }`}
              >
                <div className="mono-code mb-1 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#42464D]">
                  <span>{entry.role === 'user' ? 'NYC Resident' : 'Mamdani Signal'}</span>
                  <span className="shrink-0 whitespace-nowrap">{entry.timestamp}</span>
                </div>
                <div className="space-y-1 text-[13px] leading-relaxed text-[#111315]">
                  {entry.text.split('\n').map((rawLine, lineIdx) => {
                    const trimmed = rawLine.trim();
                    if (!trimmed) return null;
                    const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
                    if (bulletMatch) {
                      return (
                        <div key={lineIdx} className="flex items-start gap-2">
                          <span
                            aria-hidden="true"
                            className="mt-2 h-1.5 w-1.5 shrink-0 bg-[#0052A5]"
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

        {/* Unlocked quiet-mode text dispatch with proper ARIA label */}
        <form onSubmit={handleSubmit} className="mt-2.5 flex items-stretch gap-2">
          <input
            id="live-text-input"
            type="text"
            aria-label="Report NYC street hazard or reroute"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder="Report NYC street hazard or reroute…"
            className="min-h-[44px] w-full min-w-0 rounded-sm border border-[#111315]/30 bg-white px-3 text-sm text-[#111315] placeholder:text-[#42464D]/80 focus:border-[#0052A5] focus:ring-1 focus:ring-[#0052A5] focus:outline-none"
          />
          <button
            id="send-live-text-btn"
            type="submit"
            disabled={!draftText.trim()}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm bg-[#111315] px-4 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#2A2E33] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5]"
          >
            <Send className="h-3.5 w-3.5 shrink-0" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </section>
  );
}
