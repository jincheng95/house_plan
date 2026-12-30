"""The item catalogue: every kind, where a new item sits, and the kinds that suit an entity.

`catalogue.json` is read once, when this module is imported. It lists kinds
only. Products are local: a house lists the ones it owns in
`<config>/house_plan/models.json`, with their drawings in `models.js` beside
it, and keeps furniture packs in `packs` (see `packs.py`).
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
import re
from typing import Any

from . import packs

_LOGGER = logging.getLogger(__name__)

CATALOGUE_PATH = Path(__file__).parent / "catalogue.json"
LOCAL_MODELS = "models.json"
LOCAL_DRAWINGS = "models.js"

MOUNT_CEILING = "ceiling"

# Where a kind is placed when its entry leaves `place` out. `floor` and
# `ceiling` kinds are placed on the plan, `free` ones in 3D.

PLACE_BY_MOUNT = {"floor": "floor", "ceiling": "ceiling", "wall": "free", "surface": "free"}

# Suggestion scores. A longer keyword is a stronger hint, so its length adds to the score.

SCORE_DOMAIN = 10
SCORE_FIRST_DOMAIN = 2
SCORE_DEVICE_CLASS = 12
SCORE_KEYWORD = 5
SCORE_NO_HINT = -5
SCORE_GENERIC = -2


def load(path: Path = CATALOGUE_PATH) -> dict[str, Any]:
    """Read the catalogue file and fill in each kind's `place`."""
    data = json.loads(path.read_text(encoding="utf-8"))
    for kind in data["kinds"]:
        kind.setdefault("place", PLACE_BY_MOUNT[kind["mount"]])
    data.setdefault("models", [])
    data.setdefault("packs", [])
    return data


CATALOGUE: dict[str, Any] = load()
KINDS: dict[str, dict[str, Any]] = {kind["id"]: kind for kind in CATALOGUE["kinds"]}


def _is_model(entry: Any) -> bool:
    if not isinstance(entry, dict):
        return False
    names, size = entry.get("names"), entry.get("size")
    return (
        isinstance(names, list)
        and bool(names)
        and all(isinstance(name, str) and name for name in names)
        and entry.get("kind") in KINDS
        and isinstance(size, list)
        and len(size) == 3
        and all(type(v) is int and v > 0 for v in size)
        and isinstance(entry.get("drawing", ""), str)
    )


def read_local(folder: Path) -> int | None:
    """Take the house's own products from `folder` into the catalogue.

    `models.json` is a list of `{names, kind, size, drawing}`. An entry that
    names an unknown kind or has a bad size is left out with a warning. The
    furniture packs in the folder's `packs` add their items as products too.
    Returns the change time of `models.js` in the same folder, or None when
    the house has no drawings of its own.
    """
    models: list[dict[str, Any]] = []
    try:
        listed = json.loads((folder / LOCAL_MODELS).read_text(encoding="utf-8"))
    except FileNotFoundError:
        listed = []
    except (OSError, ValueError) as err:
        _LOGGER.warning("Could not read %s: %s", folder / LOCAL_MODELS, err)
        listed = []
    for entry in listed if isinstance(listed, list) else []:
        if _is_model(entry):
            models.append(entry)
        else:
            _LOGGER.warning("Skipped a product in %s: %s", folder / LOCAL_MODELS, entry)
    drawn, CATALOGUE["packs"] = packs.read(folder / packs.PACKS_FOLDER, KINDS, CATALOGUE["pack_kinds"])
    CATALOGUE["models"] = models + drawn
    try:
        return (folder / LOCAL_DRAWINGS).stat().st_mtime_ns
    except OSError:
        return None


def category(kind_id: str) -> str | None:
    """The category of a kind, or None for an unknown kind."""
    entry = KINDS.get(kind_id)
    return None if entry is None else entry["category"]


def shapes(kind_id: str) -> tuple[str, ...]:
    """The shapes a kind can take, its default first. Empty for a kind with one shape."""
    entry = KINDS.get(kind_id)
    return () if entry is None else tuple(entry.get("shapes", ()))


def default_size(kind_id: str, model: str = "") -> list[int]:
    """The size of a new item: the product's own when the catalogue knows the model, else the kind's."""
    name = model.strip().lower()
    for entry in CATALOGUE["models"]:
        if entry["kind"] == kind_id and name in (n.lower() for n in entry["names"]):
            return list(entry["size"])
    return list(KINDS[kind_id]["size"])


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
