"""Diagnostics: the size and shape of the plan, with no names, ids or entities."""

from __future__ import annotations

from collections import Counter
from typing import Any

from homeassistant.core import HomeAssistant

from . import HousePlanConfigEntry
from .catalogue import category
from .const import STORAGE_MINOR_VERSION, STORAGE_VERSION
from .model import warnings


async def async_get_config_entry_diagnostics(hass: HomeAssistant, entry: HousePlanConfigEntry) -> dict[str, Any]:
    """Record the store version, revision, settings, counts per floor and the warning count."""
    store = entry.runtime_data
    data = store.data
    return {
        "store_version": f"{STORAGE_VERSION}.{STORAGE_MINOR_VERSION}",
        "revision": store.revision,
        "settings": data["settings"],
        "floors": [
            {
                "level": floor["level"],
                "linked_to_ha_floor": floor["ha_floor_id"] is not None,
                "rooms": len(floor["rooms"]),
                "rooms_with_area": sum(room["area_id"] is not None for room in floor["rooms"]),
                "zones": sum(len(room["zones"]) for room in floor["rooms"]),
                "openings": dict(Counter(opening["kind"] for opening in floor["openings"])),
                "items": dict(Counter(category(item["kind"]) for item in floor["items"])),
                "items_with_entity": sum(item["entity_id"] is not None for item in floor["items"]),
                "strips": sum(item["strip"] is not None for item in floor["items"]),
            }
            for floor in data["floors"]
        ],
        "warnings": len(await hass.async_add_executor_job(warnings, data)),
    }
