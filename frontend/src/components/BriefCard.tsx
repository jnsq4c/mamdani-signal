import { useEffect, useState } from 'react';
import {
  AlertOctagon,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileText,
  History,
  MapPin,
  Navigation,
  ShieldAlert,
} from 'lucide-react';
import type { CivicArtifacts } from '../types';
import { renderInlineTokens } from '../utils/inlineText';

interface BriefCardProps {
  artifacts: CivicArtifacts;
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
      metadata.push({ label: metaMatch[1].trim(), value: metaMatch[2].trim() });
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
    <div className="border border-[#D5D2C9] bg-[#F7F6F2]">
      <div className="flex items-center justify-between gap-2 border-b border-[#D5D2C9] bg-[#111315] px-3.5 py-2 text-white">
        <span className="mono-code text-[10px] font-bold uppercase tracking-[0.12em]">
          Formal Civic Escalation Memorandum
        </span>
        <span className="mono-code whitespace-nowrap text-[10px] font-medium text-white/75">
          Ready to Send
        </span>
      </div>

      <div className="space-y-3 bg-white p-3.5 sm:p-4">
        {parsed.subject && (
          <h4 className="border-b-2 border-[#111315] pb-2.5 text-sm font-bold leading-snug text-[#111315]">
            {renderInlineTokens(parsed.subject)}
          </h4>
        )}

        {parsed.metadata.length > 0 && (
          <dl className="grid grid-cols-1 gap-y-1.5 border-b border-[#E4E1D8] pb-3 text-xs sm:grid-cols-[155px_1fr] sm:gap-x-3">
            {parsed.metadata.map((item, idx) => (
              <div key={idx} className="contents">
                <dt className="mono-code text-[10px] font-bold uppercase tracking-wider text-[#42464D] sm:pt-0.5">
                  {item.label}
                </dt>
                <dd className="leading-relaxed text-[#111315]">
                  {renderInlineTokens(item.value)}
                </dd>
              </div>
            ))}
          </dl>
        )}

        <div className="space-y-3">
          {visibleSections.map((section, idx) => (
            <div key={idx} className="space-y-1.5">
              <div className="mono-code text-[11px] font-bold uppercase tracking-[0.08em] text-[#0052A5]">
                {renderInlineTokens(section.heading)}
              </div>

              {section.paragraphs.map((paragraph, pIdx) => (
                <p key={pIdx} className="text-xs leading-relaxed text-[#111315]">
                  {renderInlineTokens(paragraph)}
                </p>
              ))}

              {section.bullets.length > 0 && (
                <ul className="space-y-1.5 pt-0.5">
                  {section.bullets.map((bullet, bIdx) => (
                    <li key={bIdx} className="flex items-start gap-2 text-xs leading-relaxed text-[#111315]">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#111315]"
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
          <p className="border-t border-[#E4E1D8] pt-2.5 text-[11px] italic text-[#42464D]">
            {parsed.footer}
          </p>
        )}

        {hiddenCount > 0 && (
          <div className="border-t border-[#E4E1D8] pt-2">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={onToggleExpand}
              className="mono-code inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-sm border border-[#D5D2C9] bg-[#F7F6F2] px-3 text-xs font-bold uppercase tracking-wider text-[#111315] transition-colors hover:border-[#111315] hover:bg-[#ECEAE2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5]"
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-4 w-4 shrink-0" />
                  <span>Collapse Full Letter</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-4 w-4 shrink-0" />
                  <span>Read Full Escalation Letter (+{hiddenCount} Sections)</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function BriefCard({ artifacts }: BriefCardProps) {
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [copiedPacket, setCopiedPacket] = useState(false);
  const [showAllTickets, setShowAllTickets] = useState(false);
  const [letterExpanded, setLetterExpanded] = useState(false);

  const { detour, audit311, escalation } = artifacts;
  const hasAnyArtifact = Boolean(detour || audit311 || escalation);
  const packetId = escalation?.intake_packet.packet_id;

  useEffect(() => {
    setShowAllTickets(false);
    setLetterExpanded(false);
  }, [packetId]);

  const handleCopyPacket = async () => {
    const pkt = escalation?.intake_packet;
    if (!pkt) return;
    const packetText = [
      `NYC 311 INTAKE PACKET (${pkt.packet_id})`,
      `Category: ${pkt.suggested_311_category} — ${pkt.suggested_311_descriptor}`,
      `Target Agency: ${pkt.target_agency}`,
      `Severity: ${pkt.severity}`,
      `Location: ${pkt.location_address} (${pkt.latitude}, ${pkt.longitude})`,
      `Jurisdiction: ${pkt.borough} | ${pkt.community_board} | ${pkt.council_district}`,
      `Mobility Impact: ${pkt.mobility_impact}`,
      `Field Description: ${pkt.resident_description}`,
      `311 Portal: ${pkt.nyc_311_portal_url}`,
      `Filing Checklist:`,
      ...pkt.filing_checklist.map((item) => `- ${item}`),
    ].join('\n');
    const ok = await copyTextSafely(packetText);
    if (ok) {
      setCopiedPacket(true);
      window.setTimeout(() => setCopiedPacket(false), 2200);
    }
  };

  const handleCopyBrief = async () => {
    const markdown = escalation?.escalation_brief.formal_letter_markdown;
    if (!markdown) return;
    const ok = await copyTextSafely(markdown);
    if (ok) {
      setCopiedBrief(true);
      window.setTimeout(() => setCopiedBrief(false), 2200);
    }
  };

  const closedPct =
    audit311 && audit311.total_complaints > 0
      ? Math.round((audit311.closed_count / audit311.total_complaints) * 100)
      : 0;

  const streetClosedSublabel = (() => {
    if (!audit311) return '';
    if (typeof audit311.street_closed_count === 'number') {
      const streetOpen = Math.max(0, audit311.street_infrastructure_count - audit311.street_closed_count);
      return `${audit311.street_closed_count} closed · ${streetOpen} open`;
    }
    return `${audit311.street_infrastructure_count} total in 90d`;
  })();

  const displayedSamples = audit311
    ? showAllTickets
      ? audit311.recent_samples.slice(0, 5)
      : audit311.recent_samples.slice(0, 2)
    : [];

  return (
    <section
      aria-label="Live NYC Civic Field Brief"
      className="civic-card flex flex-col gap-4 rounded-sm p-4 sm:gap-5 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#111315] pb-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-[-0.02em] text-[#111315]">
            Civic Action Dossier
          </h2>
          <p className="text-xs text-[#42464D]">
            Live Google ADK verification: accessible detour, NYC 311 audit, and municipal routing.
          </p>
        </div>

        {escalation && (
          <span className="mono-code shrink-0 whitespace-nowrap rounded-sm border border-[#0052A5]/40 bg-[#EBF3FB] px-2.5 py-1 text-xs font-bold text-[#0052A5]">
            {escalation.intake_packet.packet_id}
          </span>
        )}
      </div>

      {/* Critical 911 Life-Safety Banner */}
      {escalation?.intake_packet.life_safety_alert && (
        <div
          role="alert"
          className="flex items-start gap-3 border border-[#C81E1E] border-l-4 bg-[#FDF0F0] p-3.5 text-[#8E1515]"
        >
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-[#C81E1E]" />
          <div>
            <div className="text-sm font-bold uppercase tracking-wide">
              Immediate 911 Life-Safety Triage Triggered
            </div>
            <p className="mt-0.5 text-xs leading-relaxed">
              Move to a safe distance and call <strong>911</strong> immediately. Use the civic brief
              below only after emergency responders are dispatched.
            </p>
          </div>
        </div>
      )}

      {!hasAnyArtifact ? (
        <div className="border border-dashed border-[#D5D2C9] bg-[#F7F6F2] p-4 sm:p-6">
          <div className="grid grid-cols-1 divide-y divide-[#D5D2C9] border border-[#D5D2C9] bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="p-3.5">
              <div className="flex items-center gap-2">
                <span className="mono-code inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#007A3D] text-xs font-bold text-white">
                  1
                </span>
                <span className="text-xs font-bold uppercase tracking-wide text-[#111315]">
                  Safe Detour
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#42464D]">
                Curb-ramp &amp; bike-safe bypass verified via Google Maps routing.
              </p>
            </div>

            <div className="p-3.5">
              <div className="flex items-center gap-2">
                <span className="mono-code inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#B86B00] text-xs font-bold text-white">
                  2
                </span>
                <span className="text-xs font-bold uppercase tracking-wide text-[#111315]">
                  311 Audit
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#42464D]">
                90-day live{' '}
                <code className="mono-code rounded-sm bg-[#F0EFEA] px-1 py-0.5 text-[11px] font-semibold text-[#111315]">
                  erm2-nwe9
                </code>{' '}
                chronic-ticket check.
              </p>
            </div>

            <div className="p-3.5">
              <div className="flex items-center gap-2">
                <span className="mono-code inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0052A5] text-xs font-bold text-white">
                  3
                </span>
                <span className="text-xs font-bold uppercase tracking-wide text-[#111315]">
                  Civic Brief
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#42464D]">
                311 Packet plus Community Board, Council &amp; Mayor&apos;s Office brief.
              </p>
            </div>
          </div>

          <p className="mt-4 text-center text-xs font-medium text-[#42464D]">
            Tap any <strong className="text-[#111315]">Simulate Field Walk</strong> route above or
            press <strong className="text-[#111315]">Speak</strong> to generate a live dossier.
          </p>
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-5">
          {/* SECTION 1: IMMEDIATE ACCESSIBLE DETOUR — Lexington Green Transit Signage */}
          {detour && (
            <div className="border border-[#007A3D]/40 border-t-[4px] border-t-[#007A3D] bg-[#EBF7F0]/55 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#006130]">
                    <Navigation className="h-3.5 w-3.5 shrink-0" />
                    <span>Immediate Accessible Detour</span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-[#111315] sm:text-lg">
                    {detour.intersection}
                  </h3>
                  <p className="mono-code mt-0.5 text-[11px] text-[#42464D]">
                    {detour.resolved_address} · {detour.latitude.toFixed(4)},{' '}
                    {detour.longitude.toFixed(4)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <span className="mono-code inline-flex min-h-[44px] items-center whitespace-nowrap rounded-sm border border-[#007A3D]/40 bg-white px-3 text-xs font-bold text-[#006130]">
                    ~{detour.detour_distance_meters}m · {detour.detour_duration_minutes} min
                  </span>
                  <a
                    href={detour.google_maps_detour_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-sm bg-[#007A3D] px-3.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#006130] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007A3D]"
                  >
                    <span>Open in Maps</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                </div>
              </div>

              <p className="mt-3 text-sm font-medium leading-relaxed text-[#111315]">
                {detour.detour_summary}
              </p>

              <ol className="mt-3 space-y-2 border-t border-[#007A3D]/20 pt-3">
                {detour.detour_steps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs leading-relaxed text-[#111315]">
                    <span className="mono-code mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#007A3D] text-[11px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="pt-0.5 font-medium">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* SECTION 2: LIVE NYC 311 CHRONIC ISSUE AUDIT */}
          {audit311 && (
            <div className="border border-[#D5D2C9] border-t-[4px] border-t-[#111315] bg-[#F7F6F2] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#111315]">
                  <History className="h-3.5 w-3.5 shrink-0 text-[#B86B00]" />
                  <span>NYC Open Data 311 Audit</span>
                  <code className="mono-code rounded-sm border border-[#D5D2C9] bg-white px-1.5 py-0.5 text-[10px] font-bold normal-case tracking-normal text-[#111315]">
                    erm2-nwe9
                  </code>
                  <span className="mono-code text-[10px] font-medium normal-case text-[#42464D]">
                    150m · 90d
                  </span>
                </div>

                {audit311.chronic_issue_detected && (
                  <span className="mono-code inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-sm bg-[#C81E1E] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                    <ShieldAlert className="h-3 w-3 shrink-0" />
                    <span>Chronic · Unfixed Signal</span>
                  </span>
                )}
              </div>

              {/* Unambiguous 3-Column Tabular KPI Grid */}
              <div className="mt-3 grid grid-cols-3 divide-x divide-[#D5D2C9] border border-[#D5D2C9] bg-white">
                <div className="p-2.5 sm:p-3">
                  <div className="mono-code text-2xl font-bold leading-none text-[#111315] sm:text-3xl">
                    {audit311.total_complaints}
                  </div>
                  <div className="mt-1.5 text-[11px] font-bold text-[#111315]">Total 311 (90d)</div>
                  <div className="mono-code mt-0.5 text-[10px] text-[#42464D]">
                    {audit311.open_count} open · {closedPct}% closed
                  </div>
                </div>

                <div className="p-2.5 sm:p-3">
                  <div className="mono-code text-2xl font-bold leading-none text-[#C81E1E] sm:text-3xl">
                    {audit311.closed_count}
                  </div>
                  <div className="mt-1.5 text-[11px] font-bold text-[#111315]">Marked Closed</div>
                  <div className="mono-code mt-0.5 text-[10px] text-[#42464D]">
                    Of {audit311.total_complaints} filed
                  </div>
                </div>

                <div className="p-2.5 sm:p-3">
                  <div className="mono-code text-2xl font-bold leading-none text-[#0052A5] sm:text-3xl">
                    {audit311.street_infrastructure_count}
                  </div>
                  <div className="mt-1.5 text-[11px] font-bold text-[#111315]">
                    Street &amp; Access
                  </div>
                  <div className="mono-code mt-0.5 text-[10px] text-[#42464D]">
                    {streetClosedSublabel}
                  </div>
                </div>
              </div>

              {/* Verified Municipal Jurisdiction Bar */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="mono-code inline-flex items-center gap-1 whitespace-nowrap rounded-sm border border-[#D5D2C9] bg-white px-2.5 py-1 text-[11px] font-bold text-[#111315]">
                  <MapPin className="h-3 w-3 shrink-0 text-[#42464D]" />
                  {audit311.borough}
                </span>
                <span className="mono-code inline-flex items-center gap-1 whitespace-nowrap rounded-sm border border-[#D5D2C9] bg-white px-2.5 py-1 text-[11px] font-bold text-[#111315]">
                  <Building2 className="h-3 w-3 shrink-0 text-[#42464D]" />
                  CB: {audit311.community_board}
                </span>
                <span className="mono-code inline-flex items-center whitespace-nowrap rounded-sm bg-[#0052A5] px-2.5 py-1 text-[11px] font-bold text-white">
                  {audit311.council_district}
                </span>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-[#42464D]">
                {audit311.chronic_assessment}
              </p>

              {/* Progressive Disclosure: Recent Live 311 Tickets */}
              {audit311.recent_samples.length > 0 && (
                <div className="mt-3 border-t border-[#D5D2C9] pt-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="mono-code text-[10px] font-bold uppercase tracking-[0.1em] text-[#42464D]">
                      Recent Live 311 Tickets Sampled ({Math.min(5, audit311.recent_samples.length)})
                    </span>
                  </div>

                  <div className="divide-y divide-[#E4E1D8] border border-[#D5D2C9] bg-white">
                    {displayedSamples.map((row) => (
                      <div
                        key={row.unique_key}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="leading-snug">
                            <span className="font-bold text-[#111315]">{row.complaint_type}</span>
                            {row.descriptor && (
                              <span className="text-[#42464D]"> · {row.descriptor}</span>
                            )}
                          </div>
                          <div className="mono-code mt-0.5 text-[10px] text-[#42464D]">
                            #{row.unique_key} · {row.created_date.slice(0, 10)} · {row.address}
                          </div>
                        </div>

                        <span
                          className={`mono-code shrink-0 whitespace-nowrap rounded-sm px-2 py-0.5 text-[10px] font-bold uppercase ${
                            row.status.toLowerCase() === 'closed'
                              ? 'bg-[#FDF0F0] text-[#9B1616]'
                              : 'bg-[#FEF7E6] text-[#8C5200]'
                          }`}
                        >
                          {row.status} ({row.agency})
                        </span>
                      </div>
                    ))}
                  </div>

                  {audit311.recent_samples.length > 2 && (
                    <button
                      type="button"
                      aria-expanded={showAllTickets}
                      onClick={() => setShowAllTickets((prev) => !prev)}
                      className="mono-code mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-sm border border-[#D5D2C9] bg-white px-3 text-[11px] font-bold uppercase tracking-wider text-[#111315] transition-colors hover:border-[#111315] hover:bg-[#ECEAE2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5]"
                    >
                      {showAllTickets ? (
                        <>
                          <ChevronUp className="h-4 w-4 shrink-0" />
                          <span>Show Fewer 311 Tickets</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-4 w-4 shrink-0" />
                          <span>
                            Show All {Math.min(5, audit311.recent_samples.length)} Sampled 311
                            Tickets
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: 311 INTAKE PACKET & ESCALATION BRIEF */}
          {escalation && (
            <div className="space-y-4 border border-[#0052A5]/40 border-t-[4px] border-t-[#0052A5] bg-white p-4">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#0052A5]">
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span>Verified 311 Packet &amp; Civic Escalation Brief</span>
                </div>
                <h3 className="mt-1 text-base font-bold text-[#111315]">
                  {escalation.intake_packet.suggested_311_category} —{' '}
                  {escalation.intake_packet.suggested_311_descriptor}
                </h3>
                <p className="mono-code mt-0.5 text-[11px] font-medium text-[#42464D]">
                  Agency: {escalation.intake_packet.target_agency} ·{' '}
                  {escalation.escalation_brief.escalation_level}
                </p>
              </div>

              {/* Action Bar — All >= 44px outdoor touch targets */}
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                <button
                  id="copy-packet-btn"
                  type="button"
                  onClick={handleCopyPacket}
                  aria-label="Copy 311 Intake Packet to clipboard"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border border-[#111315] bg-white px-3.5 text-xs font-bold text-[#111315] transition-colors hover:bg-[#F0EFEA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5]"
                >
                  {copiedPacket ? (
                    <>
                      <Check className="h-4 w-4 shrink-0 text-[#007A3D]" />
                      <span>Copied 311 Packet</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 shrink-0" />
                      <span>Copy 311 Packet</span>
                    </>
                  )}
                </button>

                <button
                  id="copy-brief-btn"
                  type="button"
                  onClick={handleCopyBrief}
                  aria-label="Copy Formal Escalation Brief to clipboard"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border border-[#111315] bg-[#111315] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#2A2E33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5]"
                >
                  {copiedBrief ? (
                    <>
                      <Check className="h-4 w-4 shrink-0 text-[#4ADE80]" />
                      <span>Copied Escalation Brief</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 shrink-0" />
                      <span>Copy Escalation Brief</span>
                    </>
                  )}
                </button>

                <a
                  href={escalation.intake_packet.nyc_311_portal_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-sm bg-[#0052A5] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#003F80] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052A5]"
                >
                  <span>NYC 311 Portal</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              </div>

              {/* Ready-to-File 311 Checklist */}
              {escalation.intake_packet.filing_checklist.length > 0 && (
                <div className="border-t border-[#D5D2C9] pt-3">
                  <div className="mono-code mb-2 text-[10px] font-bold uppercase tracking-[0.1em] text-[#42464D]">
                    Ready-to-File 311 Intake Checklist
                  </div>
                  <ul className="space-y-1.5">
                    {escalation.intake_packet.filing_checklist.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-[#111315]">
                        <span
                          aria-hidden="true"
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#0052A5]"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Municipal Escalation Routing Table */}
              <div className="grid grid-cols-1 divide-y divide-[#D5D2C9] border border-[#D5D2C9] bg-[#F7F6F2] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {escalation.escalation_brief.recipients.map((rec, idx) => (
                  <div key={idx} className="p-2.5 text-xs">
                    <div className="font-bold leading-snug text-[#111315]">{rec.office}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-[#42464D]">{rec.role}</div>
                  </div>
                ))}
              </div>

              {/* Formatted Municipal Escalation Memorandum (Zero Raw Markdown!) */}
              <FormattedEscalationLetter
                markdown={escalation.escalation_brief.formal_letter_markdown}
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
