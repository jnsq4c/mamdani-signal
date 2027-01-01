import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { TraceItem } from '../types';

interface AgentTraceProps {
  events: TraceItem[];
}

function StatusGlyph({ status }: { status: TraceItem['status'] }) {
  if (status === 'running') {
    return (
      <span
        aria-label="Running"
        className="trace-running-bar mt-1.5 block h-3 w-[3px] shrink-0 bg-[#7E4500]"
      />
    );
  }
  if (status === 'done') {
    return (
      <span
        aria-label="Completed"
        className="mt-1.5 block h-2.5 w-2.5 shrink-0 rounded-full bg-[#006633]"
      />
    );
  }
  if (status === 'error') {
    return (
      <span
        aria-label="Error"
        className="mt-1.5 block h-2.5 w-2.5 shrink-0 rotate-45 bg-[#962B19]"
      />
    );
  }
  return (
    <span
      aria-label="Queued"
      className="mt-1.5 block h-2.5 w-2.5 shrink-0 border border-[#7A766C] bg-transparent"
    />
  );
}

export function AgentTrace({ events }: AgentTraceProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [ledgerCollapsed, setLedgerCollapsed] = useState(false);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const runningCount = events.filter((e) => e.status === 'running').length;
  const doneToolCount = events.filter((e) => e.type === 'tool' && e.status === 'done').length;
  const allComplete = events.length > 0 && runningCount === 0;

  return (
    <section aria-label="Agent trace" className="bg-[#FCFBF7]">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#D8D2C5] px-4 py-3.5 sm:px-6 lg:px-7">
        <h2 className="text-folio-heading text-[#141926]">Agent trace</h2>
        <span className="text-folio-sm tabular-nums-strict font-medium text-[#3E485C]">
          {events.length} {events.length === 1 ? 'event' : 'events'}
        </span>
      </div>

      {events.length === 0 ? (
        <div className="px-4 py-5 sm:px-6 lg:px-7">
          <p className="text-folio-sm font-semibold text-[#141926]">
            Parallel Google ADK orchestration ready
          </p>
          <p className="text-folio-sm mt-1 text-[#3E485C]">
            Concurrent detour geocoding, filtered NYC 311 Socrata queries, and civic brief
            compilation stream here as they execute.
          </p>
        </div>
      ) : (
        <div>
          {allComplete && (
            <button
              type="button"
              aria-expanded={!ledgerCollapsed}
              onClick={() => setLedgerCollapsed((prev) => !prev)}
              className="text-folio-sm flex min-h-[44px] w-full items-center justify-between gap-2 border-b border-[#D8D2C5] bg-[#EFECE3] px-4 py-2 text-left font-semibold text-[#141926] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#E7E3D7] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#004D9E] sm:px-6 lg:px-7"
            >
              <span className="tabular-nums-strict min-w-0 truncate">
                {doneToolCount > 0
                  ? `${doneToolCount} verified tool ${doneToolCount === 1 ? 'check' : 'checks'} completed`
                  : `${events.length} trace ${events.length === 1 ? 'event' : 'events'} completed`}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[#004D9E]">
                <span>{ledgerCollapsed ? 'Show log' : 'Hide log'}</span>
                {ledgerCollapsed ? (
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
              </span>
            </button>
          )}

          {!ledgerCollapsed && (
            <ol className="divide-y divide-[#D8D2C5]">
              {events.map((item) => {
                const isExpanded = Boolean(expandedIds[item.id]);
                const hasPayload = Boolean(item.args || item.response);

                const statusQualifiers: string[] = [];
                if (item.parallel) statusQualifiers.push('Parallel');
                if (item.type === 'tool' && item.status === 'done' && item.verified) {
                  statusQualifiers.push('Verified');
                }
                if (item.type === 'tool' && item.status === 'done' && item.fallback) {
                  statusQualifiers.push('Street grid');
                }

                return (
                  <li
                    key={item.id}
                    className="bg-[#FCFBF7] px-4 py-3 transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#EFECE3]/45 sm:px-6 lg:px-7"
                  >
                    <div className="flex items-start gap-3">
                      <StatusGlyph status={item.status} />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <span className="text-folio-sm min-w-0 font-semibold text-[#141926]">
                            {item.title}
                          </span>
                          <span className="text-folio-sm tabular-nums-strict shrink-0 whitespace-nowrap text-[#3E485C]">
                            {typeof item.durationMs === 'number' ? `${item.durationMs}ms · ` : ''}
                            {item.timestamp}
                          </span>
                        </div>

                        {statusQualifiers.length > 0 && (
                          <div className="text-folio-sm mt-0.5 font-medium text-[#004D9E]">
                            {statusQualifiers.join(' · ')}
                          </div>
                        )}

                        <p className="text-folio-sm mt-1 text-[#3E485C]">{item.detail}</p>

                        {hasPayload && (
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleExpand(item.id)}
                            className="text-folio-sm mt-1 inline-flex min-h-[44px] items-center gap-1 font-semibold text-[#004D9E] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                            )}
                            <span>{isExpanded ? 'Hide payload' : 'Inspect payload'}</span>
                          </button>
                        )}

                        {isExpanded && hasPayload && (
                          <div className="mt-2 space-y-3 border-t border-[#D8D2C5] bg-[#EFECE3] p-3">
                            {item.args && (
                              <div className="min-w-0">
                                <div className="text-folio-sm font-semibold text-[#3E485C]">
                                  Arguments
                                </div>
                                <pre className="text-folio-sm tabular-nums-strict mt-1 max-w-full overflow-x-auto whitespace-pre-wrap break-words font-sans text-[#141926]">
                                  {JSON.stringify(item.args, null, 2)}
                                </pre>
                              </div>
                            )}
                            {item.response && (
                              <div className="min-w-0">
                                <div className="text-folio-sm font-semibold text-[#3E485C]">
                                  Tool output
                                </div>
                                <pre className="text-folio-sm tabular-nums-strict mt-1 max-h-56 max-w-full overflow-auto whitespace-pre-wrap break-words font-sans text-[#141926]">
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
        </div>
      )}
    </section>
  );
}
