"""Sidebar panel and Lovelace card: the static frontend files and where they load.

The files are served under a path that carries the integration version, so
a new version loads fresh modules, relative imports included. Within one
version the browser may cache them for long.
"""

from __future__ import annotations

from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant, callback
from homeassistant.loader import async_get_integration

from . import catalogue
from .const import DOMAIN, TITLE

PANEL_PATH = "house-plan"
WEBCOMPONENT = "house-plan-panel"
CARD = "house-plan-card"
SIDEBAR_ICON = "mdi:floor-plan"
STATIC_ROOT = f"/{DOMAIN}_panel"
FRONTEND_DIR = Path(__file__).parent / "frontend"
DATA_STATIC = f"{DOMAIN}_static_paths"
DATA_CARD_URL = f"{DOMAIN}_card_url"
DATA_DRAWINGS_URL = f"{DOMAIN}_drawings_url"
LOCAL_ROOT = f"/{DOMAIN}_local"


async def async_load_local(hass: HomeAssistant) -> None:
    """Read the house's own products and serve their drawings, when it has any."""
    folder = Path(hass.config.path(DOMAIN))
    stamp = await hass.async_add_executor_job(catalogue.read_local, folder)
    if stamp is None:
        hass.data.pop(DATA_DRAWINGS_URL, None)
        return
    url = f"{LOCAL_ROOT}/{catalogue.LOCAL_DRAWINGS}"
    served: set[str] = hass.data.setdefault(DATA_STATIC, set())
    if url not in served:
        await hass.http.async_register_static_paths([StaticPathConfig(url, str(folder / catalogue.LOCAL_DRAWINGS), cache_headers=False)])
        served.add(url)
    hass.data[DATA_DRAWINGS_URL] = f"{url}?v={stamp}"


async def async_register_panel(hass: HomeAssistant) -> str:
    """Serve the frontend once per run, add the panel and load the card on every dashboard. Returns the panel's module URL."""
    version = str((await async_get_integration(hass, DOMAIN)).version)
    base = f"{STATIC_ROOT}/{version}"
    served: set[str] = hass.data.setdefault(DATA_STATIC, set())
    if base not in served:
        await hass.http.async_register_static_paths([StaticPathConfig(base, str(FRONTEND_DIR), cache_headers=True)])
        served.add(base)
    module_url = f"{base}/panel.js"
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_PATH,
        webcomponent_name=WEBCOMPONENT,
        sidebar_title=TITLE,
        sidebar_icon=SIDEBAR_ICON,
        module_url=module_url,
        require_admin=True,
        config={"version": version},
    )
    card_url = f"{base}/card.js"
    frontend.add_extra_js_url(hass, card_url)
    hass.data[DATA_CARD_URL] = card_url
    return module_url


@callback
def async_unregister_panel(hass: HomeAssistant) -> None:
    """Take the panel out of the sidebar and stop loading the card. The static path stays until restart."""
    frontend.async_remove_panel(hass, PANEL_PATH, warn_if_unknown=False)
    if (card_url := hass.data.pop(DATA_CARD_URL, None)) is not None:
        frontend.remove_extra_js_url(hass, card_url)
