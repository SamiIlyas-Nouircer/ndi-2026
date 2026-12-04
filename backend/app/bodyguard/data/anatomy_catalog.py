"""Loader and validator for the 147 open-anatomy-3d anatomical structures."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_CATALOG_PATH = Path(__file__).resolve().parent / "catalog.json"

with _CATALOG_PATH.open(encoding="utf-8") as _fh:
    ANATOMY_STRUCTURES: tuple[dict[str, Any], ...] = tuple(json.load(_fh))

ANATOMY_BY_KEY: dict[str, dict[str, Any]] = {entry["key"]: entry for entry in ANATOMY_STRUCTURES}
VALID_STRUCTURE_KEYS: frozenset[str] = frozenset(ANATOMY_BY_KEY)


def is_valid_structure(key: str) -> bool:
    """Return True when `key` belongs to the 147 open-anatomy-3d catalog structures."""
    return key in VALID_STRUCTURE_KEYS


def search_structures(query: str = "", system: str | None = None) -> list[dict[str, Any]]:
    """Filter catalog structures by text query (key/label/category) and optional system."""
    q = query.strip().lower()
    results = []
    for item in ANATOMY_STRUCTURES:
        if system and item["system"] != system:
            continue
        if q and q not in item["key"].lower() and q not in item["label"].lower() and q not in item["category"].lower():
            continue
        results.append(item)
    return results
