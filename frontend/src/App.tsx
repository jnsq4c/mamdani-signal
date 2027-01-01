import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, AlertOctagon, PhoneCall, RadioTower, X } from 'lucide-react';
import { AgentTrace } from './components/AgentTrace';
import { BriefCard } from './components/BriefCard';
import { DemoBar } from './components/DemoBar';
import { VoiceOrb } from './components/VoiceOrb';
import { useLiveAudio } from './hooks/useLiveAudio';

class CivicErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error captured cleanly by boundary fallback UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="civic-card rounded-sm border-[#C81E1E] p-6 text-sm text-[#111315]">
          <div className="font-bold text-[#9B1616]">Civic Interface Recovery</div>
          <p className="mt-1 text-xs text-[#42464D]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mono-code mt-3 inline-flex min-h-[44px] items-center rounded-sm bg-[#111315] px-4 text-xs font-bold uppercase text-white"
          >
            Reset Workspace
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const {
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
    clearError,
    clearLifeSafetyAlert,
  } = useLiveAudio();

  const activeScenario = scenarios.find((s) => s.id === activeScenarioId) ?? null;

  const mastheadDotColor =
    lifeSafetyAlert || voiceState === 'error'
      ? 'bg-[#C81E1E]'
      : voiceState === 'connecting' || voiceState === 'thinking'
        ? 'bg-[#D97706]'
        : wsConnected
          ? 'bg-[#007A3D]'
          : 'bg-[#767B82]';

  return (
    <div className="min-h-screen bg-[#F0EFEA] text-[#111315]">
      {/* Vignelli / NYC Transit Authority Obsidian Masthead */}
      <header className="sticky top-0 z-20 border-b-2 border-[#111315] bg-[#111315] text-white">
        <div className="h-[3px] w-full bg-white/15" aria-hidden="true" />
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-white bg-[#111315] text-white">
              <RadioTower className="h-5 w-5" />
              <span
                aria-hidden="true"
                className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[#111315] ${mastheadDotColor}`}
              />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold leading-tight tracking-[-0.025em] text-white sm:text-xl">
                Mamdani Signal
              </h1>
              <p className="truncate text-[11px] font-medium text-white/75 sm:text-xs">
                <span className="sm:hidden">NYC Field Agent · Gemini Live</span>
                <span className="hidden sm:inline">
                  NYC Civic Field Agent · Gemini Live API &amp; Google ADK
                </span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href="tel:911"
              className="mono-code inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm bg-[#C81E1E] px-3.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#A61717] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <PhoneCall className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Life Safety?</span>
              <span>Call 911</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-3.5 px-3.5 py-3.5 pb-12 sm:gap-4 sm:px-6 sm:py-4">
        <CivicErrorBoundary>
          {/* Deterministic Top-Level 911 Life-Safety Override Banner (fires in 0ms even offline) */}
          {lifeSafetyAlert && (
            <div
              id="life-safety-911-banner"
              role="alert"
              aria-live="assertive"
              className="flex flex-col gap-3 rounded-sm border-2 border-[#C81E1E] bg-[#C81E1E] p-4 text-white sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <AlertOctagon className="mt-0.5 h-6 w-6 shrink-0 text-white" />
                <div>
                  <div className="mono-code text-xs font-bold uppercase tracking-[0.1em] text-white/95">
                    Deterministic 911 Life-Safety Override · Trigger: {lifeSafetyAlert.trigger}
                  </div>
                  <p className="mt-1 text-sm font-bold leading-snug text-white">
                    {lifeSafetyAlert.directive}
                  </p>
                  <p className="mt-1 text-xs text-white/95">
                    Routine 311 paperwork is suspended until emergency responders have secured the scene.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href="tel:911"
                  className="mono-code inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-sm bg-white px-4 text-xs font-bold uppercase tracking-wide text-[#C81E1E] hover:bg-[#FDF0F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <PhoneCall className="h-4 w-4 shrink-0" />
                  <span>Dial 911 Now</span>
                </a>
                <button
                  type="button"
                  onClick={clearLifeSafetyAlert}
                  aria-label="Dismiss 911 emergency banner"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm border border-white/50 text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Visible Error Banner */}
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-sm border border-[#C81E1E] border-l-4 bg-[#FDF0F0] px-4 py-3 text-xs text-[#8E1515]"
            >
              <div className="flex items-start gap-2.5 pt-1">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C81E1E]" />
                <span className="font-medium leading-relaxed">{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={clearError}
                aria-label="Dismiss alert"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-sm text-[#8E1515] hover:bg-[#C81E1E]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81E1E]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* 1-Click Multimodal Judge Demo Wayfinding Bar */}
          <DemoBar
            scenarios={scenarios}
            activeScenarioId={activeScenarioId}
            activeScenario={activeScenario}
            demoRunning={demoRunning}
            wsConnected={wsConnected}
            voiceState={voiceState}
            onSelectScenario={runDemoScenario}
            onTriggerBargeIn={triggerBargeIn}
            onTriggerEmergency={triggerEmergencyTest}
          />

          {/* Primary Mobile-First Field Workspace */}
          <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-12">
            <div className="flex flex-col gap-4 sm:gap-5 lg:col-span-5">
              <VoiceOrb
                voiceState={voiceState}
                errorCode={errorCode}
                wsConnected={wsConnected}
                micActive={micActive}
                cameraActive={cameraActive}
                activeVisionFrameUrl={activeVisionFrameUrl}
                activeVisionCaption={activeVisionCaption}
                audioLevel={audioLevel}
                gps={gps}
                transcripts={transcripts}
                videoElRef={videoElRef}
                onStartVoice={startVoiceSession}
                onEnableMic={enableMicInActiveSession}
                onStopVoice={stopVoiceSession}
                onToggleCamera={toggleCamera}
                onSnapCamera={sendCameraSnapshot}
                onAttachGps={attachGps}
                onSendText={sendTextMessage}
              />

              <AgentTrace events={traceEvents} />
            </div>

            <div id="civic-dossier-anchor" className="lg:col-span-7">
              <BriefCard artifacts={artifacts} />
            </div>
          </div>
        </CivicErrorBoundary>
      </main>
    </div>
  );
}

export default App;
