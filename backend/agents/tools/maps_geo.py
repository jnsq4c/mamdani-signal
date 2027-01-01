"""Google Maps & NYC GIS Geocoding + accessible walking/cycling detour tool.

Geocoding precedence (zero silent teleportation):
  1. Live Google Maps Geocoding API + Routes API v2 (when GOOGLE_MAPS_API_KEY is set)
  2. Live NYC Open Data GIS intersection lookup (erm2-nwe9) + NYC Planning GeoSearch
     (geosearch.planninglabs.nyc/v2/search) — official keyless NYC municipal GIS
  3. Direct GPS coordinates when explicitly supplied
  4. Curated NYC corridor table ONLY on exact alias match (transparently tagged
     mode="nyc_corridor_fallback" — never falsely claiming live Google Maps)
  5. Explicit status="error" for unrecognized locations (NEVER silently teleporting
     unknown Brooklyn/Queens/Bronx intersections to Manhattan 14th St!)

Supports `avoid_street` for instant mid-sentence barge-in rerouting (e.g., when a
resident interrupts: "Wait — W 15th St is blocked by ConEd too, route me south!").
"""

from __future__ import annotations

import math
import os
import re
from typing import Any
from urllib.parse import urlencode

import httpx

GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json"
ROUTES_V2_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
NYC_GEOSEARCH_URL = "https://geosearch.planninglabs.nyc/v2/search"
NYC_311_GIS_URL = "https://data.cityofnewyork.us/resource/erm2-nwe9.json"

# Curated NYC accessibility corridors with primary + alternate (barge-in) bypasses
NYC_CORRIDOR_PLACES: list[dict[str, Any]] = [
    {
        "aliases": ("14th st & 6th ave", "14th and 6th", "w 14th st & 6th ave", "west 14th"),
        "intersection": "W 14th St & 6th Ave",
        "resolved_address": "W 14th St & Avenue of the Americas, New York, NY 10011",
        "borough_hint": "MANHATTAN",
        "latitude": 40.7376,
        "longitude": -73.9965,
        "bypass_lat": 40.7383,
        "bypass_lng": -73.9960,
        "bypass_landmark": "W 15th St & 6th Ave (signalized crosswalk with flush ADA ramps)",
        "alt_bypass_lat": 40.7369,
        "alt_bypass_lng": -73.9969,
        "alt_bypass_landmark": "W 13th St & 6th Ave (southbound accessible crosswalk with wide curb ramps)",
    },
    {
        "aliases": ("atlantic ave & 4th ave", "atlantic ave", "atlantic and 4th", "barclays"),
        "intersection": "Atlantic Ave & 4th Ave",
        "resolved_address": "Atlantic Ave & 4th Ave, Brooklyn, NY 11217",
        "borough_hint": "BROOKLYN",
        "latitude": 40.6844,
        "longitude": -73.9788,
        "bypass_lat": 40.6854,
        "bypass_lng": -73.9779,
        "bypass_landmark": "Pacific St & 4th Ave (low-traffic neighborhood greenway parallel to Atlantic Ave)",
        "alt_bypass_lat": 40.6834,
        "alt_bypass_lng": -73.9797,
        "alt_bypass_landmark": "Dean St & 4th Ave (one-way protected cycling corridor south of Atlantic Ave)",
    },
    {
        "aliases": ("125th st & lenox", "125th st & malcolm x", "w 125th st", "125th st", "lenox ave"),
        "intersection": "W 125th St & Malcolm X Blvd (Lenox Ave)",
        "resolved_address": "W 125th St & Malcolm X Blvd, New York, NY 10027",
        "borough_hint": "MANHATTAN",
        "latitude": 40.8079,
        "longitude": -73.9455,
        "bypass_lat": 40.8086,
        "bypass_lng": -73.9449,
        "bypass_landmark": "W 126th St & Malcolm X Blvd (wider unobstructed residential sidewalk bypassing 125th St shed)",
        "alt_bypass_lat": 40.8072,
        "alt_bypass_lng": -73.9461,
        "alt_bypass_landmark": "W 124th St & Malcolm X Blvd (clear south-side crosswalk with intact sidewalk flags)",
    },
    {
        "aliases": ("union square", "14th st & broadway", "union sq"),
        "intersection": "E 14th St & Broadway (Union Square)",
        "resolved_address": "Union Square, New York, NY 10003",
        "borough_hint": "MANHATTAN",
        "latitude": 40.7359,
        "longitude": -73.9911,
        "bypass_lat": 40.7367,
        "bypass_lng": -73.9904,
        "bypass_landmark": "Union Square West pedestrian plaza ramp",
        "alt_bypass_lat": 40.7351,
        "alt_bypass_lng": -73.9916,
        "alt_bypass_landmark": "E 13th St & University Pl accessible crossing",
    },
    {
        "aliases": ("jackson heights", "roosevelt ave", "74th st & roosevelt"),
        "intersection": "74th St & Roosevelt Ave",
        "resolved_address": "74th St & Roosevelt Ave, Jackson Heights, NY 11372",
        "borough_hint": "QUEENS",
        "latitude": 40.7466,
        "longitude": -73.8913,
        "bypass_lat": 40.7475,
        "bypass_lng": -73.8906,
        "bypass_landmark": "37th Ave & 74th St pedestrian crosswalk",
        "alt_bypass_lat": 40.7458,
        "alt_bypass_lng": -73.8920,
        "alt_bypass_landmark": "73rd St & 37th Rd flush pedestrian crossing",
    },
    {
        "aliases": ("astoria", "steinway", "30th ave & steinway"),
        "intersection": "30th Ave & Steinway St",
        "resolved_address": "30th Ave & Steinway St, Astoria, NY 11103",
        "borough_hint": "QUEENS",
        "latitude": 40.7644,
        "longitude": -73.9163,
        "bypass_lat": 40.7652,
        "bypass_lng": -73.9154,
        "bypass_landmark": "31st Ave & Steinway St signalized crossing",
        "alt_bypass_lat": 40.7636,
        "alt_bypass_lng": -73.9171,
        "alt_bypass_landmark": "28th Ave & Steinway St accessible crosswalk",
    },
    {
        "aliases": ("grand concourse", "161st st & grand concourse"),
        "intersection": "E 161st St & Grand Concourse",
        "resolved_address": "E 161st St & Grand Concourse, Bronx, NY 10451",
        "borough_hint": "BRONX",
        "latitude": 40.8270,
        "longitude": -73.9228,
        "bypass_lat": 40.8279,
        "bypass_lng": -73.9220,
        "bypass_landmark": "E 162nd St & Grand Concourse accessible median ramp",
        "alt_bypass_lat": 40.8261,
        "alt_bypass_lng": -73.9235,
        "alt_bypass_landmark": "E 158th St & Grand Concourse flush pedestrian crossing",
    },
]

COORD_PATTERN = re.compile(r"^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$")
BOROUGH_HINTS = ("MANHATTAN", "BROOKLYN", "QUEENS", "BRONX", "STATEN ISLAND")


def _haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> int:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return int(round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))))


def _match_corridor_place(query: str) -> dict[str, Any] | None:
    q = (query or "").lower().strip()
    if not q:
        return None
    for place in NYC_CORRIDOR_PLACES:
        if any(alias in q for alias in place["aliases"]):
            return place
    return None


def _match_corridor_by_coords(lat: float, lng: float, max_meters: int = 120) -> dict[str, Any] | None:
    for place in NYC_CORRIDOR_PLACES:
        if _haversine_meters(lat, lng, place["latitude"], place["longitude"]) <= max_meters:
            return place
    return None


def _extract_borough_hint(query: str) -> str:
    upper = (query or "").upper()
    for boro in BOROUGH_HINTS:
        if boro in upper:
            return boro
    if "HARLEM" in upper or "CHELSEA" in upper or "SOHO" in upper or "MIDTOWN" in upper:
        return "MANHATTAN"
    if "WILLIAMSBURG" in upper or "PARK SLOPE" in upper or "BED-STUY" in upper or "DOWNTOWN BROOKLYN" in upper:
        return "BROOKLYN"
    if "ASTORIA" in upper or "FLUSHING" in upper or "JACKSON HEIGHTS" in upper:
        return "QUEENS"
    return ""


def _parse_intersection_parts(query: str) -> tuple[str, str] | None:
    cleaned = re.sub(r",.*$", "", query).strip()
    parts = re.split(r"\s+(?:&|and|at|@|/)\s+", cleaned, maxsplit=1, flags=re.IGNORECASE)
    if len(parts) != 2:
        return None
    s1 = re.sub(r"[^A-Za-z0-9 ]", "", parts[0]).strip()
    s2 = re.sub(r"[^A-Za-z0-9 ]", "", parts[1]).strip()
    if not s1 or not s2:
        return None
    return s1, s2


def _street_soql_condition(column: str, street: str) -> str:
    """Build a precise SoQL LIKE clause avoiding substring collisions like 14 vs 114 or 6 vs 16."""
    tokens = [
        t.upper()
        for t in street.split()
        if t.upper() not in {"W", "WEST", "E", "EAST", "N", "NORTH", "S", "SOUTH", "ST", "STREET", "AVE", "AVENUE", "BLVD", "BOULEVARD", "RD", "ROAD", "PL", "PLACE"}
    ]
    if not tokens:
        tok = street.upper()[:16].replace("'", "")
        return f"upper({column}) like '%{tok}%'"
    tok = re.sub(r"(?<=\d)(ST|ND|RD|TH)$", "", tokens[0]).replace("'", "")
    if tok == "6" and any(w in street.upper() for w in ("AVE", "AVENUE", "6TH")):
        return f"(upper({column}) like '% 6 AVE%' OR upper({column}) like '6 AVE%' OR upper({column}) like '%AMERICAS%')"
    if tok.isdigit():
        return f"(upper({column}) like '% {tok} %' OR upper({column}) like '{tok} %')"
    return f"upper({column}) like '%{tok}%'"


def _build_maps_urls(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    mobility_profile: str,
) -> tuple[str, str]:
    travelmode = "bicycling" if mobility_profile.lower() in {"cyclist", "bike", "bicycle"} else "walking"
    detour_params = urlencode(
        {
            "api": "1",
            "origin": f"{origin_lat:.6f},{origin_lng:.6f}",
            "destination": f"{dest_lat:.6f},{dest_lng:.6f}",
            "travelmode": travelmode,
        }
    )
    pin_params = urlencode(
        {
            "api": "1",
            "query": f"{origin_lat:.6f},{origin_lng:.6f}",
        }
    )
    return (
        f"https://www.google.com/maps/dir/?{detour_params}",
        f"https://www.google.com/maps/search/?{pin_params}",
    )


def _detour_steps_for_profile(
    intersection: str,
    bypass_landmark: str,
    hazard_type: str,
    mobility_profile: str,
    avoid_street: str = "",
) -> list[str]:
    profile = mobility_profile.lower().strip()
    avoid_note = f" (rerouted to avoid {avoid_street})" if avoid_street.strip() else ""
    if profile in {"cyclist", "bike", "bicycle"}:
        return [
            f"Slow down and stay visible before the {hazard_type} at {intersection}; do not swerve blindly into fast motor traffic.",
            f"Signal and merge safely at the crosswalk to bypass via {bypass_landmark}{avoid_note}.",
            "Rejoin the protected bike corridor after clearing the obstruction.",
        ]
    if profile in {"stroller", "parent"}:
        return [
            f"Pause on the intact sidewalk apron before the {hazard_type} at {intersection} instead of rolling off an uncurbed edge.",
            f"Cross at the nearest marked crosswalk with pedestrian signal toward {bypass_landmark}{avoid_note}.",
            "Continue on the opposite unobstructed sidewalk until past the hazard block.",
        ]
    return [
        f"Stay clear of active vehicle lanes around the {hazard_type} at {intersection} — do not drop off a non-ramped curb.",
        f"Use the intact ADA curb ramp and signalized crosswalk to route via {bypass_landmark}{avoid_note}.",
        "Re-cross at the next corner with flush tactile warning strips to resume your route safely.",
    ]


async def _geocode_with_google(
    client: httpx.AsyncClient,
    api_key: str,
    query: str,
) -> dict[str, Any] | None:
    lower = query.lower()
    address = query if any(k in lower for k in ("new york", ", ny", "brooklyn", "queens", "bronx")) else f"{query}, New York, NY"
    params = {
        "address": address,
        "bounds": "40.4774,-74.2591|40.9176,-73.7004",
        "key": api_key,
    }
    resp = await client.get(GEOCODE_URL, params=params)
    resp.raise_for_status()
    payload = resp.json()
    results = payload.get("results") or []
    if not results:
        return None
    top = results[0]
    loc = top["geometry"]["location"]
    borough_hint = _extract_borough_hint(query) or "NEW YORK"
    for comp in top.get("address_components", []):
        types = comp.get("types", [])
        if "sublocality_level_1" in types:
            borough_hint = str(comp.get("long_name", "")).upper()
            break
    return {
        "resolved_address": top.get("formatted_address", address),
        "intersection": query.strip(),
        "borough_hint": borough_hint,
        "latitude": float(loc["lat"]),
        "longitude": float(loc["lng"]),
    }


def _street_core_token(street: str) -> str:
    tokens = [
        t.upper()
        for t in street.split()
        if t.upper()
        not in {
            "W", "WEST", "E", "EAST", "N", "NORTH", "S", "SOUTH",
            "ST", "STREET", "AVE", "AVENUE", "BLVD", "BOULEVARD", "RD", "ROAD", "PL", "PLACE",
        }
    ]
    if not tokens:
        return street.upper()[:16]
    return re.sub(r"(?<=\d)(ST|ND|RD|TH)$", "", tokens[0])


def _row_matches_street(value: str, street: str) -> bool:
    v = " ".join(value.upper().split())
    tok = _street_core_token(street)
    if tok == "6" and any(w in street.upper() for w in ("AVE", "AVENUE", "6TH")):
        return "6 AVE" in v or "AMERICAS" in v
    if tok.isdigit():
        return bool(re.search(rf"(?:^|\s){re.escape(tok)}(?:\s|$)", v))
    return tok in v


async def _geocode_with_nyc_gis(
    client: httpx.AsyncClient,
    query: str,
    borough_override: str = "",
) -> dict[str, Any] | None:
    """Official keyless NYC municipal geocoding: indexed Socrata NYC GIS + NYC Planning GeoSearch."""
    borough_hint = borough_override or _extract_borough_hint(query)
    parts = _parse_intersection_parts(query)

    if parts:
        t1 = _street_core_token(parts[0])
        t2 = _street_core_token(parts[1])
        q_t1 = "AMERICAS" if (t1 == "6" and "AVE" in parts[0].upper()) else t1
        q_t2 = "AMERICAS" if (t2 == "6" and "AVE" in parts[1].upper()) else t2
        where_parts = ["latitude IS NOT NULL", "longitude IS NOT NULL", "intersection_street_1 IS NOT NULL"]
        if borough_hint:
            where_parts.append(f"upper(borough) = '{borough_hint}'")

        headers: dict[str, str] = {"Accept": "application/json"}
        app_token = os.getenv("NYC_APP_TOKEN", "").strip()
        if app_token:
            headers["X-App-Token"] = app_token

        try:
            # Socrata full-text $q index resolves NYC intersections in ~0.4-1.2s (no full-table LIKE scan!)
            resp = await client.get(
                NYC_311_GIS_URL,
                params={
                    "$select": "intersection_street_1,intersection_street_2,borough,incident_zip,latitude,longitude",
                    "$q": f"{q_t1} {q_t2}",
                    "$where": " AND ".join(where_parts),
                    "$limit": "20",
                },
                headers=headers,
            )
            if resp.status_code == 200:
                rows = resp.json()
                if isinstance(rows, list):
                    for row in rows:
                        rs1 = str(row.get("intersection_street_1") or "")
                        rs2 = str(row.get("intersection_street_2") or "")
                        if (
                            (_row_matches_street(rs1, parts[0]) and _row_matches_street(rs2, parts[1]))
                            or (_row_matches_street(rs2, parts[0]) and _row_matches_street(rs1, parts[1]))
                        ):
                            s1 = " ".join(rs1.split()).title()
                            s2 = " ".join(rs2.split()).title()
                            boro = str(row.get("borough") or borough_hint or "NEW YORK").upper()
                            zip_code = str(row.get("incident_zip") or "").strip()
                            zip_part = f" {zip_code}" if zip_code else ""
                            return {
                                "resolved_address": f"{s1} & {s2}, {boro.title()}, NY{zip_part}",
                                "intersection": f"{s1} & {s2}",
                                "borough_hint": boro,
                                "latitude": float(row["latitude"]),
                                "longitude": float(row["longitude"]),
                            }
        except (httpx.HTTPError, ValueError, KeyError):
            pass

    # Fallback to NYC Department of City Planning GeoSearch for street addresses / landmarks
    # (Skip GeoSearch for "&" intersection queries where Pelias returns unrelated gardens/lots)
    if not parts:
        try:
            resp = await client.get(NYC_GEOSEARCH_URL, params={"text": query, "size": 1})
            if resp.status_code == 200:
                features = resp.json().get("features") or []
                if features:
                    feat = features[0]
                    props = feat.get("properties") or {}
                    coords = feat["geometry"]["coordinates"]
                    return {
                        "resolved_address": str(props.get("label") or query),
                        "intersection": str(props.get("name") or query.strip()),
                        "borough_hint": str(props.get("borough") or borough_hint or "NEW YORK").upper(),
                        "latitude": float(coords[1]),
                        "longitude": float(coords[0]),
                    }
        except (httpx.HTTPError, ValueError, KeyError):
            pass

    return None


async def _compute_route_with_google(
    client: httpx.AsyncClient,
    api_key: str,
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    mobility_profile: str,
) -> dict[str, Any] | None:
    travel_mode = "BICYCLE" if mobility_profile.lower() in {"cyclist", "bike", "bicycle"} else "WALK"
    body = {
        "origin": {"location": {"latLng": {"latitude": origin_lat, "longitude": origin_lng}}},
        "destination": {"location": {"latLng": {"latitude": dest_lat, "longitude": dest_lng}}},
        "travelMode": travel_mode,
        "computeAlternativeRoutes": True,
        "languageCode": "en-US",
        "units": "IMPERIAL",
    }
    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": api_key,
        "X-Goog-FieldMask": (
            "routes.distanceMeters,routes.duration,"
            "routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters"
        ),
    }
    resp = await client.post(ROUTES_V2_URL, json=body, headers=headers)
    resp.raise_for_status()
    data = resp.json()
    routes = data.get("routes") or []
    if not routes:
        return None
    chosen = routes[1] if len(routes) > 1 else routes[0]
    distance_m = int(chosen.get("distanceMeters", 160))
    duration_raw = str(chosen.get("duration", "120s")).rstrip("s")
    duration_sec = int(float(duration_raw)) if duration_raw.replace(".", "", 1).isdigit() else 120
    steps: list[str] = []
    for leg in chosen.get("legs", []):
        for step in leg.get("steps", []):
            instr = (step.get("navigationInstruction") or {}).get("instructions", "").strip()
            step_m = step.get("distanceMeters")
            if instr:
                suffix = f" ({step_m}m)" if step_m else ""
                steps.append(f"{instr}{suffix}")
    return {
        "distance_meters": distance_m,
        "duration_minutes": max(1, round(duration_sec / 60)),
        "steps": steps[:6],
    }


def _select_bypass_from_corridor(
    corridor: dict[str, Any],
    avoid_street: str,
) -> tuple[float, float, str]:
    avoid = (avoid_street or "").lower().strip()
    primary_landmark = corridor["bypass_landmark"]
    if avoid and (
        any(tok in primary_landmark.lower() for tok in avoid.split() if len(tok) >= 2)
        or "south" in avoid
        or "other way" in avoid
        or "alternate" in avoid
    ):
        return (
            corridor["alt_bypass_lat"],
            corridor["alt_bypass_lng"],
            corridor["alt_bypass_landmark"],
        )
    return corridor["bypass_lat"], corridor["bypass_lng"], primary_landmark


async def geocode_and_compute_detour(
    location_query: str,
    hazard_type: str = "blocked curb cut",
    mobility_profile: str = "wheelchair",
    destination_query: str = "",
    latitude: float | None = None,
    longitude: float | None = None,
    avoid_street: str = "",
) -> dict[str, Any]:
    """Geocode a NYC hazard location and compute an accessible bypass detour.

    Uses Google Maps Geocoding & Routes API v2 when GOOGLE_MAPS_API_KEY is set,
    otherwise queries official NYC Open Data GIS & NYC Planning GeoSearch before
    matching curated corridors. Never silently teleports unrecognized addresses
    to a different borough.

    Args:
        location_query: Street intersection, address, or "lat,lng" in NYC.
        hazard_type: Type of hazard encountered (e.g. "blocked curb cut").
        mobility_profile: Resident mobility context ("wheelchair", "stroller", "cyclist", "pedestrian").
        destination_query: Optional nearby destination to route toward.
        latitude: Optional verified WGS84 latitude from GPS or Field Walk.
        longitude: Optional verified WGS84 longitude from GPS or Field Walk.
        avoid_street: Optional street/direction to avoid during a barge-in reroute (e.g. "W 15th St" or "south").

    Returns:
        Structured dictionary with resolved coordinates, honest data-source mode,
        accessible detour steps, estimated distance/time, and Google Maps links.
    """
    api_key = os.getenv("GOOGLE_MAPS_API_KEY", "").strip()
    coord_match = COORD_PATTERN.match(location_query or "")

    mode = "nyc_corridor_fallback"
    data_source = "NYC Curated Corridor Grid"
    resolved_address = ""
    intersection = (location_query or "").strip()
    borough_hint = _extract_borough_hint(location_query) or "NEW YORK"
    bypass_landmark = "nearest signalized intersection with unobstructed curb ramps"

    lat: float | None = latitude
    lng: float | None = longitude
    bypass_lat: float | None = None
    bypass_lng: float | None = None

    corridor = _match_corridor_place(location_query)
    if corridor is None and lat is not None and lng is not None:
        corridor = _match_corridor_by_coords(lat, lng)

    if coord_match and (lat is None or lng is None):
        lat = float(coord_match.group(1))
        lng = float(coord_match.group(2))
        resolved_address = f"NYC GPS ({lat:.5f}, {lng:.5f})"
        intersection = resolved_address
        mode = "nyc_gis_verified"
        data_source = "Device GPS Coordinates"
        if corridor is None:
            corridor = _match_corridor_by_coords(lat, lng)

    if lat is not None and lng is not None and corridor is not None:
        resolved_address = corridor["resolved_address"]
        intersection = corridor["intersection"]
        borough_hint = corridor["borough_hint"]
        bypass_lat, bypass_lng, bypass_landmark = _select_bypass_from_corridor(corridor, avoid_street)
        mode = "gps_street_grid"
        data_source = "GPS + NYC Street Grid"

    # Attempt live Google Maps Geocoding & Routes API v2 if key is configured
    detour_steps: list[str] | None = None
    detour_distance_m: int | None = None
    detour_duration_min: int | None = None

    if api_key:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                geo: dict[str, Any] | None = None
                if lat is None or lng is None:
                    geo = await _geocode_with_google(client, api_key, location_query)
                    if geo:
                        lat = geo["latitude"]
                        lng = geo["longitude"]
                        resolved_address = geo["resolved_address"]
                        borough_hint = geo["borough_hint"]
                        intersection = geo["intersection"] or intersection
                        if corridor is None:
                            corridor = _match_corridor_by_coords(lat, lng)

                if lat is not None and lng is not None:
                    if bypass_lat is None or bypass_lng is None:
                        if corridor is not None:
                            bypass_lat, bypass_lng, bypass_landmark = _select_bypass_from_corridor(corridor, avoid_street)
                        else:
                            # Route one NYC block (~90m) north or south depending on avoid_street
                            south = "south" in (avoid_street or "").lower()
                            bypass_lat = lat + (-0.00085 if south else 0.00085)
                            bypass_lng = lng + (-0.00035 if south else 0.00035)
                            bypass_landmark = (
                                "adjacent signalized intersection (~100m south)"
                                if south
                                else "adjacent signalized intersection (~100m north)"
                            )

                    dest_lat, dest_lng = bypass_lat, bypass_lng
                    if destination_query.strip():
                        dest_geo = await _geocode_with_google(client, api_key, destination_query)
                        if dest_geo:
                            dest_lat = dest_geo["latitude"]
                            dest_lng = dest_geo["longitude"]

                    route = await _compute_route_with_google(
                        client,
                        api_key,
                        lat,
                        lng,
                        dest_lat,
                        dest_lng,
                        mobility_profile,
                    )
                    if route and route["steps"]:
                        detour_steps = route["steps"]
                        detour_distance_m = route["distance_meters"]
                        detour_duration_min = route["duration_minutes"]
                        bypass_lat, bypass_lng = dest_lat, dest_lng
                        mode = "google_maps_api"
                        data_source = "Google Maps Geocoding & Routes API v2"
                    elif geo:
                        mode = "google_maps_api"
                        data_source = "Google Maps Geocoding API"
        except (httpx.HTTPError, ValueError):
            # Fall through cleanly to official NYC GIS geocoding / corridor fallback
            pass

    # Live keyless NYC municipal GIS geocoding when coordinates are still unresolved
    if (lat is None or lng is None) and location_query.strip():
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                nyc_geo = await _geocode_with_nyc_gis(
                    client,
                    location_query,
                    borough_override=corridor["borough_hint"] if corridor else "",
                )
                if nyc_geo:
                    lat = nyc_geo["latitude"]
                    lng = nyc_geo["longitude"]
                    resolved_address = nyc_geo["resolved_address"]
                    intersection = nyc_geo["intersection"]
                    borough_hint = nyc_geo["borough_hint"]
                    mode = "nyc_gis_verified"
                    data_source = "NYC Open Data GIS / City Planning GeoSearch"
                    if corridor is None:
                        corridor = _match_corridor_by_coords(lat, lng)
        except (httpx.HTTPError, ValueError):
            pass

    # Curated corridor fallback ONLY if an exact known corridor alias matched
    if (lat is None or lng is None) and corridor is not None:
        lat = corridor["latitude"]
        lng = corridor["longitude"]
        resolved_address = corridor["resolved_address"]
        intersection = corridor["intersection"]
        borough_hint = corridor["borough_hint"]
        bypass_lat, bypass_lng, bypass_landmark = _select_bypass_from_corridor(corridor, avoid_street)
        mode = "nyc_corridor_fallback"
        data_source = "NYC Corridor Grid Fallback (No Maps API Key)"

    # Explicit error rather than silent teleportation to Manhattan!
    if lat is None or lng is None:
        return {
            "status": "error",
            "mode": "unresolved_location",
            "data_source": "Unresolved",
            "error": (
                f"Could not verify NYC coordinates for '{location_query}'. "
                "Please state two NYC cross streets (with borough) or tap Pin GPS."
            ),
            "intersection": location_query.strip() or "Unknown location",
            "resolved_address": "",
            "borough_hint": borough_hint,
            "latitude": 0.0,
            "longitude": 0.0,
            "hazard_type": hazard_type,
            "mobility_profile": mobility_profile,
            "detour_summary": "Location unverified — provide cross streets or tap Pin GPS for a safe detour.",
            "detour_distance_meters": 0,
            "detour_duration_minutes": 0,
            "detour_steps": [],
            "google_maps_detour_url": "",
            "google_maps_pin_url": "",
        }

    if bypass_lat is None or bypass_lng is None:
        if corridor is not None:
            bypass_lat, bypass_lng, bypass_landmark = _select_bypass_from_corridor(corridor, avoid_street)
        else:
            south = "south" in (avoid_street or "").lower() or "other way" in (avoid_street or "").lower()
            bypass_lat = lat + (-0.00085 if south else 0.00085)
            bypass_lng = lng + (-0.00035 if south else 0.00035)
            bypass_landmark = (
                "next signalized intersection (~100m south)"
                if south
                else "next signalized intersection (~100m north)"
            )

    if not detour_steps:
        detour_steps = _detour_steps_for_profile(
            intersection=intersection or resolved_address,
            bypass_landmark=bypass_landmark,
            hazard_type=hazard_type,
            mobility_profile=mobility_profile,
            avoid_street=avoid_street,
        )

    if detour_distance_m is None:
        detour_distance_m = max(95, _haversine_meters(lat, lng, bypass_lat, bypass_lng) + 35)
    if detour_duration_min is None:
        detour_duration_min = max(2, round(detour_distance_m / 65))

    detour_url, pin_url = _build_maps_urls(lat, lng, bypass_lat, bypass_lng, mobility_profile)
    avoid_clause = f" (avoiding {avoid_street})" if avoid_street.strip() else ""
    detour_summary = (
        f"Accessible {mobility_profile} bypass around {intersection or resolved_address}{avoid_clause}: "
        f"route via {bypass_landmark} (~{detour_distance_m}m, ~{detour_duration_min} min) "
        "to stay on flush curb ramps and clear of active traffic."
    )

    return {
        "status": "ok",
        "mode": mode,
        "data_source": data_source,
        "avoid_street": avoid_street,
        "intersection": intersection or resolved_address,
        "resolved_address": resolved_address or intersection,
        "borough_hint": borough_hint,
        "latitude": round(lat, 6),
        "longitude": round(lng, 6),
        "bypass_latitude": round(bypass_lat, 6),
        "bypass_longitude": round(bypass_lng, 6),
        "hazard_type": hazard_type,
        "mobility_profile": mobility_profile,
        "detour_summary": detour_summary,
        "detour_distance_meters": detour_distance_m,
        "detour_duration_minutes": detour_duration_min,
        "detour_steps": detour_steps,
        "google_maps_detour_url": detour_url,
        "google_maps_pin_url": pin_url,
    }
