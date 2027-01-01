import { AlertCircle, PhoneCall, RadioTower, X } from 'lucide-react';
import { AgentTrace } from './components/AgentTrace';
import { BriefCard } from './components/BriefCard';
import { DemoBar } from './components/DemoBar';
import { VoiceOrb } from './components/VoiceOrb';
import { useLiveAudio } from './hooks/useLiveAudio';

export function App() {
  const {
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
    clearError,
  } = useLiveAudio();

  return (
    <div className="min-h-screen bg-[#F0EFEA] text-[#111315]">
      {/* Vignelli / NYC Transit Authority Obsidian Masthead */}
      <header className="sticky top-0 z-20 border-b-2 border-[#111315] bg-[#111315] text-white">
        <div className="h-[3px] w-full bg-white/15" aria-hidden="true" />
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-white bg-[#111315] text-white">
              <RadioTower className="h-5 w-5" />
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[#111315] bg-[#007A3D]"
              />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold leading-tight tracking-[-0.025em] text-white sm:text-xl">
                Mamdani Signal
              </h1>
              <p className="truncate text-[11px] font-medium text-white/75 sm:text-xs">
                NYC Civic Field Agent · Gemini Live API &amp; Google ADK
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

      <main className="mx-auto flex max-w-6xl flex-col gap-4 px-3.5 py-4 pb-12 sm:gap-5 sm:px-6 sm:py-5">
        {/* Visible Error Banner if API key missing or network issue */}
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

        {/* 1-Click Judge Demo Wayfinding Bar */}
        <DemoBar
          activeScenarioId={activeScenarioId}
          demoRunning={demoRunning}
          wsConnected={wsConnected}
          onSelectScenario={runDemoScenario}
        />

        {/* Primary Mobile-First Field Workspace */}
        <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-12">
          <div className="flex flex-col gap-4 sm:gap-5 lg:col-span-5">
            <VoiceOrb
              voiceState={voiceState}
              wsConnected={wsConnected}
              micActive={micActive}
              cameraActive={cameraActive}
              audioLevel={audioLevel}
              gps={gps}
              transcripts={transcripts}
              videoElRef={videoElRef}
              onStartVoice={startVoiceSession}
              onStopVoice={stopVoiceSession}
              onToggleCamera={toggleCamera}
              onSnapCamera={sendCameraSnapshot}
              onAttachGps={attachGps}
              onSendText={sendTextMessage}
            />

            <AgentTrace events={traceEvents} />
          </div>

          <div className="lg:col-span-7">
            <BriefCard artifacts={artifacts} />
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
