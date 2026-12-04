"""Who may talk to the MCP server, and how much.

Two bearer keys, read from the environment (never from the repo):

- ``NAMIB_MCP_READER_TOKEN``: read-only key (cockpit, alerts, forecast...);
- ``NAMIB_MCP_OPERATOR_TOKEN``: operator key, also allowed to *propose* actions
  (raise an alert) and to read the logs. Even then, an action only happens
  after an explicit confirmation step (see ``mcp_actions``).

With no key configured (local development, MCP Inspector on a laptop) the
server stays usable but read-only: nobody can write without the operator key.
As soon as one key is set, every request must carry a valid key.

Also here: Origin allow-list (protection against DNS rebinding from a web
page), a small per-caller rate limit, temporary read-only « jury » keys that
a person creates from the cockpit (30 min, revocable, only their hash is
kept) and the switch that cuts every assistant off at once.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import threading
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from urllib.parse import urlsplit

from fastapi import Request

READER = "lecteur"
OPERATOR = "operateur"
ANONYMOUS = "anonyme"
JURY = "jury"
REPLAY = "rediffusion"  # the « Rejouer la démo » scenario, started by a person with the cockpit PIN
JURY_TTL = timedelta(minutes=30)
MAX_JURY_KEYS = 10

READER_ENV = "NAMIB_MCP_READER_TOKEN"
OPERATOR_ENV = "NAMIB_MCP_OPERATOR_TOKEN"
ORIGINS_ENV = "NAMIB_MCP_ALLOWED_ORIGINS"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


@dataclass(frozen=True)
class Caller:
    """The authenticated side of a request. ``scope`` is what the activity feed shows."""

    scope: str

    @property
    def can_write(self) -> bool:
        # The replay may only *propose*, like the operator: a person still validates on the cockpit.
        return self.scope in {OPERATOR, REPLAY}


class RateLimiter:
    """Sliding window: at most ``limit`` requests per ``window_s`` seconds and per key."""

    def __init__(self, limit: int = 120, window_s: float = 60.0, clock: Callable[[], float] = time.monotonic) -> None:
        self.limit = limit
        self.window_s = window_s
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = self._clock()
        with self._lock:
            hits = self._hits.setdefault(key, deque())
            while hits and now - hits[0] >= self.window_s:
                hits.popleft()
            if len(hits) >= self.limit:
                return False
            hits.append(now)
            return True

    def hit(self, key: str) -> None:
        """Counts one event (a failed attempt) without asking whether it is allowed."""
        now = self._clock()
        with self._lock:
            self._hits.setdefault(key, deque()).append(now)

    def blocked(self, key: str) -> bool:
        """True once ``limit`` events were counted for this key inside the window."""
        now = self._clock()
        with self._lock:
            hits = self._hits.get(key, deque())
            while hits and now - hits[0] >= self.window_s:
                hits.popleft()
            return len(hits) >= self.limit


class McpSecurity:
    def __init__(
        self,
        reader_token: str | None = None,
        operator_token: str | None = None,
        allowed_origins: tuple[str, ...] = (),
        limiter: RateLimiter | None = None,
    ) -> None:
        self._reader = reader_token or None
        self._operator = operator_token or None
        self.allowed_origins = tuple(o.rstrip("/").lower() for o in allowed_origins if o.strip())
        self.limiter = limiter or RateLimiter()
        # Brute force: 10 wrong keys from one address lock that address out for 5 minutes.
        self.bad_keys = RateLimiter(limit=10, window_s=300.0)
        self.paused = False  # « Couper la liaison IA »: every assistant request is refused
        self._jury: dict[str, datetime] = {}  # sha256(key) -> expiry; the key itself is never stored
        self._jury_lock = threading.Lock()

    @classmethod
    def from_env(cls) -> McpSecurity:
        origins = tuple(o.strip() for o in os.environ.get(ORIGINS_ENV, "").split(","))
        return cls(os.environ.get(READER_ENV), os.environ.get(OPERATOR_ENV), origins)

    @property
    def mode(self) -> str:
        """``securise`` once a key is configured, ``dev`` (read-only, no key) otherwise."""
        return "securise" if (self._reader or self._operator) else "dev"

    def authenticate(self, authorization: str | None, now: datetime | None = None) -> Caller | None:
        """Returns the caller, or ``None`` when the request must be rejected (HTTP 401)."""
        scheme, _, token = (authorization or "").partition(" ")
        token = token.strip() if scheme.lower() == "bearer" else ""
        if token and now is not None and self._jury_valid(token, now):
            return Caller(JURY)
        if self.mode == "dev":
            return Caller(ANONYMOUS)
        if not token:
            return None
        # compare_digest: same time whether the first or the last character differs.
        if self._operator and hmac.compare_digest(token.encode(), self._operator.encode()):
            return Caller(OPERATOR)
        if self._reader and hmac.compare_digest(token.encode(), self._reader.encode()):
            return Caller(READER)
        return None

    def origin_allowed(self, origin: str | None, host: str | None) -> bool:
        """Browsers send ``Origin``; other MCP clients usually don't (allowed)."""
        if not origin:
            return True
        origin = origin.rstrip("/").lower()
        parts = urlsplit(origin)
        if parts.hostname in LOCAL_HOSTS:
            return True
        if host and parts.netloc == host.lower():
            return True
        return origin in self.allowed_origins

    # ---------- temporary read-only keys for jury members ----------

    @staticmethod
    def _digest(token: str) -> str:
        return hashlib.sha256(token.encode()).hexdigest()

    def _drop_expired(self, now: datetime) -> None:
        for digest in [d for d, exp in self._jury.items() if exp <= now]:
            del self._jury[digest]

    def _jury_valid(self, token: str, now: datetime) -> bool:
        with self._jury_lock:
            expiry = self._jury.get(self._digest(token))
            return expiry is not None and expiry > now

    def issue_jury_key(self, now: datetime) -> tuple[str, datetime]:
        """A new read-only key, shown once to the person who asked for it."""
        with self._jury_lock:
            self._drop_expired(now)
            if len(self._jury) >= MAX_JURY_KEYS:
                raise ValueError(f"at most {MAX_JURY_KEYS} jury keys at a time: revoke them first")
            token = f"jury_{secrets.token_urlsafe(24)}"
            expiry = now + JURY_TTL
            self._jury[self._digest(token)] = expiry
            return token, expiry

    def revoke_jury_keys(self) -> int:
        with self._jury_lock:
            count = len(self._jury)
            self._jury.clear()
            return count

    def jury_keys_active(self, now: datetime) -> int:
        with self._jury_lock:
            self._drop_expired(now)
            return len(self._jury)


def get_security(request: Request) -> McpSecurity:
    state = request.app.state
    if not hasattr(state, "mcp_security"):
        state.mcp_security = McpSecurity.from_env()
    return state.mcp_security
