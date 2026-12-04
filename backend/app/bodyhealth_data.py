"""bodyHealth reference data compatibility module (delegates to app.bodyguard.data)."""

from __future__ import annotations

from app.bodyguard.data.incidents import (
    DISCLAIMER,
    INCIDENTS,
    ZONE_STRUCTURES,
    IncidentDef,
    IncidentType,
    Severity,
    Zone,
)
from app.bodyguard.data.scenarios import SCENARIOS, Scenario

__all__ = [
    "DISCLAIMER",
    "INCIDENTS",
    "SCENARIOS",
    "ZONE_STRUCTURES",
    "IncidentDef",
    "IncidentType",
    "Scenario",
    "Severity",
    "Zone",
]
