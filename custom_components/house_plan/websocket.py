"""Websocket API for the panel and the card. Reading is open to any user; changing the plan is admin-only."""

from __future__ import annotations

from typing import Any

import probatio

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv

from . import catalogue, resolve
from .const import DOMAIN
from .model import PlanError, validate
from .panel import DATA_DRAWINGS_URL
from .store import PlanChanged, PlanStore, async_get_hub, async_loaded_store

ERR_NOT_LOADED = "not_loaded"
ERR_INVALID = "invalid_format"
ERR_CHANGED = "plan_changed"

SUGGESTIONS = 3


def _store(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> PlanStore | None:
    store = async_loaded_store(hass)
    if store is None:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "House Plan is not loaded")
    return store


def _snapshot(store: PlanStore) -> dict[str, Any]:
    return {"plan": store.data, "revision": store.revision}


@callback
def async_setup_websocket(hass: HomeAssistant) -> None:
    """Register every command."""
    for handler in (ws_plan_get, ws_plan_save, ws_plan_subscribe, ws_plan_validate, ws_catalogue_get, ws_suggest, ws_history_list, ws_history_restore):
        websocket_api.async_register_command(hass, handler)


@websocket_api.websocket_command({probatio.Required("type"): f"{DOMAIN}/plan/get"})
@callback
def ws_plan_get(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The plan and its revision."""
    if (store := _store(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], _snapshot(store))


@websocket_api.websocket_command({probatio.Required("type"): f"{DOMAIN}/plan/save", probatio.Required("plan"): dict, probatio.Required("revision"): int})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_plan_save(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Validate and store a whole plan. `revision` is the one the caller last read."""
    if (store := _store(hass, connection, msg)) is None:
        return
    try:
        revision = await store.async_commit(msg["plan"], msg["revision"])
    except PlanChanged as err:
        connection.send_error(msg["id"], ERR_CHANGED, err.message)
        return
    except PlanError as err:
        connection.send_error(msg["id"], ERR_INVALID, str(err))
        return
    connection.send_result(msg["id"], {"revision": revision})


@websocket_api.websocket_command({probatio.Required("type"): f"{DOMAIN}/history/list"})
@callback
def ws_history_list(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The restore points, newest first."""
    if (store := _store(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], {"points": store.restore_points()})


@websocket_api.websocket_command({probatio.Required("type"): f"{DOMAIN}/history/restore", probatio.Required("revision"): int})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_history_restore(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Store a restore point's plan as a new commit."""
    if (store := _store(hass, connection, msg)) is None:
        return
    try:
        revision = await store.async_restore(msg["revision"])
    except KeyError:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "No restore point has that revision")
        return
    except PlanError as err:
        connection.send_error(msg["id"], ERR_INVALID, str(err))
        return
    connection.send_result(msg["id"], {"revision": revision})


@websocket_api.websocket_command({probatio.Required("type"): f"{DOMAIN}/plan/subscribe"})
@callback
def ws_plan_subscribe(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The plan and its revision, now, after each commit and after each reload.

    The subscription hangs on the hub and reads the store in use at the time,
    so it carries on when a reload replaces the store.
    """
    if (store := _store(hass, connection, msg)) is None:
        return
    hub = async_get_hub(hass)

    @callback
    def forward(revision: int, floors: list[str]) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], {**_snapshot(hub.store), "floors": floors}))

    connection.subscriptions[msg["id"]] = hub.async_add_listener(forward)
    connection.send_result(msg["id"])
    connection.send_message(websocket_api.event_message(msg["id"], _snapshot(store)))


@websocket_api.websocket_command({probatio.Required("type"): f"{DOMAIN}/plan/validate", probatio.Required("plan"): dict})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_plan_validate(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Errors and warnings for a plan, and its stored form under `plan` when it has no errors. Nothing is stored."""
    result = await hass.async_add_executor_job(validate, msg["plan"])
    connection.send_result(msg["id"], result.as_dict())


@websocket_api.websocket_command({probatio.Required("type"): f"{DOMAIN}/catalogue/get"})
@callback
def ws_catalogue_get(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The item catalogue, with the address of the house's own drawings. It answers even with no plan loaded."""
    connection.send_result(msg["id"], {**catalogue.CATALOGUE, "drawings": hass.data.get(DATA_DRAWINGS_URL)})


@websocket_api.websocket_command({probatio.Required("type"): f"{DOMAIN}/suggest", probatio.Required("entity_ids"): [cv.entity_id]})
@websocket_api.require_admin
@callback
def ws_suggest(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """For each entity: the best kinds, its name, device and area, and the room and item it already has."""
    if (store := _store(hass, connection, msg)) is None:
        return
    result = {}
    for entity_id in msg["entity_ids"]:
        facts = resolve.entity_facts(hass, entity_id)
        room = store.index.room_of_area(facts["area_id"])
        placed = store.index.find_item(entity_id=entity_id)
        result[entity_id] = {
            "kinds": resolve.suggest_kinds(facts, SUGGESTIONS),
            "name": facts["name"],
            "model": facts["model"],
            "device_id": facts["device_id"],
            "area_id": facts["area_id"],
            "floor_id": None if room is None else room[0]["id"],
            "room_id": None if room is None else room[1]["id"],
            "item_id": None if placed is None else placed[1]["id"],
        }
    connection.send_result(msg["id"], {"suggestions": result})
