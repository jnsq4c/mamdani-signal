import { Accessibility, Baby, Bike, Loader2, Play, Radio } from 'lucide-react';
import type { DemoScenario } from '../types';

export const DEFAULT_DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'curb-cut-14th',
    title: '14th St & 6th Ave',
    subtitle: 'Blocked ADA Curb Cut',
    borough: 'Manhattan',
    mobility_profile: 'wheelchair',
    hazard_type: 'blocked curb cut',
    location_query: 'W 14th St & 6th Ave, New York, NY',
    latitude: 40.7376,
    longitude: -73.9965,
    resident_quote:
      'Power wheelchair blocked at 14th St & 6th Ave by a delivery van parked across the ADA ramp.',
  },
  {
    id: 'bike-lane-atlantic',
    title: 'Atlantic Ave & 4th Ave',
    subtitle: 'Blocked Bike Lane',
    borough: 'Brooklyn',
    mobility_profile: 'cyclist',
    hazard_type: 'blocked bike lane',
    location_query: 'Atlantic Ave & 4th Ave, Brooklyn, NY',
    latitude: 40.6844,
    longitude: -73.9788,
    resident_quote:
      'Box truck blocking the Atlantic Ave bike lane and pushing cyclists into fast multi-lane traffic.',
  },
  {
    id: 'sidewalk-125th',
    title: '125th St & Lenox Ave',
    subtitle: 'Sidewalk Scaffolding Hazard',
    borough: 'Harlem',
    mobility_profile: 'stroller',
    hazard_type: 'sidewalk scaffolding hazard',
    location_query: 'W 125th St & Malcolm X Blvd, New York, NY',
    latitude: 40.8079,
    longitude: -73.9455,
    resident_quote:
      'Double stroller blocked by broken sidewalk flags and sagging scaffolding under two feet wide.',
  },
];

interface DemoBarProps {
  scenarios?: DemoScenario[];
  activeScenarioId: string | null;
  demoRunning: boolean;
  wsConnected: boolean;
  onSelectScenario: (scenarioId: string) => void;
}

function MobilityIcon({ profile }: { profile: DemoScenario['mobility_profile'] }) {
  if (profile === 'wheelchair') return <Accessibility className="h-4 w-4 text-[#004EA8]" />;
  if (profile === 'cyclist') return <Bike className="h-4 w-4 text-[#147A53]" />;
  return <Baby className="h-4 w-4 text-[#D98200]" />;
}

export function DemoBar({
  scenarios = DEFAULT_DEMO_SCENARIOS,
  activeScenarioId,
  demoRunning,
  wsConnected,
  onSelectScenario,
}: DemoBarProps) {
  return (
    <section
      aria-label="1-Click Simulate Field Walk Demo Mode"
      className="civic-card rounded-2xl p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="mono-code rounded bg-[#14171A] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white">
              1-Click Judge Demo
            </span>
            <h2 className="text-base font-semibold text-[#14171A] sm:text-lg">
              Simulate Field Walk
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#4A5560] sm:text-sm">
            Trigger the live Gemini + Google ADK pipeline (Maps detour, live NYC 311 audit, and
            escalation brief) without mic or GPS permissions.
          </p>
        </div>

        <div className="mono-code inline-flex items-center gap-1.5 self-start rounded-full border border-[#DBD6CB] bg-[#F5F3EE] px-2.5 py-1 text-[11px] text-[#4A5560] sm:self-center">
          <Radio className={`h-3.5 w-3.5 ${wsConnected ? 'text-[#147A53]' : 'text-[#004EA8]'}`} />
          {wsConnected ? 'Injects into Live Voice Stream' : 'Streams Live ADK Run'}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        {scenarios.map((scenario) => {
          const isActive = activeScenarioId === scenario.id;
          const isLoading = demoRunning && isActive;
          return (
            <button
              key={scenario.id}
              id={`demo-scenario-${scenario.id}`}
              type="button"
              disabled={demoRunning}
              onClick={() => onSelectScenario(scenario.id)}
              className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004EA8] ${
                isActive
                  ? 'border-[#14171A] bg-[#F5F3EE] shadow-xs'
                  : 'border-[#DBD6CB] bg-white hover:border-[#14171A]/50 hover:bg-[#FAF8F4]'
              } disabled:cursor-wait disabled:opacity-75`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A5560]">
                    <MobilityIcon profile={scenario.mobility_profile} />
                    <span className="capitalize">{scenario.mobility_profile}</span>
                    <span aria-hidden="true">·</span>
                    <span>{scenario.borough}</span>
                  </span>
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      isActive
                        ? 'border-[#14171A] bg-[#14171A] text-white'
                        : 'border-[#DBD6CB] bg-[#F5F3EE] text-[#14171A] group-hover:bg-[#14171A] group-hover:text-white'
                    }`}
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5 translate-x-[1px]" />
                    )}
                  </span>
                </div>

                <div className="mt-2 font-semibold text-[#14171A]">{scenario.title}</div>
                <div className="text-xs font-medium text-[#D63B24]">{scenario.subtitle}</div>
              </div>

              <div className="mono-code mt-2.5 text-[11px] text-[#4A5560]">
                {scenario.latitude.toFixed(4)}, {scenario.longitude.toFixed(4)}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
