"""Constants for the house_plan integration."""

from __future__ import annotations

from typing import Final

DOMAIN: Final = "house_plan"
TITLE: Final = "House Plan"

STORAGE_KEY: Final = f"{DOMAIN}.plan"
HISTORY_KEY: Final = f"{DOMAIN}.history"
HISTORY_LIMIT: Final = 30
STORAGE_VERSION: Final = 1
STORAGE_MINOR_VERSION: Final = 1

SCHEMA: Final = 1

EVENT_UPDATED: Final = f"{DOMAIN}_updated"

# Plan settings a new plan starts with. Lengths are millimetres.

DEFAULT_NORTH: Final = 0
DEFAULT_GRID: Final = 50
DEFAULT_WALL_THICKNESS: Final = 115
DEFAULT_CEILING_HEIGHT: Final = 2440

OPENING_KINDS: Final = ("door", "window", "archway")
OPENING_WINDOW: Final = "window"
VIA_STAIRS: Final = "stairs"

# Furniture people sit or lie on. A lighting layout marks these as seats.

SEAT_KINDS: Final = ("furniture.sofa", "furniture.sectional", "furniture.armchair", "furniture.chair", "furniture.bed")
LIGHT_PATTERNS: Final = ("omni", "spot", "flood", "strip", "glow")
CATEGORY_LIGHTING: Final = "lighting"

# The categories a lighting layout lists as furniture: what the light falls on and around.

CATEGORIES_FURNITURE: Final = ("furniture", "fixture", "structure")

# Default height and sill of an opening, by kind.

OPENING_HEIGHT: Final = {"door": 2030, "window": 1200, "archway": 2030}
OPENING_SILL: Final = {"door": 0, "window": 900, "archway": 0}

# Id prefixes, by record type.

PREFIX_FLOOR: Final = "f_"
PREFIX_ROOM: Final = "r_"
PREFIX_ZONE: Final = "z_"
PREFIX_OPENING: Final = "o_"
PREFIX_ITEM: Final = "i_"

SERVICE_GET_PLAN: Final = "get_plan"
SERVICE_GET_ROOM: Final = "get_room"
SERVICE_GET_ITEMS: Final = "get_items"
SERVICE_LOCATE: Final = "locate"
SERVICE_NEARBY: Final = "nearby"
SERVICE_GET_LIGHTING_LAYOUT: Final = "get_lighting_layout"
SERVICE_SET_ITEM: Final = "set_item"
SERVICE_REMOVE_ITEM: Final = "remove_item"
SERVICE_SET_ROOM: Final = "set_room"
SERVICE_REMOVE_ROOM: Final = "remove_room"
SERVICE_IMPORT_PLAN: Final = "import_plan"
