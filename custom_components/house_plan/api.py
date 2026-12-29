"""The Python surface for other integrations.

Each reader returns a JSON-plain copy built from the loaded plan, and None or
an empty list when House Plan is not loaded. To change the plan, call
the `set_item` and `set_room` services.
"""

from __future__ import annotations

from collections.abc import Callable
from copy import deepcopy
from typing import Any

from homeassistant.core import HomeAssistant, callback

from . import resolve
from .store import PlanStore, async_get_hub, async_loaded_store


@callback
def async_get_store(hass: HomeAssistant) -> PlanStore | None:
    """The plan store of the loaded config entry, or None. Its `data` is the live plan, so read it and never change it."""
    return async_loaded_store(hass)


@callback
def locate_entity(hass: HomeAssistant, entity_id: str) -> dict[str, Any] | None:
    """Where an entity is: floor, room, zone, position and room-relative position. None when it is not placed."""
    store = async_loaded_store(hass)
    return None if store is None else deepcopy(resolve.locate(store.data, store.index, entity_id=entity_id))


@callback
def items_in_area(hass: HomeAssistant, area_id: str) -> list[dict[str, Any]]:
    """Every item in the rooms linked to an area, with room, zone and height."""
    store = async_loaded_store(hass)
    return [] if store is None else deepcopy(resolve.items(store.data, area_id=area_id))


@callback
def lighting_layout(hass: HomeAssistant, area_id: str, *, include_neighbours: bool = False) -> dict[str, Any] | None:
    """Every light in an area's room in one frame, as `get_lighting_layout` returns it. None for an unknown area.

    `include_neighbours` adds the lights of the rooms a door or archway joins to this one.
    """
    store = async_loaded_store(hass)
    layout = None if store is None else deepcopy(resolve.lighting_layout(store.data, area_id, include_neighbours=include_neighbours))
    return None if layout is None else resolve.with_capabilities(hass, layout)


@callback
def async_listen(hass: HomeAssistant, listener: Callable[[int, list[str]], None]) -> Callable[[], None]:
    """Call `listener(revision, changed floor ids)` after every commit. Returns the remover.

    The listener outlasts a reload of House Plan. Each time the plan loads it
    is called with every floor id.
    """
    return async_get_hub(hass).async_add_listener(listener)
