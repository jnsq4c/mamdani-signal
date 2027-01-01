"""True parallel civic triage orchestrator tool for Google ADK.

Eliminates the 4-turn sequential LLM waterfall (11.3s) by executing
`geocode_and_compute_detour` and `audit_nyc_311_history` concurrently via
`asyncio.gather`, streaming real-time individual sub-tool telemetry events to
the WebSocket / NDJSON client, and compiling the grounded 311 Intake Packet &
Civic Escalation Brief in a single ADK tool turn (~1–2s).
"""

from __future__ import annotations

import asyncio
from contextvars import ContextVar
from datetime import datetime, timezone
import time
from typing import Any, Awaitable, Callable
import uuid

from agents.tools.escalation import generate_civic_escalation_packet
from agents.tools.maps_geo import geocode_and_compute_detour
from agents.tools.nyc_311 import audit_nyc_311_history
from agents.tools.safety import detect_life_safety_emergency

TraceEmitter = Callable[[dict[str, Any]], Awaitable[None]]

_trace_emitter_var: ContextVar[TraceEmitter | None] = ContextVar(
    "mamdani_signal_trace_emitter",
    default=None,
)


def set_trace_emitter(emitter: TraceEmitter | None):
    return _trace_emitter_var.set(emitter)


def reset_trace_emitter(token: Any) -> None:
    _trace_emitter_var.reset(token)


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


async def _emit(msg: dict[str, Any]) -> None:
    emitter = _trace_emitter_var.get()
    if emitter is not None:
        await emitter(msg)


async def triage_nyc_street_hazard(
    location_query: str,
    hazard_type: str,
    resident_description: str,
    mobility_profile: str = "wheelchair",
    latitude: float | None = None,
    longitude: float | None = None,
    visual_evidence: str = "",
    avoid_street: str = "",
    radius_meters: int = 150,
    days_back: int = 90,
) -> dict[str, Any]:
    """Run parallel NYC street-hazard triage: detour + live 311 audit + civic brief.

    Executes geocoding/accessible detour and live NYC Open Data 311 (`erm2-nwe9`)
    auditing concurrently when coordinates are known (or immediately after GIS
    resolution), then compiles the Pydantic-validated 311 Intake Packet and
    grounded Community Board / Council District / Mayor's Office escalation brief.

    Args:
        location_query: NYC intersection or address (e.g. "W 14th St & 6th Ave, Manhattan").
        hazard_type: Concise hazard type (e.g. "blocked curb cut", "blocked bike lane").
        resident_description: First-hand street report from the resident.
        mobility_profile: Resident mobility context ("wheelchair", "stroller", "cyclist", "pedestrian").
        latitude: Optional GPS/known WGS84 latitude (enables immediate parallel execution).
        longitude: Optional GPS/known WGS84 longitude (enables immediate parallel execution).
        visual_evidence: Specific hazard details observed from live street camera frames.
        avoid_street: Optional street to avoid during a barge-in reroute.
        radius_meters: NYC 311 audit radius in meters (default: 150).
        days_back: NYC 311 lookback window in days (default: 90).

    Returns:
        Combined dictionary containing `detour`, `audit_311`, `escalation`, and
        `parallel_executed` flag.
    """
    # Hard deterministic life-safety circuit breaker — never stall an active 911 call
    safety = detect_life_safety_emergency(f"{hazard_type} {resident_description} {visual_evidence}")
    if safety["is_emergency"]:
        await _emit(
            {
                "type": "life_safety_alert",
                "timestamp": _utc_now(),
                "trigger": safety["trigger"],
                "directive": safety["directive"],
            }
        )
        return {
            "status": "critical_911",
            "life_safety_alert": True,
            "trigger": safety["trigger"],
            "directive": safety["directive"],
            "parallel_executed": False,
        }

    geo_call_id = f"geo-{uuid.uuid4().hex[:8]}"
    audit_call_id = f"nyc311-{uuid.uuid4().hex[:8]}"
    esc_call_id = f"esc-{uuid.uuid4().hex[:8]}"

    async def run_geo() -> dict[str, Any]:
        started = time.perf_counter()
        await _emit(
            {
                "type": "tool_call",
                "timestamp": _utc_now(),
                "tool_call_id": geo_call_id,
                "tool_name": "geocode_and_compute_detour",
                "tool_label": "Maps & NYC GIS Accessible Detour",
                "parallel": latitude is not None and longitude is not None,
                "args": {
                    "location_query": location_query,
                    "hazard_type": hazard_type,
                    "mobility_profile": mobility_profile,
                    "latitude": latitude,
                    "longitude": longitude,
                    "avoid_street": avoid_street,
                },
            }
        )
        res = await geocode_and_compute_detour(
            location_query=location_query,
            hazard_type=hazard_type,
            mobility_profile=mobility_profile,
            latitude=latitude,
            longitude=longitude,
            avoid_street=avoid_street,
        )
        dur = max(1, int(round((time.perf_counter() - started) * 1000)))
        mode_val = str(res.get("mode") or "")
        is_fallback = mode_val in {"nyc_corridor_fallback", "gps_street_grid"}
        await _emit(
            {
                "type": "tool_result",
                "timestamp": _utc_now(),
                "tool_call_id": geo_call_id,
                "tool_name": "geocode_and_compute_detour",
                "tool_label": "Maps & NYC GIS Accessible Detour",
                "artifact_kind": "detour",
                "duration_ms": dur,
                "parallel": latitude is not None and longitude is not None,
                "verified": res.get("status") == "ok" and not is_fallback,
                "fallback": is_fallback,
                "response": res,
            }
        )
        return res

    async def run_311(lat: float, lng: float, is_parallel: bool) -> dict[str, Any]:
        started = time.perf_counter()
        await _emit(
            {
                "type": "tool_call",
                "timestamp": _utc_now(),
                "tool_call_id": audit_call_id,
                "tool_name": "audit_nyc_311_history",
                "tool_label": "NYC Open Data 311 Chronic Audit (erm2-nwe9)",
                "parallel": is_parallel,
                "args": {
                    "latitude": round(lat, 6),
                    "longitude": round(lng, 6),
                    "radius_meters": radius_meters,
                    "days_back": days_back,
                    "hazard_type": hazard_type,
                },
            }
        )
        res = await audit_nyc_311_history(
            latitude=lat,
            longitude=lng,
            radius_meters=radius_meters,
            days_back=days_back,
            hazard_type=hazard_type,
        )
        dur = max(1, int(round((time.perf_counter() - started) * 1000)))
        await _emit(
            {
                "type": "tool_result",
                "timestamp": _utc_now(),
                "tool_call_id": audit_call_id,
                "tool_name": "audit_nyc_311_history",
                "tool_label": "NYC Open Data 311 Chronic Audit (erm2-nwe9)",
                "artifact_kind": "audit_311",
                "duration_ms": dur,
                "parallel": is_parallel,
                "verified": res.get("status") == "ok",
                "fallback": False,
                "response": res,
            }
        )
        return res

    parallel_executed = False
    if latitude is not None and longitude is not None:
        # True concurrent execution of Geocoding/Detour AND Live NYC 311 Socrata!
        parallel_executed = True
        detour, audit_311 = await asyncio.gather(
            run_geo(),
            run_311(latitude, longitude, True),
        )
    else:
        detour = await run_geo()
        if detour.get("status") != "ok":
            return {
                "status": "error",
                "error": detour.get("error", "Unable to resolve NYC location."),
                "detour": detour,
                "audit_311": None,
                "escalation": None,
                "parallel_executed": False,
            }
        audit_311 = await run_311(detour["latitude"], detour["longitude"], False)

    # Compile grounded 311 Intake Packet & Civic Escalation Brief directly from live tool outputs
    esc_started = time.perf_counter()
    resolved_lat = float(detour.get("latitude") or latitude or 0.0)
    resolved_lng = float(detour.get("longitude") or longitude or 0.0)
    resolved_addr = str(detour.get("resolved_address") or detour.get("intersection") or location_query)
    borough = str(audit_311.get("borough") or detour.get("borough_hint") or "MANHATTAN")
    if borough == "Unspecified":
        borough = str(detour.get("borough_hint") or "NEW YORK")

    await _emit(
        {
            "type": "tool_call",
            "timestamp": _utc_now(),
            "tool_call_id": esc_call_id,
            "tool_name": "generate_civic_escalation_packet",
            "tool_label": "311 Intake Packet & Civic Escalation Brief",
            "parallel": False,
            "args": {
                "location_address": resolved_addr,
                "hazard_type": hazard_type,
                "mobility_profile": mobility_profile,
                "borough": borough,
                "community_board": audit_311.get("community_board", "Unspecified"),
                "council_district": audit_311.get("council_district", "Unspecified"),
                "relevant_311_complaints": audit_311.get("relevant_count", 0),
                "relevant_closed_complaints": audit_311.get("relevant_closed_count", 0),
                "no_action_closed_count": audit_311.get("no_action_closed_count", 0),
                "chronic_issue_detected": bool(audit_311.get("chronic_issue_detected", False)),
                "visual_evidence": visual_evidence,
            },
        }
    )

    escalation = generate_civic_escalation_packet(
        location_address=resolved_addr,
        latitude=resolved_lat,
        longitude=resolved_lng,
        hazard_type=hazard_type,
        resident_description=resident_description,
        mobility_profile=mobility_profile,
        borough=borough,
        community_board=str(audit_311.get("community_board") or "Unspecified"),
        council_district=str(audit_311.get("council_district") or "Unspecified"),
        total_recent_311_complaints=int(audit_311.get("total_complaints") or 0),
        closed_311_complaints=int(audit_311.get("closed_count") or 0),
        chronic_issue_detected=bool(audit_311.get("chronic_issue_detected", False)),
        detour_summary=str(detour.get("detour_summary") or ""),
        relevant_311_complaints=int(audit_311.get("relevant_count") or 0),
        relevant_closed_complaints=int(audit_311.get("relevant_closed_count") or 0),
        no_action_closed_count=int(audit_311.get("no_action_closed_count") or 0),
        visual_evidence=visual_evidence,
        sample_tickets=list(audit_311.get("recent_samples") or []),
    )

    esc_dur = max(1, int(round((time.perf_counter() - esc_started) * 1000)))
    await _emit(
        {
            "type": "tool_result",
            "timestamp": _utc_now(),
            "tool_call_id": esc_call_id,
            "tool_name": "generate_civic_escalation_packet",
            "tool_label": "311 Intake Packet & Civic Escalation Brief",
            "artifact_kind": "escalation",
            "duration_ms": esc_dur,
            "parallel": False,
            "verified": escalation.get("status") == "ok",
            "fallback": False,
            "response": escalation,
        }
    )

    return {
        "status": "ok",
        "parallel_executed": parallel_executed,
        "detour": detour,
        "audit_311": audit_311,
        "escalation": escalation,
    }
