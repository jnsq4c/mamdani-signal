"""Deterministic 911 life-safety triage classifier for Mamdani Signal.

Runs deterministically in Python BEFORE and ALONGSIDE LLM reasoning so active
life-safety emergencies always trigger an unmistakable 911 alert banner and
immediate voice/text directive — never relying solely on prompt adherence.
"""

from __future__ import annotations

import re
from typing import Any

LIFE_SAFETY_KEYWORDS: tuple[str, ...] = (
    "downed wire",
    "live wire",
    "downed power line",
    "sparking power line",
    "sparking wire",
    "power line down",
    "live electricity",
    "electrocuted",
    "electrocution",
    "gas leak",
    "smell gas",
    "smelling gas",
    "gas odor",
    "odor of gas",
    "carbon monoxide",
    "flames",
    "active fire",
    "on fire",
    "active smoke",
    "heavy smoke",
    "thick smoke",
    "building collapse",
    "structural collapse",
    "scaffold collapsed",
    "scaffolding collapsed",
    "collapsed on",
    "falling debris hitting",
    "bleeding",
    "unconscious",
    "unresponsive",
    "not breathing",
    "hit by",
    "struck by",
    "hit and run",
    "car crash",
    "vehicle crash",
    "pedestrian hit",
    "cyclist hit",
    "person trapped",
    "trapped under",
    "medical emergency",
    "heart attack",
    "overdose",
    "gunshot",
    "shots fired",
    "stabbing",
    "active violence",
    "assault in progress",
    "explosion",
    "manhole explosion",
    "sinkhole opening",
    "opening sinkhole",
)

LIFE_SAFETY_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("gas_leak", re.compile(r"\bsmell(?:s|ing)?\b.{0,24}\bgas\b")),
    ("gas_leak", re.compile(r"\bgas\b.{0,18}\b(?:leak|odor|smell|fumes)\b")),
    ("downed_power_line", re.compile(r"\bdowned\b.{0,18}\b(?:wire|wires|line|lines|cable|pole)\b")),
    ("sparking_electrical", re.compile(r"\bsparking\b.{0,20}\b(?:wire|wires|line|lines|pole|transformer|manhole|grate)\b")),
    ("active_fire", re.compile(r"\bfire\b(?!\s+(?:hydrant|escape|station|house|lane|department|truck|alarm\s+box|exit|code))")),
    ("heavy_smoke", re.compile(r"\bsmoke\b(?!\s+(?:shop|free|detector|alarm))")),
    ("vehicle_collision_injury", re.compile(r"\b(?:car|truck|bus|van|driver)\b.{0,24}\b(?:hit|struck|ran over|crashed into)\b")),
    ("structural_collapse", re.compile(r"\b(?:wall|building|ceiling|balcony|crane|scaffold(?:ing)?)\b.{0,18}\b(?:collaps(?:ed|ing)|fell on|caved in)\b")),
)

EMERGENCY_DIRECTIVE = (
    "Please move to a safe distance and call 911 right now — "
    "this is an active life-safety emergency."
)


def detect_life_safety_emergency(text: str) -> dict[str, Any]:
    """Deterministically detect active life-safety emergencies from text or transcripts.

    Returns:
        Dictionary with `is_emergency: bool`, `trigger: str`, and `directive: str`.
    """
    haystack = (text or "").lower().strip()
    if not haystack:
        return {"is_emergency": False, "trigger": "", "directive": ""}

    for kw in LIFE_SAFETY_KEYWORDS:
        if kw in haystack:
            return {
                "is_emergency": True,
                "trigger": kw,
                "directive": EMERGENCY_DIRECTIVE,
            }

    for label, pattern in LIFE_SAFETY_PATTERNS:
        if pattern.search(haystack):
            return {
                "is_emergency": True,
                "trigger": label,
                "directive": EMERGENCY_DIRECTIVE,
            }

    return {"is_emergency": False, "trigger": "", "directive": ""}
