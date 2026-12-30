"""Furniture packs: items built from simple shapes, read as they are.

A pack is data in the `home3d-pack` format, version 2. It is either a folder
with `pack.json` and one JSON file per item, or one JSON file that holds the
pack's fields and its `items`. A house keeps its packs in
`<config>/house_plan/packs/`. Each item becomes a variant of the kind that
suits it, drawn from its parts.
"""

from __future__ import annotations

import json
import logging
import math
from pathlib import Path
import re
from typing import Any

_LOGGER = logging.getLogger(__name__)

PACKS_FOLDER = "packs"
FORMAT = "home3d-pack"
VERSION = 2
DEPTH = 3
MAX_PARTS = 400
MAX_SYMBOL = 160

SHAPES = ("box", "cyl", "loft", "sphere", "lathe", "rbox", "shell", "poly")
SYMBOL_SHAPES = ("rect", "circle", "line")

# What a part keeps. Everything else is for other programs.

PART_NUMBERS = ("x", "z", "w", "d", "y", "h", "tx", "tz", "tw", "td", "rot", "round", "taper")
PART_TEXT = ("color", "top", "fix", "axis")
PART_LISTS = ("profile", "pts", "side", "plan")
SYMBOL_NUMBERS = ("x", "z", "w", "d", "r", "x1", "z1", "x2", "z2")


_NAME = re.compile(r"^[a-z0-9][a-z0-9_.-]*$")
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_ROLE = re.compile(r"^[a-z]{1,12}$")


def _number(value: Any) -> bool:
    return type(value) in (int, float) and math.isfinite(value)


def _points(value: Any, width: int) -> list[list[float]] | None:
    """A list of number rows of one width, or None."""
    if not isinstance(value, list) or not 2 <= len(value) <= 32:
        return None
    for row in value:
        if not isinstance(row, list) or len(row) != width or not all(_number(v) for v in row):
            return None
    return value


def _part(raw: Any) -> dict[str, Any] | None:
    """One part with only the fields a drawing reads, or None when it cannot be drawn."""
    if not isinstance(raw, dict) or raw.get("shape") not in SHAPES:
        return None
    if not all(_number(raw.get(key)) for key in ("x", "z", "w", "d", "y", "h")):
        return None
    part: dict[str, Any] = {"shape": raw["shape"]}
    for key in PART_NUMBERS:
        if _number(raw.get(key)) and (raw[key] or key in ("x", "z", "w", "d", "y", "h")):
            part[key] = raw[key]
    for key in PART_TEXT:
        value = raw.get(key)
        if isinstance(value, str) and (_HEX.match(value) or _ROLE.match(value)):
            part[key] = value
    if raw.get("glow"):
        part["glow"] = True
    widths = {"profile": 2, "pts": 2, "side": 3, "plan": 2}
    for key in PART_LISTS:
        rows = _points(raw.get(key), widths[key]) if key in raw else None
        if rows:
            part[key] = rows
    return part


def _symbol(raw: Any) -> list[dict[str, Any]]:
    out = []
    for shape in raw if isinstance(raw, list) else []:
        if not isinstance(shape, dict) or shape.get("shape") not in SYMBOL_SHAPES:
            continue
        mark: dict[str, Any] = {"shape": shape["shape"], **{key: shape[key] for key in SYMBOL_NUMBERS if _number(shape.get(key))}}
        if shape.get("fill"):
            mark["fill"] = True
        out.append(mark)
    return out[:MAX_SYMBOL]


def kind_for(item: dict[str, Any], kinds: dict[str, Any], maps: dict[str, Any]) -> str:
    """The catalogue kind a pack item is a variant of.

    `maps` is the catalogue's `pack_kinds`: `lights` by the item's `light`,
    and `groups` by its `group` as `[word, kind]` pairs. The first pair whose
    word is in the item's id or name wins, and an empty word always matches.
    """
    light = maps.get("lights", {}).get(str(item.get("light") or ""))
    if light in kinds:
        return light
    words = f"{item.get('id', '')} {_label(item)}".lower()
    for word, kind in maps.get("groups", {}).get(str(item.get("group") or ""), ()):
        if word in words and kind in kinds:
            return kind
    return maps["fallback"]


def _text(value: Any) -> str:
    """The English text of a field that holds text by language."""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, dict):
        first = value.get("en") or next((v for v in value.values() if isinstance(v, str)), "")
        return first.strip() if isinstance(first, str) else ""
    return ""


def _label(item: dict[str, Any]) -> str:
    name, variant = _text(item.get("name")), _text(item.get("variant"))
    return f"{name}, {variant}" if name and variant else name


def _entry(pack_id: str, item: Any, kinds: dict[str, Any], maps: dict[str, Any]) -> dict[str, Any] | None:
    """A pack item as a catalogue variant, or None when it cannot be used."""
    if not isinstance(item, dict) or not isinstance(item.get("id"), str) or not _NAME.match(item["id"]):
        return None
    size, label = item.get("size"), _label(item)
    if not label or not isinstance(size, list) or len(size) != 3 or not all(_number(v) and 0.01 <= v <= 10 for v in size):
        return None
    parts = [part for part in map(_part, (item.get("parts") or [])[:MAX_PARTS]) if part]
    if not parts:
        return None
    entry: dict[str, Any] = {
        "names": [f"{pack_id}/{item['id']}", label],
        "kind": kind_for(item, kinds, maps),
        "size": [max(1, round(v * 1000)) for v in size],
        "pack": pack_id,
        "parts": parts,
    }
    marks = _symbol(item.get("symbol"))
    if marks:
        entry["symbol"] = marks
    return entry


def _pack_fields(raw: Any) -> dict[str, Any] | None:
    """What the panel shows of a pack, or None when the file is no furniture pack."""
    if not isinstance(raw, dict) or raw.get("format") != FORMAT or raw.get("version") != VERSION:
        return None
    if raw.get("kind", "furniture") != "furniture":
        return None
    licence = raw.get("licence") or raw.get("license")
    pack_id = raw.get("id")
    if not isinstance(pack_id, str) or not _NAME.match(pack_id) or not isinstance(licence, str) or not licence.strip():
        return None
    return {"id": pack_id, "name": _text(raw.get("name")) or pack_id, "publisher": _text(raw.get("publisher")), "licence": licence.strip()}


def _read(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as err:
        _LOGGER.warning("Could not read %s: %s", path, err)
        return None


def _item_files(folder: Path, depth: int = 0) -> list[Path]:
    found: list[Path] = []
    for path in sorted(folder.iterdir()):
        if path.is_dir() and depth < DEPTH:
            found += _item_files(path, depth + 1)
        elif path.suffix == ".json" and path.name != "pack.json":
            found.append(path)
    return found


def _unique_labels(entries: list[dict[str, Any]]) -> None:
    """Tells apart variants of one kind that share a label, by their size."""
    seen: dict[tuple[str, str], int] = {}
    for entry in entries:
        key = (entry["kind"], entry["names"][-1].lower())
        seen[key] = seen.get(key, 0) + 1
    for entry in entries:
        if seen[(entry["kind"], entry["names"][-1].lower())] > 1:
            w, d, h = (round(v / 10) for v in entry["size"])
            entry["names"][-1] = f"{entry['names'][-1]} ({w} x {d} x {h} cm)"


def read(folder: Path, kinds: dict[str, Any], maps: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """The packs in `folder` as `(variants, packs)`. `maps` is the catalogue's `pack_kinds`.

    `variants` are catalogue entries `{names, kind, size, pack, parts, symbol}`
    and `packs` is `[{id, name, publisher, licence, items}]`. A file or folder
    that is no furniture pack, and an item that cannot be drawn, is left out
    with a warning.
    """
    entries: list[dict[str, Any]] = []
    packs: list[dict[str, Any]] = []
    try:
        sources = sorted(folder.iterdir())
    except OSError:
        return entries, packs
    for source in sources:
        if source.is_dir():
            raw = _read(source / "pack.json") if (source / "pack.json").exists() else None
            items = [_read(path) for path in _item_files(source)] if raw else []
        elif source.suffix == ".json":
            raw = _read(source)
            items = raw.get("items") if isinstance(raw, dict) and isinstance(raw.get("items"), list) else []
        else:
            continue
        pack = _pack_fields(raw)
        if pack is None or any(pack["id"] == other["id"] for other in packs):
            _LOGGER.warning("Skipped %s: it is no furniture pack, it names no licence, or its id is taken", source)
            continue
        made = [entry for entry in (_entry(pack["id"], item, kinds, maps) for item in items) if entry]
        if len(made) < len(items):
            _LOGGER.warning("Skipped %d of %d items in the pack %s", len(items) - len(made), len(items), pack["id"])
        entries += made
        packs.append({**pack, "items": len(made)})
    _unique_labels(entries)
    return entries, packs
