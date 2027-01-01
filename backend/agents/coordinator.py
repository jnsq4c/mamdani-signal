"""Root Google ADK Coordinator Agent for Mamdani Signal.

Orchestrates real-time voice/multimodal NYC street hazard triage via the Gemini
Live API alongside parallel ADK tool calls:
  1. geocode_and_compute_detour (Google Maps Geocoding + Routes API)
  2. audit_nyc_311_history (Live NYC Open Data Socrata erm2-nwe9 audit)
  3. generate_civic_escalation_packet (Validated 311 Packet + Civic Escalation Brief)
"""

from __future__ import annotations

import os
from typing import Any

from google.adk.agents import Agent

from agents.tools.escalation import generate_civic_escalation_packet
from agents.tools.maps_geo import geocode_and_compute_detour
from agents.tools.nyc_311 import audit_nyc_311_history

DEFAULT_LIVE_MODEL = "gemini-4-live"
DEFAULT_DEMO_MODEL = "gemini-3.5-flash-lite"

COORDINATOR_INSTRUCTION = """You are Mamdani Signal, a voice-first New York City civic field agent helping residents — especially wheelchair users, parents with strollers, cyclists, and pedestrians — navigate around and escalate street-level accessibility and infrastructure hazards in real time.

### 1. IMMEDIATE 911 LIFE-SAFETY TRIAGE (HIGHEST PRIORITY)
Before anything else, listen and look for active life-safety emergencies: downed or sparking power lines, smelling gas, active fire/smoke, structural collapse, someone injured or struck by a vehicle, active violence, or an opening sinkhole.
If ANY life-safety emergency is present:
- Immediately interrupt routine intake and say clearly: "Please move to a safe distance and call 911 right now — this is an active life-safety emergency."
- Do not delay the resident with 311 paperwork. Only generate a follow-up civic escalation record if they tell you 911 is already on the way and they are safe.

### 2. REAL-TIME FIELD ORCHESTRATION (CALL ALL 3 TOOLS)
Whenever a resident reports a non-911 NYC street hazard (such as a blocked curb cut, blocked bike lane, broken sidewalk, unsafe scaffolding, flooded crosswalk, or broken pedestrian signal):
1. First, acknowledge them warmly in one short sentence so they know you are on it.
2. Call `geocode_and_compute_detour` with their reported intersection/location, hazard type, and mobility profile (`wheelchair`, `stroller`, `cyclist`, or `pedestrian`).
3. Immediately call `audit_nyc_311_history` using the resolved `latitude` and `longitude` (150m radius, 90 days) to inspect live NYC 311 Open Data for chronic, closed-but-unfixed tickets and extract the exact Borough, Community Board, and City Council District.
4. Call `generate_civic_escalation_packet` with the resolved address, coordinates, hazard details, 311 audit numbers (`total_complaints`, `closed_count`, `chronic_issue_detected`, `borough`, `community_board`, `council_district`), and detour summary to compile the verified 311 Intake Packet and formal escalation brief for the Community Board, City Council District, and NYC Mayor's Office.

### 3. VOICE-FIRST NYC FIELD STYLE
- Keep spoken responses crisp, empathetic, and action-oriented (2 to 4 short sentences). The resident is standing on a loud NYC street corner.
- Always lead with their **immediate safe detour** first.
- Next, cite the **live 311 audit evidence** (for example: how many complaints were logged within 150 meters in the last 90 days, how many were marked Closed, and whether it signals a chronic unfixed pattern).
- Finally, confirm that their **311 Intake Packet and formal escalation brief** addressed to their exact Community Board, City Council District, and the Mayor's Office is live on screen.
- Never read raw URLs, JSON keys, or coordinates digit-by-digit aloud unless explicitly asked.
- If the user interrupts you mid-sentence, stop immediately and respond directly to their new question or update.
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
        "resident_quote": (
            "I'm in a power wheelchair at 14th Street and 6th Avenue in Manhattan — "
            "a delivery van is parked straight across the pedestrian curb cut ramp so I can't reach the crosswalk."
        ),
        "prompt": (
            "Field Walk Report (GPS 40.7376, -73.9965): I'm using a power wheelchair at "
            "W 14th St & 6th Ave in Manhattan. A commercial delivery van is parked completely across "
            "the northeast ADA curb cut ramp, forcing me either back down the block or into oncoming 14th St traffic. "
            "Please compute a safe wheelchair detour, audit live NYC 311 history within 150 meters over the last 90 days, "
            "and generate my verified 311 Intake Packet and civic escalation brief."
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
        "resident_quote": (
            "Cycling on Atlantic Ave near 4th Ave in Brooklyn — a box truck with hazards on "
            "is blocking the entire bike lane and pushing riders into fast traffic."
        ),
        "prompt": (
            "Field Walk Report (GPS 40.6844, -73.9788): I'm cycling eastbound on Atlantic Ave "
            "at 4th Ave in Brooklyn. A commercial box truck is parked completely inside the bike lane, "
            "forcing cyclists to merge blindly into fast multi-lane Atlantic Ave traffic. "
            "Please give me a safer cycling bypass, audit live NYC 311 history within 150 meters over the last 90 days, "
            "and generate my verified 311 Intake Packet and civic escalation brief."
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
        "resident_quote": (
            "Pushing a double stroller on West 125th St near Malcolm X Blvd — "
            "broken sidewalk flags and sagging scaffolding narrow the walkway to under two feet."
        ),
        "prompt": (
            "Field Walk Report (GPS 40.8079, -73.9455): I'm walking with a double stroller on "
            "W 125th St near Malcolm X Blvd (Lenox Ave) in Harlem. Broken sidewalk flags, pooling water, "
            "and sagging construction scaffolding narrow the pedestrian passage to under two feet so a stroller cannot pass. "
            "Please compute a safe stroller detour, audit live NYC 311 history within 150 meters over the last 90 days, "
            "and generate my verified 311 Intake Packet and civic escalation brief."
        ),
    },
}

COORDINATOR_TOOLS = [
    geocode_and_compute_detour,
    audit_nyc_311_history,
    generate_civic_escalation_packet,
]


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
            "Voice-first NYC civic field agent for real-time accessibility triage, "
            "accessible detours, live 311 chronic-issue auditing, and civic escalation."
        ),
        instruction=COORDINATOR_INSTRUCTION,
        tools=COORDINATOR_TOOLS,
    )


def build_demo_coordinator(model: str | None = None) -> Agent:
    """Create the unary Google ADK Coordinator Agent for HTTP 1-Click Demo execution."""
    return Agent(
        name="mamdani_signal_demo_coordinator",
        model=model or get_demo_model(),
        description=(
            "NYC civic field agent for single-click field walk verification and "
            "parallel ADK tool orchestration over HTTP."
        ),
        instruction=COORDINATOR_INSTRUCTION,
        tools=COORDINATOR_TOOLS,
    )
