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

const ROUTE_BULLET: Record<
  DemoScenario['mobility_profile'],
  { code: string; bg: string; label: string }
> = {
  wheelchair: { code: '14', bg: 'bg-[#0052A5]', label: 'Wheelchair' },
  cyclist: { code: 'BK', bg: 'bg-[#007A3D]', label: 'Cyclist' },
  stroller: { code: '125', bg: 'bg-[#B86B00]', label: 'Stroller' },
  pedestrian: { code: 'NY', bg: 'bg-[#111315]', label: 'Pedestrian' },
};

function MobilityIcon({ profile }: { profile: DemoScenario['mobility_profile'] }) {
  if (profile === 'wheelchair') return <Accessibility className="h-3.5 w-3.5 shrink-0" />;
  if (profile === 'cyclist') return <Bike className="h-3.5 w-3.5 shrink-0" />;
  return <Baby className="h-3.5 w-3.5 shrink-0" />;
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
      className="civic-card rounded-sm p-3.5 sm:p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#D5D2C9] pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mono-code inline-flex items-center bg-[#111315] px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-white">
            1-Click Demo
          </span>
          <h2 className="text-sm font-bold tracking-[-0.015em] text-[#111315] sm:text-base">
            Simulate Field Walk
          </h2>
          <span className="hidden text-xs text-[#42464D] md:inline">
            — Live Maps detour, NYC 311 audit &amp; escalation brief without mic or GPS
          </span>
        </div>

        <div className="mono-code inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border border-[#D5D2C9] bg-[#F7F6F2] px-2.5 py-1 text-[11px] font-semibold text-[#111315]">
          <Radio
            className={`h-3.5 w-3.5 shrink-0 ${wsConnected ? 'text-[#007A3D]' : 'text-[#0052A5]'}`}
          />
          <span>{wsConnected ? 'Live Voice Stream' : 'Streams Live ADK Run'}</span>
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
              onClick={() => onSelectScenario(scenario.id)}
              className={`group flex min-h-[60px] items-center justify-between gap-3 rounded-sm border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5] md:flex-col md:items-stretch md:justify-between md:p-3 ${
                isActive
                  ? 'border-[#111315] bg-[#F0EFEA] ring-1 ring-[#111315]'
                  : 'border-[#D5D2C9] bg-white hover:border-[#111315] hover:bg-[#F7F6F2]'
              } disabled:cursor-wait disabled:opacity-75`}
            >
              <div className="flex min-w-0 items-center gap-2.5 md:flex-col md:items-stretch md:gap-2">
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

              <div className="flex shrink-0 items-center justify-between gap-2 md:mt-2 md:border-t md:border-[#ECEAE2] md:pt-2">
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
                  {isLoading ? 'Running…' : 'Run Walk'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
