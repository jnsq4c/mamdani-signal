"""Live integration & hazard-filtering tests for NYC 311 Socrata tool (erm2-nwe9)."""

from __future__ import annotations

from typing import Any

import httpx
import pytest

from agents.tools.nyc_311 import audit_nyc_311_history

EXCLUDED_NOISE_OR_HOUSING = {
    "Noise",
    "Noise - Residential",
    "Noise - Commercial",
    "Noise - Street/Sidewalk",
    "HEAT/HOT WATER",
    "Heat/Hot Water",
    "Homeless Person Assistance",
    "Encampment",
    "Unsanitary Condition",
    "Dirty Condition",
    "Sewer Maintenance",
}


@pytest.mark.asyncio
async def test_audit_nyc_311_live_14th_and_6th_filtered() -> None:
    """Verify live NYC 311 audit at 14th St & 6th Ave filters out noise/heat/homeless/pests."""
    result = await audit_nyc_311_history(
        latitude=40.7376,
        longitude=-73.9965,
        radius_meters=150,
        days_back=90,
        hazard_type="blocked curb cut",
    )

    assert result["status"] == "ok"
    assert result["total_complaints"] > 0
    assert result["street_infrastructure_count"] > 0
    assert result["street_infrastructure_count"] < result["total_complaints"]
    assert result["relevant_count"] > 0
    assert result["borough"].upper() == "MANHATTAN"
    assert "MANHATTAN" in result["community_board"].upper()
    assert "Council District" in result["council_district"]
    assert 1 <= len(result["recent_samples"]) <= 5

    for sample in result["recent_samples"]:
        assert sample["complaint_type"] not in EXCLUDED_NOISE_OR_HOUSING, (
            f"Contaminated non-street ticket leaked into curb-cut evidence: {sample}"
        )
        assert sample["descriptor"] != "N/A"
        assert "closed_date" in sample


@pytest.mark.asyncio
async def test_audit_nyc_311_atlantic_excludes_party_noise() -> None:
    """Atlantic Ave blocked bike lane must NOT promote Noise - Street/Sidewalk into street samples."""
    result = await audit_nyc_311_history(
        latitude=40.6844,
        longitude=-73.9788,
        radius_meters=150,
        days_back=90,
        hazard_type="blocked bike lane",
    )

    assert result["status"] == "ok"
    assert result["relevant_count"] > 0
    assert result["no_action_closed_count"] >= 1
    for sample in result["recent_samples"]:
        assert not sample["complaint_type"].lower().startswith("noise")


@pytest.mark.asyncio
async def test_audit_nyc_311_live_without_app_token(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify live Socrata query degrades gracefully when NYC_APP_TOKEN is unset."""
    monkeypatch.delenv("NYC_APP_TOKEN", raising=False)

    result = await audit_nyc_311_history(
        latitude=40.7376,
        longitude=-73.9965,
        radius_meters=150,
        days_back=90,
    )

    assert result["status"] == "ok"
    assert result["total_complaints"] > 0
    assert result["borough"].upper() == "MANHATTAN"
    assert result["query_metadata"]["dataset_id"] == "erm2-nwe9"


@pytest.mark.asyncio
async def test_audit_nyc_311_socrata_http_429_graceful_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify structured graceful fallback when Socrata returns HTTP 429 Too Many Requests."""

    class RateLimitedAsyncClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> RateLimitedAsyncClient:
            return self

        async def __aexit__(self, *args: Any) -> None:
            return None

        async def get(self, url: str, **kwargs: Any) -> httpx.Response:
            req = httpx.Request("GET", url)
            return httpx.Response(429, request=req, text="Too Many Requests")

    monkeypatch.setattr(httpx, "AsyncClient", RateLimitedAsyncClient)

    result = await audit_nyc_311_history(
        latitude=40.7376,
        longitude=-73.9965,
        radius_meters=150,
        days_back=90,
    )

    assert result["status"] == "error"
    assert "429" in result["error"]
    assert result["relevant_count"] == 0
    assert result["chronic_issue_detected"] is False


@pytest.mark.asyncio
async def test_audit_nyc_311_socrata_timeout_graceful_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify structured graceful fallback when Socrata times out without raising."""

    class TimeoutAsyncClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> TimeoutAsyncClient:
            return self

        async def __aexit__(self, *args: Any) -> None:
            return None

        async def get(self, url: str, **kwargs: Any) -> httpx.Response:
            raise httpx.ReadTimeout("Socrata read timed out", request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx, "AsyncClient", TimeoutAsyncClient)

    result = await audit_nyc_311_history(
        latitude=40.7376,
        longitude=-73.9965,
        radius_meters=150,
        days_back=90,
    )

    assert result["status"] == "error"
    assert "timed out" in result["error"].lower()
    assert result["chronic_issue_detected"] is False
