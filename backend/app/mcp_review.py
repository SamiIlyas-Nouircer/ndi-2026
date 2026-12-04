"""Human side of the assistant link: « Valider / Refuser », the switch that cuts
every assistant off, and the temporary keys for jury members.

Only the cockpit calls these routes; they are not MCP tools, so an assistant
cannot reach them through the MCP server. Extra locks:

- ``NAMIB_COCKPIT_PIN``: a decision needs this separate PIN (typed by the
  person, kept in the page's memory only). The MCP keys are not accepted here.
- a browser request coming from another site is refused (Origin check).
"""

from __future__ import annotations

import hmac
import os
from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel

from app.deps import Log, Now
from app.mcp_actions import ActionConflict, ActionError, get_desk
from app.mcp_activity import get_activity
from app.mcp_demo import get_replay
from app.mcp_security import ANONYMOUS, RateLimiter, get_security

PIN_ENV = "NAMIB_COCKPIT_PIN"
MIN_PIN_LENGTH = 16
PIN_TRIES = 5  # wrong PINs from one address before a 5-minute lockout
HUMAN = "humain"

router = APIRouter(prefix="/api/mcp/actions", tags=["mcp"])
control = APIRouter(prefix="/api/mcp/control", tags=["mcp"])


class ActionView(BaseModel):
    id: str
    tool: str
    summary: str
    status: str
    created_at: datetime
    expires_at: datetime
    decided_at: datetime | None = None
    result_ref: str | None = None


class ActionList(BaseModel):
    pin_required: bool
    actions: list[ActionView]


class DecisionIn(BaseModel):
    decision: Literal["valider", "refuser"]


class LinkIn(BaseModel):
    active: bool


class LinkState(BaseModel):
    link_active: bool


class JuryKey(BaseModel):
    key: str
    expires_at: datetime


class Revoked(BaseModel):
    revoked: int


def _pin(request: Request) -> str:
    state = request.app.state
    if not hasattr(state, "cockpit_pin"):
        state.cockpit_pin = os.environ.get(PIN_ENV, "")
    return state.cockpit_pin


def _pin_guard(request: Request) -> RateLimiter:
    state = request.app.state
    if not hasattr(state, "pin_guard"):
        state.pin_guard = RateLimiter(limit=PIN_TRIES, window_s=300.0)
    return state.pin_guard


def _same_site(request: Request) -> bool:
    origin = request.headers.get("origin")
    return not origin or urlsplit(origin).netloc == request.headers.get("host", "")


def require_human(request: Request, typed_pin: str | None) -> None:
    """Every human control needs the cockpit PIN, typed by a person, from this site."""
    if not _same_site(request):
        raise HTTPException(403, "request from another site")
    pin = _pin(request)
    if len(pin) < MIN_PIN_LENGTH:
        raise HTTPException(503, "cockpit approval requires NAMIB_COCKPIT_PIN of at least 16 characters")
    matching_key = get_security(request).authenticate(f"Bearer {pin}")
    if matching_key is not None and matching_key.scope != ANONYMOUS:
        raise HTTPException(503, "cockpit approval requires a separate credential")
    guard, client = _pin_guard(request), request.client.host if request.client else "?"
    if guard.blocked(client):
        raise HTTPException(429, "too many wrong PINs: locked out for 5 minutes", headers={"Retry-After": "300"})
    if not hmac.compare_digest((typed_pin or "").encode(), pin.encode()):
        guard.hit(client)
        if guard.blocked(client):
            at = request.app.state.clock()
            get_activity(request).add(
                at, "pin", "inconnu", "trop_de_requetes", detail="5 codes PIN faux : blocage 5 min"
            )
        raise HTTPException(403, "wrong cockpit PIN")


@router.get("")
def list_actions(request: Request, now: Now) -> ActionList:
    actions = [ActionView(**a.public()) for a in get_desk(request).recent(now())]
    return ActionList(pin_required=True, actions=actions)


@router.post("/{action_id}/decision")
def decide(
    action_id: str,
    data: DecisionIn,
    request: Request,
    now: Now,
    log: Log,
    x_cockpit_pin: str | None = Header(default=None),
) -> ActionView:
    require_human(request, x_cockpit_pin)
    approve = data.decision == "valider"
    try:
        action = get_desk(request).decide(action_id, approve, now())
    except ActionConflict as exc:
        raise HTTPException(409, str(exc)) from exc
    except ActionError as exc:
        raise HTTPException(404, str(exc)) from exc
    ref = f" {action.result_ref}" if action.result_ref else ""
    detail = f"{action.id} validée par l'humain{ref}" if approve else f"{action.id} refusée par l'humain"
    get_activity(request).add(now(), action.tool, HUMAN, "confirme" if approve else "annule", detail=detail)
    log.info("mcp action decided", component="mcp", action=action.id, tool=action.tool, decision=data.decision)
    return ActionView(**action.public())


@control.post("/link")
def set_link(
    data: LinkIn, request: Request, now: Now, log: Log, x_cockpit_pin: str | None = Header(default=None)
) -> LinkState:
    """« Couper la liaison IA »: refuse every assistant request until a person turns it back on."""
    require_human(request, x_cockpit_pin)
    security = get_security(request)
    security.paused = not data.active
    if data.active:
        get_activity(request).add(now(), "liaison", HUMAN, "connexion", detail="liaison IA rétablie par l'humain")
    else:
        get_activity(request).add(now(), "liaison", HUMAN, "liaison_coupee", detail="liaison IA coupée par l'humain")
    log.warn("mcp link switched", component="mcp", active=data.active)
    return LinkState(link_active=data.active)


@control.post("/jury-keys", status_code=201)
def create_jury_key(request: Request, now: Now, log: Log, x_cockpit_pin: str | None = Header(default=None)) -> JuryKey:
    """A read-only key for a jury member, valid 30 minutes, shown once."""
    require_human(request, x_cockpit_pin)
    try:
        key, expires = get_security(request).issue_jury_key(now())
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    get_activity(request).add(now(), "cle_jury", HUMAN, "ok", detail="clé jury créée, valable 30 min")
    log.info("jury key issued", component="mcp", expires_at=expires.isoformat())
    return JuryKey(key=key, expires_at=expires)


@control.delete("/jury-keys")
def revoke_jury_keys(request: Request, now: Now, log: Log, x_cockpit_pin: str | None = Header(default=None)) -> Revoked:
    require_human(request, x_cockpit_pin)
    count = get_security(request).revoke_jury_keys()
    get_activity(request).add(now(), "cle_jury", HUMAN, "annule", detail=f"{count} clé(s) jury révoquée(s)")
    log.info("jury keys revoked", component="mcp", count=count)
    return Revoked(revoked=count)


class ReplayState(BaseModel):
    started: bool


@control.post("/demo", status_code=202)
def replay_demo(request: Request, log: Log, x_cockpit_pin: str | None = Header(default=None)) -> ReplayState:
    """« Rejouer la démo »: the server replays the jury scenario through the real MCP code."""
    require_human(request, x_cockpit_pin)
    if not get_replay(request.app).start(request.app):
        raise HTTPException(409, "a replay is already running")
    log.info("mcp demo replay started", component="mcp")
    return ReplayState(started=True)
