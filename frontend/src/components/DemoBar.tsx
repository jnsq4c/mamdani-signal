import {
  Accessibility,
  AlertOctagon,
  Baby,
  Bike,
  Footprints,
  Loader2,
  Play,
  Radio,
  SkipForward,
} from 'lucide-react';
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

// #9A5700 achieves 5.2:1 WCAG 2.1 AA contrast with white text
const ROUTE_BULLET: Record<
  DemoScenario['mobility_profile'],
  { code: string; bg: string; label: string }
> = {
  wheelchair: { code: '14', bg: 'bg-[#0052A5]', label: 'Wheelchair' },
  cyclist: { code: 'BK', bg: 'bg-[#007A3D]', label: 'Cyclist' },
  stroller: { code: '125', bg: 'bg-[#9A5700]', label: 'Stroller' },
  pedestrian: { code: 'NY', bg: 'bg-[#111315]', label: 'Pedestrian' },
};

function MobilityIcon({ profile }: { profile: DemoScenario['mobility_profile'] }) {
  if (profile === 'wheelchair') return <Accessibility className="h-3.5 w-3.5 shrink-0" />;
  if (profile === 'cyclist') return <Bike className="h-3.5 w-3.5 shrink-0" />;
  if (profile === 'pedestrian') return <Footprints className="h-3.5 w-3.5 shrink-0" />;
  return <Baby className="h-3.5 w-3.5 shrink-0" />;
}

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
      aria-label="1-Click Live Multimodal Field Walk Demo"
      className="civic-card rounded-sm p-3 sm:p-3.5"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#D5D2C9] pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mono-code inline-flex items-center bg-[#111315] px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-white">
            1-Click Live Demo
          </span>
          <h2 className="text-sm font-bold tracking-[-0.015em] text-[#111315] sm:text-base">
            Simulate Field Walk (Voice + Street Vision)
          </h2>
          <span className="hidden text-xs text-[#42464D] lg:inline">
            — Speaks live via Gemini Live API with simulated street frames &amp; parallel 311 audit
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="mono-code inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border border-[#D5D2C9] bg-[#F7F6F2] px-2.5 py-1 text-[11px] font-semibold text-[#111315]">
            <Radio
              className={`h-3.5 w-3.5 shrink-0 ${wsConnected ? 'text-[#007A3D]' : 'text-[#0052A5]'}`}
            />
            <span>{wsConnected ? 'Gemini Live Audio Active' : 'Opens Live Voice + Vision'}</span>
          </div>

          <button
            id="demo-911-triage-btn"
            type="button"
            onClick={onTriggerEmergency}
            className="mono-code inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border border-[#C81E1E] bg-[#FDF0F0] px-3 text-[11px] font-bold uppercase tracking-wide text-[#9B1616] transition-colors hover:bg-[#C81E1E] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C81E1E]"
          >
            <AlertOctagon className="h-3.5 w-3.5 shrink-0" />
            <span>Test 911 Triage</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 md:grid-cols-3 md:gap-2.5">
        {scenarios.map((scenario) => {
          const isActive = activeScenarioId === scenario.id;
          const isLoading = demoRunning && isActive;
          const bullet = ROUTE_BULLET[scenario.mobility_profile] ?? ROUTE_BULLET.pedestrian;

          return (
            <button
              key={scenario.id}
              id={`demo-scenario-${scenario.id}`}
              type="button"
              disabled={demoRunning}
              aria-pressed={isActive}
              aria-busy={isLoading}
              onClick={() => onSelectScenario(scenario.id)}
              className={`group flex min-h-[56px] items-center justify-between gap-3 rounded-sm border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5] md:flex-col md:items-stretch md:justify-between md:p-2.5 ${
                isActive
                  ? 'border-[#111315] bg-[#F0EFEA] ring-1 ring-[#111315]'
                  : 'border-[#D5D2C9] bg-white hover:border-[#111315] hover:bg-[#F7F6F2]'
              } disabled:cursor-wait disabled:opacity-75`}
            >
              <div className="flex min-w-0 items-center gap-2.5 md:flex-col md:items-stretch md:gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`mono-code inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${bullet.bg}`}
                    >
                      {bullet.code}
                    </span>
                    <span className="hidden items-center gap-1 text-xs font-semibold text-[#42464D] md:inline-flex">
                      <MobilityIcon profile={scenario.mobility_profile} />
                      <span>{bullet.label}</span>
                      <span aria-hidden="true">·</span>
                      <span>{scenario.borough}</span>
                    </span>
                  </div>

                  <span
                    className={`hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors md:inline-flex ${
                      isActive
                        ? 'border-[#111315] bg-[#111315] text-white'
                        : 'border-[#D5D2C9] bg-[#F7F6F2] text-[#111315] group-hover:border-[#111315] group-hover:bg-[#111315] group-hover:text-white'
                    }`}
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5 translate-x-[1px]" />
                    )}
                  </span>
                </div>

                <div className="min-w-0">
                  <div className="truncate text-sm font-bold leading-snug text-[#111315]">
                    {scenario.title}
                  </div>
                  <div className="text-xs font-semibold leading-snug text-[#C81E1E]">
                    {scenario.subtitle}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-[#42464D] md:hidden">
                    {bullet.label} · {scenario.borough}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-between gap-2 md:mt-1.5 md:border-t md:border-[#ECEAE2] md:pt-1.5">
                <span className="mono-code hidden text-[11px] font-medium text-[#42464D] md:inline">
                  {scenario.latitude.toFixed(4)}, {scenario.longitude.toFixed(4)}
                </span>
                <span
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors md:hidden ${
                    isActive
                      ? 'border-[#111315] bg-[#111315] text-white'
                      : 'border-[#D5D2C9] bg-[#F7F6F2] text-[#111315] group-hover:border-[#111315] group-hover:bg-[#111315] group-hover:text-white'
                  }`}
                >
                  {isLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 translate-x-[1px]" />
                  )}
                </span>
                <span className="mono-code hidden text-[10px] font-bold uppercase tracking-wider text-[#111315] group-hover:underline md:inline">
                  {isLoading ? 'Live…' : 'Live Walk'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Live Mid-Sentence Barge-In Trigger — wraps cleanly on 375px phones */}
      {showBargeIn && activeScenario && (
        <div className="mt-2.5 flex flex-col items-stretch justify-between gap-2 border-t border-[#D5D2C9] bg-[#FEF7E6] p-2.5 sm:flex-row sm:items-center">
          <div className="text-xs font-medium text-[#111315]">
            <span className="mono-code mr-1.5 rounded-sm bg-[#9A5700] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
              Live Barge-In
            </span>
            {voiceState === 'speaking'
              ? 'Interrupt mid-sentence: flush 24kHz audio & reroute instantly.'
              : 'Send a live detour interruption to reroute around a second blocked street.'}
          </div>
          <button
            id="demo-barge-in-btn"
            type="button"
            onClick={onTriggerBargeIn}
            className="mono-code inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-sm bg-[#111315] px-3 py-2 text-center text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#2A2E33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111315] sm:shrink-0 sm:whitespace-nowrap"
          >
            <SkipForward className="h-3.5 w-3.5 shrink-0" />
            <span>{activeScenario.barge_in_label}</span>
          </button>
        </div>
      )}
    </section>
  );
}
