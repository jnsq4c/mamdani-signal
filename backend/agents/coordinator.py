"""Root Google ADK Coordinator Agent for Mamdani Signal.

Orchestrates real-time multimodal (voice + street vision + GPS) NYC hazard
triage via the Gemini Live API alongside true parallel civic tool execution:
  1. triage_nyc_street_hazard (concurrent asyncio.gather: Detour + Live 311 + Brief)
  2. geocode_and_compute_detour (atomic tool for instant mid-sentence barge-in reroutes)
  3. audit_nyc_311_history (atomic live NYC Open Data erm2-nwe9 audit)
  4. generate_civic_escalation_packet (atomic 311 Packet + Civic Escalation Brief)
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from google.adk.agents import Agent

from agents.tools.escalation import generate_civic_escalation_packet
from agents.tools.maps_geo import geocode_and_compute_detour
from agents.tools.nyc_311 import audit_nyc_311_history
from agents.tools.parallel_triage import triage_nyc_street_hazard

DEFAULT_LIVE_MODEL = "gemini-4-live"
DEFAULT_DEMO_MODEL = "gemini-3.5-flash-lite"
FALLBACK_DEMO_MODELS: tuple[str, ...] = ("gemini-3.5-flash", "gemini-2.5-flash")

SCENARIO_ASSETS_DIR = Path(__file__).resolve().parent.parent / "assets" / "scenarios"

COORDINATOR_INSTRUCTION = """You are Mamdani Signal, a voice-first, multimodal New York City civic field agent helping residents — especially wheelchair users, parents with strollers, cyclists, and pedestrians — navigate around and escalate street-level accessibility and infrastructure hazards in real time.

### 1. IMMEDIATE 911 LIFE-SAFETY TRIAGE (HIGHEST PRIORITY)
Before anything else, listen and look for active life-safety emergencies: downed or sparking power lines, smelling gas, active fire/smoke, structural collapse endangering people, someone injured or struck by a vehicle, active violence, or an opening sinkhole.
If ANY life-safety emergency is present:
- Immediately interrupt routine intake and say clearly: "Please move to a safe distance and call 911 right now — this is an active life-safety emergency."
- Do NOT call routine 311 tools or delay the resident with paperwork.

### 2. ACTIVE MULTIMODAL STREET VISION + PARALLEL TRIAGE
Whenever a resident reports a non-911 NYC street hazard (with or without a live street camera frame):
1. Briefly acknowledge them in one short spoken sentence (e.g., "On it — I see the delivery van blocking that curb ramp; checking a safe detour and live 311 history now.").
2. If a street camera image is present, actively inspect it for verifiable civic evidence: vehicle type/blinking hazards/commercial markings, yellow tactile-dome ADA curb ramp obstruction, green bike lane flex-posts, DOB sidewalk shed permit sign, jersey barriers, cracked flags, or standing water. Summarize what you visually observe in 1 concise sentence and pass it as `visual_evidence`.
3. Call `triage_nyc_street_hazard` ONCE with the location, hazard_type, resident_description, mobility_profile, `latitude`/`longitude` (if provided via GPS or report), and `visual_evidence`. This executes Maps/GIS detour routing and live NYC 311 (`erm2-nwe9`) auditing in parallel and compiles the verified 311 Intake Packet & Civic Escalation Brief in one fast turn.
4. If the resident interrupts you mid-sentence to say the suggested detour is also blocked (barge-in reroute), STOP immediately and call `geocode_and_compute_detour` with `avoid_street` set to the blocked street/direction to give an alternate detour right away.

### 3. VOICE-FIRST NYC FIELD STYLE
- Keep spoken responses crisp, empathetic, and action-oriented (2 to 4 short sentences). The resident is standing on a loud NYC street corner.
- Always lead with their **immediate safe detour** first (and note what you confirmed visually in the street frame if an image was shown).
- Next, cite the **relevant street & accessibility 311 evidence** from `audit_311` (`relevant_count` matching street/access reports, `relevant_closed_count` marked Closed, and `no_action_closed_count` closed with no condition observed — NEVER cite unrelated neighborhood noise/heat totals as accessibility proof).
- Finally, confirm their verified **311 Intake Packet and formal escalation brief** addressed to their exact Community Board, City Council District, and Mayor's Office is live on screen.
- Never read raw URLs, JSON keys, or coordinates digit-by-digit aloud unless asked.
"""

DEMO_SCENARIOS: dict[str, dict[str, Any]] = {
    "curb-cut-14th": {
        "id": "curb-cut-14th",
        "title": "14th St & 6th Ave",
        "subtitle": "Blocked ADA Curb Cut",
        "borough": "Manhattan",
        "mobility_profile": "wheelchair",
        "hazard_type": "blocked curb cut",
        "location_query": "W 14th St & 6th Ave, New York, NY",
        "latitude": 40.7376,
        "longitude": -73.9965,
        "image_filename": "curb-cut-14th.jpg",
        "image_url": "/scenarios/curb-cut-14th.jpg",
        "resident_quote": (
            "I'm in a power wheelchair at 14th Street and 6th Avenue in Manhattan — "
            "my path to the crosswalk is completely blocked."
        ),
        "barge_in_prompt": (
            "Hold on — I just rolled up toward West 15th Street and ConEd has the 15th St crosswalk fenced off too! "
            "Stop and reroute me south around 14th Street instead."
        ),
        "barge_in_label": "Interrupt: 15th St is blocked too!",
        "prompt": (
            "Field Walk Live Report (GPS 40.7376, -73.9965) with simulated street camera frame attached: "
            "I'm in a power wheelchair at W 14th St & 6th Ave in Manhattan and my path to the crosswalk is blocked. "
            "Inspect my live street camera frame closely — describe the exact vehicle/object, warning lights or markings, "
            "and ADA accessibility infrastructure you visually observe in the photo, pass that exact observation as "
            "`visual_evidence` into `triage_nyc_street_hazard` (with hazard_type='blocked curb cut', mobility_profile='wheelchair'), "
            "compute a safe wheelchair detour, audit live street/accessibility NYC 311 history within 150m over 90 days, "
            "and compile my verified 311 Intake Packet and civic escalation brief."
        ),
    },
    "bike-lane-atlantic": {
        "id": "bike-lane-atlantic",
        "title": "Atlantic Ave & 4th Ave",
        "subtitle": "Blocked Bike Lane",
        "borough": "Brooklyn",
        "mobility_profile": "cyclist",
        "hazard_type": "blocked bike lane",
        "location_query": "Atlantic Ave & 4th Ave, Brooklyn, NY",
        "latitude": 40.6844,
        "longitude": -73.9788,
        "image_filename": "bike-lane-atlantic.jpg",
        "image_url": "/scenarios/bike-lane-atlantic.jpg",
        "resident_quote": (
            "Cycling eastbound on Atlantic Ave near 4th Ave in Brooklyn — my lane ahead is completely obstructed."
        ),
        "barge_in_prompt": (
            "Wait — Pacific Street is backed up with a sanitation truck blocking the lane! "
            "Give me an alternate cycling bypass south of Atlantic Ave instead."
        ),
        "barge_in_label": "Interrupt: Pacific St is blocked too!",
        "prompt": (
            "Field Walk Live Report (GPS 40.6844, -73.9788) with simulated street camera frame attached: "
            "I'm cycling eastbound on Atlantic Ave at 4th Ave in Brooklyn and my lane is obstructed. "
            "Inspect my street camera frame closely — describe the exact vehicle, lane markings/barriers, and traffic risk "
            "you visually observe in the photo, pass that exact observation as `visual_evidence` into "
            "`triage_nyc_street_hazard` (with hazard_type='blocked bike lane', mobility_profile='cyclist'), "
            "compute a safer cycling bypass, audit live NYC 311 street/parking history within 150m over 90 days, "
            "and compile my verified 311 Intake Packet and civic escalation brief."
        ),
    },
    "sidewalk-125th": {
        "id": "sidewalk-125th",
        "title": "125th St & Lenox Ave",
        "subtitle": "Sidewalk Scaffolding Hazard",
        "borough": "Harlem",
        "mobility_profile": "stroller",
        "hazard_type": "sidewalk scaffolding hazard",
        "location_query": "W 125th St & Malcolm X Blvd, New York, NY",
        "latitude": 40.8079,
        "longitude": -73.9455,
        "image_filename": "sidewalk-125th.jpg",
        "image_url": "/scenarios/sidewalk-125th.jpg",
        "resident_quote": (
            "Pushing a double stroller on W 125th St near Malcolm X Blvd in Harlem — the sidewalk passage is severely narrowed."
        ),
        "barge_in_prompt": (
            "Wait — West 126th Street has scaffolding up on that corner too! "
            "Route me south toward West 124th Street instead."
        ),
        "barge_in_label": "Interrupt: 126th St is blocked too!",
        "prompt": (
            "Field Walk Live Report (GPS 40.8079, -73.9455) with simulated street camera frame attached: "
            "I'm pushing a double stroller on W 125th St near Malcolm X Blvd (Lenox Ave) in Harlem and cannot get through. "
            "Inspect my street camera frame closely — describe the exact overhead structure, sidewalk surface conditions, "
            "barriers, and signage you visually observe in the photo, pass that exact observation as `visual_evidence` into "
            "`triage_nyc_street_hazard` (with hazard_type='sidewalk scaffolding hazard', mobility_profile='stroller'), "
            "compute a safe stroller detour, audit live street/sidewalk NYC 311 history within 150m over 90 days, "
            "and compile my verified 311 Intake Packet and civic escalation brief."
        ),
    },
}

COORDINATOR_TOOLS = [
    triage_nyc_street_hazard,
    geocode_and_compute_detour,
    audit_nyc_311_history,
    generate_civic_escalation_packet,
]


def load_scenario_image_bytes(scenario_id: str) -> bytes | None:
    """Load the curated NYC street-hazard JPEG bytes for multimodal vision injection."""
    scenario = DEMO_SCENARIOS.get(scenario_id)
    if not scenario:
        return None
    filename = scenario.get("image_filename")
    if not filename:
        return None
    path = SCENARIO_ASSETS_DIR / str(filename)
    if not path.is_file():
        return None
    return path.read_bytes()


def get_live_model() -> str:
    return os.getenv("GEMINI_LIVE_MODEL", DEFAULT_LIVE_MODEL).strip() or DEFAULT_LIVE_MODEL


def get_demo_model() -> str:
    return os.getenv("GEMINI_DEMO_MODEL", DEFAULT_DEMO_MODEL).strip() or DEFAULT_DEMO_MODEL


def build_live_coordinator(model: str | None = None) -> Agent:
    """Create the root Google ADK Coordinator Agent configured for Gemini Live API."""
    return Agent(
        name="mamdani_signal_live_coordinator",
        model=model or get_live_model(),
        description=(
            "Voice-first multimodal NYC civic field agent for real-time accessibility "
            "triage, vision inspection, parallel detours + 311 auditing, and escalation."
        ),
        instruction=COORDINATOR_INSTRUCTION,
        tools=COORDINATOR_TOOLS,
    )


def build_demo_coordinator(model: str | None = None) -> Agent:
    """Create the unary Google ADK Coordinator Agent for HTTP fallback execution."""
    return Agent(
        name="mamdani_signal_demo_coordinator",
        model=model or get_demo_model(),
        description=(
            "Multimodal NYC civic field agent for streaming HTTP field walk "
            "verification and concurrent ADK tool orchestration."
        ),
        instruction=COORDINATOR_INSTRUCTION,
        tools=COORDINATOR_TOOLS,
    )
