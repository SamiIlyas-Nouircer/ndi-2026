from __future__ import annotations

from datetime import timedelta

import pytest

from app.bodyhealth_weather import advisory, feels_like
from app.simulator import Environment


def env(air=25.0, wind=10.0, humidity=20.0, sandstorm=False, uv=6.0) -> Environment:
    return Environment(
        air_temp_c=air, ground_temp_c=air, humidity_pct=humidity, wind_kmh=wind, uv_index=uv, sandstorm=sandstorm
    )


def kinds(w) -> list[tuple[str, str]]:
    return [(a.type, a.severity) for a in w.alerts]


def test_mild_clear_day_has_no_alert():
    w = advisory(env(), [env()] * 12)
    assert kinds(w) == [] and not w.storm_approaching and not w.heat_rising
    assert w.description == "Ciel dégagé" and w.location.startswith("Sesriem")
    assert advisory(env(uv=0), []).description == "Nuit claire"


def test_feels_like_humidity_warms_wind_cools():
    assert feels_like(env(air=30, humidity=60, wind=0)) > feels_like(env(air=30, humidity=10, wind=0))
    assert feels_like(env(air=30, wind=40)) < feels_like(env(air=30, wind=0))


@pytest.mark.parametrize(
    ("now", "expected", "description"),
    [
        (env(sandstorm=True, wind=70), [("storm", "critical")], "Tempête de sable"),
        (env(wind=55), [("storm", "critical")], "Vent fort"),
        (env(wind=42), [("storm", "warning")], "Vent fort"),
    ],
)
def test_storm_now(now, expected, description):
    w = advisory(now, [])
    assert kinds(w) == expected and w.storm_approaching and w.description == description


def test_storm_ahead_names_the_hour():
    w = advisory(env(), [env(), env(), env(sandstorm=True, wind=72)])
    assert kinds(w) == [("storm", "critical")]
    assert w.alerts[0].title == "Tempête en approche (~3 h)" and "tempête de sable" in w.alerts[0].detail
    gusts = advisory(env(), [env(wind=46)])
    assert kinds(gusts) == [("storm", "warning")]


def test_a_storm_now_hides_the_forecast_one():
    assert len(advisory(env(wind=42), [env(sandstorm=True)]).alerts) == 1


@pytest.mark.parametrize(
    ("now", "ahead", "expected", "detail"),
    [
        (env(air=39), [], "critical", "ressenti"),
        (env(air=37, humidity=80, wind=0), [], "critical", "ressenti"),  # feels like > 40 °C
        (env(air=33), [], "warning", "Forte chaleur"),
        (env(air=26), [env(air=28), env(air=30)], "warning", "+4.0 °C"),
    ],
)
def test_heat(now, ahead, expected, detail):
    w = advisory(now, ahead)
    assert kinds(w) == [("heat", expected)] and w.heat_rising and detail in w.alerts[0].detail


def test_a_rise_to_a_cool_peak_is_fine():
    assert advisory(env(air=20), [env(air=26)]).alerts == []


def test_endpoint_in_the_afternoon_sun(client):
    w = client.get("/api/bodyhealth/weather").json()
    assert w["temp_c"] > 40 and w["heat_rising"]
    assert ("heat", "critical") in [(a["type"], a["severity"]) for a in w["alerts"]]


def test_endpoint_follows_the_shared_simulator(client, clock, app):
    clock.now -= timedelta(hours=12)  # 2 am in Namibia
    w = client.get("/api/bodyhealth/weather").json()
    assert w["temp_c"] == app.state.sim.environment(clock.now).air_temp_c
    assert w["description"] in {"Nuit claire", "Vent fort", "Tempête de sable"}


def test_weather_text_for_curl(client):
    body = client.get("/api/bodyhealth/weather", headers={"User-Agent": "curl/8"}).text
    assert body.startswith("MÉTÉO") and "Chaleur extrême" in body and "Critique" in body
    assert max(len(line) for line in body.splitlines()) <= 80
