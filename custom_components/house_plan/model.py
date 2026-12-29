"""The plan document: typed records, strict validation and warnings.

`Plan.from_dict` checks a raw plan and raises `PlanError` with every fault and
its dotted path, such as `floors[1].rooms[0].polygon`. Unknown keys are
refused and missing optional keys take defaults. Lengths arrive as numbers
and are stored as whole millimetres.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import re
from typing import Any

from . import geometry
from .catalogue import KINDS, shapes
from .const import (
    DEFAULT_CEILING_HEIGHT,
    DEFAULT_GRID,
    DEFAULT_NORTH,
    DEFAULT_WALL_THICKNESS,
    LIGHT_PATTERNS,
    OPENING_HEIGHT,
    OPENING_KINDS,
    OPENING_SILL,
    SCHEMA,
)

ENTITY_ID = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")
RECORD_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

# Accepted ranges, in millimetres unless named otherwise.

COORD = (-1_000_000, 1_000_000)
CEILING = (1500, 6000)
ELEVATION = (-20_000, 60_000)
LEVEL = (-5, 20)
GRID = (1, 1000)
WALL = (10, 1000)
ITEM_Z = (-3000, 10_000)
ITEM_SIZE = (1, 20_000)
LINEAR_LENGTH = (1, 100_000)
OPENING_SIZE = (0, 6000)
REACH = (0, 20_000)
BEAM_DEGREES = (1, 360)
TILT_DEGREES = (0, 180)
ROTATION_DEGREES = (-360, 360)
LOCKS = ("left", "right", "back", "front", "floor", "ceiling", "w", "d", "h")
LED_COUNT = (1, 10_000)
COVERS = ("bare", "diffuser", "recessed")
TEXT_LENGTH = 200
NOTES_LENGTH = 2000

# Derived keys a resolved item carries. They are dropped on the way in and never stored.

DERIVED_ITEM_KEYS = ("room_id", "zone_id", "area_id", "floor_id", "height", "category")

_MISSING: Any = object()


@dataclass(frozen=True, slots=True)
class Issue:
    """One fault or warning and where it sits in the plan."""

    path: str
    message: str

    def as_dict(self) -> dict[str, str]:
        """The issue as `{path, message}`."""
        return {"path": self.path, "message": self.message}


class PlanError(ValueError):
    """A plan failed validation. `errors` lists every fault; `path` and `message` give the first."""

    def __init__(self, errors: list[Issue]) -> None:
        self.errors = errors
        self.path = errors[0].path
        self.message = errors[0].message
        more = f" (and {len(errors) - 1} more)" if len(errors) > 1 else ""
        super().__init__(f"{self.path}: {self.message}{more}")


# --- Records ---------------------------------------------------------------------


@dataclass(slots=True)
class Settings:
    """Plan-wide settings.

    A wall is a line with no width, so nothing reads `wall_thickness`. The
    key stays so that plans stored with it still load.
    """

    north: float = DEFAULT_NORTH
    grid: int = DEFAULT_GRID
    wall_thickness: int = DEFAULT_WALL_THICKNESS
    ceiling_height: int = DEFAULT_CEILING_HEIGHT


@dataclass(slots=True)
class Zone:
    """A named part of a room."""

    id: str
    name: str
    polygon: list[list[int]]


@dataclass(slots=True)
class Room:
    """A room outline, linked to a Home Assistant area when `area_id` is set."""

    id: str
    name: str
    area_id: str | None
    polygon: list[list[int]]
    ceiling_height: int | None
    zones: list[Zone]


@dataclass(slots=True)
class Opening:
    """A door, window or archway on a wall, from `a` to `b`."""

    id: str
    kind: str
    name: str
    a: list[int]
    b: list[int]
    height: int
    sill: int
    hinge: str
    swing: int
    entity_id: str | None


@dataclass(slots=True)
class Light:
    """How a fixture throws light."""

    pattern: str
    beam: float
    tilt: float
    reach: int


@dataclass(slots=True)
class Segment:
    """A run of LEDs on a strip, from `start` up to but not including `stop`."""

    id: int
    start: int
    stop: int
    entity_id: str | None
    name: str = ""


@dataclass(slots=True)
class Strip:
    """The LEDs of a linear light."""

    led_count: int
    reversed: bool
    segments: list[Segment]
    first_led: int = 0
    cover: str = "bare"


@dataclass(slots=True)
class Item:
    """A device, appliance or piece of furniture placed on a floor."""

    id: str
    kind: str
    name: str
    position: list[int]
    rotation: float
    size: list[int]
    entity_id: str | None
    device_id: str | None
    entities: dict[str, str]
    light: Light | None
    path: list[list[int]] | None
    strip: Strip | None
    links_floor: str | None
    shape: str
    model: str
    notes: str
    locked: bool
    locks: list[str] = field(default_factory=list)


@dataclass(slots=True)
class Floor:
    """One storey: its rooms, openings and items."""

    id: str
    name: str
    ha_floor_id: str | None
    level: int
    elevation: int
    ceiling_height: int
    rooms: list[Room]
    openings: list[Opening]
    items: list[Item]


@dataclass(slots=True)
class Plan:
    """The whole house."""

    schema: int = SCHEMA
    revision: int = 0
    settings: Settings = field(default_factory=Settings)
    floors: list[Floor] = field(default_factory=list)

    @classmethod
    def from_dict(cls, raw: Any) -> Plan:
        """Build a plan from its stored form. Raises `PlanError` listing every fault."""
        result = validate(raw, warn=False)
        if result.plan is None:
            raise PlanError(result.errors)
        return result.plan

    def to_dict(self) -> dict[str, Any]:
        """The plan in its stored, JSON-plain form."""
        return asdict(self)


@dataclass(slots=True)
class Validation:
    """The outcome of checking a raw plan.

    `plan` is the checked plan and `data` the same plan in its stored form,
    with defaults filled, lengths rounded and derived keys dropped. Both are
    None when there are errors.
    """

    plan: Plan | None
    errors: list[Issue]
    warnings: list[Issue]
    data: dict[str, Any] | None = None

    def as_dict(self) -> dict[str, Any]:
        """Errors and warnings as lists of `{path, message}`, and the stored form under `plan`."""
        return {"errors": [e.as_dict() for e in self.errors], "warnings": [w.as_dict() for w in self.warnings], "plan": self.data}


def validate(raw: Any, *, warn: bool = True) -> Validation:
    """Check a raw plan and collect every error. Warnings are collected too unless `warn` is off."""
    check = _Check()
    plan = check.plan(raw)
    if check.errors:
        return Validation(None, check.errors, [])
    data = plan.to_dict()
    return Validation(plan, [], warnings(data) if warn else [], data)


def warnings(plan: dict[str, Any]) -> list[Issue]:
    """Things in a valid plan that are probably mistakes."""
    found = []
    placed: dict[str, str] = {}
    for f, floor in enumerate(plan["floors"]):
        base = f"floors[{f}]"
        for o, opening in enumerate(floor["openings"]):
            if not geometry.opening_rooms(floor, opening):
                found.append(Issue(f"{base}.openings[{o}]", "the opening sits on no wall"))
        for i, item in enumerate(floor["items"]):
            path = f"{base}.items[{i}]"
            if geometry.room_at(floor, item["position"]) is None:
                found.append(Issue(path, "the item is outside every room"))
            entity_id = item["entity_id"]
            if entity_id is not None:
                if entity_id in placed:
                    found.append(Issue(f"{path}.entity_id", f"{entity_id} is also placed at {placed[entity_id]}"))
                else:
                    placed[entity_id] = path
        rooms = floor["rooms"]
        for r, room in enumerate(rooms):
            for other in rooms[r + 1 :]:
                if geometry.rooms_clash(room["polygon"], other["polygon"]):
                    found.append(Issue(f"{base}.rooms[{r}]", f"the room overlaps room {other['id']}"))
    return found


# --- Validation ------------------------------------------------------------------


class _Check:
    """Reads raw values, records faults by path and keeps the ids seen so far."""

    def __init__(self) -> None:
        self.errors: list[Issue] = []
        self.ids: dict[str, str] = {}

    def fail(self, path: str, message: str) -> None:
        self.errors.append(Issue(path, message))

    # Scalars. Each returns a usable value even after a fault, so checking carries on.

    def table(self, raw: Any, path: str, allowed: tuple[str, ...], dropped: tuple[str, ...] = ()) -> dict[str, Any] | None:
        if not isinstance(raw, dict):
            self.fail(path, "must be an object")
            return None
        for key in raw:
            if key not in allowed and key not in dropped:
                self.fail(f"{path}.{key}", "unknown key")
        return raw

    def number(self, raw: dict[str, Any], key: str, path: str, bounds: tuple[float, float], default: Any = _MISSING, *, whole: bool = True) -> Any:
        value = raw.get(key, _MISSING)
        if value is _MISSING:
            if default is _MISSING:
                self.fail(f"{path}.{key}", "is required")
                return bounds[0]
            return default
        return self.scalar(value, f"{path}.{key}", bounds, whole=whole)

    def scalar(self, value: Any, path: str, bounds: tuple[float, float], *, whole: bool = True) -> Any:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            self.fail(path, "must be a number")
            return bounds[0]
        if not bounds[0] <= value <= bounds[1]:
            self.fail(path, f"must be between {bounds[0]} and {bounds[1]}")
            return bounds[0]
        if whole or value == int(value):
            return round(value)
        return value

    def text(self, raw: dict[str, Any], key: str, path: str, limit: int = TEXT_LENGTH) -> str:
        value = raw.get(key, "")
        if not isinstance(value, str) or len(value) > limit:
            self.fail(f"{path}.{key}", f"must be text of at most {limit} characters")
            return ""
        return value

    def optional_text(self, raw: dict[str, Any], key: str, path: str) -> str | None:
        value = raw.get(key)
        if value is None:
            return None
        if not isinstance(value, str) or not value or len(value) > TEXT_LENGTH:
            self.fail(f"{path}.{key}", "must be text or null")
            return None
        return value

    def flag(self, raw: dict[str, Any], key: str, path: str, default: bool = False) -> bool:
        value = raw.get(key, default)
        if not isinstance(value, bool):
            self.fail(f"{path}.{key}", "must be true or false")
            return default
        return value

    def choice(self, raw: dict[str, Any], key: str, path: str, options: tuple[Any, ...], default: Any = _MISSING) -> Any:
        value = raw.get(key, default)
        if value is _MISSING:
            self.fail(f"{path}.{key}", "is required")
            return options[0]
        if isinstance(value, bool) or value not in options:
            self.fail(f"{path}.{key}", "must be one of " + ", ".join(str(o) for o in options))
            return options[0]
        return options[options.index(value)]

    def entity(self, value: Any, path: str) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str) or not ENTITY_ID.match(value):
            self.fail(path, "must be an entity id such as domain.object, or null")
            return None
        return value

    def ident(self, raw: dict[str, Any], path: str) -> str:
        value = raw.get("id")
        if not isinstance(value, str) or not RECORD_ID.match(value):
            self.fail(f"{path}.id", "must be an id of letters, digits, _ and -")
            return ""
        if value in self.ids:
            self.fail(f"{path}.id", f"is already used by {self.ids[value].removeprefix('plan.')}")
        else:
            self.ids[value] = path
        return value

    def records(self, raw: dict[str, Any], key: str, path: str) -> list[tuple[str, Any]]:
        value = raw.get(key, [])
        if not isinstance(value, list):
            self.fail(f"{path}.{key}", "must be a list")
            return []
        return [(f"{path}.{key}[{n}]", entry) for n, entry in enumerate(value)]

    # Points and polygons.

    def point(self, value: Any, path: str, bounds: tuple[tuple[int, int], ...]) -> list[int] | None:
        if not isinstance(value, (list, tuple)) or len(value) != len(bounds):
            self.fail(path, f"must be a list of {len(bounds)} numbers")
            return None
        before = len(self.errors)
        point = [self.scalar(v, f"{path}[{n}]", bound) for n, (v, bound) in enumerate(zip(value, bounds, strict=True))]
        return point if len(self.errors) == before else None

    def polygon(self, value: Any, path: str) -> list[list[int]]:
        if not isinstance(value, list):
            self.fail(path, "must be a list of points")
            return []
        points = [self.point(p, f"{path}[{n}]", (COORD, COORD)) for n, p in enumerate(value)]
        if any(p is None for p in points):
            return []
        if len({tuple(p) for p in points}) < 3:
            self.fail(path, "needs at least three different points")
        elif any(p == points[n - 1] for n, p in enumerate(points)):
            self.fail(path, "repeats a point next to itself")
        elif geometry.in_line(points):
            self.fail(path, "encloses no area")
        elif not geometry.is_simple(points):
            self.fail(path, "crosses itself")
        return points

    # Records.

    def plan(self, raw: Any) -> Plan:
        data = self.table(raw, "plan", ("schema", "revision", "settings", "floors"))
        if data is None:
            return Plan()
        if data.get("schema", SCHEMA) != SCHEMA:
            self.fail("schema", f"must be {SCHEMA}")
        revision = self.number(data, "revision", "plan", (0, 2**53), 0)
        settings = self.settings(data.get("settings", {}))
        floors = [self.floor(entry, path, settings) for path, entry in self.records(data, "floors", "plan")]
        self.errors = [Issue(e.path.removeprefix("plan."), e.message) for e in self.errors]
        plan = Plan(SCHEMA, revision, settings, floors)
        self.links(plan)
        return plan

    def settings(self, raw: Any) -> Settings:
        path = "plan.settings"
        data = self.table(raw, path, ("north", "grid", "wall_thickness", "ceiling_height"))
        if data is None:
            return Settings()
        return Settings(
            north=self.number(data, "north", path, (0, 360), DEFAULT_NORTH, whole=False),
            grid=self.number(data, "grid", path, GRID, DEFAULT_GRID),
            wall_thickness=self.number(data, "wall_thickness", path, WALL, DEFAULT_WALL_THICKNESS),
            ceiling_height=self.number(data, "ceiling_height", path, CEILING, DEFAULT_CEILING_HEIGHT),
        )

    def floor(self, raw: Any, path: str, settings: Settings) -> Floor:
        data = self.table(raw, path, ("id", "name", "ha_floor_id", "level", "elevation", "ceiling_height", "rooms", "openings", "items"))
        if data is None:
            return Floor("", "", None, 0, 0, settings.ceiling_height, [], [], [])
        return Floor(
            id=self.ident(data, path),
            name=self.text(data, "name", path),
            ha_floor_id=self.optional_text(data, "ha_floor_id", path),
            level=self.number(data, "level", path, LEVEL, 0),
            elevation=self.number(data, "elevation", path, ELEVATION, 0),
            ceiling_height=self.number(data, "ceiling_height", path, CEILING, settings.ceiling_height),
            rooms=[room for p, entry in self.records(data, "rooms", path) if (room := self.room(entry, p)) is not None],
            openings=[opening for p, entry in self.records(data, "openings", path) if (opening := self.opening(entry, p)) is not None],
            items=[item for p, entry in self.records(data, "items", path) if (item := self.item(entry, p)) is not None],
        )

    def room(self, raw: Any, path: str) -> Room | None:
        data = self.table(raw, path, ("id", "name", "area_id", "polygon", "ceiling_height", "zones"))
        if data is None:
            return None
        ceiling = None if data.get("ceiling_height") is None else self.number(data, "ceiling_height", path, CEILING)
        return Room(
            id=self.ident(data, path),
            name=self.text(data, "name", path),
            area_id=self.optional_text(data, "area_id", path),
            polygon=self.polygon(data.get("polygon"), f"{path}.polygon"),
            ceiling_height=ceiling,
            zones=[zone for p, entry in self.records(data, "zones", path) if (zone := self.zone(entry, p)) is not None],
        )

    def zone(self, raw: Any, path: str) -> Zone | None:
        data = self.table(raw, path, ("id", "name", "polygon"))
        if data is None:
            return None
        return Zone(self.ident(data, path), self.text(data, "name", path), self.polygon(data.get("polygon"), f"{path}.polygon"))

    def opening(self, raw: Any, path: str) -> Opening | None:
        data = self.table(raw, path, ("id", "kind", "name", "a", "b", "height", "sill", "hinge", "swing", "entity_id"))
        if data is None:
            return None
        kind = self.choice(data, "kind", path, OPENING_KINDS)
        a = self.point(data.get("a"), f"{path}.a", (COORD, COORD)) or [0, 0]
        b = self.point(data.get("b"), f"{path}.b", (COORD, COORD)) or [0, 1]
        if a == b:
            self.fail(f"{path}.b", "must differ from a")
        return Opening(
            id=self.ident(data, path),
            kind=kind,
            name=self.text(data, "name", path),
            a=a,
            b=b,
            height=self.number(data, "height", path, OPENING_SIZE, OPENING_HEIGHT[kind]),
            sill=self.number(data, "sill", path, OPENING_SIZE, OPENING_SILL[kind]),
            hinge=self.choice(data, "hinge", path, ("a", "b"), "a"),
            swing=self.choice(data, "swing", path, (1, -1), 1),
            entity_id=self.entity(data.get("entity_id"), f"{path}.entity_id"),
        )

    def item(self, raw: Any, path: str) -> Item | None:
        keys = ("id", "kind", "name", "position", "rotation", "size", "entity_id", "device_id", "entities", "light", "path", "strip", "links_floor", "shape", "model", "notes", "locked", "locks")
        data = self.table(raw, path, keys, DERIVED_ITEM_KEYS)
        if data is None:
            return None
        kind = data.get("kind")
        entry = KINDS.get(kind) if isinstance(kind, str) else None
        if entry is None:
            self.fail(f"{path}.kind", "is not a kind in the catalogue")
        size = list(entry["size"]) if entry is not None else [1, 1, 1]
        if "size" in data:
            # The first size of a linear item is the length of its run, which can circle a room.

            linear = data.get("path") is not None or (entry is not None and entry.get("linear", False))
            size = self.point(data["size"], f"{path}.size", (LINEAR_LENGTH if linear else ITEM_SIZE, ITEM_SIZE, ITEM_SIZE)) or size
        light = None if entry is None or entry.get("light") is None else Light(**entry["light"])
        if "light" in data:
            light = self.light(data["light"], f"{path}.light")
        return Item(
            id=self.ident(data, path),
            kind=kind if entry is not None else "",
            name=self.text(data, "name", path),
            position=self.point(data.get("position"), f"{path}.position", (COORD, COORD, ITEM_Z)) or [0, 0, 0],
            rotation=self.number(data, "rotation", path, ROTATION_DEGREES, 0, whole=False),
            size=size,
            entity_id=self.entity(data.get("entity_id"), f"{path}.entity_id"),
            device_id=self.optional_text(data, "device_id", path),
            entities=self.roles(data.get("entities", {}), f"{path}.entities"),
            light=light,
            path=self.line(data.get("path"), f"{path}.path"),
            strip=self.strip(data.get("strip"), f"{path}.strip"),
            links_floor=self.optional_text(data, "links_floor", path),
            shape=self.shape(data, kind if entry is not None else None, path),
            model=self.text(data, "model", path),
            notes=self.text(data, "notes", path, NOTES_LENGTH),
            locked=self.flag(data, "locked", path),
            locks=self.locks(data, path),
        )

    def locks(self, raw: dict[str, Any], path: str) -> list[str]:
        """The measurements of the item that are locked, in a fixed order."""
        value = raw.get("locks", [])
        if not isinstance(value, list) or any(key not in LOCKS for key in value):
            self.fail(f"{path}.locks", "must list measurements from " + ", ".join(LOCKS))
            return []
        return [key for key in LOCKS if key in value]

    def shape(self, raw: dict[str, Any], kind: str | None, path: str) -> str:
        """The item's shape. Empty stands for the kind's default."""
        value = self.text(raw, "shape", path)
        if value and kind is not None and value not in shapes(kind):
            options = ", ".join(shapes(kind))
            self.fail(f"{path}.shape", f"must be empty or one of {options}" if options else "must be empty for this kind")
            return ""
        return value

    def roles(self, raw: Any, path: str) -> dict[str, str]:
        if not isinstance(raw, dict):
            self.fail(path, "must be an object of role: entity id")
            return {}
        out = {}
        for role, value in raw.items():
            if value is None:
                self.fail(f"{path}.{role}", "must be an entity id")
            elif (entity_id := self.entity(value, f"{path}.{role}")) is not None:
                out[str(role)] = entity_id
        return out

    def light(self, raw: Any, path: str) -> Light | None:
        if raw is None:
            return None
        data = self.table(raw, path, ("pattern", "beam", "tilt", "reach"))
        if data is None:
            return None
        return Light(
            pattern=self.choice(data, "pattern", path, LIGHT_PATTERNS),
            beam=self.number(data, "beam", path, BEAM_DEGREES, whole=False),
            tilt=self.number(data, "tilt", path, TILT_DEGREES, 0, whole=False),
            reach=self.number(data, "reach", path, REACH),
        )

    def line(self, raw: Any, path: str) -> list[list[int]] | None:
        if raw is None:
            return None
        if not isinstance(raw, list) or len(raw) < 2:
            self.fail(path, "must be null or a list of at least two points")
            return None
        points = [self.point(p, f"{path}[{n}]", (COORD, COORD, ITEM_Z)) for n, p in enumerate(raw)]
        return None if any(p is None for p in points) else points

    def strip(self, raw: Any, path: str) -> Strip | None:
        if raw is None:
            return None
        data = self.table(raw, path, ("led_count", "reversed", "segments", "first_led", "cover"))
        if data is None:
            return None
        led_count = self.number(data, "led_count", path, LED_COUNT)
        first = self.number(data, "first_led", path, (0, LED_COUNT[1]), 0)
        segments = []
        seen: set[int] = set()
        for p, entry in self.records(data, "segments", path):
            part = self.table(entry, p, ("id", "name", "start", "stop", "entity_id"))
            if part is None:
                continue
            segment = Segment(
                id=self.number(part, "id", p, (0, LED_COUNT[1])),
                start=self.number(part, "start", p, (0, LED_COUNT[1])),
                stop=self.number(part, "stop", p, (0, LED_COUNT[1])),
                entity_id=self.entity(part.get("entity_id"), f"{p}.entity_id"),
                name=self.text(part, "name", p),
            )
            if segment.id in seen:
                self.fail(f"{p}.id", "is used by another segment of this strip")
            seen.add(segment.id)
            if not first <= segment.start < segment.stop <= first + led_count:
                self.fail(f"{p}.stop", "must be after start and within the strip's LEDs")
            segments.append(segment)
        return Strip(led_count, self.flag(data, "reversed", path), segments, first, self.choice(data, "cover", path, COVERS, "bare"))

    def links(self, plan: Plan) -> None:
        """Check that every stairs link names another floor of the plan."""
        floors = {floor.id for floor in plan.floors}
        for f, floor in enumerate(plan.floors):
            for i, item in enumerate(floor.items):
                if item.links_floor is not None and (item.links_floor not in floors or item.links_floor == floor.id):
                    self.fail(f"floors[{f}].items[{i}].links_floor", "must name another floor of the plan")
