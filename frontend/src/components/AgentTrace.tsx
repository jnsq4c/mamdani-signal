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
    <section aria-label="Live Google ADK Agent Trace" className="civic-card rounded-2xl p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-[#14171A]" />
          <h2 className="text-base font-semibold text-[#14171A]">Live Agent Trace</h2>
        </div>
        <span className="mono-code rounded-full border border-[#DBD6CB] bg-[#F5F3EE] px-2.5 py-0.5 text-[11px] text-[#4A5560]">
          {events.length} {events.length === 1 ? 'event' : 'events'}
        </span>
      </div>

      {events.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#DBD6CB] bg-[#FAF8F4] px-4 py-6 text-center">
          <Activity className="mx-auto h-5 w-5 text-[#4A5560]" />
          <p className="mt-2 text-xs font-medium text-[#14171A]">
            Google ADK Tool Orchestration Stream Ready
          </p>
          <p className="mt-1 text-xs text-[#4A5560]">
            Every geocoding lookup, live NYC 311 Socrata query, and escalation brief compilation
            streams here as it executes.
          </p>
        </div>
      ) : (
        <ol className="space-y-2">
          {events.map((item) => {
            const isExpanded = Boolean(expandedIds[item.id]);
            const hasPayload = Boolean(item.args || item.response);

            return (
              <li
                key={item.id}
                className="rounded-xl border border-[#DBD6CB] bg-[#FAF8F4] p-3 transition-colors"
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 shrink-0">
                    {item.status === 'running' ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#D98200]" />
                    ) : item.status === 'done' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#147A53]" />
                    ) : item.status === 'error' ? (
                      <CircleAlert className="h-4 w-4 text-[#D63B24]" />
                    ) : (
                      <Zap className="h-4 w-4 text-[#004EA8]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#14171A]">{item.title}</span>
                      <span className="mono-code text-[10px] text-[#4A5560]">{item.timestamp}</span>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#4A5560]">{item.detail}</p>

                    {hasPayload && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(item.id)}
                        className="mono-code mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#004EA8] hover:underline"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        {isExpanded ? 'Hide tool payload' : 'Inspect ADK JSON payload'}
                      </button>
                    )}

                    {isExpanded && hasPayload && (
                      <div className="mt-2 space-y-2 rounded-lg border border-[#DBD6CB] bg-white p-2.5">
                        {item.args && (
                          <div>
                            <div className="mono-code text-[10px] font-semibold uppercase text-[#4A5560]">
                              Arguments
                            </div>
                            <pre className="mono-code mt-1 overflow-x-auto text-[11px] text-[#14171A]">
                              {JSON.stringify(item.args, null, 2)}
                            </pre>
                          </div>
                        )}
                        {item.response && (
                          <div>
                            <div className="mono-code text-[10px] font-semibold uppercase text-[#4A5560]">
                              Tool Output
                            </div>
                            <pre className="mono-code mt-1 max-h-56 overflow-auto text-[11px] text-[#14171A]">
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
