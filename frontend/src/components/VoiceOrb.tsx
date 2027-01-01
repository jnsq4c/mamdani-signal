import { useState, type FormEvent, type RefObject } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  LocateFixed,
  Mic,
  MicOff,
  Send,
  Volume2,
} from 'lucide-react';
import type { AgentVoiceState, GpsPosition, TranscriptEntry } from '../types';

interface VoiceOrbProps {
  voiceState: AgentVoiceState;
  wsConnected: boolean;
  micActive: boolean;
  cameraActive: boolean;
  audioLevel: number;
  gps: GpsPosition | null;
  transcripts: TranscriptEntry[];
  videoElRef: RefObject<HTMLVideoElement>;
  onStartVoice: () => void;
  onStopVoice: () => void;
  onToggleCamera: () => void;
  onSnapCamera: () => void;
  onAttachGps: () => void;
  onSendText: (text: string) => void;
}

const STATE_META: Record<
  AgentVoiceState,
  { label: string; sublabel: string; ringColor: string; coreBg: string }
> = {
  idle: {
    label: 'Standby',
    sublabel: 'Tap the orb to start hands-free voice triage, or launch a Field Walk above.',
    ringColor: 'border-[#DBD6CB]',
    coreBg: 'bg-[#14171A]',
  },
  connecting: {
    label: 'Connecting…',
    sublabel: 'Opening Gemini Live API bidirectional audio stream',
    ringColor: 'border-[#D98200]',
    coreBg: 'bg-[#D98200]',
  },
  listening: {
    label: 'Listening',
    sublabel: 'Speak naturally — interrupt anytime while standing at the hazard',
    ringColor: 'border-[#147A53]',
    coreBg: 'bg-[#147A53]',
  },
  thinking: {
    label: 'Auditing NYC Data',
    sublabel: 'Running Google Maps detour & live NYC 311 Socrata checks in parallel',
    ringColor: 'border-[#D98200]',
    coreBg: 'bg-[#D98200]',
  },
  speaking: {
    label: 'Speaking',
    sublabel: 'Delivering detour & 311 audit — speak over me anytime to interrupt',
    ringColor: 'border-[#004EA8]',
    coreBg: 'bg-[#004EA8]',
  },
  interrupted: {
    label: 'Interrupted',
    sublabel: 'Audio flushed immediately — go ahead, I am listening',
    ringColor: 'border-[#D63B24]',
    coreBg: 'bg-[#D63B24]',
  },
  error: {
    label: 'Connection Alert',
    sublabel: 'Check backend API key or retry voice session',
    ringColor: 'border-[#D63B24]',
    coreBg: 'bg-[#D63B24]',
  },
};

export function VoiceOrb({
  voiceState,
  wsConnected,
  micActive,
  cameraActive,
  audioLevel,
  gps,
  transcripts,
  videoElRef,
  onStartVoice,
  onStopVoice,
  onToggleCamera,
  onSnapCamera,
  onAttachGps,
  onSendText,
}: VoiceOrbProps) {
  const [draftText, setDraftText] = useState('');
  const meta = STATE_META[voiceState];
  const dynamicScale = wsConnected ? 1 + Math.min(0.18, audioLevel * 0.22) : 1;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!draftText.trim()) return;
    onSendText(draftText);
    setDraftText('');
  };

  return (
    <section aria-label="Voice Field Agent Console" className="civic-card rounded-2xl p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#14171A]">Field Voice Coordinator</h2>
          <p className="mono-code text-[11px] text-[#4A5560]">
            Gemini Live API · 16kHz PCM In / 24kHz PCM Out
          </p>
        </div>

        <span
          className={`mono-code inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
            wsConnected
              ? 'bg-[#147A53]/12 text-[#147A53]'
              : voiceState === 'thinking'
                ? 'bg-[#D98200]/15 text-[#9A5B00]'
                : 'bg-[#EDEAE2] text-[#4A5560]'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              wsConnected
                ? 'bg-[#147A53]'
                : voiceState === 'thinking'
                  ? 'bg-[#D98200]'
                  : 'bg-[#8A949E]'
            }`}
          />
          {meta.label}
        </span>
      </div>

      {/* Central Interactive Acoustic Orb */}
      <div className="my-6 flex flex-col items-center">
        <div className="relative flex h-36 w-36 items-center justify-center">
          {(voiceState === 'listening' || voiceState === 'speaking' || voiceState === 'thinking') && (
            <span
              className={`animate-signal-ring absolute inset-0 rounded-full border-2 ${meta.ringColor}`}
            />
          )}

          <div
            className={`absolute inset-2 rounded-full border-2 transition-transform duration-100 ${meta.ringColor}`}
            style={{ transform: `scale(${dynamicScale})` }}
          />

          <button
            id="voice-orb-toggle"
            type="button"
            onClick={wsConnected ? onStopVoice : onStartVoice}
            aria-label={wsConnected ? 'End live voice session' : 'Start live voice session'}
            className={`relative z-10 flex h-24 w-24 flex-col items-center justify-center rounded-full text-white shadow-md transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#004EA8] ${meta.coreBg} ${
              voiceState === 'speaking' ? 'animate-orb-breathe' : ''
            }`}
          >
            {voiceState === 'speaking' ? (
              <Volume2 className="h-8 w-8" />
            ) : wsConnected && micActive ? (
              <Mic className="h-8 w-8" />
            ) : wsConnected ? (
              <MicOff className="h-8 w-8" />
            ) : (
              <Mic className="h-8 w-8" />
            )}
            <span className="mono-code mt-1 text-[10px] font-semibold uppercase tracking-wider">
              {wsConnected ? 'End Live' : 'Speak'}
            </span>
          </button>
        </div>

        <p className="mt-2 max-w-sm text-center text-xs leading-relaxed text-[#4A5560]">
          {meta.sublabel}
        </p>

        {/* Secondary Multimodal Controls */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            id="toggle-camera-btn"
            type="button"
            onClick={onToggleCamera}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              cameraActive
                ? 'border-[#14171A] bg-[#14171A] text-white'
                : 'border-[#DBD6CB] bg-[#F5F3EE] text-[#14171A] hover:border-[#14171A]/50'
            }`}
          >
            {cameraActive ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
            {cameraActive ? 'Stop Camera' : 'Street Camera'}
          </button>

          {cameraActive && wsConnected && (
            <button
              id="snap-camera-btn"
              type="button"
              onClick={onSnapCamera}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#004EA8] bg-[#004EA8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#003E87]"
            >
              Send Frame Now
            </button>
          )}

          <button
            id="attach-gps-btn"
            type="button"
            onClick={onAttachGps}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              gps
                ? 'border-[#147A53] bg-[#147A53]/10 text-[#147A53]'
                : 'border-[#DBD6CB] bg-[#F5F3EE] text-[#14171A] hover:border-[#14171A]/50'
            }`}
          >
            <LocateFixed className="h-3.5 w-3.5" />
            {gps ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)}` : 'Pin GPS'}
          </button>
        </div>
      </div>

      {/* Live Street Camera Feed */}
      <div className={cameraActive ? 'mb-4 overflow-hidden rounded-xl border border-[#DBD6CB]' : 'hidden'}>
        <video
          ref={videoElRef}
          muted
          playsInline
          className="h-44 w-full bg-[#14171A] object-cover"
        />
        <div className="mono-code flex items-center justify-between bg-[#14171A] px-3 py-1.5 text-[11px] text-white/85">
          <span>Streaming JPEG frames to Gemini Live API</span>
          <span>1 frame / 1.5s</span>
        </div>
      </div>

      {/* Live Voice / Text Transcript */}
      <div className="rounded-xl border border-[#DBD6CB] bg-[#FAF8F4] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="mono-code text-[11px] font-semibold uppercase tracking-wider text-[#4A5560]">
            Live Field Transcript
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] text-[#D63B24]">
            <AlertTriangle className="h-3 w-3" />
            Life-safety emergencies route to 911
          </span>
        </div>

        <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
          {transcripts.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#4A5560]">
              No conversation yet. Tap <strong>Speak</strong> or pick a{' '}
              <strong>Simulate Field Walk</strong> scenario to hear/see live triage.
            </p>
          ) : (
            transcripts.map((entry) => (
              <div
                key={entry.id}
                className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
                  entry.role === 'user'
                    ? 'ml-4 border border-[#DBD6CB] bg-white text-[#14171A]'
                    : 'mr-4 border border-[#004EA8]/20 bg-[#004EA8]/[0.06] text-[#14171A]'
                }`}
              >
                <div className="mono-code mb-0.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-[#4A5560]">
                  <span className="font-semibold">
                    {entry.role === 'user' ? 'NYC Resident' : 'Mamdani Signal'}
                  </span>
                  <span>{entry.timestamp}</span>
                </div>
                <p className="whitespace-pre-wrap">{entry.text}</p>
              </div>
            ))
          )}
        </div>

        {/* Quiet-mode text injection into active Live WebSocket */}
        <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
          <input
            id="live-text-input"
            type="text"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder={
              wsConnected
                ? 'Type a follow-up or hazard detail into live session…'
                : 'Start Live Voice to chat directly, or click a Field Walk above…'
            }
            className="w-full rounded-lg border border-[#DBD6CB] bg-white px-3 py-2 text-xs text-[#14171A] placeholder:text-[#4A5560]/70 focus:border-[#004EA8] focus:outline-none"
          />
          <button
            id="send-live-text-btn"
            type="submit"
            disabled={!wsConnected || !draftText.trim()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#14171A] px-3 py-2 text-xs font-medium text-white transition-opacity hover:bg-[#2B3137] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </div>
    </section>
  );
}
