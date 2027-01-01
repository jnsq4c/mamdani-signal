"""Live integration test for NYC 311 Socrata audit tool (erm2-nwe9)."""

from __future__ import annotations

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
