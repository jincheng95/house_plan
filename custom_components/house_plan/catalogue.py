"""The item catalogue: every kind, where a new item sits, and the kinds that suit an entity.

`catalogue.json` is read once, when this module is imported.
"""

from __future__ import annotations

import json
from pathlib import Path
import re
from typing import Any

CATALOGUE_PATH = Path(__file__).parent / "catalogue.json"

MOUNT_CEILING = "ceiling"

# Suggestion scores. A longer keyword is a stronger hint, so its length adds to the score.

SCORE_DOMAIN = 10
SCORE_FIRST_DOMAIN = 2
SCORE_DEVICE_CLASS = 12
SCORE_KEYWORD = 5
SCORE_NO_HINT = -5
SCORE_GENERIC = -2


def load(path: Path = CATALOGUE_PATH) -> dict[str, Any]:
    """Read the catalogue file."""
    return json.loads(path.read_text(encoding="utf-8"))


CATALOGUE: dict[str, Any] = load()
KINDS: dict[str, dict[str, Any]] = {kind["id"]: kind for kind in CATALOGUE["kinds"]}


def category(kind_id: str) -> str | None:
    """The category of a kind, or None for an unknown kind."""
    entry = KINDS.get(kind_id)
    return None if entry is None else entry["category"]


def default_z(kind_id: str, ceiling_height: int, height: int | None = None) -> int:
    """The height of a new item's underside above the floor.

    A ceiling kind hangs from the ceiling, a floor kind stands on the floor,
    and wall and surface kinds use the catalogue's `z`.
    """
    entry = KINDS[kind_id]
    if entry["mount"] == MOUNT_CEILING:
        return max(0, ceiling_height - (entry["size"][2] if height is None else height))
    return entry.get("z") or 0


def fallback_kind() -> str | None:
    """The kind for an entity nothing else suits: the first one that matches no domain."""
    return next((entry["id"] for entry in KINDS.values() if "match" in entry and not entry["match"].get("domains")), None)


def _has_word(text: str, keyword: str) -> bool:
    return re.search(rf"(?<![a-z0-9]){re.escape(keyword)}(?![a-z0-9])", text) is not None


def suggest(domain: str, device_class: str | None = None, text: str = "", limit: int = 3) -> list[dict[str, Any]]:
    """The kinds that suit an entity, best first, as `{kind, label, score}`.

    A kind must list the entity's domain. A matching device class and whole
    keywords found in `text` (entity, device and model names) raise the score.
    A kind with hints that all miss ranks below the plain kind of its domain.
    """
    words = text.lower().replace("_", " ")
    ranked = []
    for order, entry in enumerate(KINDS.values()):
        match = entry.get("match")
        if match is None or domain not in match.get("domains", ()):
            continue
        score = SCORE_DOMAIN + (SCORE_FIRST_DOMAIN if match["domains"][0] == domain else 0)
        classes, keywords = match.get("device_classes", ()), match.get("keywords", ())
        hits = [SCORE_KEYWORD + len(keyword) for keyword in keywords if _has_word(words, keyword)]
        if device_class is not None and device_class in classes:
            score += SCORE_DEVICE_CLASS
        elif not hits:
            score += SCORE_NO_HINT if classes or keywords else SCORE_GENERIC
        score += max(hits, default=0)
        ranked.append((-score, order, {"kind": entry["id"], "label": entry["label"], "score": score}))
    return [row for _, _, row in sorted(ranked, key=lambda r: r[:2])[:limit]]
