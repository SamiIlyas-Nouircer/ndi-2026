"""Weather service with storm/heat-rise hazards and OpenWeatherMap + Open-Meteo live data."""

from __future__ import annotations

import json
import math
import os
import time
import urllib.parse
import urllib.request
from collections.abc import Sequence
from datetime import datetime, timedelta

from app.bodyguard.core.config import CAMP_LAT, CAMP_LON, EXPLORER_SECTOR
from app.bodyguard.schemas.health import Weather, WeatherAlert, WeatherSource
from app.simulator import Environment, Simulator

LOCATION = EXPLORER_SECTOR
LOOKAHEAD_HOURS = 12

STORM_CRITICAL_KMH = 54.0
STORM_WARNING_KMH = 40.0
STORM_AHEAD_KMH = 45.0
HEAT_CRITICAL_C = 38.0
HEAT_FEELS_CRITICAL_C = 40.0
HEAT_WARNING_C = 32.0
HEAT_RISE_C = 3.0
HEAT_RISE_FLOOR_C = 29.0
LIVE_CACHE_TTL_S = 15.0

_WEATHER_CACHE: dict[str, tuple[float, Weather]] = {}


def feels_like(env: Environment) -> float:
    """Apparent temperature (Steadman): humidity warms, wind cools."""
    vapour_hpa = env.humidity_pct / 100 * 6.105 * math.exp(17.27 * env.air_temp_c / (237.7 + env.air_temp_c))
    return round(env.air_temp_c + 0.33 * vapour_hpa - 0.70 * env.wind_kmh / 3.6 - 4.0, 1)


def describe(env: Environment) -> str:
    if env.sandstorm:
        return "Tempête de sable"
    if env.wind_kmh >= STORM_WARNING_KMH:
        return "Vent fort"
    return "Ciel dégagé" if env.uv_index > 0 else "Nuit claire"


def storm_now(env: Environment) -> WeatherAlert | None:
    wind = f"{describe(env)}, vent {env.wind_kmh:.0f} km/h."
    if env.sandstorm or env.wind_kmh >= STORM_CRITICAL_KMH:
        return WeatherAlert(
            type="storm",
            severity="critical",
            title="Tempête / vent violent",
            detail=f"{wind} S'abriter loin des crêtes exposées.",
        )
    if env.wind_kmh >= STORM_WARNING_KMH:
        return WeatherAlert(
            type="storm",
            severity="warning",
            title="Fortes rafales",
            detail=f"{wind} Préparer lunettes et protection respiratoire.",
        )
    return None


def storm_ahead(ahead: Sequence[Environment]) -> WeatherAlert | None:
    for hours, env in enumerate(ahead, start=1):
        if env.sandstorm or env.wind_kmh >= STORM_AHEAD_KMH:
            return WeatherAlert(
                type="storm",
                severity="critical" if env.sandstorm else "warning",
                title=f"Tempête en approche (~{hours} h)",
                detail=f"Prévision : {describe(env).lower()}, vent {env.wind_kmh:.0f} km/h. Prévoir un abri tôt.",
            )
    return None


def heat(env: Environment, felt: float, ahead: Sequence[Environment]) -> WeatherAlert | None:
    temp = env.air_temp_c
    peak = max([temp, *(e.air_temp_c for e in ahead)])
    rise = peak - temp
    if temp >= HEAT_CRITICAL_C or felt >= HEAT_FEELS_CRITICAL_C:
        return WeatherAlert(
            type="heat",
            severity="critical",
            title="Chaleur extrême",
            detail=f"Actuellement {temp:.1f} °C (ressenti {felt:.1f} °C). Risque élevé de coup de chaleur.",
        )
    if temp >= HEAT_WARNING_C or (rise >= HEAT_RISE_C and peak >= HEAT_RISE_FLOOR_C):
        detail = (
            f"Température en hausse de +{rise:.1f} °C (jusqu'à {peak:.1f} °C). Boire davantage, pauses à l'ombre."
            if rise >= HEAT_RISE_C
            else f"Forte chaleur ambiante ({temp:.1f} °C). Doser l'effort et boire."
        )
        return WeatherAlert(type="heat", severity="warning", title="Hausse de chaleur détectée", detail=detail)
    return None


def advisory(env: Environment, ahead: Sequence[Environment], *, source: WeatherSource = "simulator") -> Weather:
    """Current conditions plus storm / heat alerts, from now and the next hours (`ahead`, hourly)."""
    felt = feels_like(env)
    storm = storm_now(env) or storm_ahead(ahead)
    hot = heat(env, felt, ahead)
    return Weather(
        location=LOCATION,
        temp_c=env.air_temp_c,
        feels_like_c=felt,
        humidity_pct=env.humidity_pct,
        wind_kmh=env.wind_kmh,
        description=describe(env),
        storm_approaching=storm is not None,
        heat_rising=hot is not None,
        alerts=[a for a in (storm, hot) if a is not None],
        source=source,
    )


def _fetch_json(url: str, timeout: float = 3.0) -> dict:
    if not url.startswith("https://"):
        raise ValueError("Only HTTPS URLs are permitted")
    req = urllib.request.Request(url, headers={"Accept": "application/json"})  # noqa: S310
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        return json.loads(resp.read().decode("utf-8"))


def fetch_openweathermap(
    api_key: str, lat: float = CAMP_LAT, lon: float = CAMP_LON
) -> tuple[Environment, list[Environment]]:
    """Fetch current + forecast data from OpenWeatherMap and convert to Environment objects."""
    qs = urllib.parse.urlencode({"lat": lat, "lon": lon, "appid": api_key, "units": "metric"})
    cur = _fetch_json(f"https://api.openweathermap.org/data/2.5/weather?{qs}")
    fc = _fetch_json(f"https://api.openweathermap.org/data/2.5/forecast?{qs}&cnt=4")

    def to_env(entry: dict) -> Environment:
        main = entry.get("main", {})
        wind_ms = float(entry.get("wind", {}).get("speed", 0.0))
        weather_id = int((entry.get("weather") or [{}])[0].get("id", 800))
        sand = weather_id in {731, 751, 761, 771} or 200 <= weather_id < 300
        temp = float(main.get("temp", 25.0))
        return Environment(
            air_temp_c=round(temp, 1),
            ground_temp_c=round(temp + 12.0, 1),
            humidity_pct=round(float(main.get("humidity", 20.0)), 1),
            wind_kmh=round(wind_ms * 3.6, 1),
            uv_index=6.0,
            sandstorm=sand,
        )

    ahead = [to_env(item) for item in fc.get("list", [])[:LOOKAHEAD_HOURS]]
    return to_env(cur), ahead


def fetch_open_meteo(lat: float = CAMP_LAT, lon: float = CAMP_LON) -> tuple[Environment, list[Environment]]:
    """Fetch current + hourly forecast data from Open-Meteo (keyless live Namib Desert source)."""
    qs = urllib.parse.urlencode(
        {
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,is_day",
            "hourly": "temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,is_day",
            "forecast_hours": LOOKAHEAD_HOURS + 1,
        }
    )
    data = _fetch_json(f"https://api.open-meteo.com/v1/forecast?{qs}")
    c = data["current"]
    is_day = int(c.get("is_day", 1))
    now_env = Environment(
        air_temp_c=round(float(c["temperature_2m"]), 1),
        ground_temp_c=round(float(c["temperature_2m"]) + (10.0 if is_day else 0.0), 1),
        humidity_pct=round(float(c["relative_humidity_2m"]), 1),
        wind_kmh=round(float(c["wind_speed_10m"]), 1),
        uv_index=6.0 if is_day else 0.0,
        sandstorm=int(c.get("weather_code", 0)) >= 95,
    )
    h = data.get("hourly", {})
    temps = h.get("temperature_2m", [])
    hums = h.get("relative_humidity_2m", [])
    winds = h.get("wind_speed_10m", [])
    codes = h.get("weather_code", [])
    days = h.get("is_day", [])
    ahead = [
        Environment(
            air_temp_c=round(float(temps[i]), 1),
            ground_temp_c=round(float(temps[i]) + (10.0 if (days[i] if i < len(days) else 1) else 0.0), 1),
            humidity_pct=round(float(hums[i]), 1),
            wind_kmh=round(float(winds[i]), 1),
            uv_index=6.0 if (days[i] if i < len(days) else 1) else 0.0,
            sandstorm=int(codes[i]) >= 95,
        )
        for i in range(1, min(len(temps), LOOKAHEAD_HOURS + 1))
    ]
    return now_env, ahead


def _live_flag(default_live: bool) -> bool:
    if os.getenv("PYTEST_CURRENT_TEST"):
        return os.getenv("BODYGUARD_LIVE_WEATHER", "0").strip() == "1"
    raw = os.getenv("BODYGUARD_LIVE_WEATHER", "").strip()
    if raw:
        return raw == "1"
    return default_live


def get_weather_advisory(sim: Simulator, at: datetime, log=None, *, default_live: bool = False) -> Weather:
    """Return live Namib Desert weather (OpenWeatherMap -> Open-Meteo -> Simulator offline fallback)."""
    owm_key = os.getenv("OPENWEATHER_API_KEY", "").strip()
    live_enabled = _live_flag(default_live)
    cache_key = "owm" if owm_key else ("open-meteo" if live_enabled else "")
    if cache_key and not os.getenv("PYTEST_CURRENT_TEST"):
        cached = _WEATHER_CACHE.get(cache_key)
        if cached and (time.monotonic() - cached[0]) < LIVE_CACHE_TTL_S:
            return cached[1]

    if owm_key:
        try:
            now_env, ahead = fetch_openweathermap(owm_key)
            weather = advisory(now_env, ahead, source="openweathermap")
            _WEATHER_CACHE["owm"] = (time.monotonic(), weather)
            return weather
        except (OSError, ValueError, KeyError, TimeoutError) as exc:
            if log is not None:
                log.warn("OpenWeatherMap indisponible, repli", component="weather", error=str(exc))
            live_enabled = True

    if live_enabled:
        try:
            now_env, ahead = fetch_open_meteo()
            weather = advisory(now_env, ahead, source="open-meteo")
            _WEATHER_CACHE["open-meteo"] = (time.monotonic(), weather)
            return weather
        except (OSError, ValueError, KeyError, TimeoutError) as exc:
            if log is not None:
                log.warn("Open-Meteo indisponible, repli simulateur", component="weather", error=str(exc))

    ahead = [sim.environment(at + timedelta(hours=h)) for h in range(1, LOOKAHEAD_HOURS + 1)]
    return advisory(sim.environment(at), ahead, source="simulator")
