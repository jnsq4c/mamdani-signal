"""Unit tests for Maps geocoding/detour graceful degradation and Civic Escalation tools."""

from __future__ import annotations

from typing import Any

import httpx
import pytest

from agents.tools.escalation import (
    CivicActionBundle,
    generate_civic_escalation_packet,
)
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


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "failure_mode",
    ["http_429", "http_503", "network_error"],
)
async def test_geocode_and_detour_google_maps_error_degradation(
    monkeypatch: pytest.MonkeyPatch,
    failure_mode: str,
) -> None:
    """Verify graceful fallback when GOOGLE_MAPS_API_KEY is set but Maps returns 429/503/network error."""
    monkeypatch.setenv("GOOGLE_MAPS_API_KEY", "test-fake-maps-key")

    class FailingMapsAsyncClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> FailingMapsAsyncClient:
            return self

        async def __aexit__(self, *args: Any) -> None:
            return None

        async def get(self, url: str, **kwargs: Any) -> httpx.Response:
            req = httpx.Request("GET", url)
            if failure_mode == "http_429":
                return httpx.Response(429, request=req, text="Rate limit exceeded")
            if failure_mode == "http_503":
                return httpx.Response(503, request=req, text="Service unavailable")
            raise httpx.ConnectError("DNS resolution failed", request=req)

        async def post(self, url: str, **kwargs: Any) -> httpx.Response:
            req = httpx.Request("POST", url)
            if failure_mode == "http_429":
                return httpx.Response(429, request=req, text="Rate limit exceeded")
            if failure_mode == "http_503":
                return httpx.Response(503, request=req, text="Service unavailable")
            raise httpx.ConnectError("Connection reset", request=req)

    monkeypatch.setattr(httpx, "AsyncClient", FailingMapsAsyncClient)

    result = await geocode_and_compute_detour(
        location_query="14th St & 6th Ave",
        hazard_type="blocked curb cut",
        mobility_profile="wheelchair",
    )

    assert result["status"] == "ok"
    assert result["mode"] == "nyc_local_fallback"
    assert abs(result["latitude"] - 40.7376) < 0.01
    assert abs(result["longitude"] - (-73.9965)) < 0.01
    assert len(result["detour_steps"]) >= 3
    assert result["google_maps_detour_url"].startswith("https://www.google.com/maps/dir/?")
    assert result["google_maps_pin_url"].startswith("https://www.google.com/maps/search/?")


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

    bundle = CivicActionBundle.model_validate(result)
    assert bundle.status == "ok"
    packet = bundle.intake_packet
    brief = bundle.escalation_brief

    assert packet.packet_id.startswith("SIG-")
    assert packet.severity == "high_accessibility"
    assert packet.life_safety_alert is False
    assert packet.borough == "MANHATTAN"
    assert brief.escalation_level == "PRIORITY CHRONIC ESCALATION"
    assert len(brief.recipients) == 3
    assert "04 MANHATTAN" in brief.formal_letter_markdown
    assert "Council District 3" in brief.formal_letter_markdown
    assert "Mayor" in brief.formal_letter_markdown


@pytest.mark.parametrize(
    ("hazard_type", "description"),
    [
        (
            "downed live wire on sidewalk",
            "Sparking downed wire blocking the sidewalk next to scaffolding.",
        ),
        (
            "smelling gas",
            "Residents are smelling gas strongly near the corner manhole.",
        ),
        (
            "active fire/smoke",
            "Active fire and heavy smoke pouring out of a street grate.",
        ),
        (
            "pedestrian struck by vehicle",
            "A cyclist was just struck by a turning delivery truck in the crosswalk.",
        ),
    ],
)
def test_generate_civic_escalation_packet_life_safety_phrases(
    hazard_type: str,
    description: str,
) -> None:
    """Verify multiple life-safety emergency phrases trigger critical_911 triage."""
    result = generate_civic_escalation_packet(
        location_address="W 125th St & Lenox Ave",
        latitude=40.8079,
        longitude=-73.9455,
        hazard_type=hazard_type,
        resident_description=description,
        mobility_profile="pedestrian",
    )

    bundle = CivicActionBundle.model_validate(result)
    assert bundle.intake_packet.severity == "critical_911"
    assert bundle.intake_packet.life_safety_alert is True
    assert "911" in bundle.intake_packet.filing_checklist[0]
    assert "911" in bundle.escalation_brief.requested_actions[0]


def test_generate_civic_escalation_packet_no_false_positive_fire_hydrant() -> None:
    """Verify non-emergency mentions like blocked fire hydrant do not false-trigger 911."""
    result = generate_civic_escalation_packet(
        location_address="W 14th St & 6th Ave",
        latitude=40.7376,
        longitude=-73.9965,
        hazard_type="illegal parking near fire hydrant",
        resident_description="Box truck parked beside a fire hydrant and blocking the crosswalk.",
        mobility_profile="wheelchair",
    )

    bundle = CivicActionBundle.model_validate(result)
    assert bundle.intake_packet.life_safety_alert is False
    assert bundle.intake_packet.severity == "high_accessibility"
