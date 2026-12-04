"""bodyHealth care compatibility module (delegates to app.bodyguard)."""

from __future__ import annotations

from app.bodyguard.core.config import ESCALATION_COUNTDOWN, HEATSTROKE_C
from app.bodyguard.core.repository import InMemoryStateRepository, make_incident
from app.bodyguard.schemas.health import Advice, Escalation, Incident, Sos, Source
from app.bodyguard.services.detection_service import detect

CareStore = InMemoryStateRepository

__all__ = [
    "ESCALATION_COUNTDOWN",
    "HEATSTROKE_C",
    "Advice",
    "CareStore",
    "Escalation",
    "Incident",
    "Sos",
    "Source",
    "detect",
    "make_incident",
]
