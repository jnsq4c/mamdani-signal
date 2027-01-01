import { AlertOctagon, ArrowRight, Loader2, SkipForward } from 'lucide-react';
import type { AgentVoiceState, DemoScenario } from '../types';

interface DemoBarProps {
  scenarios: DemoScenario[];
  activeScenarioId: string | null;
  activeScenario: DemoScenario | null;
  demoRunning: boolean;
  wsConnected: boolean;
  voiceState: AgentVoiceState;
  onSelectScenario: (scenarioId: string) => void;
  onTriggerBargeIn: () => void;
  onTriggerEmergency: () => void;
}

const PROFILE_LABEL: Record<DemoScenario['mobility_profile'], string> = {
  wheelchair: 'Wheelchair',
  cyclist: 'Cyclist',
  stroller: 'Stroller',
  pedestrian: 'Pedestrian',
};

export function DemoBar({
  scenarios,
  activeScenarioId,
  activeScenario,
  demoRunning,
  wsConnected,
  voiceState,
  onSelectScenario,
  onTriggerBargeIn,
  onTriggerEmergency,
}: DemoBarProps) {
  const showBargeIn = Boolean(activeScenario) && (wsConnected || voiceState === 'speaking');

  return (
    <section
      aria-label="Try a live street demo"
      className="border-b border-[#141926] bg-[#FCFBF7]"
    >
      {/* Flush Index Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8D2C5] px-4 py-3 sm:px-6 lg:px-7">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-folio-heading text-[#141926]">Try a live street demo</h2>
          <span className="text-folio-sm text-[#3E485C]">
            Click any intersection to launch a live voice and vision walkthrough (no mic needed)
          </span>
        </div>

        <button
          id="demo-911-triage-btn"
          type="button"
          title="Simulate a life-safety emergency to test the instant 911 override guardrail"
          onClick={onTriggerEmergency}
          className="text-folio-sm inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[2px] border border-[#B81A1A] bg-[#FBEFEF] px-3.5 font-semibold text-[#B81A1A] transition-[background-color,color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#B81A1A] hover:text-[#FCFBF7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
        >
          <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Test 911 triage</span>
        </button>
      </div>

      {/* 3-Column Hairline-Divided Clickable Scenario Index */}
      <div className="grid grid-cols-1 divide-y divide-[#D8D2C5] md:grid-cols-3 md:divide-x md:divide-y-0">
        {scenarios.map((scenario) => {
          const isActive = activeScenarioId === scenario.id;
          const isLoading = demoRunning && isActive;
          const profileLabel = PROFILE_LABEL[scenario.mobility_profile] ?? 'Pedestrian';

          return (
            <button
              key={scenario.id}
              id={`demo-scenario-${scenario.id}`}
              type="button"
              disabled={demoRunning}
              aria-pressed={isActive}
              aria-busy={isLoading}
              onClick={() => onSelectScenario(scenario.id)}
              className={`group flex min-h-[64px] min-w-0 cursor-pointer flex-col justify-between gap-2 px-4 py-3.5 text-left transition-[background-color,border-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#004D9E] sm:px-5 lg:px-6 ${
                isActive
                  ? 'border-l-[3px] border-l-[#004D9E] bg-[#EFECE3]'
                  : 'border-l-[3px] border-l-transparent bg-[#FCFBF7] hover:border-l-[#004D9E]/60 hover:bg-[#EFECE3]/75'
              } disabled:cursor-wait disabled:opacity-75`}
            >
              <div className="min-w-0">
                <div className="text-folio-body font-semibold text-[#141926] group-hover:text-[#004D9E]">
                  {scenario.title}
                </div>
                <div className="text-folio-sm mt-0.5 text-[#3E485C]">{scenario.subtitle}</div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <span className="text-folio-sm tabular-nums-strict text-[#3E485C]">
                  {profileLabel} · {scenario.borough}
                </span>

                <span className="text-folio-sm inline-flex shrink-0 items-center gap-1 font-semibold text-[#004D9E] group-hover:underline">
                  {isLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7E4500]" aria-hidden="true" />
                      <span className="text-[#7E4500]">Running…</span>
                    </>
                  ) : (
                    <>
                      <span>{isActive ? 'Replay demo' : 'Run demo'}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 shrink-0 transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </>
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Live Mid-Sentence Barge-In Stratum */}
      {showBargeIn && activeScenario && (
        <div className="flex flex-col items-stretch justify-between gap-3 border-t border-[#D8D2C5] border-l-[3px] border-l-[#7E4500] bg-[#FBF3E4] px-4 py-3 sm:flex-row sm:items-center sm:px-6 lg:px-7">
          <p className="text-folio-sm min-w-0 font-medium text-[#141926]">
            {voiceState === 'speaking'
              ? 'Interrupt mid-sentence to flush live audio and reroute immediately.'
              : 'Send a live detour interruption to reroute around a second blocked street.'}
          </p>
          <button
            id="demo-barge-in-btn"
            type="button"
            onClick={onTriggerBargeIn}
            className="text-folio-sm inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[2px] bg-[#141926] px-4 py-2 text-center font-semibold text-[#FCFBF7] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#2A364E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E] sm:shrink-0 sm:whitespace-nowrap"
          >
            <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{activeScenario.barge_in_label}</span>
          </button>
        </div>
      )}
    </section>
  );
}
