"""Data Detective : peut-on faire confiance au résultat affiché ?

Checklist workstream (sortie) + cockpit data. For a scanned pack, Data Detective:
1. detects anomalies in the scans (same object scanned twice, unknown tag);
2. proposes a correction and recomputes the result with the SAME function as the check-list
   (`checklist.check_sortie`), so the numbers always match the rest of the app;
3. records the human decision (accept / defer, with a reason) in a hash-chained, append-only log.

The server recomputes everything: a correction computed by the browser is never trusted, and
nothing is decided without a person typing the cockpit PIN (same guard as incident review).
"""

from __future__ import annotations

import hashlib
import re
import uuid
from collections import Counter, defaultdict
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field, FiniteFloat

from app import detective_audit
from app.checklist import Equipment, SortieCheck, SortieIn, check_sortie
from app.deps import Log, Now
from app.detective_journal import DecisionJournal, IdempotencyConflict, canonical
from app.mcp_review import require_human

AnomalyType = Literal["doublon", "manquant", "incoherent"]
Certainty = Literal["prouvee", "probable"]
REASON_MIN = 5
KEY_PATTERN = re.compile(r"^[A-Za-z0-9._:-]{8,128}$")


class Rule(BaseModel):
    id: str
    version: str
    name: str
    type: AnomalyType
    severity: Literal["mineure", "majeure", "critique"]
    certainty: Certainty
    limits: str


RULES = {
    "DD-SOR-01": Rule(
        id="DD-SOR-01",
        version="v1",
        name="Objet scanné plusieurs fois",
        type="doublon",
        severity="majeure",
        certainty="prouvee",
        limits="Deux objets identiques (deux radios) porteraient la même étiquette : ce cas n'est pas distingué.",
    ),
    "DD-SOR-02": Rule(
        id="DD-SOR-02",
        version="v1",
        name="Étiquette inconnue",
        type="incoherent",
        severity="mineure",
        certainty="probable",
        limits="L'objet existe peut-être : seul un contrôle sur place dit ce qu'il est.",
    ),
}


class Scan(BaseModel):
    position: int
    item_id: str
    name: str | None
    weight_kg: float | None
    flagged: bool
    excluded: bool


class Anomaly(BaseModel):
    rule_id: str
    rule_version: str
    type: AnomalyType
    certainty: Certainty
    scans: list[int]
    message: str
    explanation: str
    fix: str


class Effect(BaseModel):
    weight_delta_kg: float
    ready_changed: bool
    warnings_removed: list[str]


class SortieAnalysis(BaseModel):
    input: SortieIn
    scans: list[Scan]
    anomalies: list[Anomaly]
    initial: SortieCheck
    corrected: SortieCheck
    corrected_input: SortieIn
    effect: Effect
    rules: list[Rule]


def analyse_sortie(data: SortieIn, equipment: dict[str, Equipment]) -> SortieAnalysis:
    """Detect anomalies in the scans, then recompute with and without the correction."""
    positions: dict[str, list[int]] = defaultdict(list)
    for pos, item in enumerate(data.packed, start=1):
        positions[item].append(pos)

    anomalies: list[Anomaly] = []
    excluded: set[int] = set()
    for item, where in positions.items():
        known = equipment.get(item)
        if known and len(where) > 1:
            rule = RULES["DD-SOR-01"]
            extra = where[1:]
            excluded.update(extra)
            anomalies.append(
                Anomaly(
                    rule_id=rule.id,
                    rule_version=rule.version,
                    type=rule.type,
                    certainty=rule.certainty,
                    scans=where,
                    message=f"« {known.name} » scanné {len(where)} fois (scans {', '.join(map(str, where))}).",
                    explanation="Un objet physique ne pèse qu'une fois et n'a qu'une batterie : "
                    "les scans suivants sont des doubles lectures.",
                    fix=f"Garder le scan {where[0]}, retirer {'le scan' if len(extra) == 1 else 'les scans'} "
                    f"{', '.join(map(str, extra))}.",
                )
            )
        elif not known:
            rule = RULES["DD-SOR-02"]
            excluded.update(where)
            anomalies.append(
                Anomaly(
                    rule_id=rule.id,
                    rule_version=rule.version,
                    type=rule.type,
                    certainty=rule.certainty,
                    scans=where,
                    message=f"Étiquette « {item} » inconnue de l'équipement (scan {', '.join(map(str, where))}).",
                    explanation="Aucun objet de l'équipement ne porte cette étiquette : son poids et sa batterie "
                    "sont inconnus.",
                    fix="Retirer ce scan du calcul et identifier l'objet sur place.",
                )
            )

    flagged = {p for a in anomalies for p in a.scans}
    scans = [
        Scan(
            position=pos,
            item_id=item,
            name=equipment[item].name if item in equipment else None,
            weight_kg=equipment[item].weight_kg if item in equipment else None,
            flagged=pos in flagged,
            excluded=pos in excluded,
        )
        for pos, item in enumerate(data.packed, start=1)
    ]
    corrected_input = data.model_copy(update={"packed": [s.item_id for s in scans if not s.excluded]})
    initial = check_sortie(data, equipment)
    corrected = check_sortie(corrected_input, equipment)
    return SortieAnalysis(
        input=data,
        scans=scans,
        anomalies=anomalies,
        initial=initial,
        corrected=corrected,
        corrected_input=corrected_input,
        effect=Effect(
            weight_delta_kg=round(corrected.total_weight_kg - initial.total_weight_kg, 1),
            ready_changed=initial.ready != corrected.ready,
            # Multiset difference: a warning listed twice and kept once counts as removed once.
            warnings_removed=list((Counter(initial.warnings) - Counter(corrected.warnings)).elements()),
        ),
        rules=[RULES[r] for r in sorted({a.rule_id for a in anomalies})],
    )


# ---------------------------------------------------------------- routes

router = APIRouter(prefix="/api/detective", tags=["detective"])


def get_journal(request: Request) -> DecisionJournal:
    return request.app.state.detective


Journal = Annotated[DecisionJournal, Depends(get_journal)]


def _equipment(request: Request) -> dict[str, Equipment]:
    store = request.app.state.checklist
    with store.lock:
        return {k: v.model_copy() for k, v in store.equipment.items()}


@router.post("/sortie/analyse")
def analyse(data: SortieIn, request: Request) -> SortieAnalysis:
    """Read-only: what is wrong with these scans, and what would the check-list say once corrected?"""
    return analyse_sortie(data, _equipment(request))


class DecisionIn(BaseModel):
    input: SortieIn
    choice: Literal["accept", "defer"]
    reason: str = Field(max_length=500)
    author: str = Field(min_length=1, max_length=80)
    # The weight the person had on screen: refused if the server computes something else.
    displayed_weight_kg: FiniteFloat


@router.post("/sortie/decisions", status_code=201)
def decide(
    data: DecisionIn,
    request: Request,
    response: Response,
    journal: Journal,
    now: Now,
    log: Log,
    x_cockpit_pin: Annotated[str | None, Header()] = None,
    idempotency_key: Annotated[str | None, Header()] = None,
) -> dict:
    require_human(request, x_cockpit_pin)
    if not idempotency_key or not KEY_PATTERN.match(idempotency_key):
        raise HTTPException(400, "Idempotency-Key header required (8-128 chars: letters, digits, . _ : -)")
    reason, author = data.reason.strip(), data.author.strip()
    if len(reason) < REASON_MIN:
        raise HTTPException(422, f"reason must be at least {REASON_MIN} characters")
    if not author:
        raise HTTPException(422, "author is required")

    analysis = analyse_sortie(data.input, _equipment(request))  # recomputed here, never trusted from the client
    if not analysis.anomalies:
        raise HTTPException(422, "no anomaly detected: nothing to decide")
    if abs(data.displayed_weight_kg - analysis.initial.total_weight_kg) > 0.05:
        raise HTTPException(
            409,
            f"displayed weight {data.displayed_weight_kg} kg differs from the server's "
            f"{analysis.initial.total_weight_kg} kg: reload the analysis",
        )
    retained = analysis.corrected if data.choice == "accept" else analysis.initial
    record = {
        "id": uuid.uuid4().hex,
        "case": "sortie",
        "created_at": now().isoformat(),
        "request": {"input": data.input.model_dump(), "choice": data.choice, "reason": reason, "author": author},
        "input_sha256": hashlib.sha256(canonical(data.input.model_dump()).encode()).hexdigest(),
        "rules": [{"id": r.id, "version": r.version} for r in analysis.rules],
        "anomalies": [a.message for a in analysis.anomalies],
        "initial": {"total_weight_kg": analysis.initial.total_weight_kg, "ready": analysis.initial.ready},
        "retained": {"total_weight_kg": retained.total_weight_kg, "ready": retained.ready},
    }
    try:
        decision, replayed = journal.append(idempotency_key, record)
    except IdempotencyConflict as exc:
        raise HTTPException(422, str(exc)) from exc
    if replayed:
        response.status_code = 200
    else:
        log.info("decision recorded", component="detective", choice=data.choice, decision=decision["id"])
    return {"decision": decision, "replayed": replayed}


@router.get("/decisions")
def decisions(journal: Journal) -> list[dict]:
    return journal.list()


@router.get("/decisions/verify")
def verify(journal: Journal) -> dict:
    return journal.verify()


@router.get("/audit")
def live_audit(request: Request, now: Now) -> dict:
    """Read-only audit of the live cockpit data (snapshot, 24 h forecast, equipment)."""
    at = now()
    sim = request.app.state.sim
    forecast = sim.forecast(at, detective_audit.FORECAST_HOURS)
    mission = request.app.state.mission.view()
    return detective_audit.audit(sim.snapshot(at), forecast, _equipment(request).values(), at, mission)
