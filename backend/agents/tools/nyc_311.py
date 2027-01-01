"""Async NYC Open Data 311 Socrata client (dataset erm2-nwe9).

Audits recent 311 complaints around a NYC street coordinate to detect chronic,
"closed-but-unfixed" accessibility and infrastructure hazards and extract exact
civic jurisdictions (Borough, Community Board, City Council District).
"""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
import os
from typing import Any

import httpx

NYC_311_ENDPOINT = "https://data.cityofnewyork.us/resource/erm2-nwe9.json"

STREET_AND_ACCESSIBILITY_KEYWORDS = (
    "curb",
    "sidewalk",
    "bike",
    "blocked",
    "driveway",
    "illegal parking",
    "street condition",
    "traffic",
    "pedestrian",
    "crosswalk",
    "scaffold",
    "construction",
    "obstruction",
    "snow",
    "ice",
    "pothole",
    "street light",
    "street sign",
    "broken",
    "hydrant",
    "sewer",
    "catch basin",
    "dumping",
    "dirty",
    "sanitation",
)

SELECT_FIELDS = ",".join(
    [
        "unique_key",
        "created_date",
        "closed_date",
        "status",
        "complaint_type",
        "descriptor",
        "agency",
        "agency_name",
        "borough",
        "community_board",
        "council_district",
        "incident_address",
        "intersection_street_1",
        "intersection_street_2",
        "incident_zip",
        "resolution_description",
        "location_type",
    ]
)


def _most_common_non_empty(rows: list[dict[str, Any]], key: str) -> str:
    values = [
        str(row.get(key, "")).strip()
        for row in rows
        if row.get(key) and str(row.get(key)).strip().lower() not in {"unspecified", "n/a", "none"}
    ]
    if not values:
        return "Unspecified"
    return Counter(values).most_common(1)[0][0]


def _format_council_district(raw_value: str) -> str:
    cleaned = raw_value.strip()
    if not cleaned or cleaned == "Unspecified":
        return "Unspecified"
    if cleaned.isdigit():
        return f"Council District {int(cleaned)}"
    return cleaned


def _format_address(row: dict[str, Any]) -> str:
    addr = (row.get("incident_address") or "").strip()
    if addr:
        return addr
    s1 = (row.get("intersection_street_1") or "").strip()
    s2 = (row.get("intersection_street_2") or "").strip()
    if s1 and s2:
        return f"{s1} & {s2}"
    return s1 or s2 or "Near reported coordinates"


def _is_street_or_accessibility_issue(row: dict[str, Any]) -> bool:
    haystack = " ".join(
        [
            str(row.get("complaint_type") or ""),
            str(row.get("descriptor") or ""),
            str(row.get("location_type") or ""),
        ]
    ).lower()
    return any(keyword in haystack for keyword in STREET_AND_ACCESSIBILITY_KEYWORDS)


async def audit_nyc_311_history(
    latitude: float,
    longitude: float,
    radius_meters: int = 150,
    days_back: int = 90,
) -> dict[str, Any]:
    """Audit live NYC 311 service requests near a coordinate over a recent lookback window.

    Queries NYC Open Data (`erm2-nwe9.json`) using SoQL `within_circle` to detect
    recurring or "closed-but-unfixed" street hazards and determine the exact Borough,
    Community Board, and City Council District for formal escalation.

    Args:
        latitude: WGS84 latitude in NYC (e.g. 40.7376 for 14th St & 6th Ave).
        longitude: WGS84 longitude in NYC (e.g. -73.9965 for 14th St & 6th Ave).
        radius_meters: Search radius in meters around the hazard (default: 150).
        days_back: Lookback period in days (default: 90).

    Returns:
        Structured dictionary with complaint totals, closed count, chronic-issue flag,
        civic jurisdiction metadata (borough, community_board, council_district),
        top complaint categories, and top 5 recent 311 samples.
    """
    radius_meters = max(25, min(int(radius_meters), 1000))
    days_back = max(1, min(int(days_back), 365))

    cutoff = datetime.now(timezone.utc) - timedelta(days=days_back)
    cutoff_iso = cutoff.strftime("%Y-%m-%dT00:00:00")

    where_clause = (
        f"within_circle(location, {latitude:.6f}, {longitude:.6f}, {radius_meters}) "
        f"AND created_date >= '{cutoff_iso}'"
    )

    params = {
        "$select": SELECT_FIELDS,
        "$where": where_clause,
        "$order": "created_date DESC",
        "$limit": "500",
    }

    headers: dict[str, str] = {"Accept": "application/json"}
    app_token = os.getenv("NYC_APP_TOKEN", "").strip()
    if app_token:
        headers["X-App-Token"] = app_token

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(NYC_311_ENDPOINT, params=params, headers=headers)
            response.raise_for_status()
            rows_raw = response.json()
            if not isinstance(rows_raw, list):
                raise ValueError("Unexpected non-list response from NYC 311 Socrata API")
            rows: list[dict[str, Any]] = rows_raw
    except (httpx.HTTPError, ValueError) as exc:
        return {
            "status": "error",
            "error": f"NYC 311 Socrata query failed: {exc}",
            "total_complaints": 0,
            "closed_count": 0,
            "open_count": 0,
            "closed_ratio": 0.0,
            "street_infrastructure_count": 0,
            "street_closed_count": 0,
            "chronic_issue_detected": False,
            "chronic_assessment": "Unable to reach NYC Open Data 311 right now; proceed with direct filing.",
            "borough": "Unspecified",
            "community_board": "Unspecified",
            "council_district": "Unspecified",
            "council_district_number": "",
            "incident_zip": "",
            "top_complaint_types": [],
            "recent_samples": [],
            "query_metadata": {
                "latitude": latitude,
                "longitude": longitude,
                "radius_meters": radius_meters,
                "days_back": days_back,
                "dataset_id": "erm2-nwe9",
                "source_url": NYC_311_ENDPOINT,
            },
        }

    total_complaints = len(rows)
    closed_count = sum(1 for row in rows if str(row.get("status", "")).strip().lower() == "closed")
    open_count = total_complaints - closed_count
    closed_ratio = round(closed_count / total_complaints, 2) if total_complaints else 0.0

    street_rows = [row for row in rows if _is_street_or_accessibility_issue(row)]
    street_closed_count = sum(
        1 for row in street_rows if str(row.get("status", "")).strip().lower() == "closed"
    )

    borough = _most_common_non_empty(rows, "borough")
    community_board = _most_common_non_empty(rows, "community_board")
    raw_district = _most_common_non_empty(rows, "council_district")
    council_district = _format_council_district(raw_district)
    incident_zip = _most_common_non_empty(rows, "incident_zip")

    type_counts = Counter(
        str(row.get("complaint_type") or "Unknown").strip() for row in rows
    )
    top_complaint_types = [
        {"complaint_type": complaint_type, "count": count}
        for complaint_type, count in type_counts.most_common(5)
    ]

    chronic_issue_detected = (
        street_closed_count >= 3 or closed_count >= 8 or total_complaints >= 15
    )

    if total_complaints == 0:
        chronic_assessment = (
            f"No prior 311 complaints logged within {radius_meters}m in the last {days_back} days. "
            "This report establishes a baseline civic record."
        )
    elif chronic_issue_detected:
        chronic_assessment = (
            f"CHRONIC PATTERN DETECTED: {total_complaints} NYC 311 complaints within {radius_meters}m "
            f"over the last {days_back} days ({closed_count} marked Closed, including "
            f"{street_closed_count} closed street/accessibility reports). Strong grounds for "
            f"Community Board ({community_board}) and {council_district} escalation."
        )
    else:
        chronic_assessment = (
            f"{total_complaints} recent 311 complaints within {radius_meters}m ({closed_count} Closed, "
            f"{open_count} Open/In Progress) over the last {days_back} days."
        )

    # Prioritize street/accessibility samples if present, otherwise top 5 most recent overall
    prioritized_rows = (street_rows[:3] + [r for r in rows if r not in street_rows[:3]])[:5]
    recent_samples = [
        {
            "unique_key": str(row.get("unique_key") or ""),
            "created_date": str(row.get("created_date") or "")[:19],
            "complaint_type": str(row.get("complaint_type") or "Unknown"),
            "descriptor": str(row.get("descriptor") or ""),
            "status": str(row.get("status") or "Unknown"),
            "agency": str(row.get("agency") or ""),
            "address": _format_address(row),
            "resolution_description": str(row.get("resolution_description") or "")[:240],
        }
        for row in prioritized_rows
    ]

    return {
        "status": "ok",
        "total_complaints": total_complaints,
        "closed_count": closed_count,
        "open_count": open_count,
        "closed_ratio": closed_ratio,
        "street_infrastructure_count": len(street_rows),
        "street_closed_count": street_closed_count,
        "chronic_issue_detected": chronic_issue_detected,
        "chronic_assessment": chronic_assessment,
        "borough": borough,
        "community_board": community_board,
        "council_district": council_district,
        "council_district_number": raw_district if raw_district != "Unspecified" else "",
        "incident_zip": incident_zip if incident_zip != "Unspecified" else "",
        "top_complaint_types": top_complaint_types,
        "recent_samples": recent_samples,
        "query_metadata": {
            "latitude": latitude,
            "longitude": longitude,
            "radius_meters": radius_meters,
            "days_back": days_back,
            "cutoff_date": cutoff_iso,
            "dataset_id": "erm2-nwe9",
            "source_url": NYC_311_ENDPOINT,
        },
    }
