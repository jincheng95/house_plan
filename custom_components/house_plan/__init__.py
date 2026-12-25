"""House Plan: a 3D plan of the house, linked to Home Assistant floors, areas, devices and entities."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN
from .model import PlanError
from .panel import async_load_local, async_register_panel, async_unregister_panel
from .services import async_setup_services
from .store import PlanStore, async_get_hub
from .websocket import async_setup_websocket

type HousePlanConfigEntry = ConfigEntry[PlanStore]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

ISSUE_CORRUPT = "corrupt_plan"


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register services and websocket commands once per Home Assistant run."""
    async_setup_services(hass)
    async_setup_websocket(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: HousePlanConfigEntry) -> bool:
    """Load the plan and the house's own products, add the panel and the card, then hand the plan to the listeners.

    A stored plan that fails validation stops the setup and raises a repair
    issue that names the failing record.
    """
    store = PlanStore(hass)
    try:
        await store.async_load()
    except PlanError as err:
        ir.async_create_issue(
            hass,
            DOMAIN,
            ISSUE_CORRUPT,
            is_fixable=False,
            severity=ir.IssueSeverity.ERROR,
            translation_key=ISSUE_CORRUPT,
            translation_placeholders={"error": str(err)},
        )
        raise ConfigEntryError(translation_domain=DOMAIN, translation_key=ISSUE_CORRUPT, translation_placeholders={"error": str(err)}) from err
    ir.async_delete_issue(hass, DOMAIN, ISSUE_CORRUPT)
    entry.runtime_data = store
    await async_load_local(hass)
    await async_register_panel(hass)
    async_get_hub(hass).async_attach(store)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: HousePlanConfigEntry) -> bool:
    """Remove the panel and the card. Services and websocket commands stay and answer `not_loaded`."""
    async_unregister_panel(hass)
    return True


async def async_remove_entry(hass: HomeAssistant, entry: HousePlanConfigEntry) -> None:
    """Delete the stored plan with the entry."""
    await PlanStore(hass).async_remove()
