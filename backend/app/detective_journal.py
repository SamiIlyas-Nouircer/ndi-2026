"""Data Detective — journal des décisions humaines (SQLite, bibliothèque standard).

Chaque décision est scellée : son empreinte SHA-256 couvre son contenu ET l'empreinte de la
précédente. Modifier ou supprimer une ligne casse la chaîne, et `verify()` le détecte.
La table est en ajout seul : des triggers SQLite refusent UPDATE et DELETE.

Aucune dépendance ajoutée : `sqlite3` fait partie de Python.
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
from typing import Any

SCHEMA = """
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS detective_decisions (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    idempotency_key TEXT NOT NULL UNIQUE,
    content TEXT NOT NULL,
    previous TEXT,
    hash TEXT NOT NULL UNIQUE
);
CREATE TRIGGER IF NOT EXISTS detective_decisions_no_update
BEFORE UPDATE ON detective_decisions
BEGIN SELECT RAISE(ABORT, 'detective_decisions is append-only'); END;
CREATE TRIGGER IF NOT EXISTS detective_decisions_no_delete
BEFORE DELETE ON detective_decisions
BEGIN SELECT RAISE(ABORT, 'detective_decisions is append-only'); END;
COMMIT;
"""


class IdempotencyConflict(ValueError):
    """The idempotency key was already used for a different decision."""


def canonical(value: Any) -> str:
    """Stable JSON: sorted keys, no spaces, UTF-8 kept (same input → same hash)."""
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def seal(record: dict[str, Any], previous: str | None) -> str:
    """Hash of the record chained to the previous hash."""
    return hashlib.sha256(canonical({"record": record, "previous": previous}).encode()).hexdigest()


class DecisionJournal:
    """Append-only, hash-chained decision log. `path=":memory:"` for tests."""

    def __init__(self, path: str = ":memory:") -> None:
        self.path = path
        self._lock = threading.Lock()
        self._db: sqlite3.Connection | None = None

    def _conn(self) -> sqlite3.Connection:
        # Opened on first use: creating the app never touches the disk.
        if self._db is None:
            db = sqlite3.connect(self.path, check_same_thread=False, isolation_level=None)
            try:
                db.executescript(SCHEMA)
            except sqlite3.Error:
                db.close()
                raise
            self._db = db
        return self._db

    def close(self) -> None:
        with self._lock:
            if self._db is not None:
                self._db.close()
                self._db = None

    def __del__(self) -> None:
        # Garbage-collected app (tests, reloads): never leave the SQLite handle open.
        if self._db is not None:
            self._db.close()

    def append(self, idempotency_key: str, record: dict[str, Any]) -> tuple[dict[str, Any], bool]:
        """Seal and store `record`. Returns (decision, replayed).

        Replaying the same key with the same decision returns the stored one (no new row);
        reusing the key for another decision raises IdempotencyConflict.
        """
        with self._lock, self._conn() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT content FROM detective_decisions WHERE idempotency_key = ?", (idempotency_key,)
            ).fetchone()
            if row:
                existing = json.loads(row[0])
                if existing["request"] != record["request"]:
                    raise IdempotencyConflict("idempotency key already used for another decision")
                return existing, True
            last = db.execute("SELECT hash FROM detective_decisions ORDER BY seq DESC LIMIT 1").fetchone()
            previous = last[0] if last else None
            digest = seal(record, previous)
            decision = {**record, "previous": previous, "hash": digest}
            db.execute(
                "INSERT INTO detective_decisions (id, idempotency_key, content, previous, hash) VALUES (?, ?, ?, ?, ?)",
                (record["id"], idempotency_key, canonical(decision), previous, digest),
            )
            return decision, False

    def list(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn().execute("SELECT content FROM detective_decisions ORDER BY seq").fetchall()
        return [json.loads(r[0]) for r in rows]

    def verify(self) -> dict[str, Any]:
        """Recompute every hash and the chain. Returns the first break, if any."""
        previous = None
        decisions = self.list()
        for d in decisions:
            record = {k: v for k, v in d.items() if k not in ("previous", "hash")}
            if d["previous"] != previous:
                return {"valid": False, "count": len(decisions), "broken_at": d["id"], "reason": "chain"}
            if seal(record, previous) != d["hash"]:
                return {"valid": False, "count": len(decisions), "broken_at": d["id"], "reason": "content"}
            previous = d["hash"]
        return {"valid": True, "count": len(decisions), "broken_at": None, "reason": None}
