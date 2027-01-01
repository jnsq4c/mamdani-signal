import { AlertOctagon, Loader2, SkipForward } from 'lucide-react';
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
      aria-label="Field walks"
      className="border-b border-[#141926] bg-[#FCFBF7]"
    >
      {/* Flush Index Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8D2C5] px-4 py-3 sm:px-6 lg:px-7">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-folio-heading text-[#141926]">Field walks</h2>
          <span className="text-folio-sm hidden text-[#3E485C] lg:inline">
            Live Gemini voice, simulated NYC street vision, and parallel 311 verification
          </span>
        </div>

        <button
          id="demo-911-triage-btn"
          type="button"
          onClick={onTriggerEmergency}
          className="text-folio-sm inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[2px] border border-[#B81A1A] bg-[#FBEFEF] px-3.5 font-semibold text-[#B81A1A] transition-[background-color,color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#B81A1A] hover:text-[#FCFBF7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
        >
          <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Test 911 triage</span>
        </button>
      </div>

      {/* 3-Column Hairline-Divided Scenario Index */}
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
              className={`group flex min-h-[60px] min-w-0 flex-col justify-between gap-1.5 px-4 py-3.5 text-left transition-[background-color,border-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#004D9E] sm:px-5 lg:px-6 ${
                isActive
                  ? 'border-l-[3px] border-l-[#004D9E] bg-[#EFECE3]'
                  : 'border-l-[3px] border-l-transparent bg-[#FCFBF7] hover:bg-[#EFECE3]/65'
              } disabled:cursor-wait disabled:opacity-75`}
            >
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-folio-body min-w-0 font-semibold text-[#141926] group-hover:text-[#004D9E]">
                    {scenario.title}
                  </span>
                  {isLoading && (
                    <Loader2
                      className="mt-1 h-4 w-4 shrink-0 animate-spin text-[#7E4500]"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="text-folio-sm mt-0.5 text-[#3E485C]">{scenario.subtitle}</div>
              </div>

              <div className="text-folio-sm tabular-nums-strict flex flex-wrap items-center gap-x-1.5 text-[#3E485C]">
                <span>{profileLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{scenario.borough}</span>
                <span aria-hidden="true" className="hidden sm:inline">
                  ·
                </span>
                <span className="hidden sm:inline">
                  {scenario.latitude.toFixed(4)}, {scenario.longitude.toFixed(4)}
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
            className="text-folio-sm inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[2px] bg-[#141926] px-4 py-2 text-center font-semibold text-[#FCFBF7] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#2A364E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E] sm:shrink-0 sm:whitespace-nowrap"
          >
            <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{activeScenario.barge_in_label}</span>
          </button>
        </div>
      )}
    </section>
  );
}
