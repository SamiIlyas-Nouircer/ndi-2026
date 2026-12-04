"""Cyber Escape: the mule robot QrX16 is hacked, the player rebuilds it module by module.

Five security puzzles (Caesar cipher, network log, phishing domain, secret in the
source of a web page, ASCII binary) must be solved in order before a heat stroke
hits the explorer the robot carries. Everything that decides the game lives here:
the puzzle files, the expected answers, the timer and its penalties, the score and
the record. The browser only receives a file once its module is unlocked and never
sees an answer, so the game cannot be won from the developer tools — except for the
web puzzle, where reading the source of a page *is* the puzzle.
Owner: the « cyber escape » challenge (front: frontend/src/escape/).
"""

from __future__ import annotations

import re
import secrets
import threading
from dataclasses import dataclass, field
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Request
from pydantic import BaseModel, Field

from app.deps import Log, Now

TOTAL_S = 300  # before the explorer's heat stroke
HINT_COST_S = 15
ERROR_COST_S = 10
MAX_GAMES = 200  # in-memory sessions kept; the oldest are forgotten first
ROBOT = "QrX16"

Status = Literal["play", "won", "failed", "abandoned"]
ModuleStatus = Literal["restored", "current", "corrupted"]
Outcome = Literal[
    "solved", "wrong", "unknown_command", "wrong_command", "needs_command", "locked", "already_solved", "not_playing"
]


# The network puzzle: the camp is 10.0.0.x, one outsider uploads the virus.
TRAFFIC_LOG = (
    "# trafic réseau vers QrX16 (10.0.0.9) · réseau du camp : 10.0.0.x\n"
    "10.0.0.2    -> 10.0.0.9  GET  /telemetrie           200\n"
    "10.0.0.5    -> 10.0.0.9  GET  /batterie             200\n"
    "10.0.0.2    -> 10.0.0.9  GET  /gps                  200\n"
    "172.16.99.8 -> 10.0.0.9  POST /cmd VIRUS_UPLOAD     200\n"
    "10.0.0.5    -> 10.0.0.9  GET  /telemetrie           200"
)
ATTACKER_IP = next(line.split()[0] for line in TRAFFIC_LOG.splitlines() if "VIRUS_UPLOAD" in line)


@dataclass(frozen=True)
class Stage:
    module: str
    icon: str
    command: str
    file: str
    name: str
    objective: str
    hint: str
    learn: str
    answers: frozenset[str]


@dataclass(frozen=True)
class GameFile:
    stage: int  # unlocked once this module is the current one
    text: str
    source: str | None = None  # what `source <file>` shows (web pages only)


STAGES: tuple[Stage, ...] = (
    Stage(
        module="LOCOMOTION",
        icon="🦿",
        command="login",
        file="message_qg.txt",
        name="Cryptographie : chiffre de César",
        objective="Lisez message_qg.txt, déchiffrez le code, puis :  login <code>",
        hint="Reculez chaque lettre de 3 : G → D, X → U… Ou utilisez l'outil :  cesar GXQH42 -3",
        learn=(
            "Le chiffre de César décale chaque lettre d'un nombre fixe. Il n'existe que 25 décalages possibles : "
            "on le casse en quelques secondes. Aujourd'hui on utilise des algorithmes modernes comme AES."
        ),
        answers=frozenset({"DUNE42"}),
    ),
    Stage(
        module="BLINDAGE",
        icon="🛡️",
        command="bloquer",
        file="trafic.log",
        name="Réseau : bloquer l'attaquant",
        objective="Trouvez dans trafic.log la machine qui envoie le virus, puis :  bloquer <ip>",
        hint=(
            "Les machines du camp commencent toutes par 10.0.0. Laquelle n'en fait pas partie… et envoie VIRUS_UPLOAD ?"
        ),
        learn=(
            "Repérer une adresse inattendue dans les journaux est la base de la détection d'intrusion. "
            "Un pare-feu avec une liste blanche d'adresses aurait bloqué l'attaque."
        ),
        answers=frozenset({ATTACKER_IP}),
    ),
    Stage(
        module="BRAS",
        icon="🦾",
        command="signaler",
        file="mail_urgent.txt",
        name="Hameçonnage : repérer le faux domaine",
        objective="Lisez mail_urgent.txt et signalez le vrai domaine de l'attaquant :  signaler <domaine>",
        hint=(
            "Un nom de domaine se lit de droite à gauche : "
            "le vrai propriétaire est le mot juste avant l'extension (.xyz)."
        ),
        learn=(
            "L'hameçonnage (phishing) imite un site connu pour voler vos identifiants. "
            "« qg-namib.org.verif-compte.xyz » appartient à verif-compte.xyz, pas au QG ! "
            "L'urgence (« 10 minutes ») est un piège classique."
        ),
        answers=frozenset({"VERIF-COMPTE.XYZ", "QG-NAMIB.ORG.VERIF-COMPTE.XYZ"}),
    ),
    Stage(
        module="CAPTEURS",
        icon="👁️",
        command="sudo",
        file="maintenance.html",
        name="Web : secret dans le code source",
        objective="Un mot de passe est caché dans maintenance.html. Trouvez-le, puis :  sudo <motdepasse>",
        hint="Ce qui s'affiche n'est pas tout ! Regardez le code :  source maintenance.html",
        learn=(
            "Un commentaire HTML est envoyé à tous les visiteurs : n'importe qui peut le lire. Ne mettez jamais de mot "
            "de passe dans le code d'une page : les secrets restent côté serveur."
        ),
        answers=frozenset({"SIROCCO"}),
    ),
    Stage(
        module="NOYAU",
        icon="⚛️",
        command="reboot",
        file="noyau.bin",
        name="Binaire : encodage ASCII",
        objective="Décodez noyau.bin pour obtenir le code de redémarrage, puis :  reboot <code>",
        hint="En décimal : 79 · 65 · 83 · 73 · 83. Tapez  table  : A = 65, B = 66, C = 67…",
        learn=(
            "Les ordinateurs stockent le texte sous forme de nombres. En ASCII, 01001111 = 79 = « O ». "
            "Le binaire est un encodage, pas un chiffrement : il ne protège rien."
        ),
        answers=frozenset({"OASIS"}),
    ),
)

FILES: dict[str, GameFile] = {
    "lisezmoi.txt": GameFile(
        0,
        "RAPPORT D'INCIDENT · QrX16\n"
        "---------------------------\n"
        "Un virus a corrompu les 5 modules du robot.\n"
        "Chaque énigme résolue restaure un module.\n"
        "Chaque module restauré est protégé contre le virus.\n\n"
        "  → objectif   ce qu'il faut faire maintenant\n"
        "  → aide       toutes les commandes",
    ),
    "message_qg.txt": GameFile(
        0,
        "De    : QG Namib\n"
        "À     : QrX16\n"
        "Objet : code d'accès du module LOCOMOTION\n\n"
        "  Code = GXQH42\n"
        "  (chiffrement : César, décalage +3)\n\n"
        "Outil disponible : cesar <texte> <décalage>",
    ),
    "trafic.log": GameFile(1, TRAFFIC_LOG),
    "mail_urgent.txt": GameFile(
        2,
        "De     : support@qg-namib.org.verif-compte.xyz\n"
        "Objet  : ⚠ URGENT · votre accès aux BRAS de QrX16 expire !\n\n"
        "Bonjour, votre compte sera supprimé dans 10 minutes.\n"
        "Cliquez vite pour le conserver :\n"
        "   https://qg-namib.org.verif-compte.xyz/connexion\n\n"
        "(Pour rappel, le site officiel du QG est https://qg-namib.org)\n\n"
        "Quel est le VRAI domaine qui a envoyé ce mail ?",
    ),
    "maintenance.html": GameFile(
        3,
        "⛔ Interface CAPTEURS QrX16 · accès verrouillé\n\n(Ceci est la page affichée. Et son code source ?)",
        source=(
            '<div class="capteurs-ui">\n'
            "  <!-- maintenance QrX16 : mot de passe = SIROCCO -->\n"
            "  ⛔ Interface CAPTEURS QrX16 · accès verrouillé\n"
            "</div>"
        ),
    ),
    "noyau.bin": GameFile(
        4,
        "# code de redémarrage du NOYAU (ASCII, 8 bits par lettre)\n"
        "01001111 01000001 01010011 01001001 01010011\n\n"
        "Outil disponible : table",
    ),
}
N = len(STAGES)
COMMANDS = {s.command: i for i, s in enumerate(STAGES)}


def normalize(raw: str, *, domain: bool = False) -> str:
    """Forgive what phone keyboards add: case, quotes, spaces, a final dot, a URL around a domain."""
    value = re.sub(r"[^A-Z0-9.\-/:]", "", raw.upper()).rstrip(".")
    if domain:
        value = re.sub(r"^HTTPS?://", "", value).split("/")[0]
    return value


def matches(stage: Stage, raw: str) -> bool:
    return normalize(raw, domain=stage.command == "signaler") in stage.answers


def score_of(left_s: int, hints: int, errors: int, solved: int, won: bool) -> tuple[int, int]:
    """(score, stars). Three stars: no hint, at most one error and 2:30 to spare."""
    if not won:
        return solved * 100, 0
    score = max(0, left_s * 10 - hints * 100 - errors * 30 + 500)
    if hints == 0 and errors <= 1 and left_s >= 150:
        return score, 3
    return score, 2 if hints <= 1 and left_s >= 60 else 1


# ---------------------------------------------------------------- state


@dataclass
class Game:
    id: str
    started_at: datetime
    stage: int = 0  # = modules restored
    hints: set[int] = field(default_factory=set)
    errors: int = 0
    penalty_s: int = 0
    status: Status = "play"
    ended_left_s: int | None = None
    score: int = 0
    stars: int = 0
    new_record: bool = False

    def left(self, now: datetime) -> int:
        if self.ended_left_s is not None:
            return self.ended_left_s
        elapsed = int((now - self.started_at).total_seconds())
        return max(0, TOTAL_S - elapsed - self.penalty_s)


class Record(BaseModel):
    score: int
    stars: int


class EscapeStore:
    def __init__(self) -> None:
        self.games: dict[str, Game] = {}
        self.record: Record | None = None
        self.lock = threading.Lock()

    def add(self, game: Game) -> None:
        self.games[game.id] = game
        while len(self.games) > MAX_GAMES:
            self.games.pop(next(iter(self.games)))


# ---------------------------------------------------------------- API models


class ModuleOut(BaseModel):
    name: str
    icon: str
    status: ModuleStatus


class FileEntry(BaseModel):
    name: str
    unlocked: bool


class Lesson(BaseModel):
    name: str
    icon: str
    reached: bool
    text: str | None


class Ending(BaseModel):
    score: int
    stars: int
    new_record: bool
    lessons: list[Lesson]


class GameState(BaseModel):
    id: str
    status: Status
    solved: int
    total: int = N
    left_s: int
    total_s: int = TOTAL_S
    hint_cost_s: int = HINT_COST_S
    error_cost_s: int = ERROR_COST_S
    hints: int
    errors: int
    modules: list[ModuleOut]
    stage_name: str | None
    objective: str | None
    command: str | None
    file: str | None
    files: list[FileEntry]
    ending: Ending | None
    record: Record | None


class AnswerIn(BaseModel):
    command: str | None = Field(default=None, max_length=20)
    answer: str = Field(max_length=200)


class AnswerOut(BaseModel):
    outcome: Outcome
    message: str
    penalty_s: int = 0
    learn: str | None = None
    game: GameState


class HintOut(BaseModel):
    hint: str
    penalty_s: int
    game: GameState


class FileOut(BaseModel):
    name: str
    content: str


def state_of(game: Game, now: datetime, record: Record | None) -> GameState:
    playing = game.status == "play"
    cur = STAGES[game.stage] if playing and game.stage < N else None

    def module_status(i: int) -> ModuleStatus:
        if i < game.stage:
            return "restored"
        return "current" if cur is not None and i == game.stage else "corrupted"

    ending = None
    if game.status in ("won", "failed"):
        ending = Ending(
            score=game.score,
            stars=game.stars,
            new_record=game.new_record,
            lessons=[
                Lesson(name=s.name, icon=s.icon, reached=i < game.stage, text=s.learn if i < game.stage else None)
                for i, s in enumerate(STAGES)
            ],
        )
    return GameState(
        id=game.id,
        status=game.status,
        solved=game.stage,
        left_s=game.left(now),
        hints=len(game.hints),
        errors=game.errors,
        modules=[ModuleOut(name=s.module, icon=s.icon, status=module_status(i)) for i, s in enumerate(STAGES)],
        stage_name=cur.name if cur else None,
        objective=cur.objective if cur else None,
        command=cur.command if cur else None,
        file=cur.file if cur else None,
        files=[FileEntry(name=n, unlocked=f.stage <= game.stage) for n, f in FILES.items()],
        ending=ending,
        record=record,
    )


# ---------------------------------------------------------------- game rules


def finish(store: EscapeStore, game: Game, now: datetime, won: bool, log: Log) -> None:
    left = 0 if not won else game.left(now)
    game.ended_left_s = left
    game.status = "won" if won else "failed"
    game.score, game.stars = score_of(left, len(game.hints), game.errors, game.stage, won)
    if won and (store.record is None or game.score > store.record.score):
        store.record = Record(score=game.score, stars=game.stars)
        game.new_record = True
    if won:
        log.info(f"{ROBOT} restauré, virus éliminé", component="cyber", game=game.id, score=game.score, left_s=left)
    else:
        log.error(
            f"{ROBOT} perdu : coup de chaleur de l'explorateur",
            component="cyber",
            game=game.id,
            solved=game.stage,
            hint="rejouer la console de sécurité",
        )


def refresh(store: EscapeStore, game: Game, now: datetime, log: Log) -> None:
    """The timer runs on the server: a game whose time is up is lost, whatever the browser says."""
    if game.status == "play" and game.left(now) <= 0:
        finish(store, game, now, False, log)


def judge(game: Game, data: AnswerIn) -> tuple[Outcome, str, int | None]:
    """What an answer does, without side effects: (outcome, message, stage solved or None)."""
    cur = STAGES[game.stage]
    command = (data.command or "").strip().lower()
    if not command:
        if matches(cur, data.answer):
            return (
                "needs_command",
                f"👍 C'est la bonne réponse ! Mais il faut l'écrire après la commande :  "
                f"{cur.command} {data.answer.strip()}",
                None,
            )
        return "wrong", f"« {data.answer.strip()} » n'est pas reconnu.", None
    target = COMMANDS.get(command)
    if target is None:
        return "unknown_command", f"Commande inconnue : {command}", None
    if target != game.stage and matches(cur, data.answer):
        return (
            "wrong_command",
            f"👍 Bonne réponse, mais mauvaise commande ! « {command} » sert au module {STAGES[target].module}.\n"
            f"   Pour {cur.module}, tapez :  {cur.command} {data.answer.strip()}",
            None,
        )
    if target < game.stage:
        return (
            "already_solved",
            f"✓ {STAGES[target].module} est déjà restauré. "
            f"Module actuel : {cur.icon} {cur.module} → commande :  {cur.command} <réponse>",
            None,
        )
    if target > game.stage:
        return (
            "locked",
            f"🔒 Module {STAGES[target].module} inaccessible : "
            f"restaurez d'abord {cur.module} avec la commande :  {cur.command} <réponse>",
            None,
        )
    if matches(cur, data.answer):
        return "solved", f"✓ ACCÈS ACCORDÉ · module {cur.icon} {cur.module} restauré et protégé", game.stage
    refused = f"✗ ACCÈS REFUSÉ (−{ERROR_COST_S} s) · « {normalize(data.answer)} » est incorrect."
    return "wrong", refused + " Le virus contre-attaque !", None


# ---------------------------------------------------------------- routes

router = APIRouter(prefix="/api/escape", tags=["escape"])


def get_store(request: Request) -> EscapeStore:
    return request.app.state.escape


Store = Annotated[EscapeStore, Depends(get_store)]
GameId = Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{16,64}$")]


def load(store: EscapeStore, game_id: str, now: datetime, log: Log) -> Game:
    game = store.games.get(game_id)
    if game is None:
        raise HTTPException(404, "partie introuvable")
    refresh(store, game, now, log)
    return game


def playing(game: Game) -> None:
    if game.status != "play":
        raise HTTPException(409, "la partie est terminée")


@router.get("/record")
def best_score(store: Store) -> Record | None:
    return store.record


@router.post("/games", status_code=201)
def new_game(store: Store, now: Now, log: Log) -> GameState:
    """Start a simulated incident and its countdown."""
    at = now()
    game = Game(id=secrets.token_urlsafe(18), started_at=at)
    with store.lock:
        store.add(game)
        state = state_of(game, at, store.record)
    log.warn("intrusion : console de sécurité ouverte", component="cyber", game=game.id, robot=ROBOT)
    return state


@router.get("/games/{game_id}")
def game_state(game_id: GameId, store: Store, now: Now, log: Log) -> GameState:
    at = now()
    with store.lock:
        game = load(store, game_id, at, log)
        return state_of(game, at, store.record)


@router.get("/games/{game_id}/files/{name}")
def read_file(game_id: GameId, name: str, store: Store, now: Now, log: Log, source: bool = False) -> FileOut:
    at = now()
    with store.lock:
        game = load(store, game_id, at, log)
        f = FILES.get(name.lower())
        if f is None:
            raise HTTPException(404, f"Fichier introuvable : {name}")
        if f.stage > game.stage:
            raise HTTPException(403, "🔒 Accès refusé : restaurez d'abord le module précédent.")
    log.info("fichier lu", component="cyber", game=game_id, file=name.lower(), source=source)
    return FileOut(name=name.lower(), content=f.source if source and f.source else f.text)


@router.post("/games/{game_id}/answer")
def answer(game_id: GameId, data: AnswerIn, store: Store, now: Now, log: Log) -> AnswerOut:
    at = now()
    with store.lock:
        game = load(store, game_id, at, log)
        if game.status != "play":
            return AnswerOut(
                outcome="not_playing", message="La console n'est pas active.", game=state_of(game, at, store.record)
            )
        outcome, message, solved = judge(game, data)
        penalty, learn = 0, None
        if outcome == "wrong" and data.command:
            penalty = ERROR_COST_S
            game.errors += 1
            game.penalty_s += penalty
            log.warn("réponse refusée", component="cyber", game=game_id, module=STAGES[game.stage].module)
            refresh(store, game, at, log)
        elif solved is not None:
            learn = STAGES[solved].learn
            game.stage += 1
            log.info("module restauré", component="cyber", game=game_id, module=STAGES[solved].module)
            if game.stage == N:
                finish(store, game, at, True, log)
        return AnswerOut(
            outcome=outcome, message=message, penalty_s=penalty, learn=learn, game=state_of(game, at, store.record)
        )


@router.post("/games/{game_id}/hint")
def hint(game_id: GameId, store: Store, now: Now, log: Log) -> HintOut:
    """One hint per puzzle; only the first request for a puzzle costs time."""
    at = now()
    with store.lock:
        game = load(store, game_id, at, log)
        playing(game)
        penalty = 0
        if game.stage not in game.hints:
            game.hints.add(game.stage)
            penalty = HINT_COST_S
            game.penalty_s += penalty
            log.info("indice demandé", component="cyber", game=game_id, module=STAGES[game.stage].module)
        text = STAGES[game.stage].hint
        refresh(store, game, at, log)
        return HintOut(hint=text, penalty_s=penalty, game=state_of(game, at, store.record))


@router.post("/games/{game_id}/abandon")
def abandon(game_id: GameId, store: Store, now: Now, log: Log) -> GameState:
    at = now()
    with store.lock:
        game = load(store, game_id, at, log)
        playing(game)
        game.ended_left_s = game.left(at)
        game.status = "abandoned"
        log.warn("console de sécurité abandonnée", component="cyber", game=game_id, solved=game.stage)
        return state_of(game, at, store.record)
