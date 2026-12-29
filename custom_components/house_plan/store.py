"""The plan in Home Assistant storage, its single source of truth.

A commit validates the whole plan, raises its revision by one, saves it, fires
`house_plan_updated` and calls the listeners. Commits run one at a time.
Listeners belong to a hub that lasts the whole Home Assistant run, so they
outlast a reload of the config entry.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from functools import partial
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util
from homeassistant.util.hass_dict import HassKey

from .const import DOMAIN, EVENT_UPDATED, HISTORY_KEY, HISTORY_LIMIT, STORAGE_KEY, STORAGE_MINOR_VERSION, STORAGE_VERSION
from .model import Issue, Plan, PlanError, Validation, validate
from .resolve import PlanIndex

type Listener = Callable[[int, list[str]], None]
type Edit = Callable[[dict[str, Any]], Any]


class PlanChanged(PlanError):
    """The plan changed after the revision the caller last read."""

    def __init__(self, expected: int, current: int) -> None:
        super().__init__([Issue("revision", f"the plan is at revision {current}, not {expected}; read it again")])


def migrate(old_major: int, old_minor: int, data: dict[str, Any]) -> dict[str, Any]:
    """Bring stored data of an older layout up to the current one. Layout 1.1 is the first."""
    return data


class _PlanStorage(Store[dict[str, Any]]):
    async def _async_migrate_func(self, old_major_version: int, old_minor_version: int, old_data: dict[str, Any]) -> dict[str, Any]:
        return migrate(old_major_version, old_minor_version, old_data)


def changed_floors(old: dict[str, Any], new: dict[str, Any]) -> list[str]:
    """The ids of floors that were added, removed or edited. A settings change touches every floor."""
    before = {floor["id"]: floor for floor in old["floors"]}
    after = {floor["id"]: floor for floor in new["floors"]}
    if old["settings"] != new["settings"]:
        return list(before | after)
    return [floor_id for floor_id in before | after if before.get(floor_id) != after.get(floor_id)]


class PlanHub:
    """The listeners and the store in use."""

    def __init__(self) -> None:
        self.store: PlanStore | None = None
        self._listeners: list[Listener] = []

    @callback
    def async_add_listener(self, listener: Listener) -> Callable[[], None]:
        """Call `listener(revision, changed floor ids)` after every commit and every load. Returns the remover."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)

    @callback
    def async_publish(self, revision: int, floors: list[str]) -> None:
        """Tell every listener."""
        for listener in list(self._listeners):
            listener(revision, floors)

    @callback
    def async_attach(self, store: PlanStore) -> None:
        """Make `store` the one in use and tell every listener that all of its floors changed."""
        self.store = store
        self.async_publish(store.revision, [floor["id"] for floor in store.data["floors"]])


DATA_HUB: HassKey[PlanHub] = HassKey(f"{DOMAIN}_hub")


@callback
def async_get_hub(hass: HomeAssistant) -> PlanHub:
    """The hub of this Home Assistant run."""
    return hass.data.setdefault(DATA_HUB, PlanHub())


@callback
def async_loaded_store(hass: HomeAssistant) -> PlanStore | None:
    """The plan store of the loaded config entry, or None."""
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    return entries[0].runtime_data if entries else None


class PlanStore:
    """The loaded plan plus its persistence.

    `plan` is the typed plan, `data` the same plan as plain dicts and `index`
    the lookups over `data`. All three are replaced together.
    """

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store = _PlanStorage(hass, STORAGE_VERSION, STORAGE_KEY, minor_version=STORAGE_MINOR_VERSION)
        self._history: Store[dict[str, Any]] = Store(hass, 1, HISTORY_KEY)
        self._points: list[dict[str, Any]] = []
        self._lock = asyncio.Lock()
        self._hub = async_get_hub(hass)
        self._swap(Plan(), Plan().to_dict())

    @property
    def revision(self) -> int:
        """The number of the last commit."""
        return self.plan.revision

    @callback
    def async_add_listener(self, listener: Listener) -> Callable[[], None]:
        """Call `listener(revision, changed floor ids)` after every commit and every load. Returns the remover."""
        return self._hub.async_add_listener(listener)

    async def async_load(self) -> None:
        """Load and validate the stored plan. An empty store gives an empty plan.

        Raises `PlanError` when the stored data fails validation.
        """
        raw = await self._store.async_load()
        if raw is not None:
            plan, data, _ = await self._check(raw)
            self._swap(plan, data)
        self._points = list((await self._history.async_load() or {}).get("points", []))

    async def async_remove(self) -> None:
        """Delete the stored plan and its restore points."""
        await self._store.async_remove()
        await self._history.async_remove()

    def restore_points(self) -> list[dict[str, Any]]:
        """The plans that earlier commits replaced, newest first, without the plans themselves."""
        return [
            {
                "revision": point["revision"],
                "saved_at": point["saved_at"],
                "floors": len(point["plan"]["floors"]),
                "rooms": sum(len(floor["rooms"]) for floor in point["plan"]["floors"]),
                "items": sum(len(floor["items"]) for floor in point["plan"]["floors"]),
            }
            for point in reversed(self._points)
        ]

    async def async_restore(self, revision: int) -> int:
        """Store the plan a restore point holds as a new commit. Returns the new revision.

        The plan it replaces becomes a restore point itself. Raises `KeyError`
        for a revision with no restore point.
        """
        async with self._lock:
            point = next((entry for entry in self._points if entry["revision"] == revision), None)
            if point is None:
                raise KeyError(revision)
            await self._commit(point["plan"], None)
            return self.revision

    async def async_commit(self, raw: dict[str, Any], expected: int | None = None) -> int:
        """Validate and store a whole plan. Returns the new revision.

        With `expected`, a plan whose revision has moved on raises
        `PlanChanged`. The revision inside `raw` is ignored.
        """
        async with self._lock:
            await self._commit(raw, expected)
            return self.revision

    async def async_import(self, raw: dict[str, Any]) -> Validation:
        """Validate and store a whole plan. Returns the check, with its warnings and the stored form."""
        async with self._lock:
            return await self._commit(raw, None, warn=True)

    async def async_edit(self, edit: Edit) -> tuple[Any, int]:
        """Change one thing: run `edit` on a copy of the plan, then commit it.

        Returns what `edit` returned and the new revision. Edits queue behind
        each other, so each one sees the plan the last one stored.
        """
        async with self._lock:
            draft = self.plan.to_dict()
            result = edit(draft)
            await self._commit(draft, None)
            return result, self.revision

    async def _check(self, raw: dict[str, Any], *, warn: bool = False) -> tuple[Plan, dict[str, Any], Validation]:
        result = await self.hass.async_add_executor_job(partial(validate, warn=warn), raw)
        if result.plan is None or result.data is None:
            raise PlanError(result.errors)
        return result.plan, result.data, result

    async def _commit(self, raw: dict[str, Any], expected: int | None, *, warn: bool = False) -> Validation:
        """Check, save, then swap. A plan that fails the check or the save changes nothing."""
        if expected is not None and expected != self.revision:
            raise PlanChanged(expected, self.revision)
        plan, data, result = await self._check(raw, warn=warn)
        plan.revision = data["revision"] = self.revision + 1
        await self._store.async_save(data)
        old = self.data
        if old["floors"]:
            self._points = [*self._points, {"revision": old["revision"], "saved_at": dt_util.utcnow().isoformat(), "plan": old}][-HISTORY_LIMIT:]
            await self._history.async_save({"points": self._points})
        self._swap(plan, data)
        floors = changed_floors(old, data)
        self.hass.bus.async_fire(EVENT_UPDATED, {"revision": self.revision, "floors": floors})
        self._hub.async_publish(self.revision, floors)
        return result

    def _swap(self, plan: Plan, data: dict[str, Any]) -> None:
        self.plan = plan
        self.data = data
        self.index = PlanIndex(data)
