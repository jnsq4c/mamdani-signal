import { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Loader2,
  Terminal,
  Zap,
} from 'lucide-react';
import type { TraceItem } from '../types';

interface AgentTraceProps {
  events: TraceItem[];
}

export function AgentTrace({ events }: AgentTraceProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section aria-label="Live Google ADK Agent Trace" className="civic-card rounded-sm p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#D5D2C9] pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Terminal className="h-4 w-4 shrink-0 text-[#111315]" />
          <h2 className="truncate text-base font-bold tracking-[-0.015em] text-[#111315]">
            Live Agent Trace
          </h2>
        </div>
        <span className="mono-code shrink-0 whitespace-nowrap rounded-sm border border-[#D5D2C9] bg-[#F7F6F2] px-2 py-0.5 text-[11px] font-bold text-[#111315]">
          {events.length} {events.length === 1 ? 'event' : 'events'}
        </span>
      </div>

      {events.length === 0 ? (
        <div className="border border-dashed border-[#D5D2C9] bg-[#F7F6F2] px-4 py-5 text-center">
          <Activity className="mx-auto h-5 w-5 text-[#42464D]" />
          <p className="mt-2 text-xs font-bold text-[#111315]">
            Parallel Google ADK Orchestration Ready
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#42464D]">
            Concurrent detour geocoding, filtered NYC 311 Socrata queries, and grounded civic brief
            compilation stream here in real time.
          </p>
        </div>
      ) : (
        <ol className="divide-y divide-[#E4E1D8] border border-[#D5D2C9] bg-[#F7F6F2]">
          {events.map((item) => {
            const isExpanded = Boolean(expandedIds[item.id]);
            const hasPayload = Boolean(item.args || item.response);

            return (
              <li key={item.id} className="bg-white px-3 py-2.5 transition-colors">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 shrink-0">
                    {item.status === 'running' ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#9A5700]" />
                    ) : item.status === 'done' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#007A3D]" />
                    ) : item.status === 'error' ? (
                      <CircleAlert className="h-4 w-4 text-[#C81E1E]" />
                    ) : (
                      <Zap className="h-4 w-4 text-[#0052A5]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    {/* Wraps cleanly on 375px mobile & narrow desktop columns so titles never crush */}
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="min-w-0 text-xs font-bold leading-snug text-[#111315]">
                        {item.title}
                      </span>

                      <div className="mono-code flex flex-wrap items-center gap-1 whitespace-nowrap">
                        {item.parallel && (
                          <span className="rounded-sm bg-[#EBF3FB] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#0052A5]">
                            Parallel
                          </span>
                        )}
                        {item.type === 'tool' && item.status === 'done' && item.verified && (
                          <span className="rounded-sm bg-[#EBF7F0] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#006130]">
                            Verified
                          </span>
                        )}
                        {item.type === 'tool' && item.status === 'done' && item.fallback && (
                          <span className="rounded-sm bg-[#FEF7E6] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#7A4400]">
                            Street Grid
                          </span>
                        )}
                        {typeof item.durationMs === 'number' && (
                          <span className="rounded-sm border border-[#D5D2C9] bg-[#F7F6F2] px-1.5 py-0.5 text-[10px] font-bold text-[#111315]">
                            {item.durationMs}ms
                          </span>
                        )}
                        <span className="text-[10px] font-medium text-[#42464D]">
                          {item.timestamp}
                        </span>
                      </div>
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-[#42464D]">{item.detail}</p>

                    {hasPayload && (
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpand(item.id)}
                        className="mono-code mt-1 inline-flex min-h-[44px] items-center gap-1 text-[11px] font-bold text-[#0052A5] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5]"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>
                          {isExpanded ? 'Hide ADK JSON payload' : 'Inspect ADK JSON payload'}
                        </span>
                      </button>
                    )}

                    {isExpanded && hasPayload && (
                      <div className="mt-1.5 space-y-2 border-t border-[#D5D2C9] bg-[#F7F6F2] p-2.5">
                        {item.args && (
                          <div>
                            <div className="mono-code text-[10px] font-bold uppercase tracking-wider text-[#42464D]">
                              Arguments
                            </div>
                            <pre className="mono-code mt-1 overflow-x-auto text-[11px] text-[#111315]">
                              {JSON.stringify(item.args, null, 2)}
                            </pre>
                          </div>
                        )}
                        {item.response && (
                          <div>
                            <div className="mono-code text-[10px] font-bold uppercase tracking-wider text-[#42464D]">
                              Tool Output
                            </div>
                            <pre className="mono-code mt-1 max-h-56 overflow-auto text-[11px] text-[#111315]">
                              {JSON.stringify(item.response, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
