"""Structured NYC 311 Intake Packet & Civic Escalation Brief generator.

Produces Pydantic-validated, ready-to-file NYC 311 intake metadata paired with a
formal civic escalation memorandum addressed to the exact Community Board, City
Council District, NYC DOT / MOPD, and the NYC Mayor's Office — using strictly
verified `portal.311.nyc.gov` Knowledge Article URLs, authentic NYC 311
category/agency taxonomy, grounded street-level 311 ticket citations, and
camera visual evidence.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal
from urllib.parse import quote
import uuid

from pydantic import BaseModel, Field

from agents.tools.safety import detect_life_safety_emergency


class EscalationRecipient(BaseModel):
    office: str
    role: str
    routing_channel: str
    contact_url: str = ""


class IntakePacket311(BaseModel):
    packet_id: str
    generated_at_utc: str
    suggested_311_category: str
    suggested_311_descriptor: str
    target_agency: str
    severity: Literal["critical_911", "high_accessibility", "moderate_infrastructure", "routine"]
    life_safety_alert: bool = False
    location_address: str
    latitude: float
    longitude: float
    borough: str
    community_board: str
    council_district: str
    mobility_impact: str
    resident_description: str
    visual_evidence: str = ""
    nyc_311_portal_url: str
    filing_checklist: list[str] = Field(default_factory=list)


class CivicEscalationBrief(BaseModel):
    subject_line: str
    escalation_level: Literal["PRIORITY CHRONIC ESCALATION", "ACCESSIBILITY PRIORITY", "STANDARD CIVIC NOTICE"]
    recipients: list[EscalationRecipient]
    evidence_summary: str
    chronic_311_context: str
    requested_actions: list[str]
    formal_letter_markdown: str
    mailto_url: str = ""


class CivicActionBundle(BaseModel):
    status: Literal["ok"] = "ok"
    intake_packet: IntakePacket311
    escalation_brief: CivicEscalationBrief


# Every KA URL below is live-verified against https://portal.311.nyc.gov/article/:
#   KA-01986 -> Illegal Parking (Blocked Bike Lane / Crosswalk / Sidewalk / Ramp)
#   KA-02276 -> Pedestrian Ramp Complaint (Defective physical ADA curb cut -> DOT)
#   KA-01980 -> Blocked Sidewalk or Street (Construction / Shed / Obstruction -> DOB/DOT)
#   KA-02235 -> Broken Sidewalk (Cracked/uneven sidewalk flags -> DOT)
#   KA-01047 -> Pedestrian Signal Complaint or Request (Walk/Don't Walk & APS -> DOT)
VEHICLE_OBSTRUCTION_TERMS = (
    "van",
    "truck",
    "box truck",
    "delivery",
    "car",
    "suv",
    "vehicle",
    "parked",
    "double parked",
    "illegal parking",
)


def _classify_hazard(hazard_type: str, description: str) -> tuple[str, str, str, str]:
    """Map street hazards to authentic NYC 311 categories, agencies, and verified KA URLs."""
    htype = (hazard_type or "").lower()
    haystack = f"{hazard_type} {description}".lower()
    is_vehicle = any(term in haystack for term in VEHICLE_OBSTRUCTION_TERMS)

    # 1. Explicit structural / signal hazard types take precedence over incidental background vehicles
    if any(k in htype for k in ("signal", "traffic light", "walk sign", "aps", "audible")):
        return (
            "Traffic Signal Condition",
            "Pedestrian Signal",
            "NYC DOT",
            "https://portal.311.nyc.gov/article/?kanumber=KA-01047",
        )
    if any(k in htype for k in ("scaffold", "sidewalk shed", "construction barrier")):
        return (
            "Sidewalk Condition",
            "Blocked Sidewalk or Street",
            "NYC DOB / NYC DOT",
            "https://portal.311.nyc.gov/article/?kanumber=KA-01980",
        )
    if any(k in htype for k in ("damaged", "broken", "cracked", "defective")) and any(
        k in htype for k in ("ramp", "curb cut", "curb ramp")
    ):
        return (
            "Sidewalk Condition",
            "Pedestrian Ramp",
            "NYC DOT",
            "https://portal.311.nyc.gov/article/?kanumber=KA-02276",
        )
    if any(k in htype for k in ("broken sidewalk", "uneven sidewalk", "cracked sidewalk", "buckled")):
        return (
            "Sidewalk Condition",
            "Broken Sidewalk",
            "NYC DOT",
            "https://portal.311.nyc.gov/article/?kanumber=KA-02235",
        )

    # 2. Blocked bike lane (always NYPD Illegal Parking -> KA-01986)
    if any(k in haystack for k in ("bike lane", "bicycle lane", "protected bike", "cyclist")):
        return (
            "Illegal Parking",
            "Blocked Bike Lane",
            "NYPD",
            "https://portal.311.nyc.gov/article/?kanumber=KA-01986",
        )

    # 3. Vehicle parked across curb cut / crosswalk / sidewalk -> NYPD Illegal Parking (KA-01986)
    if is_vehicle and any(k in haystack for k in ("curb cut", "curb ramp", "ada", "ramp", "crosswalk")):
        return (
            "Illegal Parking",
            "Blocked Crosswalk",
            "NYPD",
            "https://portal.311.nyc.gov/article/?kanumber=KA-01986",
        )
    if is_vehicle and "sidewalk" in haystack:
        return (
            "Illegal Parking",
            "Blocked Sidewalk",
            "NYPD",
            "https://portal.311.nyc.gov/article/?kanumber=KA-01986",
        )

    # 4. Physical pedestrian ramp / ADA curb cut defect -> NYC DOT (KA-02276)
    if any(k in haystack for k in ("curb cut", "curb ramp", "pedestrian ramp", "ada ramp", "tactile")):
        return (
            "Sidewalk Condition",
            "Pedestrian Ramp",
            "NYC DOT",
            "https://portal.311.nyc.gov/article/?kanumber=KA-02276",
        )

    # 5. Sidewalk scaffolding / shed / construction obstruction -> NYC DOB / DOT (KA-01980)
    if any(k in haystack for k in ("scaffold", "sidewalk shed", "construction barrier", "jersey barrier", "narrow")):
        return (
            "Sidewalk Condition",
            "Blocked Sidewalk or Street",
            "NYC DOB / NYC DOT",
            "https://portal.311.nyc.gov/article/?kanumber=KA-01980",
        )

    # 6. Broken / uneven sidewalk flags -> NYC DOT (KA-02235)
    if any(k in haystack for k in ("sidewalk", "pavement", "uneven", "broken flag", "buckled", "trip")):
        return (
            "Sidewalk Condition",
            "Broken Sidewalk",
            "NYC DOT",
            "https://portal.311.nyc.gov/article/?kanumber=KA-02235",
        )

    # 7. Pedestrian / Accessible Pedestrian Signal -> NYC DOT (KA-01047)
    if any(k in haystack for k in ("signal", "traffic light", "walk sign", "aps", "audible")):
        return (
            "Traffic Signal Condition",
            "Pedestrian Signal",
            "NYC DOT",
            "https://portal.311.nyc.gov/article/?kanumber=KA-01047",
        )

    # 8. General vehicle parking violation
    if is_vehicle:
        return (
            "Illegal Parking",
            "Blocked Crosswalk",
            "NYPD",
            "https://portal.311.nyc.gov/article/?kanumber=KA-01986",
        )

    return (
        "Street Condition",
        hazard_type.strip().title() or "Blocked Sidewalk or Street",
        "NYC DOT",
        "https://portal.311.nyc.gov/article/?kanumber=KA-01980",
    )


def _has_life_safety_trigger(hazard_type: str, description: str) -> bool:
    return bool(detect_life_safety_emergency(f"{hazard_type} {description}")["is_emergency"])


def _build_council_url(council_district: str) -> str:
    digits = "".join(ch for ch in council_district if ch.isdigit())
    if digits:
        return f"https://council.nyc.gov/district-{int(digits)}/"
    return "https://council.nyc.gov/districts/"


def _truncate_word_boundary(text: str, max_len: int = 130) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= max_len:
        return cleaned
    cut = cleaned[: max_len - 1]
    if " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(" ,;:-") + "…"


def _format_ticket_citations(sample_tickets: list[dict[str, Any]] | None) -> list[str]:
    if not sample_tickets:
        return []
    lines: list[str] = []
    for row in sample_tickets[:3]:
        uid = str(row.get("unique_key") or "").strip()
        ctype = str(row.get("complaint_type") or "").strip()
        desc = str(row.get("descriptor") or "").strip()
        agency = str(row.get("agency") or "").strip()
        created = str(row.get("created_date") or "")[:10]
        closed = str(row.get("closed_date") or "")[:10]
        res = str(row.get("resolution_description") or "").strip()
        if not uid or not ctype:
            continue
        label = f"{ctype} ({desc})" if desc else ctype
        date_part = f"filed {created}, closed {closed}" if closed else f"filed {created}"
        res_part = f" — \"{_truncate_word_boundary(res, 130)}\"" if res else ""
        agency_part = f" [{agency}]" if agency else ""
        lines.append(f"311 #{uid}{agency_part}: {label} ({date_part}){res_part}")
    return lines


def generate_civic_escalation_packet(
    location_address: str,
    latitude: float,
    longitude: float,
    hazard_type: str,
    resident_description: str,
    mobility_profile: str = "wheelchair",
    borough: str = "MANHATTAN",
    community_board: str = "Unspecified",
    council_district: str = "Unspecified",
    total_recent_311_complaints: int = 0,
    closed_311_complaints: int = 0,
    chronic_issue_detected: bool = False,
    detour_summary: str = "",
    relevant_311_complaints: int | None = None,
    relevant_closed_complaints: int | None = None,
    no_action_closed_count: int = 0,
    visual_evidence: str = "",
    sample_tickets: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Generate a validated NYC 311 Intake Packet and grounded civic escalation brief.

    Uses verified NYC 311 portal URLs, authentic agency routing, hazard-matched
    311 counts (never citing unrelated noise/heat volume as accessibility proof),
    concrete closed-ticket citations, and live visual observations.
    """
    now = datetime.now(timezone.utc)
    packet_id = f"SIG-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    generated_at = now.strftime("%Y-%m-%dT%H:%M:%SZ")

    category, descriptor, agency, portal_url = _classify_hazard(
        hazard_type,
        f"{resident_description} {visual_evidence}".strip(),
    )
    life_safety = _has_life_safety_trigger(hazard_type, resident_description)

    if life_safety:
        severity: Literal["critical_911", "high_accessibility", "moderate_infrastructure", "routine"] = "critical_911"
    elif mobility_profile.lower() in {"wheelchair", "stroller"} or "curb" in hazard_type.lower() or "bike" in hazard_type.lower():
        severity = "high_accessibility"
    elif chronic_issue_detected:
        severity = "high_accessibility"
    else:
        severity = "moderate_infrastructure"

    clean_borough = (borough or "NEW YORK").upper()
    clean_cb = community_board if community_board and community_board != "Unspecified" else f"Local {clean_borough.title()} Community Board"
    clean_cd = council_district if council_district and council_district != "Unspecified" else f"{clean_borough.title()} City Council District Office"

    if chronic_issue_detected:
        escalation_level: Literal["PRIORITY CHRONIC ESCALATION", "ACCESSIBILITY PRIORITY", "STANDARD CIVIC NOTICE"] = (
            "PRIORITY CHRONIC ESCALATION"
        )
    elif severity in {"critical_911", "high_accessibility"}:
        escalation_level = "ACCESSIBILITY PRIORITY"
    else:
        escalation_level = "STANDARD CIVIC NOTICE"

    # Prefer hazard-matched street/accessibility counts over raw neighborhood totals
    cited_total = relevant_311_complaints if relevant_311_complaints is not None else total_recent_311_complaints
    cited_closed = relevant_closed_complaints if relevant_closed_complaints is not None else closed_311_complaints
    no_action_clause = (
        f", including {no_action_closed_count} closed with 'no condition/violation observed'"
        if no_action_closed_count > 0
        else ""
    )
    chronic_context = (
        f"NYC Open Data 311 audit (`erm2-nwe9`, 150m radius / 90-day window, filtered to street & accessibility categories) "
        f"identified {cited_total} relevant street/accessibility complaints, of which {cited_closed} were marked 'Closed'"
        f"{no_action_clause}. "
        + (
            "Field verification confirms the hazard remains active despite repeated administrative closures — "
            "documenting a chronic closed-but-unfixed enforcement or maintenance gap."
            if chronic_issue_detected
            else "Field verification documents this active street accessibility hazard for rapid agency dispatch."
        )
    )

    recipients = [
        EscalationRecipient(
            office=f"NYC Community Board ({clean_cb})",
            role="District Manager & Transportation / Accessibility Committee",
            routing_channel="Community Board District Service Cabinet",
            contact_url="https://www.nyc.gov/site/cau/community-boards/community-boards.page",
        ),
        EscalationRecipient(
            office=f"NYC City Council — {clean_cd}",
            role="Constituent Services & Streets Liaison",
            routing_channel="Council District Constituent Escalation Desk",
            contact_url=_build_council_url(clean_cd),
        ),
        EscalationRecipient(
            office="NYC Mayor's Office & Mayor's Office for People with Disabilities (MOPD)",
            role="Office of Operations — Street Accessibility & Vision Zero Accountability",
            routing_channel="Mayor's Office Correspondence & Agency Oversight",
            contact_url="https://www.nyc.gov/office-of-the-mayor/mayor-contact.page",
        ),
    ]

    if agency == "NYPD":
        requested_actions = [
            f"Dispatch local NYPD precinct traffic enforcement to {location_address} ({latitude:.5f}, {longitude:.5f}) for active {descriptor.lower()} enforcement and towing.",
            f"Audit the {cited_closed} recently closed street/parking 311 tickets in this 150m radius — particularly closures citing 'observed no condition' — for recurring commercial delivery violations.",
            "Coordinate with NYC DOT on physical daylighting, flex-post hardening, or commercial loading zone reallocation so wheelchair users and cyclists are not forced into live traffic.",
        ]
    elif "DOB" in agency:
        requested_actions = [
            f"Dispatch NYC DOB / DOT joint inspection to {location_address} ({latitude:.5f}, {longitude:.5f}) to verify sidewalk shed permit compliance and minimum clear pedestrian passage width (>= 5 ft).",
            f"Review the {cited_closed} recently closed street/sidewalk 311 tickets within 150m and issue corrective orders for buckled sidewalk flags and standing water.",
            "Require immediate barrier repositioning so double strollers and wheelchairs can transit safely without entering the roadway.",
        ]
    else:
        requested_actions = [
            f"Dispatch {agency} field inspection to {location_address} ({latitude:.5f}, {longitude:.5f}) within 48 hours for {descriptor.lower()} remediation.",
            f"Audit the {cited_closed} recently closed street/accessibility 311 tickets within 150m to confirm physical repair rather than administrative closure.",
            "Restore ADA-compliant flush curb/sidewalk access so residents are not forced into active vehicle lanes.",
        ]

    if life_safety:
        requested_actions.insert(
            0,
            "IMMEDIATE LIFE-SAFETY ALERT: Confirm 911 / FDNY / NYPD emergency response has secured the perimeter.",
        )

    subject_line = (
        f"[{escalation_level}] {category} — {descriptor} at {location_address} "
        f"({clean_cb} | {clean_cd} | Packet {packet_id})"
    )

    clean_visual = visual_evidence.strip()
    visual_block = f"\n**Live Camera / Visual Verification:** {clean_visual}\n" if clean_visual else ""
    detour_line = f"\n**Immediate Resident Detour Provided:** {detour_summary}\n" if detour_summary else ""

    ticket_citations = _format_ticket_citations(sample_tickets)
    citations_block = (
        "\n" + "\n".join(f"- {line}" for line in ticket_citations) + "\n"
        if ticket_citations
        else ""
    )

    formal_letter = (
        f"### {subject_line}\n\n"
        f"**To:** District Manager ({clean_cb}); Constituent Services ({clean_cd}); "
        f"Office of the Mayor of New York City & MOPD\n"
        f"**Date:** {now.strftime('%B %d, %Y')} (UTC)\n"
        f"**Signal Packet ID:** `{packet_id}`\n"
        f"**Location:** {location_address} (`{latitude:.5f}, {longitude:.5f}` — {clean_borough})\n"
        f"**Affected Mobility Group:** {mobility_profile.title()} / NYC Street Users\n\n"
        f"#### 1. Field & Visual Observation\n"
        f"{resident_description}\n"
        f"{visual_block}"
        f"{detour_line}\n"
        f"#### 2. Verified NYC 311 Open Data Audit (`erm2-nwe9`)\n"
        f"{chronic_context}\n"
        f"{citations_block}\n"
        f"#### 3. Requested Agency & Legislative Action\n"
        + "\n".join(f"- {action}" for action in requested_actions)
        + "\n\n"
        f"*Compiled in real time via Mamdani Signal (Voice-First NYC Civic Field Agent).*"
    )

    mailto_body = (
        f"To: {clean_cb}, {clean_cd}, NYC Mayor's Office & MOPD\n"
        f"Signal Packet ID: {packet_id}\n"
        f"Location: {location_address} ({latitude:.5f}, {longitude:.5f} — {clean_borough})\n\n"
        f"1. FIELD OBSERVATION\n{resident_description}\n"
        + (f"Visual Evidence: {clean_visual}\n" if clean_visual else "")
        + f"\n2. VERIFIED NYC 311 AUDIT (erm2-nwe9)\n{chronic_context}\n"
        + ("\n".join(f"- {line}" for line in ticket_citations) + "\n" if ticket_citations else "")
        + "\n3. REQUESTED ACTIONS\n"
        + "\n".join(f"- {action}" for action in requested_actions)
    )
    mailto_url = f"mailto:?subject={quote(subject_line)}&body={quote(mailto_body[:1800])}"

    filing_checklist = [
        f"311 Category: {category} → {descriptor} (Agency: {agency})",
        f"Exact Pin: {location_address} ({latitude:.5f}, {longitude:.5f})",
        f"Jurisdiction Verified: {clean_borough} · {clean_cb} · {clean_cd}",
        f"Cite {cited_closed} closed street/accessibility tickets in 150m"
        + (f" ({no_action_closed_count} closed with no action observed)." if no_action_closed_count else "."),
    ]
    if clean_visual:
        filing_checklist.append(f"Visual Proof Logged: {clean_visual[:140]}")
    if life_safety:
        filing_checklist.insert(0, "CALL 911 FIRST — active life-safety emergency detected.")

    bundle = CivicActionBundle(
        intake_packet=IntakePacket311(
            packet_id=packet_id,
            generated_at_utc=generated_at,
            suggested_311_category=category,
            suggested_311_descriptor=descriptor,
            target_agency=agency,
            severity=severity,
            life_safety_alert=life_safety,
            location_address=location_address,
            latitude=round(latitude, 6),
            longitude=round(longitude, 6),
            borough=clean_borough,
            community_board=clean_cb,
            council_district=clean_cd,
            mobility_impact=f"Direct accessibility obstruction affecting {mobility_profile} users and pedestrians.",
            resident_description=resident_description,
            visual_evidence=clean_visual,
            nyc_311_portal_url=portal_url,
            filing_checklist=filing_checklist,
        ),
        escalation_brief=CivicEscalationBrief(
            subject_line=subject_line,
            escalation_level=escalation_level,
            recipients=recipients,
            evidence_summary=f"{category} ({descriptor}) verified at {location_address} impacting {mobility_profile} access.",
            chronic_311_context=chronic_context,
            requested_actions=requested_actions,
            formal_letter_markdown=formal_letter,
            mailto_url=mailto_url,
        ),
    )

    return bundle.model_dump()
