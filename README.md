# House Plan

A Home Assistant custom integration that holds a 3D plan of your house and draws it with live device states.

- Draw each floor as a set of rooms. Rooms link to Home Assistant areas, floors to Home Assistant floors.
- Place devices, furniture and appliances with a position, a height off the floor, a rotation and a size.
- Every kind of item has an SVG drawing that shows its state. Lights cast pools and cones in their own colour, doors swing open, appliances show when they run.
- Other integrations and automations can read and change the plan through services, websocket commands and a Python API.

The plan is indoor only. It is a rough model for smart-home use, not an architectural drawing.

## Install

1. In the Marketplace (HACS), add `https://github.com/jincheng95/house_plan` as a custom repository of type Integration.
2. Download House Plan and restart Home Assistant.
3. Go to Settings → Devices & services → Add integration → House Plan.

A **House Plan** entry appears in the sidebar for admin users.

## Draw your house

1. Open **House Plan**. On an empty plan, choose **Start from my Home Assistant areas**. You get one floor per Home Assistant floor and one rectangle per area.
2. Drag rooms into place. Drag a wall or a corner to reshape a room. Corners and walls snap to each other and to the grid; hold Alt to turn snapping off.
3. Select a room and type its exact width and depth in the inspector. Lengths follow your unit system (metres, or feet and inches).
4. Add doors and windows with the Door and Window tools by clicking a wall.
5. On the **Devices** tab, choose **Place all in this room** for each area, then drag each device to where it really is.
6. Add furniture from the Item palette. Set the height off the floor in the inspector.
7. For an LED strip, use the LED strip tool and click along its route. Enter its LED count so each LED has a position.
8. Press **Save**.

| Tab | Use |
|---|---|
| Plan | The 2D editor. **Live** shows real device states; a tap on a device then opens its Home Assistant dialog. |
| 3D | The whole house or one floor from any side. Tilt, pull floors apart, cut away the near walls. |
| Devices | Which Home Assistant devices are placed, and where. |
| Settings | Floors, heights, grid, import and export. |

## Dashboard card

```yaml
type: custom:house-plan-card
area: living_room   # one room; or `floor: <floor id>` for a whole floor
view: 2d            # or 3d
live: true
tap: more-info      # or none
```

## Units and axes

- Lengths are whole millimetres. Angles are degrees.
- All floors share one frame, so they line up. `x` grows to the right and `y` grows down the screen. `z` grows upward from the floor's own finished floor.
- An item's `position` is the centre of its footprint and the height of its underside.
- A light's `tilt` is measured from straight down: 0 points down, 90 is level, 180 points up.

## Services

Every service returns a response. The services that change the plan are for admin users, automations and other integrations.

| Service | Use |
|---|---|
| `house_plan.get_plan` | The whole plan or one floor. `resolved: true` adds walls, room sizes and each item's room. |
| `house_plan.get_room` | One room by `area_id` or `room_id`: outline, size, walls, openings, zones, items, neighbouring rooms. |
| `house_plan.get_items` | Items filtered by area, floor, kind, category or entity. |
| `house_plan.locate` | Where an entity or device is: floor, room, zone, position, and its position inside the room as fractions. |
| `house_plan.nearby` | Items near an entity or a point, sorted by distance. |
| `house_plan.get_lighting_layout` | Every light in a room in one frame: position, aim, beam, the wall it is mounted on, and strip route with LED spacing. Each pair of lights has its distance, the gap between their shapes and whether a straight line joins them. Furniture comes along, with seats marked. `include_neighbours: true` adds the lights of the rooms a door or archway joins to this one. Made for lighting designers. |
| `house_plan.set_item` | Create or change one item. With only an `entity_id`, the kind, room and size are worked out. |
| `house_plan.remove_item` | Remove one item. |
| `house_plan.set_room` | Create or change one room. |
| `house_plan.remove_room` | Remove one room. Its items stay on the floor. |
| `house_plan.import_plan` | Replace the plan. `dry_run: true` only checks it. |

```yaml
action: house_plan.get_lighting_layout
data:
  area_id: living_room
response_variable: layout
```

## For other integrations

```python
from custom_components.house_plan import api

where = api.locate_entity(hass, "light.sample_lamp")
lights = api.lighting_layout(hass, "living_room")
remove = api.async_listen(hass, lambda revision, floors: ...)
```

The bus event `house_plan_updated` fires after every change with `revision` and the ids of the floors that changed.

Websocket commands, for frontends:

| Command | Use |
|---|---|
| `house_plan/plan/get` | The plan and its revision. |
| `house_plan/plan/subscribe` | The plan now and after every change. |
| `house_plan/plan/save` | Store a plan (admin). Refused with `plan_changed` when the revision is stale. |
| `house_plan/plan/validate` | Check a plan without storing it (admin). |
| `house_plan/catalogue/get` | The list of item kinds. |
| `house_plan/suggest` | The best kinds for a list of entities (admin). |

## Adding a kind of item

1. Add an entry to `custom_components/house_plan/catalogue.json`: id, label, category, default size, how it is mounted, and for a light its pattern.
2. Add a drawing with the same `symbol` name under `frontend/symbols/`. It receives the item and its state and returns SVG drawn in millimetres.

## Licence

MIT
