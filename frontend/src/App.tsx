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
    <div className="min-h-screen bg-[#F5F3EE] text-[#14171A]">
      {/* Municipal Signal Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[#DBD6CB] bg-[#F5F3EE]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#14171A] text-white shadow-xs">
              <RadioTower className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight text-[#14171A] sm:text-xl">
                Mamdani Signal
              </h1>
              <p className="text-[11px] font-medium text-[#4A5560] sm:text-xs">
                Voice-First NYC Civic Field Agent · Gemini Live API &amp; Google ADK
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="tel:911"
              className="mono-code inline-flex items-center gap-1.5 rounded-lg border border-[#D63B24]/30 bg-[#D63B24]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#B42914] transition-colors hover:bg-[#D63B24]/15"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Life Safety?</span> Call 911
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-5 pb-12 sm:px-6">
        {/* Visible Error Banner if API key missing or network issue */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-[#D63B24]/40 bg-[#D63B24]/10 px-4 py-3 text-xs text-[#8E1F0F]"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D63B24]" />
              <span className="leading-relaxed">{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={clearError}
              aria-label="Dismiss alert"
              className="rounded p-0.5 text-[#8E1F0F] hover:bg-[#D63B24]/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* 1-Click Judge Demo Bar */}
        <DemoBar
          activeScenarioId={activeScenarioId}
          demoRunning={demoRunning}
          wsConnected={wsConnected}
          onSelectScenario={runDemoScenario}
        />

        {/* Primary Mobile-First Field Workspace */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-5">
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
