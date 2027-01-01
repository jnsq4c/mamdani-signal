import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertOctagon,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Mail,
} from 'lucide-react';
import type { CivicArtifacts } from '../types';
import { renderInlineTokens } from '../utils/inlineText';

interface BriefCardProps {
  artifacts: CivicArtifacts;
  demoRunning?: boolean;
  onStartSampleDemo?: () => void;
}

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

interface ParsedLetter {
  subject: string;
  metadata: Array<{ label: string; value: string }>;
  sections: Array<{ heading: string; paragraphs: string[]; bullets: string[] }>;
  footer: string;
}

function toSentenceCaseLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  if (trimmed === trimmed.toUpperCase() && trimmed.length > 3) {
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
  }
  return trimmed;
}

function parseFormalLetterMarkdown(markdown: string): ParsedLetter {
  const lines = markdown.split('\n');
  let subject = '';
  const metadata: Array<{ label: string; value: string }> = [];
  const sections: Array<{ heading: string; paragraphs: string[]; bullets: string[] }> = [];
  let footer = '';
  let currentSection: { heading: string; paragraphs: string[]; bullets: string[] } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('### ')) {
      subject = line.slice(4).trim();
      continue;
    }

    if (line.startsWith('#### ')) {
      currentSection = { heading: line.slice(5).trim(), paragraphs: [], bullets: [] };
      sections.push(currentSection);
      continue;
    }

    const metaMatch = !currentSection ? line.match(/^\*\*([^*]+?):\*\*\s*(.+)$/) : null;
    if (metaMatch) {
      metadata.push({
        label: toSentenceCaseLabel(metaMatch[1]),
        value: metaMatch[2].trim(),
      });
      continue;
    }

    if (line.startsWith('*') && line.endsWith('*') && !line.startsWith('**')) {
      footer = line.slice(1, -1).trim();
      continue;
    }

    if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!currentSection) {
        currentSection = { heading: 'Details', paragraphs: [], bullets: [] };
        sections.push(currentSection);
      }
      currentSection.bullets.push(line.slice(2).trim());
      continue;
    }

    if (!currentSection) {
      currentSection = { heading: 'Summary', paragraphs: [], bullets: [] };
      sections.push(currentSection);
    }
    currentSection.paragraphs.push(line);
  }

  return { subject, metadata, sections, footer };
}

function FormattedEscalationLetter({
  markdown,
  expanded,
  onToggleExpand,
}: {
  markdown: string;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const parsed = parseFormalLetterMarkdown(markdown);
  const visibleSections = expanded ? parsed.sections : parsed.sections.slice(0, 1);
  const hiddenCount = Math.max(0, parsed.sections.length - 1);

  return (
    <article className="border-t border-[#141926] pt-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-folio-sm font-semibold text-[#3E485C]">
          Formal civic escalation memorandum
        </span>
        <span className="text-folio-sm text-[#3E485C]">Ready to copy or email</span>
      </div>

      <div className="space-y-4">
        {parsed.subject && (
          <h4 className="text-folio-heading border-b border-[#D8D2C5] pb-3 text-[#141926]">
            {renderInlineTokens(parsed.subject)}
          </h4>
        )}

        {parsed.metadata.length > 0 && (
          <dl className="grid grid-cols-1 gap-y-2 border-b border-[#D8D2C5] pb-4 sm:grid-cols-[152px_1fr] sm:gap-x-4">
            {parsed.metadata.map((item, idx) => (
              <div key={idx} className="contents">
                <dt className="text-folio-sm font-semibold text-[#3E485C]">{item.label}</dt>
                <dd className="text-folio-sm tabular-nums-strict text-[#141926]">
                  {renderInlineTokens(item.value)}
                </dd>
              </div>
            ))}
          </dl>
        )}

        <div className="space-y-5">
          {visibleSections.map((section, idx) => (
            <div key={idx} className="space-y-2">
              <h5 className="font-editorial text-folio-body border-t border-[#D8D2C5] pt-3 font-medium italic text-[#141926] first:border-t-0 first:pt-0">
                {renderInlineTokens(section.heading)}
              </h5>

              {section.paragraphs.map((paragraph, pIdx) => (
                <p
                  key={pIdx}
                  className="text-folio-editorial max-w-[64ch] text-[#141926]"
                >
                  {renderInlineTokens(paragraph)}
                </p>
              ))}

              {section.bullets.length > 0 && (
                <ul className="max-w-[64ch] space-y-2 pt-1">
                  {section.bullets.map((bullet, bIdx) => (
                    <li
                      key={bIdx}
                      className="text-folio-editorial flex items-start gap-2.5 text-[#141926]"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-2.5 h-1.5 w-1.5 shrink-0 bg-[#141926]"
                      />
                      <span>{renderInlineTokens(bullet)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>

        {expanded && parsed.footer && (
          <p className="text-folio-sm border-t border-[#D8D2C5] pt-3 italic text-[#3E485C]">
            {parsed.footer}
          </p>
        )}

        {hiddenCount > 0 && (
          <div className="border-t border-[#D8D2C5] pt-3">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={onToggleExpand}
              className="text-folio-sm inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[2px] border border-[#7A766C] bg-[#FCFBF7] px-4 font-semibold text-[#141926] transition-[background-color,border-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#141926] hover:bg-[#EFECE3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Collapse full letter</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Read full escalation letter (+{hiddenCount}{' '}
                    {hiddenCount === 1 ? 'section' : 'sections'})
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export function BriefCard({
  artifacts,
  demoRunning = false,
  onStartSampleDemo,
}: BriefCardProps) {
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [copiedPacket, setCopiedPacket] = useState(false);
  const [showAllTickets, setShowAllTickets] = useState(false);
  const [letterExpanded, setLetterExpanded] = useState(false);

  const packetTimerRef = useRef<number | null>(null);
  const briefTimerRef = useRef<number | null>(null);

  const { detour, audit311, escalation } = artifacts;
  const hasAnyArtifact = Boolean(detour || audit311 || escalation);
  const packet = escalation?.intake_packet;
  const brief = escalation?.escalation_brief;
  const packetId = packet?.packet_id;

  useEffect(() => {
    setShowAllTickets(false);
    setLetterExpanded(false);
  }, [packetId]);

  useEffect(() => {
    return () => {
      if (packetTimerRef.current !== null) window.clearTimeout(packetTimerRef.current);
      if (briefTimerRef.current !== null) window.clearTimeout(briefTimerRef.current);
    };
  }, []);

  const handleCopyPacket = async () => {
    if (!packet) return;
    const packetText = [
      `NYC 311 INTAKE PACKET (${packet.packet_id})`,
      `Category: ${packet.suggested_311_category} — ${packet.suggested_311_descriptor}`,
      `Target Agency: ${packet.target_agency}`,
      `Severity: ${packet.severity}`,
      `Location: ${packet.location_address} (${packet.latitude}, ${packet.longitude})`,
      `Jurisdiction: ${packet.borough} | ${packet.community_board} | ${packet.council_district}`,
      `Mobility Impact: ${packet.mobility_impact}`,
      `Field Description: ${packet.resident_description}`,
      ...(packet.visual_evidence ? [`Visual Verification: ${packet.visual_evidence}`] : []),
      `311 Portal: ${packet.nyc_311_portal_url}`,
      `Filing Checklist:`,
      ...packet.filing_checklist.map((item) => `- ${item}`),
    ].join('\n');
    const ok = await copyTextSafely(packetText);
    if (ok) {
      setCopiedPacket(true);
      if (packetTimerRef.current !== null) window.clearTimeout(packetTimerRef.current);
      packetTimerRef.current = window.setTimeout(() => setCopiedPacket(false), 2200);
    }
  };

  const handleCopyBrief = async () => {
    const markdown = brief?.formal_letter_markdown;
    if (!markdown) return;
    const ok = await copyTextSafely(markdown);
    if (ok) {
      setCopiedBrief(true);
      if (briefTimerRef.current !== null) window.clearTimeout(briefTimerRef.current);
      briefTimerRef.current = window.setTimeout(() => setCopiedBrief(false), 2200);
    }
  };

  const relevantCount = audit311?.relevant_count ?? audit311?.street_infrastructure_count ?? 0;
  const relevantClosed = audit311?.relevant_closed_count ?? audit311?.street_closed_count ?? 0;
  const relevantOpen = Math.max(0, relevantCount - relevantClosed);
  const noActionCount = audit311?.no_action_closed_count ?? 0;
  const relevantClosedPct =
    relevantCount > 0 ? Math.round((relevantClosed / relevantCount) * 100) : 0;

  const radiusLabel = `${audit311?.query_metadata?.radius_meters ?? 150}m`;
  const daysLabel = `${audit311?.query_metadata?.days_back ?? 90} days`;

  const displayedSamples = audit311?.recent_samples
    ? showAllTickets
      ? audit311.recent_samples.slice(0, 5)
      : audit311.recent_samples.slice(0, 2)
    : [];

  return (
    <section aria-label="Civic dossier" className="bg-[#FCFBF7]">
      {/* Folio Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#D8D2C5] px-4 py-3.5 sm:px-6 lg:px-7">
        <div className="min-w-0">
          <h2 className="text-folio-heading text-[#141926]">Civic dossier</h2>
          <p className="text-folio-sm mt-0.5 text-[#3E485C]">
            Accessible detour, filtered street 311 audit, and municipal escalation brief
          </p>
        </div>

        {packet && (
          <span className="text-folio-sm tabular-nums-strict shrink-0 whitespace-nowrap font-semibold text-[#3E485C]">
            {packet.packet_id}
          </span>
        )}
      </div>

      {/* Critical 911 Life-Safety Notice inside packet (strictly Vermilion #B81A1A) */}
      {packet?.life_safety_alert && (
        <div
          role="alert"
          className="flex items-start gap-3 border-b border-[#D8D2C5] border-l-[3px] border-l-[#B81A1A] bg-[#FBEFEF] px-4 py-4 text-[#B81A1A] sm:px-6 lg:px-7"
        >
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-[#B81A1A]" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-folio-body font-semibold text-[#B81A1A]">
              Immediate 911 life-safety triage triggered
            </div>
            <p className="text-folio-sm mt-1 text-[#141926]">
              Move to a safe distance and call <strong>911</strong> immediately. Use the civic brief
              below only after emergency responders are dispatched.
            </p>
          </div>
        </div>
      )}

      {!hasAnyArtifact ? (
        <div className="divide-y divide-[#D8D2C5]">
          <div className="grid grid-cols-1 divide-y divide-[#D8D2C5] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-5 sm:px-6 lg:px-7">
              <h3 className="font-editorial text-folio-body font-medium text-[#141926]">
                Accessible detour
              </h3>
              <p className="text-folio-sm mt-1.5 text-[#3E485C]">
                Curb-ramp and bike-safe bypass with instant mid-sentence barge-in rerouting.
              </p>
            </div>

            <div className="px-4 py-5 sm:px-6 lg:px-7">
              <h3 className="font-editorial text-folio-body font-medium text-[#141926]">
                Filtered 311 audit
              </h3>
              <p className="text-folio-sm mt-1.5 text-[#3E485C]">
                90-day live NYC Open Data (erm2-nwe9) street and accessibility closure ledger.
              </p>
            </div>

            <div className="px-4 py-5 sm:px-6 lg:px-7">
              <h3 className="font-editorial text-folio-body font-medium text-[#141926]">
                Civic escalation brief
              </h3>
              <p className="text-folio-sm mt-1.5 text-[#3E485C]">
                Verified 311 portal link plus Community Board, Council, and Mayor&apos;s Office
                memorandum.
              </p>
            </div>
          </div>

          <div className="flex flex-col items-start justify-between gap-4 px-4 py-6 sm:flex-row sm:items-center sm:px-6 lg:px-7">
            <div className="min-w-0 max-w-[52ch]">
              <p className="text-folio-body font-semibold text-[#141926]">
                Ready for your first street report
              </p>
              <p className="text-folio-sm mt-1 text-[#3E485C]">
                As soon as you launch a demo or report a hazard, this sheet fills with your
                accessible detour, live NYC 311 tickets, and a ready-to-send City Hall brief.
              </p>
            </div>
            {onStartSampleDemo && (
              <button
                type="button"
                disabled={demoRunning}
                onClick={onStartSampleDemo}
                className="text-folio-sm inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[2px] bg-[#004D9E] px-4 font-semibold text-[#FCFBF7] transition-[background-color,opacity] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#003C7A] disabled:cursor-wait disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
              >
                <span>Try the 14th St demo</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="divide-y divide-[#D8D2C5]">
          {/* STRATUM 1: IMMEDIATE ACCESSIBLE DETOUR (Kelly 3px Viridian Bar + Daylight Wash) */}
          {detour && detour.status === 'error' ? (
            <div
              role="alert"
              className="flex items-start gap-3 border-t-[3px] border-t-[#962B19] bg-[#FBF0EC] px-4 py-5 text-[#962B19] sm:px-6 lg:px-7"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#962B19]" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-folio-body font-semibold text-[#962B19]">
                  Location could not be verified ({detour.intersection})
                </div>
                <p className="text-folio-sm mt-1 text-[#141926]">{detour.detour_summary}</p>
              </div>
            </div>
          ) : (
            detour && (
              <div className="border-t-[3px] border-t-[#006633] bg-[#EDF6F0] px-4 py-5 sm:px-6 lg:px-7">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-folio-sm font-semibold text-[#006633]">
                        Immediate accessible detour
                      </span>
                      {detour.avoid_street && (
                        <span className="text-folio-sm font-semibold text-[#7E4500]">
                          Rerouted · Avoids {detour.avoid_street}
                        </span>
                      )}
                    </div>
                    <h3 className="text-folio-heading mt-1 text-[#141926]">
                      {detour.intersection}
                    </h3>
                    <p className="text-folio-sm tabular-nums-strict mt-1 text-[#3E485C]">
                      {detour.resolved_address} · {detour.latitude.toFixed(4)},{' '}
                      {detour.longitude.toFixed(4)}
                      {detour.data_source ? ` · ${detour.data_source}` : ''}
                    </p>
                  </div>

                  {detour.google_maps_detour_url && (
                    <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
                      <span className="text-folio-sm tabular-nums-strict font-semibold text-[#006633]">
                        ~{detour.detour_distance_meters}m · {detour.detour_duration_minutes} min
                      </span>
                      <a
                        href={detour.google_maps_detour_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-folio-sm inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[2px] bg-[#006633] px-4 font-semibold text-[#FCFBF7] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#004D26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
                      >
                        <span>Open in Maps</span>
                        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                      </a>
                    </div>
                  )}
                </div>

                <p className="text-folio-body mt-4 max-w-[64ch] font-medium text-[#141926]">
                  {detour.detour_summary}
                </p>

                {detour.detour_steps.length > 0 && (
                  <ol className="mt-4 space-y-2 border-t border-[#006633]/20 pt-4">
                    {detour.detour_steps.map((step, idx) => (
                      <li
                        key={idx}
                        className="text-folio-body flex items-baseline gap-3 text-[#141926]"
                      >
                        <span className="text-folio-sm tabular-nums-strict shrink-0 font-semibold text-[#006633]">
                          {idx + 1}.
                        </span>
                        <span className="min-w-0 max-w-[62ch]">{step}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )
          )}

          {/* GEMINI LIVE VISION VERIFICATION CALLOUT */}
          {packet?.visual_evidence && (
            <div className="border-l-[3px] border-l-[#004D9E] bg-[#EDF3FA] px-4 py-4 sm:px-6 lg:px-7">
              <div className="text-folio-sm font-semibold text-[#004D9E]">
                Gemini vision verification
              </div>
              <p className="text-folio-body mt-1 max-w-[64ch] text-[#141926]">
                {packet.visual_evidence}
              </p>
            </div>
          )}

          {/* STRATUM 2: MONUMENTAL NYC 311 STREET LEDGER (Kelly 3px Ultramarine Bar + Stone Wash) */}
          {audit311 && audit311.status === 'error' ? (
            <div
              role="alert"
              className="flex items-start gap-3 border-t-[3px] border-t-[#7E4500] bg-[#FBF3E4] px-4 py-5 text-[#7E4500] sm:px-6 lg:px-7"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#7E4500]" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-folio-body font-semibold text-[#7E4500]">
                  NYC Open Data 311 temporarily unavailable
                </div>
                <p className="text-folio-sm mt-1 text-[#141926]">{audit311.chronic_assessment}</p>
              </div>
            </div>
          ) : (
            audit311 && (
              <div className="border-t-[3px] border-t-[#141926] bg-[#EFECE3] px-4 py-5 sm:px-6 lg:px-7">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-folio-sm tabular-nums-strict font-medium text-[#3E485C]">
                    NYC Open Data 311 (erm2-nwe9) · {radiusLabel} · {daysLabel} · Excludes noise
                    and housing
                  </span>

                  {audit311.chronic_issue_detected && (
                    <span className="text-folio-sm shrink-0 whitespace-nowrap font-semibold text-[#962B19]">
                      Chronic unfixed pattern
                    </span>
                  )}
                </div>

                {/* 3-Column Open Monumental KPI Ledger */}
                <div className="mt-4 grid grid-cols-3 divide-x divide-[#D8D2C5] border-y border-[#D8D2C5] py-4">
                  <div className="min-w-0 pr-3 sm:pr-4">
                    <div className="text-folio-display tabular-nums-strict font-semibold text-[#141926]">
                      {relevantCount}
                    </div>
                    <div className="text-folio-sm mt-1.5 font-semibold text-[#141926]">
                      Matching 311s
                    </div>
                    <div className="text-folio-sm tabular-nums-strict mt-0.5 text-[#3E485C]">
                      {relevantOpen} open · {relevantClosedPct}% closed
                    </div>
                  </div>

                  <div className="min-w-0 px-3 sm:px-4">
                    <div className="text-folio-display tabular-nums-strict font-semibold text-[#962B19]">
                      {relevantClosed}
                    </div>
                    <div className="text-folio-sm mt-1.5 font-semibold text-[#141926]">
                      Closed street
                    </div>
                    <div className="text-folio-sm tabular-nums-strict mt-0.5 text-[#3E485C]">
                      {noActionCount > 0
                        ? `${noActionCount} no action`
                        : `Of ${relevantCount} matching`}
                    </div>
                  </div>

                  <div className="min-w-0 pl-3 sm:pl-4">
                    <div className="text-folio-display tabular-nums-strict font-semibold text-[#004D9E]">
                      {audit311.street_infrastructure_count}
                    </div>
                    <div className="text-folio-sm mt-1.5 font-semibold text-[#141926]">
                      All street &amp; access
                    </div>
                    <div className="text-folio-sm tabular-nums-strict mt-0.5 text-[#3E485C]">
                      Of {audit311.total_complaints} total 311s
                    </div>
                  </div>
                </div>

                {/* Single Typographic Jurisdiction Colophon */}
                <p className="text-folio-sm tabular-nums-strict mt-3.5 font-semibold text-[#141926]">
                  {audit311.borough} · Community Board {audit311.community_board} ·{' '}
                  {audit311.council_district}
                </p>

                <p className="text-folio-sm mt-2 max-w-[64ch] text-[#3E485C]">
                  {audit311.chronic_assessment}
                </p>

                {/* Progressive Disclosure: Verifiable Street/Accessibility 311 Tickets */}
                {audit311.recent_samples.length > 0 && (
                  <div className="mt-5 border-t border-[#D8D2C5] pt-4">
                    <div className="text-folio-sm tabular-nums-strict mb-2 font-semibold text-[#141926]">
                      Verified street and accessibility tickets (
                      {Math.min(5, audit311.recent_samples.length)})
                    </div>

                    <div className="divide-y divide-[#D8D2C5] border-t border-[#D8D2C5]">
                      {displayedSamples.map((row) => {
                        const isClosed = (row.status || '').toLowerCase() === 'closed';
                        const statusSummary = row.closed_no_action
                          ? `Closed, no action${row.agency ? ` · ${row.agency}` : ''}`
                          : `${row.status}${row.agency ? ` · ${row.agency}` : ''}`;

                        return (
                          <div key={row.unique_key} className="space-y-1.5 py-3">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                              <div className="text-folio-sm min-w-0 flex-1 text-[#141926]">
                                <span className="font-semibold">{row.complaint_type}</span>
                                {row.descriptor && (
                                  <span className="text-[#3E485C]"> · {row.descriptor}</span>
                                )}
                              </div>

                              <span
                                className={`text-folio-sm shrink-0 whitespace-nowrap font-semibold ${
                                  row.closed_no_action || isClosed
                                    ? 'text-[#962B19]'
                                    : 'text-[#7E4500]'
                                }`}
                              >
                                {statusSummary}
                              </span>
                            </div>

                            <div className="text-folio-sm tabular-nums-strict text-[#3E485C]">
                              #{row.unique_key} · Filed {(row.created_date || '').slice(0, 10)}
                              {row.closed_date ? ` → Closed ${row.closed_date.slice(0, 10)}` : ''}{' '}
                              · {row.address}
                            </div>

                            {row.resolution_description && (
                              <p className="text-folio-sm border-l-2 border-[#D8D2C5] pl-3 text-[#3E485C]">
                                {row.resolution_description}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {audit311.recent_samples.length > 2 && (
                      <button
                        type="button"
                        aria-expanded={showAllTickets}
                        onClick={() => setShowAllTickets((prev) => !prev)}
                        className="text-folio-sm mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[2px] border border-[#7A766C] bg-[#FCFBF7] px-4 font-semibold text-[#141926] transition-[background-color,border-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#141926] hover:bg-[#FCFBF7]/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
                      >
                        {showAllTickets ? (
                          <>
                            <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Show fewer 311 tickets</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                              Show all {Math.min(5, audit311.recent_samples.length)} verified
                              street tickets
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          )}

          {/* STRATUM 3: 311 INTAKE PACKET & FORMAL MEMORANDUM (Kelly 3px Cobalt Bar on Folio Paper) */}
          {packet && brief && (
            <div className="space-y-5 border-t-[3px] border-t-[#004D9E] bg-[#FCFBF7] px-4 py-5 sm:px-6 lg:px-7">
              <div>
                <span className="text-folio-sm font-semibold text-[#004D9E]">
                  Verified 311 packet and civic escalation brief
                </span>
                <h3 className="text-folio-heading mt-1 text-[#141926]">
                  {packet.suggested_311_category} — {packet.suggested_311_descriptor}
                </h3>
                <p className="text-folio-sm mt-1 text-[#3E485C]">
                  Agency: {packet.target_agency} · {brief.escalation_level}
                </p>
              </div>

              {/* Action Ribbon — >= 44px outdoor touch targets */}
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                <button
                  id="copy-brief-btn"
                  type="button"
                  onClick={handleCopyBrief}
                  aria-label="Copy formal escalation brief to clipboard"
                  className="text-folio-sm inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[2px] bg-[#141926] px-4 font-semibold text-[#FCFBF7] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#2A364E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
                >
                  {copiedBrief ? (
                    <>
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Copied escalation brief</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Copy escalation brief</span>
                    </>
                  )}
                </button>

                <button
                  id="copy-packet-btn"
                  type="button"
                  onClick={handleCopyPacket}
                  aria-label="Copy 311 intake packet to clipboard"
                  className="text-folio-sm inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[2px] border border-[#7A766C] bg-[#FCFBF7] px-4 font-semibold text-[#141926] transition-[background-color,border-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#141926] hover:bg-[#EFECE3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
                >
                  {copiedPacket ? (
                    <>
                      <Check className="h-4 w-4 shrink-0 text-[#006633]" aria-hidden="true" />
                      <span>Copied 311 packet</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Copy 311 packet</span>
                    </>
                  )}
                </button>

                {brief.mailto_url && (
                  <a
                    id="draft-email-btn"
                    href={brief.mailto_url}
                    className="text-folio-sm inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[2px] border border-[#004D9E] bg-[#EDF3FA] px-4 font-semibold text-[#004D9E] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#DCE9F7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
                  >
                    <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Draft email</span>
                  </a>
                )}

                <a
                  href={packet.nyc_311_portal_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-folio-sm inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[2px] bg-[#004D9E] px-4 font-semibold text-[#FCFBF7] transition-[background-color] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#003C7A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
                >
                  <span>NYC 311 portal</span>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
              </div>

              {/* Ready-to-File 311 Checklist */}
              {packet.filing_checklist.length > 0 && (
                <div className="border-t border-[#D8D2C5] pt-4">
                  <div className="text-folio-sm mb-2.5 font-semibold text-[#141926]">
                    Ready-to-file 311 intake checklist
                  </div>
                  <ul className="max-w-[64ch] space-y-2">
                    {packet.filing_checklist.map((item, idx) => (
                      <li
                        key={idx}
                        className="text-folio-body flex items-start gap-2.5 text-[#141926]"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2.5 h-1.5 w-1.5 shrink-0 bg-[#004D9E]"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Municipal Escalation Routing Table — open 1px hairline columns */}
              <div className="grid grid-cols-1 divide-y divide-[#D8D2C5] border-y border-[#D8D2C5] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {brief.recipients.map((rec, idx) => (
                  <div
                    key={idx}
                    className="flex min-w-0 flex-col justify-between py-3.5 sm:px-4 sm:first:pl-0 sm:last:pr-0"
                  >
                    <div>
                      <div className="text-folio-sm font-semibold text-[#141926]">{rec.office}</div>
                      <div className="text-folio-sm mt-0.5 text-[#3E485C]">{rec.role}</div>
                    </div>
                    {rec.contact_url && (
                      <a
                        href={rec.contact_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-folio-sm mt-2 inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-[#004D9E] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004D9E]"
                      >
                        <span>Office directory</span>
                        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ))}
              </div>

              {/* Formal Municipal Escalation Memorandum — Direct on Folio Paper */}
              <FormattedEscalationLetter
                markdown={brief.formal_letter_markdown}
                expanded={letterExpanded}
                onToggleExpand={() => setLetterExpanded((prev) => !prev)}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
