"""Resolved views of the plan: what the services and the Python API return.

Every function reads the stored plan dict and builds new, JSON-plain dicts.
None of them changes the plan. A view still shares its nested lists and dicts
with the plan, so the services and `api.py` copy a view before they hand it
out.
"""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from . import catalogue, geometry
from .const import CATEGORIES_FURNITURE, CATEGORY_LIGHTING, OPENING_WINDOW, SEAT_KINDS, VIA_STAIRS

type Found = tuple[dict[str, Any], dict[str, Any]]


# --- Lookups ---------------------------------------------------------------------


def find_floor(data: dict[str, Any], ref: Any) -> dict[str, Any] | None:
    """A floor by id, Home Assistant floor id, name (any case) or level number."""
    for floor in data["floors"]:
        if ref in (floor["id"], floor["ha_floor_id"]) or (isinstance(ref, int) and ref == floor["level"]):
            return floor
    text = str(ref).strip().lower()
    return next((floor for floor in data["floors"] if floor["name"].lower() == text or str(floor["level"]) == text), None)


def find_room(data: dict[str, Any], *, room_id: str | None = None, area_id: str | None = None) -> Found | None:
    """A room and its floor, by room id or by the first room linked to the area."""
    for floor in data["floors"]:
        for room in floor["rooms"]:
            if (room_id is not None and room["id"] == room_id) or (room_id is None and area_id is not None and room["area_id"] == area_id):
                return floor, room
    return None


def item_entities(item: dict[str, Any]) -> set[str]:
    """Every entity an item stands for: its main one, its roles and its strip segments."""
    found = {item["entity_id"], *item["entities"].values()}
    if item["strip"] is not None:
        found |= {segment["entity_id"] for segment in item["strip"]["segments"]}
    return found - {None}


class PlanIndex:
    """Lookups over one plan dict: items by id, entity and device, and rooms by area.

    The index is built once and goes stale when the plan is edited, so the
    store builds a new one with every plan it swaps in.
    """

    def __init__(self, data: dict[str, Any]) -> None:
        self.items: dict[str, Found] = {}
        self.main: dict[str, Found] = {}
        self.held: dict[str, Found] = {}
        self.devices: dict[str, list[Found]] = {}
        self.areas: dict[str, Found] = {}
        for floor in data["floors"]:
            for room in floor["rooms"]:
                if room["area_id"] is not None:
                    self.areas.setdefault(room["area_id"], (floor, room))
            for item in floor["items"]:
                found = (floor, item)
                self.items[item["id"]] = found
                for entity_id in item_entities(item):
                    self.held.setdefault(entity_id, found)
                if item["entity_id"] is not None:
                    self.main.setdefault(item["entity_id"], found)
                if item["device_id"] is not None:
                    self.devices.setdefault(item["device_id"], []).append(found)

    def find_item(self, *, item_id: str | None = None, entity_id: str | None = None, device_id: str | None = None, main_only: bool = False) -> Found | None:
        """An item and its floor, by id, else by entity, else by device.

        An item whose main entity matches wins over one that holds the entity
        in a role or a strip segment. `main_only` skips the second kind.
        """
        if item_id is not None:
            return self.items.get(item_id)
        if entity_id is not None:
            return self.main.get(entity_id) or (None if main_only else self.held.get(entity_id))
        return next(iter(self.devices.get(device_id, ())), None)

    def room_of_area(self, area_id: str | None) -> Found | None:
        """The first room linked to an area, with its floor."""
        return self.areas.get(area_id)


def ceiling_height(floor: dict[str, Any], room: dict[str, Any] | None) -> int:
    """The ceiling height at a room, or the floor's own when the room sets none."""
    return floor["ceiling_height"] if room is None or room["ceiling_height"] is None else room["ceiling_height"]


# --- Views -----------------------------------------------------------------------


def _fraction(value: float, start: float, span: float) -> float:
    return round((value - start) / span, 4) if span else 0.0


def relative(position: list[float], room: dict[str, Any], ceiling: int) -> list[float]:
    """A position as 0-1 fractions of the room's bounding box and of the ceiling height."""
    box = geometry.bbox(room["polygon"])
    spot = [_fraction(position[0], box["x"], box["w"]), _fraction(position[1], box["y"], box["h"])]
    return [*spot, _fraction(position[2], 0, ceiling)] if len(position) > 2 else spot


def item_view(floor: dict[str, Any], item: dict[str, Any]) -> dict[str, Any]:
    """An item with its floor, room, zone, area, category and height above the house datum."""
    room = geometry.room_at(floor, item["position"])
    zone = None if room is None else geometry.zone_at(room, item["position"])
    return {
        **item,
        "floor_id": floor["id"],
        "room_id": None if room is None else room["id"],
        "zone_id": None if zone is None else zone["id"],
        "area_id": None if room is None else room["area_id"],
        "category": catalogue.category(item["kind"]),
        "height": floor["elevation"] + item["position"][2],
    }


def opening_view(floor: dict[str, Any], opening: dict[str, Any]) -> dict[str, Any]:
    """An opening with the rooms it joins, its midpoint and its width."""
    a, b = opening["a"], opening["b"]
    return {
        **opening,
        "rooms": geometry.opening_rooms(floor, opening),
        "midpoint": [round((a[0] + b[0]) / 2), round((a[1] + b[1]) / 2)],
        "width": round(geometry.distance(a, b)),
    }


def floor_parts(floor: dict[str, Any]) -> dict[str, Any]:
    """A floor's walls, opening views and item views, and the same three grouped by room id."""
    walls = geometry.derive_walls(floor)
    openings = [opening_view(floor, opening) for opening in floor["openings"]]
    items = [item_view(floor, item) for item in floor["items"]]
    rooms: dict[str, dict[str, list[dict[str, Any]]]] = {room["id"]: {"walls": [], "openings": [], "items": []} for room in floor["rooms"]}
    for key, views in (("walls", walls), ("openings", openings)):
        for view in views:
            for room_id in view["rooms"]:
                rooms[room_id][key].append(view)
    for view in items:
        if view["room_id"] is not None:
            rooms[view["room_id"]]["items"].append(view)
    return {"walls": walls, "openings": openings, "items": items, "rooms": rooms}


def room_view(
    data: dict[str, Any],
    floor: dict[str, Any],
    room: dict[str, Any],
    *,
    links: dict[str, list[dict[str, Any]]] | None = None,
    parts: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """A room with its size, walls, openings, items and neighbours.

    `links` and `parts` take the plan's neighbours and the floor's parts when
    the caller already has them.
    """
    box = geometry.bbox(room["polygon"])
    parts = floor_parts(floor) if parts is None else parts
    return {
        **room,
        "floor_id": floor["id"],
        "ceiling_height": ceiling_height(floor, room),
        "area": round(geometry.polygon_area(room["polygon"])),
        "centroid": geometry.centroid(room["polygon"]),
        "bbox": box,
        "width": box["w"],
        "depth": box["h"],
        "height": ceiling_height(floor, room),
        **parts["rooms"][room["id"]],
        "neighbours": (geometry.neighbours(data) if links is None else links)[room["id"]],
    }


def _floor_view(data: dict[str, Any], floor: dict[str, Any], links: dict[str, list[dict[str, Any]]]) -> dict[str, Any]:
    parts = floor_parts(floor)
    return {
        **floor,
        "walls": parts["walls"],
        "rooms": [room_view(data, floor, room, links=links, parts=parts) for room in floor["rooms"]],
        "openings": parts["openings"],
        "items": parts["items"],
    }


def plan_view(data: dict[str, Any], floor: dict[str, Any] | None = None, *, resolved: bool = False) -> dict[str, Any]:
    """The plan, or one floor of it, with derived data when `resolved`."""
    floors = data["floors"] if floor is None else [floor]
    if not resolved:
        return {**data, "floors": floors}
    links = geometry.neighbours(data)
    return {**data, "floors": [_floor_view(data, each, links) for each in floors], "floor_links": geometry.floor_links(data)}


def items(
    data: dict[str, Any],
    *,
    area_id: str | None = None,
    floor: dict[str, Any] | None = None,
    kind: str | None = None,
    category: str | None = None,
    entity_id: str | None = None,
) -> list[dict[str, Any]]:
    """Item views that pass every filter given."""
    found = []
    for each in data["floors"] if floor is None else [floor]:
        for item in each["items"]:
            view = item_view(each, item)
            if (
                (area_id is None or view["area_id"] == area_id)
                and (kind is None or view["kind"] == kind)
                and (category is None or view["category"] == category)
                and (entity_id is None or entity_id in item_entities(item))
            ):
                found.append(view)
    return found


def locate(data: dict[str, Any], index: PlanIndex, *, entity_id: str | None = None, device_id: str | None = None) -> dict[str, Any] | None:
    """Where an entity or device is: floor, room, zone, position and room-relative position.

    `index` is the index of `data`. An entity that is only an opening's sensor
    is found at the opening's midpoint.
    """
    found = index.find_item(entity_id=entity_id, device_id=device_id)
    if found is not None:
        floor, item = found
        view = item_view(floor, item)
        room = None if view["room_id"] is None else next(r for r in floor["rooms"] if r["id"] == view["room_id"])
        return {
            "found": "item",
            "id": item["id"],
            "kind": item["kind"],
            "name": item["name"],
            "floor_id": floor["id"],
            "floor_name": floor["name"],
            "room_id": view["room_id"],
            "room_name": None if room is None else room["name"],
            "area_id": view["area_id"],
            "zone_id": view["zone_id"],
            "position": item["position"],
            "height": view["height"],
            "relative": None if room is None else relative(item["position"], room, ceiling_height(floor, room)),
        }
    for floor in data["floors"]:
        for opening in floor["openings"]:
            if entity_id is not None and opening["entity_id"] == entity_id:
                view = opening_view(floor, opening)
                return {
                    "found": "opening",
                    "id": opening["id"],
                    "kind": opening["kind"],
                    "name": opening["name"],
                    "floor_id": floor["id"],
                    "floor_name": floor["name"],
                    "rooms": view["rooms"],
                    "position": [*view["midpoint"], opening["sill"]],
                    "height": floor["elevation"] + opening["sill"],
                }
    return None


def nearby(data: dict[str, Any], floor: dict[str, Any], position: list[float], *, radius: float | None = None, category: str | None = None, skip: str | None = None) -> list[dict[str, Any]]:
    """Item views sorted by 3D distance from a point on a floor, each with `distance` in mm.

    Heights are measured from the house datum, so items on other floors count.
    """
    origin = [position[0], position[1], floor["elevation"] + (position[2] if len(position) > 2 else 0)]
    found = []
    for view in items(data, category=category):
        if view["id"] == skip:
            continue
        gap = geometry.distance(origin, [view["position"][0], view["position"][1], view["height"]])
        if radius is None or gap <= radius:
            found.append({**view, "distance": round(gap)})
    return sorted(found, key=lambda view: view["distance"])


# --- Lighting layout -------------------------------------------------------------


def _unit(vector: list[float]) -> list[float]:
    return [round(v, 4) + 0.0 for v in vector]


def _along(strip: dict[str, Any], length: float, led: int) -> float:
    """How far along its path a strip's LED sits. A reversed strip counts from the far end.

    `first_led` is the number of the strip's first LED on its controller.
    """
    along = min(max(led - strip.get("first_led", 0), 0) * length / strip["led_count"], length)
    return length - along if strip["reversed"] else along


def strip_view(item: dict[str, Any], room: dict[str, Any], ceiling: int) -> dict[str, Any]:
    """A strip's path, length, LED pitch and where each segment starts and ends.

    LED 0 sits at the first path point, or at the last when the strip is
    reversed. A strip with no drawn path runs straight along the item's width.
    Each segment has its ends in house millimetres and as room fractions, and
    `path` with every corner it turns between them. `closed` is true for a
    strip that ends where it starts.
    """
    path = item["path"] or geometry.default_path(item)
    length = geometry.path_length(path)
    strip = item["strip"]
    view: dict[str, Any] = {"path": [geometry.whole(p) for p in path], "length": round(length), "led_count": None, "pitch": None, "reversed": False, "closed": len(path) > 3 and path[0] == path[-1], "segments": []}
    if strip is None:
        return view
    view |= {"cover": strip.get("cover", "bare"), "first_led": strip.get("first_led", 0), "led_count": strip["led_count"], "pitch": round(length / strip["led_count"], 2), "reversed": strip["reversed"]}
    for segment in strip["segments"]:
        start, stop = (geometry.whole(geometry.point_along(path, _along(strip, length, segment[key]))) for key in ("start", "stop"))
        ends = sorted(_along(strip, length, segment[key]) for key in ("start", "stop"))
        run = [geometry.whole(p) for p in geometry.sub_path(path, *ends)]
        view["segments"].append({**segment, "path": run[::-1] if strip["reversed"] else run, "from": start, "to": stop, "from_relative": relative(start, room, ceiling), "to_relative": relative(stop, room, ceiling)})
    return view


def _wall_view(room: dict[str, Any], walls: list[dict[str, Any]], points: list[list[float]]) -> dict[str, Any] | None:
    """The room wall a light is mounted on, or None when it stands clear of every wall."""
    found = geometry.nearest_wall(room["polygon"], points)
    if found is None:
        return None
    a, b = found["a"], found["b"]
    pieces = [wall for wall in walls if all(geometry.distance_to_segment(end, a, b) <= geometry.EDGE_REACH for end in (wall["a"], wall["b"]))]
    piece = min(pieces, key=lambda wall: geometry.distance_to_segment(found["at"], wall["a"], wall["b"]))
    return {"a": a, "b": b, "distance": round(found["distance"]), "exterior": piece["exterior"], "side": _unit(found["side"])}


def fixture_view(floor: dict[str, Any], room: dict[str, Any], item: dict[str, Any], walls: list[dict[str, Any]]) -> dict[str, Any]:
    """One light as the lighting layout lists it.

    `walls` are the room's walls. `wall` is the one the light is mounted on. A
    spot counts as mounted when its centre is within 250 mm of a wall, a strip
    when most of its path is. `faces` is where a strip's light falls: into the
    room from its wall, else straight up for a tilt above 90 and straight down
    otherwise.
    """
    light = item["light"]
    zone = geometry.zone_at(room, item["position"])
    ceiling = ceiling_height(floor, room)
    strip = None
    if item["strip"] is not None or item["path"] is not None or catalogue.KINDS[item["kind"]].get("linear"):
        strip = strip_view(item, room, ceiling)
    wall = _wall_view(room, walls, [item["position"]] if strip is None else geometry.sample_path(strip["path"]))
    faces = None
    if strip is not None:
        up = light is not None and light["tilt"] > 90
        faces = [*wall["side"], 0.0] if wall is not None else [0.0, 0.0, 1.0 if up else -1.0]
    return {
        "id": item["id"],
        "entity_id": item["entity_id"],
        "device_id": item["device_id"],
        "entities": item["entities"],
        "kind": item["kind"],
        "name": item["name"],
        "model": item["model"],
        "zone_id": None if zone is None else zone["id"],
        "position": item["position"],
        "relative": relative(item["position"], room, ceiling),
        "rotation": item["rotation"],
        "size": item["size"],
        "light": light,
        "aim": None if light is None else [round(v, 4) for v in geometry.aim_vector(item["rotation"], light["tilt"])],
        "wall": wall,
        "faces": faces,
        "strip": strip,
    }


type Shapes = tuple[list[list[float]], list[tuple[int, list[list[float]]]]]


def _shapes(fixture: dict[str, Any]) -> Shapes:
    """A fixture's whole shape, and the shape of each strip segment by segment id.

    A spot is one point. A strip is its path, and a segment is the part of the
    path its LEDs cover.
    """
    strip = fixture["strip"]
    if strip is None:
        return [fixture["position"]], []
    path = strip["path"]
    length = geometry.path_length(path)
    parts = []
    for segment in strip["segments"]:
        low, high = sorted(_along(strip, length, segment[key]) for key in ("start", "stop"))
        parts.append((segment["id"], geometry.sub_path(path, low, high)))
    return path, parts


def _pair(one: dict[str, Any], other: dict[str, Any], shapes: dict[str, Shapes], runs: list[Any], doors: list[dict[str, Any]]) -> dict[str, Any]:
    """How two fixtures sit to each other.

    `distance` runs centre to centre and `gap` between the nearest points of
    the two shapes. The sight line joins those nearest points. `segments`
    gives the gap for every pairing of strip segments, with None standing for
    a whole fixture that has no segments.
    """
    whole_a, parts_a = shapes[one["id"]]
    whole_b, parts_b = shapes[other["id"]]
    gap, near_a, near_b = geometry.shape_gap(whole_a, whole_b)
    clear, opening_id = geometry.sight(near_a, near_b, runs, doors)
    segments = []
    if parts_a or parts_b:
        segments = [
            {"a_segment": id_a, "b_segment": id_b, "gap": round(geometry.shape_gap(shape_a, shape_b)[0])}
            for id_a, shape_a in parts_a or [(None, whole_a)]
            for id_b, shape_b in parts_b or [(None, whole_b)]
        ]
    return {
        "a": one["id"],
        "b": other["id"],
        "distance": round(geometry.distance(one["position"], other["position"])),
        "gap": round(gap),
        "line_of_sight": clear,
        "via_opening": opening_id,
        "segments": segments,
    }


def _room_lights(floor: dict[str, Any], room: dict[str, Any], view: dict[str, Any]) -> dict[str, Any]:
    """A room's block of the lighting layout and its fixtures. `view` is the room's `room_view`."""
    ceiling = view["height"]
    return {
        "room": {
            **{key: view[key] for key in ("id", "name", "polygon", "bbox", "width", "depth", "height", "area", "centroid", "zones", "neighbours")},
            "openings": [
                {
                    **{key: opening[key] for key in ("id", "kind", "name", "a", "b", "midpoint", "width", "height", "sill", "entity_id", "rooms")},
                    "relative": relative(opening["midpoint"], room, ceiling),
                }
                for opening in view["openings"]
            ],
        },
        "fixtures": [fixture_view(floor, room, item, view["walls"]) for item in view["items"] if item["category"] == CATEGORY_LIGHTING],
    }


def lighting_layout(data: dict[str, Any], area_id: str, *, include_neighbours: bool = False) -> dict[str, Any] | None:
    """Every light in the area's room in one frame, with the room it lights. None for an unknown area.

    Positions are house millimetres. `relative` gives each one as fractions of
    the room's bounding box and ceiling. `pairs` tells how every two fixtures
    sit to each other: centre distance, gap between their shapes, and whether
    a straight line joins them without crossing a wall. A line may pass a
    door or an archway, never a window, and furniture is ignored. `furniture`
    lists the room's furniture, fixtures and structure, with `seat` on the
    kinds people sit or lie on and `facing` as the unit vector of the front.

    With `include_neighbours`, `neighbours` holds the room and fixtures of
    every room a door or archway joins to this one, and `cross_pairs` pairs
    this room's fixtures with theirs.
    """
    found = find_room(data, area_id=area_id)
    if found is None:
        return None
    floor, room = found
    links = geometry.neighbours(data)
    parts = floor_parts(floor)
    view = room_view(data, floor, room, links=links, parts=parts)
    ceiling = view["height"]
    here = _room_lights(floor, room, view)
    fixtures = here["fixtures"]
    shapes = {fixture["id"]: _shapes(fixture) for fixture in fixtures}
    runs = geometry.wall_runs(parts["walls"])
    doors = [opening for opening in floor["openings"] if opening["kind"] != OPENING_WINDOW]
    layout = {
        "area_id": area_id,
        "floor": {key: floor[key] for key in ("id", "name", "level", "elevation")},
        **here,
        "furniture": [
            {
                **{key: item[key] for key in ("id", "kind", "name", "category", "position", "rotation", "size")},
                "relative": relative(item["position"], room, ceiling),
                "seat": item["kind"] in SEAT_KINDS,
                "facing": _unit(geometry.front_vector(item["rotation"])),
            }
            for item in view["items"]
            if item["category"] in CATEGORIES_FURNITURE
        ],
        "pairs": [_pair(one, other, shapes, runs, doors) for n, one in enumerate(fixtures) for other in fixtures[n + 1 :]],
    }
    if not include_neighbours:
        return layout
    joined: dict[str, list[str]] = {}
    for link in view["neighbours"]:
        if link["via"] != VIA_STAIRS:
            joined.setdefault(link["room_id"], []).append(link["id"])
    rooms = {each["id"]: each for each in floor["rooms"]}
    layout |= {"neighbours": [], "cross_pairs": []}
    for room_id, opening_ids in joined.items():
        there = _room_lights(floor, rooms[room_id], room_view(data, floor, rooms[room_id], links=links, parts=parts))
        shapes |= {fixture["id"]: _shapes(fixture) for fixture in there["fixtures"]}
        layout["neighbours"].append({"area_id": rooms[room_id]["area_id"], "opening_ids": opening_ids, **there})
        layout["cross_pairs"] += [{**_pair(one, other, shapes, runs, doors), "room_id": room_id} for one in fixtures for other in there["fixtures"]]
    return layout


# --- Home Assistant registries ---------------------------------------------------


COLOR_MODES = ("hs", "xy", "rgb", "rgbw", "rgbww")
WHITE_MODES = ("rgbw", "rgbww", "white")


def capabilities(attributes: dict[str, Any] | None) -> dict[str, Any] | None:
    """What a light can do, from its state attributes. None for a light Home Assistant does not know.

    `color_temp_kelvin` is the `[warmest, coolest]` range, or None for a light
    that takes no colour temperature.
    """
    if attributes is None:
        return None
    modes = [str(mode) for mode in attributes.get("supported_color_modes") or []]
    warm, cool = attributes.get("min_color_temp_kelvin"), attributes.get("max_color_temp_kelvin")
    return {
        "modes": sorted(modes),
        "dimmable": any(mode != "onoff" for mode in modes),
        "color": any(mode in COLOR_MODES for mode in modes),
        "white_channel": any(mode in WHITE_MODES for mode in modes),
        "color_temp_kelvin": [warm, cool] if "color_temp" in modes and warm and cool else None,
        "effects": len(attributes.get("effect_list") or []),
    }


def add_capabilities(layout: Any, attributes_of: Any) -> None:
    """Adds `capabilities` to every fixture and strip segment of a lighting layout that names an entity.

    `attributes_of` gives an entity's state attributes, or None for an unknown entity.
    """
    if isinstance(layout, list):
        for entry in layout:
            add_capabilities(entry, attributes_of)
        return
    if not isinstance(layout, dict):
        return
    for key, value in layout.items():
        if key != "fixtures":
            add_capabilities(value, attributes_of)
            continue
        for fixture in value:
            segments = (fixture.get("strip") or {}).get("segments") or []
            for target in (fixture, *segments):
                entity = target.get("entity_id")
                target["capabilities"] = capabilities(attributes_of(entity)) if entity else None


def with_capabilities(hass: HomeAssistant, layout: dict[str, Any]) -> dict[str, Any]:
    """The lighting layout with what each of its lights can do right now."""

    def attributes_of(entity_id: str) -> dict[str, Any] | None:
        state = hass.states.get(entity_id)
        return None if state is None else dict(state.attributes)

    add_capabilities(layout, attributes_of)
    return layout


def entity_facts(hass: HomeAssistant, entity_id: str) -> dict[str, Any]:
    """What the registries and the state machine know about an entity: names, class, model, area, device."""
    entry = er.async_get(hass).async_get(entity_id)
    device = dr.async_get(hass).async_get(entry.device_id) if entry is not None and entry.device_id else None
    state = hass.states.get(entity_id)
    attributes = {} if state is None else state.attributes
    names = [attributes.get("friendly_name"), None if entry is None else entry.name, None if entry is None else entry.original_name]
    device_names = [] if device is None else [device.name_by_user, device.name, device.model]
    device_class = None
    if entry is not None:
        device_class = entry.device_class or entry.original_device_class
    return {
        "entity_id": entity_id,
        "domain": entity_id.split(".", 1)[0],
        "device_class": device_class or attributes.get("device_class"),
        "name": next((name for name in (*names, *device_names) if name), ""),
        "model": (device.model or "") if device is not None else "",
        "device_id": None if device is None else device.id,
        "area_id": (entry.area_id if entry is not None else None) or (device.area_id if device is not None else None),
        "text": " ".join(str(part) for part in (entity_id.split(".", 1)[-1], *names, *device_names) if part),
    }


def suggest_kinds(facts: dict[str, Any], limit: int = 3) -> list[dict[str, Any]]:
    """The catalogue kinds that suit an entity, best first."""
    return catalogue.suggest(facts["domain"], facts["device_class"], facts["text"], limit)
