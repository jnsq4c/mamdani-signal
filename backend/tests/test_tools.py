"""Unit tests for Maps geocoding/detour and Civic Escalation tools."""

from __future__ import annotations

import pytest

from agents.tools.escalation import generate_civic_escalation_packet
from agents.tools.maps_geo import geocode_and_compute_detour


@pytest.mark.asyncio
async def test_geocode_and_detour_fallback_14th_and_6th(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify graceful fallback when GOOGLE_MAPS_API_KEY is unset."""
    monkeypatch.delenv("GOOGLE_MAPS_API_KEY", raising=False)

    result = await geocode_and_compute_detour(
        location_query="14th St & 6th Ave",
        hazard_type="blocked curb cut",
        mobility_profile="wheelchair",
    )

    assert result["status"] == "ok"
    assert result["mode"] == "nyc_local_fallback"
    assert abs(result["latitude"] - 40.7376) < 0.01
    assert abs(result["longitude"] - (-73.9965)) < 0.01
    assert result["google_maps_detour_url"].startswith("https://www.google.com/maps/dir/?")
    assert len(result["detour_steps"]) >= 3


@pytest.mark.asyncio
async def test_geocode_and_detour_fallback_atlantic_cyclist(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify Brooklyn bike lane detour calculation."""
    monkeypatch.delenv("GOOGLE_MAPS_API_KEY", raising=False)

    result = await geocode_and_compute_detour(
        location_query="Atlantic Ave & 4th Ave",
        hazard_type="blocked bike lane",
        mobility_profile="cyclist",
    )

    assert result["status"] == "ok"
    assert result["borough_hint"] == "BROOKLYN"
    assert "travelmode=bicycling" in result["google_maps_detour_url"]


def test_generate_civic_escalation_packet_chronic() -> None:
    """Verify Pydantic validation and chronic escalation output."""
    result = generate_civic_escalation_packet(
        location_address="W 14th St & 6th Ave, New York, NY 10011",
        latitude=40.7376,
        longitude=-73.9965,
        hazard_type="blocked curb cut",
        resident_description="Delivery van parked directly across the northeast ADA curb ramp.",
        mobility_profile="wheelchair",
        borough="MANHATTAN",
        community_board="04 MANHATTAN",
        council_district="Council District 3",
        total_recent_311_complaints=42,
        closed_311_complaints=35,
        chronic_issue_detected=True,
        detour_summary="Route via W 15th St & 6th Ave flush crosswalk.",
    )

    assert result["status"] == "ok"
    packet = result["intake_packet"]
    brief = result["escalation_brief"]

    assert packet["packet_id"].startswith("SIG-")
    assert packet["severity"] == "high_accessibility"
    assert packet["life_safety_alert"] is False
    assert packet["borough"] == "MANHATTAN"
    assert brief["escalation_level"] == "PRIORITY CHRONIC ESCALATION"
    assert len(brief["recipients"]) == 3
    assert "04 MANHATTAN" in brief["formal_letter_markdown"]
    assert "Council District 3" in brief["formal_letter_markdown"]
    assert "Mayor" in brief["formal_letter_markdown"]


def test_generate_civic_escalation_packet_life_safety() -> None:
    """Verify life-safety hazards raise critical_911 flag."""
    result = generate_civic_escalation_packet(
        location_address="W 125th St & Lenox Ave",
        latitude=40.8079,
        longitude=-73.9455,
        hazard_type="downed live wire on sidewalk",
        resident_description="Sparking downed wire blocking the sidewalk next to scaffolding.",
        mobility_profile="pedestrian",
    )

    assert result["intake_packet"]["severity"] == "critical_911"
    assert result["intake_packet"]["life_safety_alert"] is True
    assert "911" in result["intake_packet"]["filing_checklist"][0]
