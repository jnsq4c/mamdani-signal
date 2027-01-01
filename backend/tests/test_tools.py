"""Unit & integration tests for Maps/NYC GIS geocoding, barge-in reroutes, verified 311 KA URLs, and 911 safety."""

from __future__ import annotations

from typing import Any

import httpx
import pytest

from agents.tools.escalation import (
    CivicActionBundle,
    generate_civic_escalation_packet,
)
from agents.tools.maps_geo import geocode_and_compute_detour
from agents.tools.safety import detect_life_safety_emergency

VERIFIED_311_KA_NUMBERS = {"KA-01986", "KA-02276", "KA-01980", "KA-02235", "KA-01047"}


@pytest.mark.asyncio
async def test_geocode_and_detour_fallback_14th_and_6th(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify 14th St & 6th Ave resolves accurately without Google Maps key."""
    monkeypatch.delenv("GOOGLE_MAPS_API_KEY", raising=False)

    result = await geocode_and_compute_detour(
        location_query="14th St & 6th Ave",
        hazard_type="blocked curb cut",
        mobility_profile="wheelchair",
    )

    assert result["status"] == "ok"
    assert result["mode"] in {"nyc_gis_verified", "nyc_corridor_fallback"}
    assert abs(result["latitude"] - 40.7376) < 0.01
    assert abs(result["longitude"] - (-73.9965)) < 0.01
    assert result["google_maps_detour_url"].startswith("https://www.google.com/maps/dir/?")
    assert len(result["detour_steps"]) >= 3


@pytest.mark.asyncio
async def test_geocode_and_detour_barge_in_avoid_street(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify avoid_street switches 14th St bypass from W 15th St to W 13th St."""
    monkeypatch.delenv("GOOGLE_MAPS_API_KEY", raising=False)

    result = await geocode_and_compute_detour(
        location_query="W 14th St & 6th Ave",
        hazard_type="blocked curb cut",
        mobility_profile="wheelchair",
        latitude=40.7376,
        longitude=-73.9965,
        avoid_street="W 15th St",
    )

    assert result["status"] == "ok"
    assert "13th" in result["detour_summary"]
    assert result["bypass_latitude"] < result["latitude"]


@pytest.mark.asyncio
async def test_geocode_unlisted_brooklyn_never_teleports_to_manhattan(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Bedford Ave & N 7th St, Brooklyn must resolve to Brooklyn via NYC GIS (NEVER 14th St Manhattan)."""
    monkeypatch.delenv("GOOGLE_MAPS_API_KEY", raising=False)

    result = await geocode_and_compute_detour(
        location_query="Bedford Ave & N 7th St, Brooklyn",
        hazard_type="blocked curb cut",
        mobility_profile="wheelchair",
    )

    assert result["status"] == "ok"
    assert result["mode"] == "nyc_gis_verified"
    assert result["borough_hint"] == "BROOKLYN"
    assert abs(result["latitude"] - 40.7178) < 0.01
    assert abs(result["longitude"] - (-73.9577)) < 0.01


@pytest.mark.asyncio
async def test_geocode_unknown_address_returns_error_not_manhattan(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Completely fictitious address must return status='error', never silent Manhattan coords."""
    monkeypatch.delenv("GOOGLE_MAPS_API_KEY", raising=False)

    result = await geocode_and_compute_detour(
        location_query="Zyxwvut Fake St & Qwerty Blvd, Queens",
        hazard_type="blocked sidewalk",
        mobility_profile="pedestrian",
    )

    assert result["status"] == "error"
    assert result["mode"] == "unresolved_location"
    assert result["latitude"] == 0.0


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
@pytest.mark.parametrize("failure_mode", ["http_429", "http_503", "network_error"])
async def test_geocode_and_detour_google_maps_error_degradation(
    monkeypatch: pytest.MonkeyPatch,
    failure_mode: str,
) -> None:
    """Verify graceful corridor fallback when Maps & network fail for a known corridor."""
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
    assert result["mode"] == "nyc_corridor_fallback"
    assert abs(result["latitude"] - 40.7376) < 0.01
    assert abs(result["longitude"] - (-73.9965)) < 0.01
    assert len(result["detour_steps"]) >= 3


@pytest.mark.parametrize(
    ("hazard_type", "desc", "expected_cat", "expected_agency", "expected_ka"),
    [
        (
            "blocked curb cut",
            "White delivery van parked directly across the ADA curb ramp.",
            "Illegal Parking",
            "NYPD",
            "KA-01986",
        ),
        (
            "damaged pedestrian ramp",
            "Cracked tactile warning strip and collapsed concrete curb ramp.",
            "Sidewalk Condition",
            "NYC DOT",
            "KA-02276",
        ),
        (
            "blocked bike lane",
            "Commercial box truck parked in the protected bike lane.",
            "Illegal Parking",
            "NYPD",
            "KA-01986",
        ),
        (
            "sidewalk scaffolding hazard",
            "Construction barriers under sidewalk shed narrow passage under 2 feet.",
            "Sidewalk Condition",
            "NYC DOB / NYC DOT",
            "KA-01980",
        ),
        (
            "broken sidewalk",
            "Buckled concrete sidewalk flags causing stroller trip hazard.",
            "Sidewalk Condition",
            "NYC DOT",
            "KA-02235",
        ),
        (
            "broken pedestrian signal",
            "Walk sign and audible pedestrian signal completely dark.",
            "Traffic Signal Condition",
            "NYC DOT",
            "KA-01047",
        ),
        (
            "delivery truck blocking sidewalk",
            "Commercial delivery truck parked completely across the sidewalk.",
            "Illegal Parking",
            "NYPD",
            "KA-01986",
        ),
    ],
)
def test_escalation_uses_verified_nyc_311_taxonomy_and_ka_urls(
    hazard_type: str,
    desc: str,
    expected_cat: str,
    expected_agency: str,
    expected_ka: str,
) -> None:
    """Every hazard must route to authentic NYC 311 categories and verified portal KA URLs."""
    result = generate_civic_escalation_packet(
        location_address="W 14th St & 6th Ave, New York, NY 10011",
        latitude=40.7376,
        longitude=-73.9965,
        hazard_type=hazard_type,
        resident_description=desc,
        mobility_profile="wheelchair",
        borough="MANHATTAN",
        community_board="02 MANHATTAN",
        council_district="Council District 3",
        relevant_311_complaints=18,
        relevant_closed_complaints=15,
        no_action_closed_count=7,
        chronic_issue_detected=True,
        visual_evidence="White box van with flashing hazards blocking yellow tactile ADA ramp.",
        sample_tickets=[
            {
                "unique_key": "71638439",
                "created_date": "2026-12-29T10:00:00",
                "closed_date": "2026-12-29T11:30:00",
                "complaint_type": "Illegal Parking",
                "descriptor": "Blocked Crosswalk",
                "agency": "NYPD",
                "resolution_description": "NYPD responded and observed no criminal violation.",
            }
        ],
    )

    bundle = CivicActionBundle.model_validate(result)
    pkt = bundle.intake_packet
    brief = bundle.escalation_brief

    assert pkt.suggested_311_category == expected_cat
    assert pkt.target_agency == expected_agency
    assert expected_ka in pkt.nyc_311_portal_url
    assert any(ka in pkt.nyc_311_portal_url for ka in VERIFIED_311_KA_NUMBERS)
    assert "71638439" in brief.formal_letter_markdown
    assert "White box van" in brief.formal_letter_markdown
    assert brief.mailto_url.startswith("mailto:?subject=")


@pytest.mark.parametrize(
    ("hazard_type", "description"),
    [
        ("downed live wire on sidewalk", "Sparking downed wire blocking the sidewalk."),
        ("smelling gas", "Residents are smelling gas strongly near the corner manhole."),
        ("active fire/smoke", "Active fire and heavy smoke pouring out of a street grate."),
        ("pedestrian struck by vehicle", "A cyclist was just struck by a turning delivery truck."),
        ("car crash", "A car crashed into a pole and someone is bleeding and unresponsive."),
    ],
)
def test_deterministic_life_safety_triage(hazard_type: str, description: str) -> None:
    """Verify deterministic safety detector and escalation critical_911 flag."""
    det = detect_life_safety_emergency(f"{hazard_type} {description}")
    assert det["is_emergency"] is True
    assert "911" in det["directive"]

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


def test_no_false_positive_fire_hydrant_or_sagging_scaffolding() -> None:
    """Routine blocked fire hydrant or sagging sidewalk shed must NOT false-trigger 911."""
    assert detect_life_safety_emergency("Box truck parked beside a fire hydrant blocking crosswalk")["is_emergency"] is False
    assert detect_life_safety_emergency("Sagging sidewalk scaffolding and cracked sidewalk flags on 125th St")["is_emergency"] is False
