import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, AlertOctagon, PhoneCall, X } from 'lucide-react';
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
        <div
          role="alert"
          className="border-b border-[#D8D2C5] border-l-[3px] border-l-[#962B19] bg-[#FBF0EC] p-6 text-[#141926]"
        >
          <div className="text-folio-heading text-[#962B19]">Civic interface recovery</div>
          <p className="text-folio-sm mt-2 text-[#3E485C]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="text-folio-sm mt-4 inline-flex min-h-[44px] items-center rounded-[2px] bg-[#141926] px-4 font-semibold text-[#FCFBF7] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#2A364E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
          >
            Reset workspace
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

  return (
    <div className="min-h-screen overflow-x-clip text-[#141926]">
      {/* Ultramarine-Obsidian Architectural Masthead (56px single line) */}
      <header className="sticky top-0 z-20 border-b border-[#141926] bg-[#141926] text-[#FCFBF7]">
        <div className="h-[1px] w-full bg-[#FCFBF7]/16" aria-hidden="true" />
        <div className="mx-auto flex h-[56px] max-w-[1240px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-7">
          <div className="flex min-w-0 items-baseline gap-3">
            <h1 className="font-editorial text-folio-display truncate font-medium text-[#FCFBF7]">
              Mamdani Signal
            </h1>
            <span className="text-folio-sm hidden shrink-0 font-normal text-[#D8D2C5] sm:inline">
              NYC civic field agent
            </span>
          </div>

          <a
            href="tel:911"
            className="text-folio-sm inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[2px] bg-[#B81A1A] px-4 font-semibold text-[#FCFBF7] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#991515] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FCFBF7]"
          >
            <PhoneCall className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Call 911</span>
          </a>
        </div>

        {/* Deterministic Top-Level 911 Life-Safety Override Stratum (pinned cleanly beneath masthead at any scroll offset) */}
        {lifeSafetyAlert && (
          <div
            id="life-safety-911-banner"
            role="alert"
            aria-live="assertive"
            className="border-t border-[#FCFBF7]/20 bg-[#B81A1A] text-[#FCFBF7]"
          >
            <div className="mx-auto flex max-w-[1240px] flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-7">
              <div className="flex min-w-0 items-start gap-3">
                <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-[#FCFBF7]" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-folio-sm font-semibold text-[#FCFBF7]">
                    Life-safety 911 override · Trigger: {lifeSafetyAlert.trigger}
                  </div>
                  <p className="text-folio-body mt-0.5 font-semibold text-[#FCFBF7]">
                    {lifeSafetyAlert.directive}
                  </p>
                  <p className="text-folio-sm mt-0.5 text-[#FCFBF7]/90">
                    Routine 311 paperwork is paused until emergency responders have secured the scene.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href="tel:911"
                  className="text-folio-sm inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[2px] bg-[#FCFBF7] px-4 font-semibold text-[#B81A1A] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#FBEFEF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FCFBF7]"
                >
                  <PhoneCall className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Dial 911 now</span>
                </a>
                <button
                  type="button"
                  onClick={clearLifeSafetyAlert}
                  aria-label="Dismiss 911 emergency banner"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[2px] border border-[#FCFBF7]/50 text-[#FCFBF7] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#FCFBF7]/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FCFBF7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Unified Sunlit Architectural Civic Folio Sheet */}
      <main className="mx-auto max-w-[1240px] bg-[#FCFBF7] lg:my-6 lg:border lg:border-[#D8D2C5]">
        <CivicErrorBoundary>

          {/* Non-911 Service Error Stratum (Burnt Sienna — distinct from 911 Vermilion) */}
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 border-b border-[#D8D2C5] border-l-[3px] border-l-[#962B19] bg-[#FBF0EC] px-4 py-3 text-[#962B19] sm:px-6 lg:px-7"
            >
              <div className="flex min-w-0 items-start gap-2.5 pt-1">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#962B19]" aria-hidden="true" />
                <span className="text-folio-sm font-medium">{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={clearError}
                aria-label="Dismiss alert"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[2px] text-[#962B19] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#962B19]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Compact Civic Orientation & How-To-Use Band */}
          <section
            aria-label="About Mamdani Signal"
            className="border-b border-[#D8D2C5] bg-[#EFECE3]/55 px-4 py-4 sm:px-6 lg:px-7"
          >
            <h2 className="text-folio-heading text-[#141926]">
              Navigate blocked NYC streets and escalate chronic 311 failures
            </h2>
            <p className="text-folio-body mt-1 max-w-[72ch] text-[#3E485C]">
              Speak or share a camera frame when a curb ramp, bike lane, or sidewalk is blocked.
              Mamdani Signal speaks an accessible detour, checks live NYC 311 closure history, and
              compiles a ready-to-send City Hall escalation brief.
            </p>
            <ol className="mt-3 grid grid-cols-1 gap-2 border-t border-[#D8D2C5] pt-3 sm:grid-cols-3 sm:gap-5">
              <li className="text-folio-sm text-[#3E485C]">
                <span className="tabular-nums-strict font-semibold text-[#141926]">1. Start: </span>
                Click any street demo below (no mic needed) or press Speak.
              </li>
              <li className="text-folio-sm text-[#3E485C]">
                <span className="tabular-nums-strict font-semibold text-[#141926]">
                  2. Detour &amp; audit:{' '}
                </span>
                Hear a safe route while live NYC 311 tickets stream in.
              </li>
              <li className="text-folio-sm text-[#3E485C]">
                <span className="tabular-nums-strict font-semibold text-[#141926]">
                  3. Reroute or send:{' '}
                </span>
                Interrupt mid-sentence to reroute, or copy and email the brief.
              </li>
            </ol>
          </section>

          {/* Flush Live Street Demo Index Stratum */}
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

          {/* Alberti 5:7 Asymmetric Workspace divided by 1px Architectural Hairline */}
          <div className="grid grid-cols-1 items-start lg:grid-cols-[minmax(360px,5fr)_7fr] lg:divide-x lg:divide-[#D8D2C5]">
            <div className="flex min-w-0 flex-col divide-y divide-[#D8D2C5] border-b border-[#D8D2C5] lg:border-b-0">
              <VoiceOrb
                voiceState={voiceState}
                errorCode={errorCode}
                wsConnected={wsConnected}
                micActive={micActive}
                cameraActive={cameraActive}
                lifeSafetyActive={Boolean(lifeSafetyAlert)}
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

            <div id="civic-dossier-anchor" className="min-w-0">
              <BriefCard
                artifacts={artifacts}
                demoRunning={demoRunning}
                onStartSampleDemo={() => runDemoScenario('curb-cut-14th')}
              />
            </div>
          </div>
        </CivicErrorBoundary>
      </main>
    </div>
  );
}

export default App;
