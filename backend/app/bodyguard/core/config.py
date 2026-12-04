"""Configuration constants and threshold definitions for BODYGUARD."""

from __future__ import annotations

from datetime import timedelta

EXPLORER_ID = "EXP-NAMIB"
EXPLORER_SECTOR = "Sesriem, désert du Namib"
CAMP_LAT = -24.7275
CAMP_LON = 15.3424

ESCALATION_COUNTDOWN = timedelta(seconds=15)
HEATSTROKE_C = 40.0
HISTORY_STEP = timedelta(minutes=10)
MAX_HISTORY_POINTS = 72  # 12 h

RESP_RATE_CRITICAL_HIGH = 30
RESP_RATE_CRITICAL_LOW = 8
RESP_RATE_WARNING_HIGH = 24
RESP_RATE_WARNING_LOW = 10

SYSTEMIC_INCIDENT_TYPES = frozenset({"heat_exhaustion", "heatstroke", "dehydration", "anaphylaxis"})
ZONES = ("tete", "coeur", "poumons", "corps", "bras_g", "bras_d", "jambe_g", "jambe_d")
