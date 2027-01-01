"""Structured NYC 311 Intake Packet & Civic Escalation Brief generator.

Produces Pydantic-validated, ready-to-file NYC 311 intake metadata paired with a
formal civic escalation letter addressed to the exact Community Board, City Council
District, NYC DOT / MOPD, and the NYC Mayor's Office.
"""

from __future__ import annotations

from datetime import datetime, timezone
import re
from typing import Any, Literal
import uuid

from pydantic import BaseModel, Field


class EscalationRecipient(BaseModel):
    office: str
    role: str
    routing_channel: str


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


class CivicActionBundle(BaseModel):
    status: Literal["ok"] = "ok"
    intake_packet: IntakePacket311
    escalation_brief: CivicEscalationBrief


HAZARD_ROUTING_MAP: list[tuple[tuple[str, ...], str, str, str, str]] = [
    (
        ("curb cut", "curb ramp", "ada", "ramp", "wheelchair", "crosswalk"),
        "Street Condition",
        "Blocked / Damaged Pedestrian Curb Cut (ADA Accessibility)",
        "NYC DOT / NYPD",
        "https://portal.311.nyc.gov/article/?kanumber=KA-02210",
    ),
    (
        ("bike lane", "bicycle", "cyclist", "box truck", "delivery truck"),
        "Illegal Parking",
        "Blocked Bike Lane",
        "NYPD / NYC DOT",
        "https://portal.311.nyc.gov/article/?kanumber=KA-01986",
    ),
    (
        ("scaffold", "sidewalk shed", "construction", "crane", "debris"),
        "Sidewalk Condition",
        "Sidewalk Obstruction / Unsafe Scaffolding Shed",
        "NYC DOB / NYC DOT",
        "https://portal.311.nyc.gov/article/?kanumber=KA-01552",
    ),
    (
        ("sidewalk", "pavement", "uneven", "broken flag", "trip", "stroller"),
        "Sidewalk Condition",
        "Broken / Hazardous Sidewalk",
        "NYC DOT",
        "https://portal.311.nyc.gov/article/?kanumber=KA-01105",
    ),
    (
        ("signal", "traffic light", "walk sign", "aps", "audible"),
        "Traffic Signal Condition",
        "Pedestrian Signal / Accessible Pedestrian Signal Fault",
        "NYC DOT",
        "https://portal.311.nyc.gov/article/?kanumber=KA-02213",
    ),
]

LIFE_SAFETY_KEYWORDS = (
    "downed wire",
    "live wire",
    "downed power line",
    "sparking power line",
    "sparking wire",
    "power line down",
    "gas leak",
    "smell gas",
    "smelling gas",
    "gas odor",
    "odor of gas",
    "flames",
    "active fire",
    "on fire",
    "active smoke",
    "heavy smoke",
    "thick smoke",
    "collapse",
    "collapsed on",
    "bleeding",
    "unconscious",
    "hit by",
    "struck by",
    "medical emergency",
    "explosion",
    "sinkhole opening",
    "opening sinkhole",
)

LIFE_SAFETY_PATTERNS = (
    re.compile(r"\bsmell(?:s|ing)?\b.{0,20}\bgas\b"),
    re.compile(r"\bgas\b.{0,15}\b(?:leak|odor|smell)\b"),
    re.compile(r"\bdowned\b.{0,15}\b(?:wire|wires|line|lines)\b"),
    re.compile(r"\bsparking\b.{0,15}\b(?:wire|wires|line|lines|pole|transformer|manhole)\b"),
    re.compile(r"\bfire\b(?!\s+(?:hydrant|escape|station|house|lane|department|truck|alarm\s+box))"),
    re.compile(r"\bsmoke\b(?!\s+(?:shop|free|detector))"),
)


def _classify_hazard(hazard_type: str, description: str) -> tuple[str, str, str, str]:
    haystack = f"{hazard_type} {description}".lower()
    for keywords, category, descriptor, agency, url in HAZARD_ROUTING_MAP:
        if any(kw in haystack for kw in keywords):
            return category, descriptor, agency, url
    return (
        "Street Condition",
        hazard_type.strip().title() or "Street Accessibility Hazard",
        "NYC DOT",
        "https://portal.311.nyc.gov/",
    )


def _has_life_safety_trigger(hazard_type: str, description: str) -> bool:
    haystack = f"{hazard_type} {description}".lower()
    if any(kw in haystack for kw in LIFE_SAFETY_KEYWORDS):
        return True
    return any(pattern.search(haystack) for pattern in LIFE_SAFETY_PATTERNS)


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
) -> dict[str, Any]:
    """Generate a validated NYC 311 Intake Packet and formal civic escalation brief.

    Compiles a structured 311 submission packet alongside a ready-to-send escalation
    brief addressed to the local Community Board, City Council District, NYC DOT/MOPD,
    and the NYC Mayor's Office incorporating live 311 chronic-issue audit metrics.

    Args:
        location_address: Verified NYC intersection or street address.
        latitude: WGS84 latitude of the hazard.
        longitude: WGS84 longitude of the hazard.
        hazard_type: Concise hazard label (e.g. "blocked curb cut", "blocked bike lane").
        resident_description: First-hand field observation reported by the resident.
        mobility_profile: Mobility context ("wheelchair", "stroller", "cyclist", "pedestrian").
        borough: NYC Borough from 311 audit (e.g. "MANHATTAN", "BROOKLYN").
        community_board: NYC Community Board from 311 audit (e.g. "04 MANHATTAN").
        council_district: NYC Council District from 311 audit (e.g. "Council District 3").
        total_recent_311_complaints: Total 311 reports within 150m over the last 90 days.
        closed_311_complaints: Number of those 311 reports marked Closed.
        chronic_issue_detected: Whether the 311 audit flagged a chronic closed-but-unfixed pattern.
        detour_summary: Optional accessible detour guidance computed by Google Maps.

    Returns:
        Validated dictionary with `intake_packet` and `escalation_brief` ready for UI rendering.
    """
    now = datetime.now(timezone.utc)
    packet_id = f"SIG-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    generated_at = now.strftime("%Y-%m-%dT%H:%M:%SZ")

    category, descriptor, agency, portal_url = _classify_hazard(hazard_type, resident_description)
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

    chronic_context = (
        f"NYC Open Data 311 audit (`erm2-nwe9`, 150m radius / 90-day window) recorded "
        f"{total_recent_311_complaints} total complaints, of which {closed_311_complaints} were marked 'Closed'. "
        + (
            "Despite repeated ticket closures, field verification confirms the hazard remains active — "
            "indicating a chronic closed-but-unfixed enforcement or maintenance failure."
            if chronic_issue_detected
            else "Field verification documents this active street accessibility hazard for rapid agency dispatch."
        )
    )

    recipients = [
        EscalationRecipient(
            office=f"NYC Community Board ({clean_cb})",
            role="District Manager & Transportation / Accessibility Committee",
            routing_channel="Community Board District Service Cabinet",
        ),
        EscalationRecipient(
            office=f"NYC City Council — {clean_cd}",
            role="Constituent Services & Streets Liaison",
            routing_channel="Council District Constituent Escalation Desk",
        ),
        EscalationRecipient(
            office="NYC Mayor's Office & Mayor's Office for People with Disabilities (MOPD)",
            role="Office of Operations — Street Accessibility & Vision Zero Accountability",
            routing_channel="Mayor's Office Public Correspondence & Agency Oversight",
        ),
    ]

    requested_actions = [
        f"Dispatch {agency} field inspection to {location_address} ({latitude:.5f}, {longitude:.5f}) within 48 hours.",
        "Audit recently closed 311 tickets in this 150m radius to verify physical remediation rather than administrative closure.",
        "Implement physical daylighting, barrier enforcement, or ADA-compliant curb/sidewalk repair so residents are not forced into live traffic.",
    ]
    if life_safety:
        requested_actions.insert(
            0,
            "IMMEDIATE LIFE-SAFETY ALERT: Confirm 911 / FDNY / NYPD emergency response has secured the perimeter.",
        )

    subject_line = (
        f"[{escalation_level}] {descriptor} at {location_address} "
        f"({clean_cb} | {clean_cd} | Packet {packet_id})"
    )

    detour_line = f"\n**Immediate Resident Detour Provided:** {detour_summary}\n" if detour_summary else ""
    formal_letter = (
        f"### {subject_line}\n\n"
        f"**To:** District Manager ({clean_cb}); Constituent Services ({clean_cd}); "
        f"Office of the Mayor of New York City & MOPD\n"
        f"**Date:** {now.strftime('%B %d, %Y')} (UTC)\n"
        f"**Signal Packet ID:** `{packet_id}`\n"
        f"**Location:** {location_address} (`{latitude:.5f}, {longitude:.5f}` — {clean_borough})\n"
        f"**Affected Mobility Group:** {mobility_profile.title()} / NYC Street Users\n\n"
        f"#### 1. Field Observation\n"
        f"{resident_description}\n"
        f"{detour_line}\n"
        f"#### 2. Live NYC 311 Open Data Audit (`erm2-nwe9`)\n"
        f"{chronic_context}\n\n"
        f"#### 3. Requested Agency & Legislative Action\n"
        + "\n".join(f"- {action}" for action in requested_actions)
        + "\n\n"
        f"*Compiled in real time via Mamdani Signal (Voice-First NYC Civic Field Agent).*"
    )

    filing_checklist = [
        f"311 Category: {category} → {descriptor}",
        f"Exact Pin: {location_address} ({latitude:.5f}, {longitude:.5f})",
        f"Jurisdiction Verified: {clean_borough} · {clean_cb} · {clean_cd}",
        "Attach live street photo (if safe to capture) and reference prior closed 311 tickets in description.",
    ]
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
            nyc_311_portal_url=portal_url,
            filing_checklist=filing_checklist,
        ),
        escalation_brief=CivicEscalationBrief(
            subject_line=subject_line,
            escalation_level=escalation_level,
            recipients=recipients,
            evidence_summary=f"{descriptor} confirmed at {location_address} impacting {mobility_profile} access.",
            chronic_311_context=chronic_context,
            requested_actions=requested_actions,
            formal_letter_markdown=formal_letter,
        ),
    )

    return bundle.model_dump()
