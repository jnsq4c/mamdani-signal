import { useState } from 'react';
import {
  AlertOctagon,
  Building2,
  Check,
  Copy,
  ExternalLink,
  FileText,
  History,
  MapPin,
  Navigation,
  ShieldAlert,
} from 'lucide-react';
import type { CivicArtifacts } from '../types';

interface BriefCardProps {
  artifacts: CivicArtifacts;
}

export function BriefCard({ artifacts }: BriefCardProps) {
  const [copied, setCopied] = useState(false);
  const { detour, audit311, escalation } = artifacts;
  const hasAnyArtifact = Boolean(detour || audit311 || escalation);

  const handleCopyBrief = async () => {
    const markdown = escalation?.escalation_brief.formal_letter_markdown;
    if (!markdown) return;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  return (
    <section
      aria-label="Live NYC Civic Field Brief"
      className="civic-card flex flex-col gap-5 rounded-2xl p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DBD6CB] pb-3.5">
        <div>
          <h2 className="text-lg font-semibold text-[#14171A]">Civic Action Dossier</h2>
          <p className="text-xs text-[#4A5560]">
            Populates live as Google ADK tools verify coordinates, NYC 311 history, and escalation
            routing.
          </p>
        </div>

        {escalation && (
          <span className="mono-code rounded-md bg-[#004EA8]/10 px-2.5 py-1 text-xs font-semibold text-[#004EA8]">
            {escalation.intake_packet.packet_id}
          </span>
        )}
      </div>

      {/* Critical 911 Life-Safety Banner */}
      {escalation?.intake_packet.life_safety_alert && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-[#D63B24] bg-[#D63B24]/10 p-4 text-[#8E1F0F]"
        >
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-[#D63B24]" />
          <div>
            <div className="text-sm font-bold">IMMEDIATE 911 LIFE-SAFETY TRIAGE TRIGGERED</div>
            <p className="mt-0.5 text-xs leading-relaxed">
              Move to a safe distance and call <strong>911</strong> immediately. Use the civic brief
              below only after emergency responders are dispatched.
            </p>
          </div>
        </div>
      )}

      {!hasAnyArtifact ? (
        <div className="rounded-xl border border-dashed border-[#DBD6CB] bg-[#FAF8F4] px-5 py-10 text-center">
          <div className="mx-auto grid max-w-md grid-cols-3 gap-3 text-left">
            <div className="rounded-lg border border-[#DBD6CB] bg-white p-3">
              <Navigation className="h-4 w-4 text-[#147A53]" />
              <div className="mt-2 text-xs font-semibold text-[#14171A]">1. Safe Detour</div>
              <p className="mt-0.5 text-[11px] text-[#4A5560]">
                Curb-ramp & bike-safe bypass via Google Maps.
              </p>
            </div>
            <div className="rounded-lg border border-[#DBD6CB] bg-white p-3">
              <History className="h-4 w-4 text-[#D98200]" />
              <div className="mt-2 text-xs font-semibold text-[#14171A]">2. 311 Audit</div>
              <p className="mt-0.5 text-[11px] text-[#4A5560]">
                90-day live `erm2-nwe9` chronic-ticket check.
              </p>
            </div>
            <div className="rounded-lg border border-[#DBD6CB] bg-white p-3">
              <FileText className="h-4 w-4 text-[#004EA8]" />
              <div className="mt-2 text-xs font-semibold text-[#14171A]">3. Civic Brief</div>
              <p className="mt-0.5 text-[11px] text-[#4A5560]">
                311 Packet + CB / Council / Mayor brief.
              </p>
            </div>
          </div>
          <p className="mt-5 text-xs text-[#4A5560]">
            Tap any <strong>Simulate Field Walk</strong> button above or speak a NYC intersection to
            generate a live verified dossier.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* SECTION 1: ACCESSIBLE DETOUR */}
          {detour && (
            <div className="rounded-xl border border-[#147A53]/30 bg-[#147A53]/[0.05] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#147A53]">
                    <Navigation className="h-3.5 w-3.5" />
                    Accessible Bypass Detour
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-[#14171A]">
                    {detour.intersection}
                  </h3>
                  <p className="mono-code text-[11px] text-[#4A5560]">
                    {detour.resolved_address} · {detour.latitude.toFixed(4)},{' '}
                    {detour.longitude.toFixed(4)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <span className="mono-code rounded-md bg-white px-2 py-1 text-xs font-semibold text-[#147A53] ring-1 ring-[#147A53]/25">
                    ~{detour.detour_distance_meters}m · {detour.detour_duration_minutes} min
                  </span>
                  <a
                    href={detour.google_maps_detour_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-[#147A53] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#0F6142]"
                  >
                    Open in Maps
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-[#14171A]">
                {detour.detour_summary}
              </p>

              <ol className="mt-3 space-y-1.5">
                {detour.detour_steps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-[#14171A]">
                    <span className="mono-code mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#147A53] text-[10px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* SECTION 2: LIVE NYC 311 CHRONIC ISSUE AUDIT */}
          {audit311 && (
            <div className="rounded-xl border border-[#DBD6CB] bg-[#FAF8F4] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#14171A]">
                  <History className="h-3.5 w-3.5 text-[#D98200]" />
                  Live NYC 311 Audit (150m · 90 Days · erm2-nwe9)
                </div>
                {audit311.chronic_issue_detected && (
                  <span className="mono-code inline-flex items-center gap-1 rounded-full bg-[#D63B24] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                    <ShieldAlert className="h-3 w-3" />
                    Chronic Closed-But-Unfixed Signal
                  </span>
                )}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-[#DBD6CB] bg-white p-2.5">
                  <div className="mono-code text-xl font-bold text-[#14171A]">
                    {audit311.total_complaints}
                  </div>
                  <div className="text-[11px] text-[#4A5560]">Total 311 Reports</div>
                </div>
                <div className="rounded-lg border border-[#DBD6CB] bg-white p-2.5">
                  <div className="mono-code text-xl font-bold text-[#D63B24]">
                    {audit311.closed_count}
                  </div>
                  <div className="text-[11px] text-[#4A5560]">Marked Closed</div>
                </div>
                <div className="rounded-lg border border-[#DBD6CB] bg-white p-2.5">
                  <div className="mono-code text-xl font-bold text-[#004EA8]">
                    {audit311.street_infrastructure_count}
                  </div>
                  <div className="text-[11px] text-[#4A5560]">Street / Access</div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="mono-code inline-flex items-center gap-1 rounded-md border border-[#DBD6CB] bg-white px-2 py-1 text-[11px] font-medium text-[#14171A]">
                  <MapPin className="h-3 w-3 text-[#4A5560]" />
                  {audit311.borough}
                </span>
                <span className="mono-code inline-flex items-center gap-1 rounded-md border border-[#DBD6CB] bg-white px-2 py-1 text-[11px] font-medium text-[#14171A]">
                  <Building2 className="h-3 w-3 text-[#4A5560]" />
                  CB: {audit311.community_board}
                </span>
                <span className="mono-code inline-flex items-center gap-1 rounded-md border border-[#004EA8]/30 bg-[#004EA8]/10 px-2 py-1 text-[11px] font-semibold text-[#004EA8]">
                  {audit311.council_district}
                </span>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-[#4A5560]">
                {audit311.chronic_assessment}
              </p>

              {audit311.recent_samples.length > 0 && (
                <div className="mt-3">
                  <div className="mono-code mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#4A5560]">
                    Recent Live 311 Tickets Sampled
                  </div>
                  <div className="space-y-1.5">
                    {audit311.recent_samples.slice(0, 5).map((row) => (
                      <div
                        key={row.unique_key}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DBD6CB] bg-white px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#14171A]">{row.complaint_type}</span>
                          {row.descriptor && (
                            <span className="text-[#4A5560]"> · {row.descriptor}</span>
                          )}
                          <div className="mono-code text-[10px] text-[#4A5560]">
                            #{row.unique_key} · {row.created_date.slice(0, 10)} · {row.address}
                          </div>
                        </div>
                        <span
                          className={`mono-code shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            row.status.toLowerCase() === 'closed'
                              ? 'bg-[#D63B24]/10 text-[#D63B24]'
                              : 'bg-[#D98200]/15 text-[#9A5B00]'
                          }`}
                        >
                          {row.status} ({row.agency})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: 311 INTAKE PACKET & ESCALATION BRIEF */}
          {escalation && (
            <div className="rounded-xl border border-[#004EA8]/30 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#004EA8]">
                    <FileText className="h-3.5 w-3.5" />
                    Verified 311 Intake Packet & Civic Escalation Brief
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-[#14171A]">
                    {escalation.intake_packet.suggested_311_category} —{' '}
                    {escalation.intake_packet.suggested_311_descriptor}
                  </h3>
                  <p className="mono-code mt-0.5 text-[11px] text-[#4A5560]">
                    Agency: {escalation.intake_packet.target_agency} ·{' '}
                    {escalation.escalation_brief.escalation_level}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    id="copy-brief-btn"
                    type="button"
                    onClick={handleCopyBrief}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DBD6CB] bg-[#F5F3EE] px-3 py-1.5 text-xs font-semibold text-[#14171A] hover:border-[#14171A]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#147A53]" />
                        Copied Brief
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Brief
                      </>
                    )}
                  </button>
                  <a
                    href={escalation.intake_packet.nyc_311_portal_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#004EA8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#003D85]"
                  >
                    NYC 311 Portal
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              {/* Escalation Recipients */}
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {escalation.escalation_brief.recipients.map((rec, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-[#DBD6CB] bg-[#FAF8F4] p-2.5 text-[11px]"
                  >
                    <div className="font-semibold text-[#14171A]">{rec.office}</div>
                    <div className="mt-0.5 text-[#4A5560]">{rec.role}</div>
                  </div>
                ))}
              </div>

              {/* Formal Letter Preview */}
              <div className="mt-3 rounded-lg border border-[#DBD6CB] bg-[#FAF8F4] p-3">
                <div className="mono-code mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#4A5560]">
                  Formal Civic Escalation Brief (Ready to Send)
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#14171A]">
                  {escalation.escalation_brief.formal_letter_markdown}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
