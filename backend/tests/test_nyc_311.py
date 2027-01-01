"""Live integration & graceful-degradation tests for NYC 311 Socrata tool (erm2-nwe9)."""

from __future__ import annotations

from typing import Any

import httpx
import pytest

from agents.tools.nyc_311 import audit_nyc_311_history


@pytest.mark.asyncio
async def test_audit_nyc_311_live_14th_and_6th() -> None:
    """Verify live NYC 311 query at 14th St & 6th Ave (40.7376, -73.9965)."""
    result = await audit_nyc_311_history(
        latitude=40.7376,
        longitude=-73.9965,
        radius_meters=150,
        days_back=90,
    )

    assert result["status"] == "ok"
    assert isinstance(result["total_complaints"], int)
    assert result["total_complaints"] > 0
    assert isinstance(result["closed_count"], int)
    assert result["closed_count"] <= result["total_complaints"]
    assert result["borough"].upper() == "MANHATTAN"
    assert "MANHATTAN" in result["community_board"].upper()
    assert "Council District" in result["council_district"]
    assert isinstance(result["recent_samples"], list)
    assert 1 <= len(result["recent_samples"]) <= 5
    first_sample = result["recent_samples"][0]
    assert first_sample["unique_key"]
    assert first_sample["complaint_type"]


@pytest.mark.asyncio
async def test_audit_nyc_311_live_without_app_token(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify live Socrata query degrades gracefully (still succeeds) when NYC_APP_TOKEN is unset."""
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
    assert result["total_complaints"] == 0
    assert result["closed_count"] == 0
    assert result["street_closed_count"] == 0
    assert result["chronic_issue_detected"] is False
    assert result["borough"] == "Unspecified"
    assert result["community_board"] == "Unspecified"
    assert result["council_district"] == "Unspecified"
    assert result["recent_samples"] == []
    assert result["query_metadata"]["dataset_id"] == "erm2-nwe9"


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
    assert result["total_complaints"] == 0
    assert result["chronic_issue_detected"] is False
    assert result["recent_samples"] == []
    assert "Unable to reach NYC Open Data 311" in result["chronic_assessment"]
