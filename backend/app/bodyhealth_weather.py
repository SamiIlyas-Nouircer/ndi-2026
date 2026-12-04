"""bodyHealth weather compatibility module (delegates to app.bodyguard.services.weather_service)."""

from __future__ import annotations

from app.bodyguard.services.weather_service import (
    HEAT_CRITICAL_C,
    HEAT_FEELS_CRITICAL_C,
    HEAT_RISE_C,
    HEAT_RISE_FLOOR_C,
    HEAT_WARNING_C,
    LOCATION,
    LOOKAHEAD_HOURS,
    STORM_AHEAD_KMH,
    STORM_CRITICAL_KMH,
    STORM_WARNING_KMH,
    Weather,
    WeatherAlert,
    advisory,
    describe,
    feels_like,
    get_weather_advisory,
    heat,
    storm_ahead,
    storm_now,
)

__all__ = [
    "HEAT_CRITICAL_C",
    "HEAT_FEELS_CRITICAL_C",
    "HEAT_RISE_C",
    "HEAT_RISE_FLOOR_C",
    "HEAT_WARNING_C",
    "LOCATION",
    "LOOKAHEAD_HOURS",
    "STORM_AHEAD_KMH",
    "STORM_CRITICAL_KMH",
    "STORM_WARNING_KMH",
    "Weather",
    "WeatherAlert",
    "advisory",
    "describe",
    "feels_like",
    "get_weather_advisory",
    "heat",
    "storm_ahead",
    "storm_now",
]
