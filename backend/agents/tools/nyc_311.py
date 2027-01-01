"""Async NYC Open Data 311 Socrata client (dataset erm2-nwe9).

Audits recent 311 complaints around a NYC street coordinate using strict
street/accessibility taxonomy filtering (excluding noise, heat, housing, and
homeless outreach complaints) to surface verifiable, hazard-relevant
"closed-but-unfixed" patterns and extract exact civic jurisdictions
(Borough, Community Board, City Council District).
"""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
import os
from typing import Any

import httpx

NYC_311_ENDPOINT = "https://data.cityofnewyork.us/resource/erm2-nwe9.json"

# Official NYC 311 complaint types directly tied to street, sidewalk, parking,
# curb/ramp, bike lane, signal, or construction accessibility hazards.
STREET_ACCESS_COMPLAINT_TYPES: frozenset[str] = frozenset(
    {
        "illegal parking",
        "blocked driveway",
        "sidewalk condition",
        "street condition",
        "curb condition",
        "traffic signal condition",
        "street sign - damaged",
        "street sign - missing",
        "street sign - dangling",
        "highway condition",
        "bridge condition",
        "building/use",
        "general construction/plumbing",
        "special projects inspection team (spit)",
        "scaffold safety",
        "street light condition",
        "traffic",
        "obstructing traffic/intersection",
        "bicycle",
        "bike/roller/skate chronic",
        "snow or ice",
    }
)

# Categories explicitly excluded from street/accessibility counts so high-volume
# residential/housing/noise complaints never inflate chronic accessibility flags.
EXCLUDED_COMPLAINT_PREFIXES: tuple[str, ...] = (
    "noise",
    "heat/hot water",
    "homeless",
    "encampment",
    "unsanitary",
    "dirty condition",
    "rodent",
    "plumbing",
    "water system",
    "sewer",
    "lost property",
    "for hire vehicle",
    "taxi complaint",
    "consumer complaint",
    "animal",
    "missed collection",
    "paint/plaster",
    "door/window",
    "elevator",
    "appliance",
    "water leak",
    "electric",
    "panhandling",
    "drug activity",
    "drinking",
    "urinating",
    "vendor enforcement",
)

# Phrases in NYC 311 `resolution_description` that indicate administrative
# closure without physical remediation or enforcement action.
NO_ACTION_CLOSURE_PHRASES: tuple[str, ...] = (
    "observed no",
    "did not observe",
    "could not find",
    "no evidence",
    "no criminal violation",
    "no condition",
    "no defect found",
    "no problem found",
    "no action was necessary",
    "no violation",
    "unable to gain entry",
    "unable to locate",
    "not observed",
    "gone on arrival",
    "condition was not found",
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


def _clean_text(value: Any) -> str:
    text = str(value or "").strip()
    if text.lower() in {"n/a", "none", "null", "unspecified", "unknown"}:
        return ""
    return text


def _truncate_word_boundary(text: str, max_len: int = 220) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= max_len:
        return cleaned
    cut = cleaned[: max_len - 1]
    if " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(" ,;:-") + "…"


def _most_common_non_empty(rows: list[dict[str, Any]], key: str) -> str:
    values = [
        cleaned
        for row in rows
        if (cleaned := _clean_text(row.get(key)))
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
    addr = _clean_text(row.get("incident_address"))
    if addr:
        return addr
    s1 = _clean_text(row.get("intersection_street_1"))
    s2 = _clean_text(row.get("intersection_street_2"))
    if s1 and s2:
        return f"{s1} & {s2}"
    return s1 or s2 or "Near reported coordinates"


def _is_street_or_accessibility_issue(row: dict[str, Any]) -> bool:
    """Return True strictly for street, parking, sidewalk, curb, signal, or construction tickets."""
    ctype = str(row.get("complaint_type") or "").strip().lower()
    if not ctype:
        return False
    if any(ctype.startswith(prefix) for prefix in EXCLUDED_COMPLAINT_PREFIXES):
        return False
    if ctype in STREET_ACCESS_COMPLAINT_TYPES:
        return True
    # Catch subtle official street/curb/ramp/scaffold variants without admitting noise/housing
    descriptor = str(row.get("descriptor") or "").strip().lower()
    return any(
        term in ctype or term in descriptor
        for term in (
            "curb",
            "pedestrian ramp",
            "crosswalk",
            "bike lane",
            "sidewalk",
            "scaffold",
            "blocked hydrant",
            "double parked",
            "pothole",
            "traffic signal",
        )
    )


def _hazard_relevance_terms(hazard_type: str) -> tuple[str, ...]:
    h = (hazard_type or "").lower()
    if any(k in h for k in ("bike", "bicycle", "cyclist")):
        return (
            "bike lane",
            "illegal parking",
            "blocked crosswalk",
            "blocked sidewalk",
            "double parked",
            "traffic",
            "street condition",
        )
    if any(k in h for k in ("curb", "ramp", "ada", "wheelchair", "crosswalk")):
        return (
            "curb",
            "ramp",
            "crosswalk",
            "blocked sidewalk",
            "illegal parking",
            "sidewalk condition",
            "street condition",
            "blocked driveway",
        )
    if any(k in h for k in ("scaffold", "shed", "sidewalk", "stroller", "pavement", "construction")):
        return (
            "sidewalk",
            "scaffold",
            "shed",
            "construction",
            "building/use",
            "special projects",
            "street condition",
            "blocked sidewalk",
            "illegal parking",
        )
    if any(k in h for k in ("signal", "walk sign", "traffic light", "aps")):
        return ("traffic signal", "pedestrian signal", "street light", "street sign")
    return (
        "illegal parking",
        "sidewalk condition",
        "street condition",
        "curb condition",
        "blocked driveway",
        "traffic signal",
    )


def _is_hazard_relevant(row: dict[str, Any], hazard_type: str) -> bool:
    if not _is_street_or_accessibility_issue(row):
        return False
    if not hazard_type.strip():
        return True
    haystack = " ".join(
        [
            str(row.get("complaint_type") or ""),
            str(row.get("descriptor") or ""),
        ]
    ).lower()
    return any(term in haystack for term in _hazard_relevance_terms(hazard_type))


def _is_no_action_closure(row: dict[str, Any]) -> bool:
    if str(row.get("status", "")).strip().lower() != "closed":
        return False
    res = str(row.get("resolution_description") or "").lower()
    return any(phrase in res for phrase in NO_ACTION_CLOSURE_PHRASES)


def _format_sample_row(row: dict[str, Any]) -> dict[str, Any]:
    created_raw = str(row.get("created_date") or "")[:19]
    closed_raw = str(row.get("closed_date") or "")[:19]
    resolution_raw = _clean_text(row.get("resolution_description"))
    return {
        "unique_key": str(row.get("unique_key") or ""),
        "created_date": created_raw,
        "closed_date": closed_raw,
        "complaint_type": str(row.get("complaint_type") or "Unknown"),
        "descriptor": _clean_text(row.get("descriptor")),
        "status": str(row.get("status") or "Unknown"),
        "agency": _clean_text(row.get("agency")),
        "address": _format_address(row),
        "resolution_description": _truncate_word_boundary(resolution_raw, 220),
        "closed_no_action": _is_no_action_closure(row),
    }


async def audit_nyc_311_history(
    latitude: float,
    longitude: float,
    radius_meters: int = 150,
    days_back: int = 90,
    hazard_type: str = "",
) -> dict[str, Any]:
    """Audit live NYC 311 service requests near a coordinate over a recent lookback window.

    Queries NYC Open Data (`erm2-nwe9.json`) using SoQL `within_circle`, strictly
    separating genuine street/accessibility/parking/sidewalk complaints from
    unrelated neighborhood noise/heat/housing volume so chronic-issue verdicts
    and sampled tickets are directly defensible before NYC agencies and elected
    officials.

    Args:
        latitude: WGS84 latitude in NYC (e.g. 40.7376 for 14th St & 6th Ave).
        longitude: WGS84 longitude in NYC (e.g. -73.9965 for 14th St & 6th Ave).
        radius_meters: Search radius in meters around the hazard (default: 150).
        days_back: Lookback period in days (default: 90).
        hazard_type: Optional reported hazard label to filter & prioritize matching 311 tickets.

    Returns:
        Structured dictionary with hazard-relevant and street-access counts,
        closed-without-action counts, chronic-issue flag, civic jurisdiction
        metadata (borough, community_board, council_district), top street
        complaint categories, and top 5 verifiable recent 311 samples with
        closed dates and agency resolution descriptions.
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
            "relevant_count": 0,
            "relevant_closed_count": 0,
            "relevant_open_count": 0,
            "no_action_closed_count": 0,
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
                "hazard_type": hazard_type,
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

    relevant_rows = [row for row in street_rows if _is_hazard_relevant(row, hazard_type)]
    if not relevant_rows and street_rows:
        relevant_rows = street_rows

    relevant_count = len(relevant_rows)
    relevant_closed_count = sum(
        1 for row in relevant_rows if str(row.get("status", "")).strip().lower() == "closed"
    )
    relevant_open_count = relevant_count - relevant_closed_count
    no_action_closed_count = sum(1 for row in relevant_rows if _is_no_action_closure(row))

    borough = _most_common_non_empty(rows, "borough")
    community_board = _most_common_non_empty(rows, "community_board")
    raw_district = _most_common_non_empty(rows, "council_district")
    council_district = _format_council_district(raw_district)
    incident_zip = _most_common_non_empty(rows, "incident_zip")

    # Rank top complaint categories from street/accessibility tickets (fallback to all if none)
    ranking_pool = street_rows if street_rows else rows
    type_counts = Counter(
        str(row.get("complaint_type") or "Unknown").strip() for row in ranking_pool
    )
    top_complaint_types = [
        {"complaint_type": complaint_type, "count": count}
        for complaint_type, count in type_counts.most_common(5)
    ]

    # Chronic flag is strictly grounded in street/accessibility closed tickets —
    # NEVER inflated by unrelated heat, noise, pest, or homeless outreach volume.
    chronic_issue_detected = (
        relevant_closed_count >= 3
        or no_action_closed_count >= 2
        or street_closed_count >= 5
    )

    if total_complaints == 0:
        chronic_assessment = (
            f"No prior 311 complaints logged within {radius_meters}m in the last {days_back} days. "
            "This report establishes a baseline civic record."
        )
    elif chronic_issue_detected:
        no_action_note = (
            f" ({no_action_closed_count} closed with 'no condition/violation observed')"
            if no_action_closed_count > 0
            else ""
        )
        chronic_assessment = (
            f"CHRONIC STREET/ACCESS PATTERN VERIFIED: {relevant_count} matching street & accessibility "
            f"311 reports within {radius_meters}m over {days_back} days — {relevant_closed_count} marked "
            f"Closed{no_action_note} out of {len(street_rows)} total street/access tickets "
            f"(excluding unrelated noise/housing calls). Strong grounds for Community Board "
            f"({community_board}) and {council_district} escalation."
        )
    elif relevant_count > 0:
        chronic_assessment = (
            f"{relevant_count} matching street/accessibility 311 reports within {radius_meters}m "
            f"({relevant_closed_count} Closed, {relevant_open_count} Open) over the last {days_back} days "
            f"({total_complaints} total all-category 311 calls in radius)."
        )
    else:
        chronic_assessment = (
            f"0 matching street/accessibility 311 reports within {radius_meters}m over {days_back} days "
            f"(out of {total_complaints} unrelated neighborhood calls). This filing establishes a documented baseline."
        )

    # Strictly surface hazard-matched and street/accessibility tickets first (preferring
    # closed-without-action smoking-gun tickets), never diluting evidence with noise/pests
    # when real street tickets exist.
    no_action_rows = [r for r in relevant_rows if _is_no_action_closure(r)]
    other_relevant = [r for r in relevant_rows if r not in no_action_rows]
    other_street = [r for r in street_rows if r not in relevant_rows]

    prioritized_rows = (no_action_rows[:3] + other_relevant + other_street)[:5]

    recent_samples = [_format_sample_row(row) for row in prioritized_rows]

    return {
        "status": "ok",
        "total_complaints": total_complaints,
        "closed_count": closed_count,
        "open_count": open_count,
        "closed_ratio": closed_ratio,
        "street_infrastructure_count": len(street_rows),
        "street_closed_count": street_closed_count,
        "relevant_count": relevant_count,
        "relevant_closed_count": relevant_closed_count,
        "relevant_open_count": relevant_open_count,
        "no_action_closed_count": no_action_closed_count,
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
            "hazard_type": hazard_type,
            "cutoff_date": cutoff_iso,
            "dataset_id": "erm2-nwe9",
            "source_url": NYC_311_ENDPOINT,
        },
    }
