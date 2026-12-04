"""Live feed of what assistants do through the MCP server.

Every call (and every refusal) becomes a small event that the « IA » page of
the cockpit polls, so the explorer and the HQ can see what an assistant read
or proposed. Events only hold safe, server-written fields: time, tool, caller
scope, outcome, duration and a short detail. Never tokens, arguments, prompts
or raw results.

The log is sealed: each event carries the SHA-256 of its own fields plus the
seal of the previous event. Changing or removing an event breaks the chain,
and ``/api/mcp/activity/seal`` says where.
"""

from __future__ import annotations

import hashlib
import threading
from collections import Counter, deque
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app import textmode
from app.simulator import NAMIBIA

Outcome = Literal[
    "ok",
    "connexion",
    "confirmation_requise",
    "confirme",
    "annule",
    "injection_neutralisee",
    "erreur",
    "arguments_invalides",
    "refuse",
    "non_authentifie",
    "origine_bloquee",
    "trop_de_requetes",
    "liaison_coupee",
]
REFUSALS = {"refuse", "non_authentifie", "origine_bloquee", "trop_de_requetes", "liaison_coupee"}
GENESIS = "0" * 64


class McpEvent(BaseModel):
    id: int
    at: datetime
    name: str
    caller: str
    outcome: Outcome
    duration_ms: int = 0
    detail: str | None = None
    incident_id: str | None = None
    prev: str = GENESIS
    seal: str = ""

    def compute_seal(self) -> str:
        fields = [self.prev, self.id, self.at.isoformat(), self.name, self.caller, self.outcome]
        fields += [self.duration_ms, self.detail or "", self.incident_id or ""]
        return hashlib.sha256("|".join(map(str, fields)).encode()).hexdigest()


class SealCheck(BaseModel):
    intact: bool
    checked: int
    head: str
    broken_at: int | None = None


class McpActivity(BaseModel):
    events: list[McpEvent]
    total_calls: int
    refusals: int
    injections_neutralised: int
    by_tool: dict[str, int]
    by_outcome: dict[str, int]
    seal_head: str


class ActivityLog:
    def __init__(self, max_events: int = 200) -> None:
        self._events: deque[McpEvent] = deque(maxlen=max_events)
        self._counts: Counter[str] = Counter()
        self._outcomes: Counter[str] = Counter()
        self._next_id = 1
        self._head = GENESIS
        self._lock = threading.Lock()

    def add(
        self,
        at: datetime,
        name: str,
        caller: str,
        outcome: Outcome,
        duration_ms: int = 0,
        detail: str | None = None,
        incident_id: str | None = None,
    ) -> McpEvent:
        with self._lock:
            event = McpEvent(
                id=self._next_id,
                at=at,
                name=name,
                caller=caller,
                outcome=outcome,
                duration_ms=duration_ms,
                detail=detail,
                incident_id=incident_id if incident_id and incident_id.startswith("inc-") else None,
                prev=self._head,
            )
            event.seal = event.compute_seal()
            self._head = event.seal
            self._next_id += 1
            self._events.append(event)
            self._counts[name] += 1
            self._outcomes[outcome] += 1
            return event

    def snapshot(self, limit: int = 30, after: int = 0) -> McpActivity:
        with self._lock:
            events = [e for e in self._events if e.id > after][-limit:]
            return McpActivity(
                events=list(reversed(events)),
                total_calls=sum(self._counts.values()),
                refusals=sum(self._outcomes[o] for o in REFUSALS),
                injections_neutralised=self._outcomes["injection_neutralisee"],
                by_tool=dict(self._counts.most_common()),
                by_outcome=dict(self._outcomes),
                seal_head=self._head[:12],
            )

    def incident_snapshot(self, incident_id: str, limit: int = 30) -> McpActivity:
        with self._lock:
            events = [event for event in self._events if event.incident_id == incident_id][-limit:]
            return McpActivity(
                events=list(reversed(events)),
                total_calls=len(events),
                refusals=sum(event.outcome in REFUSALS for event in events),
                injections_neutralised=sum(event.outcome == "injection_neutralisee" for event in events),
                by_tool=dict(Counter(event.name for event in events).most_common()),
                by_outcome=dict(Counter(event.outcome for event in events)),
                seal_head=self._head[:12],
            )

    def export(self) -> list[McpEvent]:
        """Every event still in memory, oldest first, with its seals."""
        with self._lock:
            return list(self._events)

    def verify(self) -> SealCheck:
        """Recomputes every seal still in memory and checks that each one points to the previous."""
        with self._lock:
            events = list(self._events)
            head = self._head
        previous = events[0].prev if events else GENESIS
        for event in events:
            if event.prev != previous or event.compute_seal() != event.seal:
                return SealCheck(intact=False, checked=len(events), head=head[:12], broken_at=event.id)
            previous = event.seal
        intact = previous == head
        return SealCheck(intact=intact, checked=len(events), head=head[:12], broken_at=None if intact else -1)


def get_activity(request: Request) -> ActivityLog:
    state = request.app.state
    if not hasattr(state, "mcp_activity"):
        state.mcp_activity = ActivityLog()
    return state.mcp_activity


router = APIRouter(prefix="/api/mcp", tags=["mcp"])


@router.get("/activity")
def activity(
    request: Request,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    after: Annotated[int, Query(ge=0)] = 0,
    incident_id: Annotated[str | None, Query(min_length=4, max_length=40)] = None,
) -> McpActivity:
    """What assistants did lately (newest first). ``after`` = last event id already seen."""
    feed = (
        get_activity(request).incident_snapshot(incident_id, limit)
        if incident_id
        else get_activity(request).snapshot(limit, after)
    )
    if textmode.is_terminal(request):
        return textmode.text(render(feed))
    return feed


@router.get("/activity/seal")
def seal(request: Request) -> SealCheck:
    """Is the activity log intact? (sealed chain of SHA-256, see the module docstring)"""
    return get_activity(request).verify()


@router.get("/activity/export")
def export(request: Request) -> JSONResponse:
    """The sealed log as a file, for the HQ archive. Anyone can re-check it offline: for each event,
    sha256 of « prev|id|at|name|caller|outcome|duration_ms|detail » must equal its seal, and each
    prev must equal the seal of the event before it."""
    log = get_activity(request)
    body = {
        "check": log.verify().model_dump(),
        "rule": (
            "seal = sha256('|'.join([prev, id, at, name, caller, outcome, duration_ms, "
            "detail or '', incident_id or '']))"
        ),
        # ``at`` exactly as it was sealed (isoformat), so the file re-checks byte for byte.
        "events": [{**e.model_dump(mode="json"), "at": e.at.isoformat()} for e in log.export()],
    }
    return JSONResponse(body, headers={"Content-Disposition": 'attachment; filename="journal-ia-scelle.json"'})


def render(feed: McpActivity) -> str:
    lines = [
        r"                       \ | /                          _",
        r"     _/\_            --  O  --        /\__        ( )  |_|",
        r"  __/    \____/\________/ | \_______/    \_______|_|__|_|____",
        "",
        "ACTIVITÉ IA (MCP)",
        textmode.rule("="),
        textmode.row("Appels", f"{feed.total_calls} dont {feed.refusals} refusés"),
        textmode.row("Injections bloquées", str(feed.injections_neutralised)),
        textmode.row("Sceau du journal", feed.seal_head),
        textmode.rule(),
    ]
    for e in feed.events:
        local = e.at.astimezone(NAMIBIA).strftime("%H:%M:%S")
        lines.append(textmode.wrap(f"{local}  {e.name:<20} {e.outcome:<22} {e.caller}"))
        if e.detail:
            lines.append(textmode.wrap(f"          {e.detail}"))
    if not feed.events:
        lines.append("Aucun appel pour le moment.")
    return "\n".join(lines) + "\n"
