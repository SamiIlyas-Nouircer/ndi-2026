from __future__ import annotations

from datetime import timedelta

import pytest

from app import escape
from app.escape import ERROR_COST_S, HINT_COST_S, MAX_GAMES, TOTAL_S, EscapeStore, Game, normalize, score_of

WALKTHROUGH = [
    ("login", "dune42"),
    ("bloquer", "172.16.99.8"),
    ("signaler", "https://qg-namib.org.verif-compte.xyz/connexion"),
    ("sudo", "Sirocco."),
    ("reboot", "OASIS"),
]


def new_game(client) -> dict:
    res = client.post("/api/escape/games")
    assert res.status_code == 201
    return res.json()


def answer(client, game_id, command, value):
    res = client.post(f"/api/escape/games/{game_id}/answer", json={"command": command, "answer": value})
    assert res.status_code == 200
    return res.json()


def test_a_new_game_starts_the_timer(client, logger):
    game = new_game(client)
    assert game["status"] == "play" and game["left_s"] == TOTAL_S and game["solved"] == 0
    assert game["command"] == "login" and game["file"] == "message_qg.txt"
    assert [m["status"] for m in game["modules"]] == ["current", *["corrupted"] * 4]
    unlocked = {f["name"] for f in game["files"] if f["unlocked"]}
    assert unlocked == {"lisezmoi.txt", "message_qg.txt"}
    assert game["ending"] is None and game["record"] is None
    assert logger.store.search(component="cyber")


def test_answers_never_leave_the_server(client):
    game = new_game(client)
    blob = str(game) + client.get(f"/api/escape/games/{game['id']}").text
    for _, value in WALKTHROUGH:
        assert value.upper().strip(".") not in blob.upper()


def test_files_unlock_module_by_module(client):
    game_id = new_game(client)["id"]
    url = f"/api/escape/games/{game_id}/files"
    assert "GXQH42" in client.get(f"{url}/message_qg.txt").json()["content"]
    locked = client.get(f"{url}/trafic.log")
    assert locked.status_code == 403
    assert client.get(f"{url}/nope.txt").status_code == 404
    answer(client, game_id, "login", "DUNE42")
    assert "VIRUS_UPLOAD" in client.get(f"{url}/TRAFIC.LOG").json()["content"]


def test_the_web_puzzle_hides_its_secret_in_the_source(client):
    game_id = new_game(client)["id"]
    for command, value in WALKTHROUGH[:3]:
        answer(client, game_id, command, value)
    url = f"/api/escape/games/{game_id}/files/maintenance.html"
    assert "SIROCCO" not in client.get(url).json()["content"]
    assert "SIROCCO" in client.get(url, params={"source": True}).json()["content"]
    # a plain text file has no other source: `source` shows the text
    assert "GXQH42" in client.get(f"/api/escape/games/{game_id}/files/message_qg.txt?source=true").json()["content"]


def test_full_walkthrough_wins_and_sets_the_record_without_touching_alerts(client, clock, logger):
    alert = client.post(
        "/api/alerts",
        json={"kind": "robot_battery", "severity": "critical", "source": "QrX16", "message": "Batterie faible"},
    )
    assert alert.status_code == 201
    url = "/api/alerts?active_only=true"
    incident_alerts = client.get(url).json()
    game_id = new_game(client)["id"]
    assert client.get(url).json() == incident_alerts
    clock.now += timedelta(seconds=40)
    outcomes = []
    for command, value in WALKTHROUGH:
        res = answer(client, game_id, command, value)
        outcomes.append(res["outcome"])
        assert res["learn"]
    assert outcomes == ["solved"] * 5
    game = res["game"]
    assert game["status"] == "won" and game["solved"] == 5 and game["command"] is None
    assert all(m["status"] == "restored" for m in game["modules"])
    ending = game["ending"]
    assert ending["stars"] == 3 and ending["new_record"] is True
    assert ending["score"] == (TOTAL_S - 40) * 10 + 500
    assert all(lesson["reached"] and lesson["text"] for lesson in ending["lessons"])
    assert client.get("/api/escape/record").json() == {"score": ending["score"], "stars": 3}
    assert client.get(url).json() == incident_alerts
    # the timer is frozen once the game is over
    clock.now += timedelta(minutes=10)
    assert client.get(f"/api/escape/games/{game_id}").json()["left_s"] == TOTAL_S - 40
    assert any("restauré" in e.message for e in logger.store.search(component="cyber"))


def test_a_lower_score_does_not_beat_the_record(client):
    first = new_game(client)["id"]
    for command, value in WALKTHROUGH:
        answer(client, first, command, value)
    second = new_game(client)["id"]
    client.post(f"/api/escape/games/{second}/hint")
    for command, value in WALKTHROUGH:
        last = answer(client, second, command, value)
    assert last["game"]["ending"]["new_record"] is False


def test_a_wrong_answer_costs_ten_seconds(client):
    game_id = new_game(client)["id"]
    res = answer(client, game_id, "login", "GXQH42")
    assert res["outcome"] == "wrong" and res["penalty_s"] == ERROR_COST_S
    assert "GXQH42" in res["message"]
    assert res["game"]["errors"] == 1 and res["game"]["left_s"] == TOTAL_S - ERROR_COST_S


@pytest.mark.parametrize(
    ("command", "value", "outcome"),
    [
        (None, "DUNE42", "needs_command"),
        (None, "bonjour", "wrong"),
        ("sudo", "DUNE42", "wrong_command"),
        ("bloquer", "10.0.0.2", "locked"),
        ("rm", "-rf", "unknown_command"),
    ],
)
def test_mistakes_without_penalty(client, command, value, outcome):
    game_id = new_game(client)["id"]
    res = answer(client, game_id, command, value)
    assert res["outcome"] == outcome and res["penalty_s"] == 0
    assert res["game"]["left_s"] == TOTAL_S and res["game"]["solved"] == 0


def test_a_solved_module_says_so(client):
    game_id = new_game(client)["id"]
    answer(client, game_id, "login", "DUNE42")
    res = answer(client, game_id, "login", "nimporte")
    assert res["outcome"] == "already_solved" and "BLINDAGE" in res["message"]


def test_a_hint_costs_fifteen_seconds_once_per_puzzle(client):
    game_id = new_game(client)["id"]
    first = client.post(f"/api/escape/games/{game_id}/hint").json()
    again = client.post(f"/api/escape/games/{game_id}/hint").json()
    assert first["penalty_s"] == HINT_COST_S and again["penalty_s"] == 0
    assert first["hint"] == again["hint"] and "cesar" in first["hint"]
    assert again["game"]["hints"] == 1 and again["game"]["left_s"] == TOTAL_S - HINT_COST_S


def test_time_out_loses_the_robot(client, clock, logger):
    game_id = new_game(client)["id"]
    answer(client, game_id, "login", "DUNE42")
    clock.now += timedelta(seconds=TOTAL_S + 1)
    game = client.get(f"/api/escape/games/{game_id}").json()
    assert game["status"] == "failed" and game["left_s"] == 0
    assert game["ending"]["score"] == 100 and game["ending"]["stars"] == 0
    assert [lesson["reached"] for lesson in game["ending"]["lessons"]] == [True, False, False, False, False]
    assert logger.store.search(component="cyber", level="ERROR")
    late = answer(client, game_id, "bloquer", "172.16.99.8")
    assert late["outcome"] == "not_playing"
    assert client.post(f"/api/escape/games/{game_id}/hint").status_code == 409


def test_penalties_can_run_the_clock_out(client, clock):
    game_id = new_game(client)["id"]
    clock.now += timedelta(seconds=TOTAL_S - 5)
    res = answer(client, game_id, "login", "faux")
    assert res["game"]["status"] == "failed"


def test_abandon(client):
    game_id = new_game(client)["id"]
    game = client.post(f"/api/escape/games/{game_id}/abandon").json()
    assert game["status"] == "abandoned" and game["ending"] is None and game["command"] is None
    assert client.post(f"/api/escape/games/{game_id}/abandon").status_code == 409


def test_unknown_and_malformed_games(client):
    assert client.get("/api/escape/games/" + "a" * 24).status_code == 404
    assert client.get("/api/escape/games/../../etc").status_code == 404
    assert client.get("/api/escape/games/short").status_code == 422
    assert client.get("/api/escape/record").json() is None


def test_answers_are_bounded(client):
    game_id = new_game(client)["id"]
    res = client.post(f"/api/escape/games/{game_id}/answer", json={"command": "login", "answer": "x" * 500})
    assert res.status_code == 422


@pytest.mark.parametrize(
    ("raw", "domain", "expected"),
    [
        ("  dune 42. ", False, "DUNE42"),
        ("«sirocco»", False, "SIROCCO"),
        ("https://Verif-Compte.xyz/login", True, "VERIF-COMPTE.XYZ"),
        ("172.16.99.8.", False, "172.16.99.8"),
    ],
)
def test_normalize(raw, domain, expected):
    assert normalize(raw, domain=domain) == expected


@pytest.mark.parametrize(
    ("left", "hints", "errors", "solved", "won", "stars"),
    [
        (200, 0, 1, 5, True, 3),
        (200, 1, 0, 5, True, 2),
        (100, 0, 3, 5, True, 2),
        (30, 0, 0, 5, True, 1),
        (0, 0, 0, 3, False, 0),
    ],
)
def test_stars(left, hints, errors, solved, won, stars):
    assert score_of(left, hints, errors, solved, won)[1] == stars


def test_store_forgets_the_oldest_games(clock):
    store = EscapeStore()
    for i in range(MAX_GAMES + 3):
        store.add(Game(id=f"game-{i:020d}", started_at=clock.now))
    assert len(store.games) == MAX_GAMES
    assert "game-00000000000000000000" not in store.games


def test_every_stage_has_its_file():
    assert all(stage.file in escape.FILES for stage in escape.STAGES)
