"""The services: read the plan in resolved form, and change one thing at a time.

Every change goes through `PlanStore`, so it meets the same validation and
revision bump as a save from the panel. Any user may read. Only an admin, or
a call with no user such as an automation, may change the plan. A response is
a copy, so a caller that edits it leaves the stored plan alone.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from copy import deepcopy
import secrets
from typing import Any

import probatio

from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.service import async_register_admin_service

from . import catalogue, geometry, resolve
from .const import (
    DOMAIN,
    PREFIX_ITEM,
    PREFIX_ROOM,
    SERVICE_GET_ITEMS,
    SERVICE_GET_LIGHTING_LAYOUT,
    SERVICE_GET_PLAN,
    SERVICE_GET_ROOM,
    SERVICE_IMPORT_PLAN,
    SERVICE_LOCATE,
    SERVICE_NEARBY,
    SERVICE_REMOVE_ITEM,
    SERVICE_REMOVE_ROOM,
    SERVICE_SET_ITEM,
    SERVICE_SET_ROOM,
)
from .model import PlanError, validate
from .store import PlanStore, async_loaded_store

# Shapes only. The plan model checks ranges and meaning on commit.

_FLOOR = probatio.Any(str, int)
_NUMBERS = [probatio.Coerce(float)]
_POINT_2D_OR_3D = probatio.All(_NUMBERS, probatio.Length(min=2, max=3))
_POINT_3D = probatio.All(_NUMBERS, probatio.Length(min=3, max=3))
_POLYGON = [probatio.All(_NUMBERS, probatio.Length(min=2, max=2))]

ITEM_FIELDS = ("kind", "name", "position", "rotation", "size", "device_id", "entities", "light", "path", "strip", "links_floor", "shape", "model", "notes", "locked")
ROOM_FIELDS = ("name", "polygon", "ceiling_height")

GET_PLAN_SCHEMA = probatio.Schema({probatio.Optional("floor"): _FLOOR, probatio.Optional("resolved", default=False): cv.boolean})
GET_ROOM_SCHEMA = probatio.Schema({probatio.Optional("area_id"): str, probatio.Optional("room_id"): str})
GET_ITEMS_SCHEMA = probatio.Schema(
    {
        probatio.Optional("area_id"): str,
        probatio.Optional("floor"): _FLOOR,
        probatio.Optional("kind"): str,
        probatio.Optional("category"): str,
        probatio.Optional("entity_id"): cv.entity_id,
    }
)
LOCATE_SCHEMA = probatio.Schema({probatio.Optional("entity_id"): cv.entity_id, probatio.Optional("device_id"): str})
NEARBY_SCHEMA = probatio.Schema(
    {
        probatio.Optional("entity_id"): cv.entity_id,
        probatio.Optional("position"): _POINT_2D_OR_3D,
        probatio.Optional("floor"): _FLOOR,
        probatio.Optional("radius"): probatio.All(probatio.Coerce(float), probatio.Range(min=0)),
        probatio.Optional("category"): str,
    }
)
LIGHTING_LAYOUT_SCHEMA = probatio.Schema({probatio.Required("area_id"): str, probatio.Optional("include_neighbours", default=False): cv.boolean})
SET_ITEM_SCHEMA = probatio.Schema(
    {
        probatio.Optional("id"): str,
        probatio.Optional("entity_id"): cv.entity_id,
        probatio.Optional("floor"): _FLOOR,
        probatio.Optional("area_id"): str,
        probatio.Optional("kind"): str,
        probatio.Optional("name"): str,
        probatio.Optional("position"): _POINT_2D_OR_3D,
        probatio.Optional("rotation"): probatio.Coerce(float),
        probatio.Optional("size"): _POINT_3D,
        probatio.Optional("device_id"): probatio.Any(None, str),
        probatio.Optional("entities"): dict,
        probatio.Optional("light"): probatio.Any(None, dict),
        probatio.Optional("path"): probatio.Any(None, [_POINT_3D]),
        probatio.Optional("strip"): probatio.Any(None, dict),
        probatio.Optional("links_floor"): probatio.Any(None, str),
        probatio.Optional("shape"): str,
        probatio.Optional("model"): str,
        probatio.Optional("notes"): str,
        probatio.Optional("locked"): cv.boolean,
    }
)
REMOVE_ITEM_SCHEMA = probatio.Schema({probatio.Optional("id"): str, probatio.Optional("entity_id"): cv.entity_id})
SET_ROOM_SCHEMA = probatio.Schema(
    {
        probatio.Optional("id"): str,
        probatio.Optional("area_id"): str,
        probatio.Optional("floor"): _FLOOR,
        probatio.Optional("name"): str,
        probatio.Optional("polygon"): _POLYGON,
        probatio.Optional("ceiling_height"): probatio.Any(None, probatio.Coerce(float)),
    }
)
REMOVE_ROOM_SCHEMA = probatio.Schema({probatio.Optional("id"): str, probatio.Optional("area_id"): str})
IMPORT_PLAN_SCHEMA = probatio.Schema({probatio.Required("plan"): dict, probatio.Optional("dry_run", default=False): cv.boolean})


def loaded_store(hass: HomeAssistant) -> PlanStore:
    """The plan store of the loaded config entry, or a validation error."""
    store = async_loaded_store(hass)
    if store is None:
        raise ServiceValidationError(translation_domain=DOMAIN, translation_key="not_loaded")
    return store


def _error(key: str, **placeholders: Any) -> ServiceValidationError:
    return ServiceValidationError(translation_domain=DOMAIN, translation_key=key, translation_placeholders={k: str(v) for k, v in placeholders.items()})


def _not_found(what: str, ref: Any) -> ServiceValidationError:
    return _error("not_found", what=what, ref=ref)


def _need(data: dict[str, Any], *keys: str) -> None:
    """Refuse a call that names none of `keys`."""
    if not any(key in data for key in keys):
        raise _error("needs_target", keys=" or ".join(keys))


def _floor(plan: dict[str, Any], data: dict[str, Any]) -> dict[str, Any] | None:
    """The floor a call names, None when it names none, or an error for an unknown one."""
    if "floor" not in data:
        return None
    floor = resolve.find_floor(plan, data["floor"])
    if floor is None:
        raise _not_found("floor", data["floor"])
    return floor


def _room(plan: dict[str, Any], data: dict[str, Any]) -> resolve.Found:
    _need(data, "room_id", "area_id")
    found = resolve.find_room(plan, room_id=data.get("room_id"), area_id=data.get("area_id"))
    if found is None:
        raise _not_found("room", data.get("room_id", data.get("area_id")))
    return found


def new_id(plan: dict[str, Any], prefix: str) -> str:
    """A short random id no record of the plan uses."""
    used = {floor["id"] for floor in plan["floors"]}
    for floor in plan["floors"]:
        used |= {record["id"] for key in ("rooms", "openings", "items") for record in floor[key]}
        used |= {zone["id"] for room in floor["rooms"] for zone in room["zones"]}
    while (candidate := prefix + secrets.token_hex(4)) in used:
        pass
    return candidate


# --- Edits -----------------------------------------------------------------------


def _item_target(plan: dict[str, Any], data: dict[str, Any]) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    """The floor and the room a call names. Either is None when the call does not name it."""
    floor = _floor(plan, data)
    if "area_id" not in data:
        return floor, None
    found = resolve.find_room({"floors": [floor]} if floor is not None else plan, area_id=data["area_id"])
    if found is None:
        raise _not_found("room", data["area_id"])
    return found


def _landing_spot(room: dict[str, Any] | None, floor: dict[str, Any]) -> list[int]:
    """Where an item with no position lands: inside the room, else inside the floor's first room, else at the origin."""
    room = room or next(iter(floor["rooms"]), None)
    return [0, 0] if room is None else geometry.interior_point(room["polygon"])


def _update_item(plan: dict[str, Any], data: dict[str, Any], floor: dict[str, Any], item: dict[str, Any]) -> None:
    """Apply a call's fields to an item, and move it to the floor or room the call names.

    A position with no height keeps the item's height. A named room moves the
    item only when the call gives no position and the item is not in that room.
    """
    to_floor, to_room = _item_target(plan, data)
    position = data.get("position")
    item.update({key: data[key] for key in ITEM_FIELDS if key in data and key != "position"})
    if "shape" not in data and item.get("shape") not in catalogue.shapes(item["kind"]):
        item["shape"] = ""
    if "entity_id" in data:
        item["entity_id"] = data["entity_id"]
    if position is not None:
        item["position"] = geometry.whole([*position, item["position"][2]][:3])
    if to_floor is not None and to_floor is not floor:
        floor["items"].remove(item)
        to_floor["items"].append(item)
        floor = to_floor
    if position is None and to_room is not None and geometry.room_at(floor, item["position"]) is not to_room:
        item["position"] = [*_landing_spot(to_room, floor), item["position"][2]]


def _create_item(hass: HomeAssistant, plan: dict[str, Any], data: dict[str, Any]) -> str:
    """Add an item and return its id.

    What the call leaves out comes from the entity's registry entries and the
    catalogue: the kind that suits the entity best, the room linked to the
    entity's area, a spot inside that room and the kind's usual height.
    """
    fields = {key: data[key] for key in ITEM_FIELDS if key in data}
    entity_id = data.get("entity_id")
    facts = None if entity_id is None else resolve.entity_facts(hass, entity_id)
    kind = fields.get("kind")
    if kind is None:
        suggestions = resolve.suggest_kinds(facts, 1)
        kind = suggestions[0]["kind"] if suggestions else catalogue.fallback_kind()
    if kind not in catalogue.KINDS:
        raise _not_found("kind", kind)
    floor, room = _item_target(plan, data)
    if floor is None and facts is not None and facts["area_id"] is not None:
        floor, room = resolve.find_room(plan, area_id=facts["area_id"]) or (None, None)
    floor = floor or next(iter(plan["floors"]), None)
    if floor is None:
        raise _error("no_floor")
    model = fields.get("model") or ("" if facts is None else facts["model"])
    size = geometry.whole(fields.get("size") or catalogue.default_size(kind, model))
    position = geometry.whole(fields.get("position") or _landing_spot(room, floor))
    if len(position) == 2:
        room = room or geometry.room_at(floor, position)
        position.append(catalogue.default_z(kind, resolve.ceiling_height(floor, room), size[2]))
    if fields.get("size") is None and catalogue.KINDS[kind].get("full_height"):
        size[2] = resolve.ceiling_height(floor, room or geometry.room_at(floor, position))
    item = {
        "id": new_id(plan, PREFIX_ITEM),
        "entity_id": entity_id,
        "device_id": None if facts is None else facts["device_id"],
        "model": model,
        **fields,
        "kind": kind,
        "name": fields.get("name") or (facts["name"] if facts is not None and facts["name"] else catalogue.KINDS[kind]["label"]),
        "position": position,
        "size": size,
    }
    floor["items"].append(item)
    return item["id"]


def item_edit(hass: HomeAssistant, data: dict[str, Any]) -> Callable[[dict[str, Any]], tuple[str, bool]]:
    """The edit behind `set_item`. It returns the item's id and whether the item is new.

    An `id` must name an existing item. An `entity_id` alone updates the item
    whose main entity it is, or places a new one. A `kind` alone places a new
    item with no entity.
    """
    _need(data, "id", "entity_id", "kind")

    def edit(plan: dict[str, Any]) -> tuple[str, bool]:
        index = resolve.PlanIndex(plan)
        if "id" in data:
            found = index.find_item(item_id=data["id"])
            if found is None:
                raise _not_found("item", data["id"])
        else:
            found = index.find_item(entity_id=data["entity_id"], main_only=True) if "entity_id" in data else None
        if found is None:
            return _create_item(hass, plan, data), True
        _update_item(plan, data, *found)
        return found[1]["id"], False

    return edit


def item_removal(data: dict[str, Any]) -> Callable[[dict[str, Any]], str]:
    """The edit behind `remove_item`. It returns the removed item's id."""
    _need(data, "id", "entity_id")

    def edit(plan: dict[str, Any]) -> str:
        found = resolve.PlanIndex(plan).find_item(item_id=data.get("id"), entity_id=data.get("entity_id"), main_only=True)
        if found is None:
            raise _not_found("item", data.get("id", data.get("entity_id")))
        floor, item = found
        floor["items"].remove(item)
        return item["id"]

    return edit


def room_edit(hass: HomeAssistant, data: dict[str, Any]) -> Callable[[dict[str, Any]], tuple[str, bool]]:
    """The edit behind `set_room`. It returns the room's id and whether the room is new.

    An `id` must name an existing room. An `area_id` alone updates the room
    linked to that area, or adds one, which needs a `polygon`. A new room goes
    on the named floor, else on the plan floor linked to the area's Home
    Assistant floor, else on the first floor.
    """
    _need(data, "id", "area_id", "polygon")
    fields = {key: data[key] for key in ROOM_FIELDS if key in data}
    if "polygon" in fields:
        fields["polygon"] = [geometry.whole(point) for point in fields["polygon"]]
    if fields.get("ceiling_height") is not None:
        fields["ceiling_height"] = round(fields["ceiling_height"])

    def create(plan: dict[str, Any]) -> str:
        if "polygon" not in fields:
            raise _error("needs_polygon")
        area = ar.async_get(hass).async_get_area(data["area_id"]) if "area_id" in data else None
        floor = _floor(plan, data)
        if floor is None and area is not None and area.floor_id is not None:
            floor = next((each for each in plan["floors"] if each["ha_floor_id"] == area.floor_id), None)
        floor = floor or next(iter(plan["floors"]), None)
        if floor is None:
            raise _error("no_floor")
        room = {
            "id": new_id(plan, PREFIX_ROOM),
            "name": "" if area is None else area.name,
            "area_id": data.get("area_id"),
            "ceiling_height": None,
            "zones": [],
            **fields,
        }
        floor["rooms"].append(room)
        return room["id"]

    def edit(plan: dict[str, Any]) -> tuple[str, bool]:
        if "id" in data:
            found = resolve.find_room(plan, room_id=data["id"])
            if found is None:
                raise _not_found("room", data["id"])
        else:
            found = resolve.find_room(plan, area_id=data["area_id"]) if "area_id" in data else None
        if found is None:
            return create(plan), True
        floor, room = found
        room.update(fields)
        if "area_id" in data:
            room["area_id"] = data["area_id"]
        to_floor = _floor(plan, data)
        if to_floor is not None and to_floor is not floor:
            floor["rooms"].remove(room)
            to_floor["rooms"].append(room)
        return room["id"], False

    return edit


def room_removal(data: dict[str, Any]) -> Callable[[dict[str, Any]], str]:
    """The edit behind `remove_room`. The room's items stay on the floor."""
    _need(data, "id", "area_id")

    def edit(plan: dict[str, Any]) -> str:
        found = resolve.find_room(plan, room_id=data.get("id"), area_id=data.get("area_id"))
        if found is None:
            raise _not_found("room", data.get("id", data.get("area_id")))
        floor, room = found
        floor["rooms"].remove(room)
        return room["id"]

    return edit


async def _commit(store: PlanStore, edit: Callable[[dict[str, Any]], Any]) -> tuple[Any, int]:
    try:
        return await store.async_edit(edit)
    except PlanError as err:
        raise _error("invalid_plan", error=err) from err


# --- Registration ----------------------------------------------------------------

type Handler = Callable[[ServiceCall], Awaitable[ServiceResponse]]


def _detached(handler: Handler) -> Handler:
    """Wrap a handler so its response is a copy that shares nothing with the stored plan."""

    async def respond(call: ServiceCall) -> ServiceResponse:
        return deepcopy(await handler(call))

    return respond


@callback
def async_setup_services(hass: HomeAssistant) -> None:
    """Register every service. The ones that change the plan are admin-only."""

    async def get_plan(call: ServiceCall) -> ServiceResponse:
        store = loaded_store(hass)
        floor = _floor(store.data, call.data)
        return {"revision": store.revision, "plan": resolve.plan_view(store.data, floor, resolved=call.data["resolved"])}

    async def get_room(call: ServiceCall) -> ServiceResponse:
        data = loaded_store(hass).data
        return resolve.room_view(data, *_room(data, call.data))

    async def get_items(call: ServiceCall) -> ServiceResponse:
        data = loaded_store(hass).data
        filters = {key: call.data.get(key) for key in ("area_id", "kind", "category", "entity_id")}
        return {"items": resolve.items(data, floor=_floor(data, call.data), **filters)}

    async def locate(call: ServiceCall) -> ServiceResponse:
        store = loaded_store(hass)
        _need(call.data, "entity_id", "device_id")
        found = resolve.locate(store.data, store.index, entity_id=call.data.get("entity_id"), device_id=call.data.get("device_id"))
        if found is None:
            raise _not_found("item", call.data.get("entity_id", call.data.get("device_id")))
        return found

    async def nearby(call: ServiceCall) -> ServiceResponse:
        store = loaded_store(hass)
        data = store.data
        _need(call.data, "entity_id", "position")
        skip = None
        if "entity_id" in call.data:
            found = store.index.find_item(entity_id=call.data["entity_id"])
            if found is None:
                raise _not_found("item", call.data["entity_id"])
            floor, item = found
            position, skip = item["position"], item["id"]
        else:
            floor = _floor(data, call.data) or next(iter(data["floors"]), None)
            if floor is None:
                raise _error("no_floor")
            position = call.data["position"]
        items = resolve.nearby(data, floor, position, radius=call.data.get("radius"), category=call.data.get("category"), skip=skip)
        return {"floor_id": floor["id"], "position": geometry.whole(position), "items": items}

    async def get_lighting_layout(call: ServiceCall) -> ServiceResponse:
        layout = resolve.lighting_layout(loaded_store(hass).data, call.data["area_id"], include_neighbours=call.data["include_neighbours"])
        if layout is None:
            raise _not_found("room", call.data["area_id"])
        return resolve.with_capabilities(hass, layout)

    async def set_item(call: ServiceCall) -> ServiceResponse:
        store = loaded_store(hass)
        (item_id, created), revision = await _commit(store, item_edit(hass, dict(call.data)))
        floor, item = store.index.find_item(item_id=item_id)
        return {"id": item_id, "created": created, "revision": revision, "item": resolve.item_view(floor, item)}

    async def remove_item(call: ServiceCall) -> ServiceResponse:
        item_id, revision = await _commit(loaded_store(hass), item_removal(dict(call.data)))
        return {"id": item_id, "revision": revision}

    async def set_room(call: ServiceCall) -> ServiceResponse:
        store = loaded_store(hass)
        (room_id, created), revision = await _commit(store, room_edit(hass, dict(call.data)))
        return {"id": room_id, "created": created, "revision": revision, "room": resolve.room_view(store.data, *resolve.find_room(store.data, room_id=room_id))}

    async def remove_room(call: ServiceCall) -> ServiceResponse:
        room_id, revision = await _commit(loaded_store(hass), room_removal(dict(call.data)))
        return {"id": room_id, "revision": revision}

    async def import_plan(call: ServiceCall) -> ServiceResponse:
        store = loaded_store(hass)
        dry_run = call.data["dry_run"]
        if dry_run:
            result = await hass.async_add_executor_job(validate, call.data["plan"])
        else:
            try:
                result = await store.async_import(call.data["plan"])
            except PlanError as err:
                raise _error("invalid_plan", error=err) from err
        return {**result.as_dict(), "applied": not dry_run, "revision": store.revision}

    for name, handler, schema in (
        (SERVICE_GET_PLAN, get_plan, GET_PLAN_SCHEMA),
        (SERVICE_GET_ROOM, get_room, GET_ROOM_SCHEMA),
        (SERVICE_GET_ITEMS, get_items, GET_ITEMS_SCHEMA),
        (SERVICE_LOCATE, locate, LOCATE_SCHEMA),
        (SERVICE_NEARBY, nearby, NEARBY_SCHEMA),
        (SERVICE_GET_LIGHTING_LAYOUT, get_lighting_layout, LIGHTING_LAYOUT_SCHEMA),
    ):
        hass.services.async_register(DOMAIN, name, _detached(handler), schema=schema, supports_response=SupportsResponse.ONLY)
    for name, handler, schema in (
        (SERVICE_SET_ITEM, set_item, SET_ITEM_SCHEMA),
        (SERVICE_REMOVE_ITEM, remove_item, REMOVE_ITEM_SCHEMA),
        (SERVICE_SET_ROOM, set_room, SET_ROOM_SCHEMA),
        (SERVICE_REMOVE_ROOM, remove_room, REMOVE_ROOM_SCHEMA),
        (SERVICE_IMPORT_PLAN, import_plan, IMPORT_PLAN_SCHEMA),
    ):
        async_register_admin_service(hass, DOMAIN, name, _detached(handler), schema, SupportsResponse.OPTIONAL)
