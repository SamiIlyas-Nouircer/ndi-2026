"""Deterministic simulation scenarios for BODYGUARD demonstrations and tests."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

from app.bodyguard.data.incidents import IncidentType, Severity


@dataclass(frozen=True)
class Scenario:
    name: str
    description: str
    risk: Literal["normal", "warning", "critical"]
    heart_rate_bpm: int
    body_temp_c: float
    spo2_pct: int
    hydration_pct: float
    resp_rate_bpm: int = 16
    activity_score: int = 15
    activity: str = "repos"
    incidents: tuple[tuple[IncidentType, Severity], ...] = field(default=())


SCENARIOS: dict[str, Scenario] = {
    "normal_expedition": Scenario(
        "Marche normale",
        "Marche régulière, constantes normales, aucun symptôme.",
        "normal",
        74,
        36.8,
        98,
        85,
        resp_rate_bpm=16,
        activity_score=72,
        activity="marche",
    ),
    "heat_exhaustion": Scenario(
        "Épuisement par la chaleur",
        "Pouls à 118, 38,3 °C, faiblesse et vertiges sous 44 °C.",
        "warning",
        118,
        38.3,
        97,
        62,
        resp_rate_bpm=23,
        activity_score=22,
        incidents=(("heat_exhaustion", "warning"),),
    ),
    "heatstroke": Scenario(
        "Coup de chaleur",
        "Hyperthermie à 40,4 °C, pouls à 142, confusion et effondrement.",
        "critical",
        142,
        40.4,
        95,
        50,
        resp_rate_bpm=29,
        activity_score=4,
        incidents=(("heatstroke", "critical"),),
    ),
    "severe_dehydration": Scenario(
        "Déshydratation sévère",
        "Pouls à 112, soif intense, vertiges, hydratation à 52 %.",
        "warning",
        112,
        37.5,
        97,
        52,
        resp_rate_bpm=21,
        activity_score=18,
        incidents=(("dehydration", "warning"),),
    ),
    "cardiovascular_emergency": Scenario(
        "Urgence cardiovasculaire",
        "Douleur thoracique, essoufflement sévère, pouls à 148.",
        "critical",
        148,
        36.7,
        91,
        80,
        resp_rate_bpm=26,
        activity_score=6,
        incidents=(("cardiovascular_emergency", "critical"),),
    ),
    "respiratory_distress": Scenario(
        "Détresse respiratoire",
        "SpO2 à 85 %, respiration rapide et difficile.",
        "critical",
        126,
        37.1,
        85,
        80,
        resp_rate_bpm=31,
        activity_score=8,
        incidents=(("respiratory_distress", "critical"),),
    ),
    "anaphylaxis": Scenario(
        "Anaphylaxie",
        "Gonflement du visage et de la langue, urticaire, SpO2 à 89 %.",
        "critical",
        132,
        36.9,
        89,
        80,
        resp_rate_bpm=28,
        activity_score=5,
        incidents=(("anaphylaxis", "critical"),),
    ),
    "seizure": Scenario(
        "Crise convulsive",
        "Mouvements rythmiques anormaux et perte de réaction.",
        "critical",
        135,
        37.3,
        93,
        80,
        resp_rate_bpm=24,
        activity_score=95,
        incidents=(("seizure", "critical"),),
    ),
    "fall_fracture": Scenario(
        "Chute / fracture",
        "Choc brutal, immobilité, douleur à la jambe droite.",
        "warning",
        108,
        36.7,
        97,
        78,
        resp_rate_bpm=22,
        activity_score=3,
        incidents=(("fall_fracture", "warning"),),
    ),
    "snakebite": Scenario(
        "Morsure de serpent",
        "Morsure à la jambe gauche près du camp, gonflement et douleur.",
        "critical",
        116,
        36.9,
        96,
        75,
        resp_rate_bpm=23,
        activity_score=10,
        incidents=(("snakebite", "critical"),),
    ),
    "severe_bleeding": Scenario(
        "Hémorragie",
        "Plaie à l'avant-bras gauche, pouls à 134, début de choc.",
        "critical",
        134,
        36.1,
        92,
        70,
        resp_rate_bpm=27,
        activity_score=5,
        incidents=(("severe_bleeding", "critical"),),
    ),
}
