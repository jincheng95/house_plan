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

The Plan tab has two modes, picked above the plan. Each has its own tools.

| Mode | Use it to | Tools |
|---|---|---|
| **Floor plan** | Draw the rooms of a floor | Select, Room, Add part, Cut part, Door, Window, Measure |
| **Area plan** | Fit a room out | Select, Device, Furniture, LED strip, Zone, Door, Window, Measure |

Floor plan shows what stands in the rooms faintly and does not pick it. Area plan does not move or reshape rooms.

1. Open **House Plan**. On an empty plan, choose **Start from my Home Assistant areas**. You get one floor per Home Assistant floor and one rectangle per area.
2. In **Floor plan**, drag rooms into place. Drag a wall or a corner to reshape a room. Corners and walls snap to each other and to the grid; hold Alt to turn snapping off.
   - The **Room** tool makes a rectangle from a drag. For any other shape, click each corner and close on the first.
   - For an L or a U, select the room and drag a rectangle with **Cut part** or **Add part**. Hold Shift to swap the two.
   - A part added over the room next door takes that floor from it, so the two rooms never overlap.
   - Double-click a wall to add a corner to a room.
   - Every floor shares one frame, so a wall at the same X and Y on two floors stands one above the other. With no room selected, the floor's **Place on the plan** section moves the floor, turns it a quarter, draws another floor's outline under it with **Trace over**, and lines its top left corner up with that floor's.
   - For a staircase, place a **Stairs** item on the lower floor and set **Leads to**. Use **Cut part** on the room above to take the stairwell out of its floor.
   - For a built-in closet, place a **Closet** item against the wall, where it stands to the ceiling. For one that pushes out past the wall, add that part to the room with **Add part** first.
3. Select a room and type its exact width and depth in the inspector. Lengths show in metres, feet and inches, or inches. The unit button over the plan steps through them, and Settings has the same choice. It starts from your Home Assistant unit system.
4. Add a door or a window with the Door and Window tools. Hold on a wall and drag along it, and the opening runs from where you pressed to where you let go.
   - A wall is a line with no width. A room's size is the size of its floor, and every gap is measured to that line. The 3D view gives each wall the same depth, standing outside the room.
5. Switch to **Area plan** and pick the **Device** tool. It lists the Home Assistant devices that are not on the plan yet, by room. Pick a room above the plan to see only its area. The **Devices** tab can place a whole room at once.
   - A click beside a door, a window or a small item selects it, ahead of the room around it. The Door and Window tools select a door or window that is already under the click.
   - In Floor plan, click a room to select it and click it again to open it in Area plan.
   - An item placed or dragged near a wall sits flush on the wall. Hold Alt to place it freely.
   - Select an item to see its gap to each wall. Click a gap, type a length, and the item moves to match.
   - Each size, gap and height has a lock. A locked one keeps its value, and a change to another on the same line is taken up by the one left unlocked. With two of the three locked, the third cannot change until one is unlocked.
   - **Variant** on an item picks one of the products the house lists for that kind in `models.json`. A variant has its own size and drawing, and Generic is the kind's own.
   - In 3D, **Show the ceiling** in the view options draws each room's ceiling as a clear sheet. It shows by itself while a ceiling item is selected, and the item drags across it.
   - A **Multi-bulb ceiling light** holds two to five bulbs on one canopy. Its Bulbs section takes one light entity per bulb, and each bulb shows its own colour.
   - Two items can share one entity, such as two pendants on one switch. Place both and pick the same entity for each.
   - The rulers along the top and left edges count from the room's top left corner. They mark the pointer and shade the span of the item you place or select. The ruler button over the plan hides them.
6. Add furniture and anything else that is not in Home Assistant with the **Furniture** tool. The editor opens the view that suits the item, and you can switch view before you place it.

   | Item | Opens | Lands on |
   |---|---|---|
   | Large furniture and appliances | Plan, Floor layer | The floor |
   | Ceiling lights and fans | Plan, Ceiling layer | The room's ceiling |
   | Sinks, switches, sensors, cameras, mirrors and other small items | 3D | A wall, the floor or the top of furniture |

   - In 3D a preview follows the mouse. Click to place the item, or press Escape to cancel. On a touch screen, tap the spot.
   - Select an item in 3D, then drag it along its wall or surface. The upper knob sets its height and the round arrow turns it. Hold Alt to turn snapping off.
   - Click a distance or a height in 3D to type it.
   - For a sink in a vanity, place the vanity first, then click its top in 3D. The sink hangs in the top with its rim level.
   - Select a window in 3D to drag its lower and upper edges.
7. For an LED strip, use the LED strip tool. Hold and drag each straight run, starting at LED 0. Each run carries on from the end of the last. Let go on the first point to close the loop, or press Enter to finish.
   - **Run around the room** lays a selected strip around its room as a closed loop, from the corner nearest LED 0. **Turn it round** runs it the other way.
   - **Route** lists every point of the strip with its height. Give two points the same place and different heights for a run that climbs a wall, such as a strip up a room corner.
   - A new wall item starts with its back gap locked, a ceiling item with its ceiling gap and a floor item with its height. A copy does not move along a locked side.
   - A selected item that stands in another item, in a door's swing or through a wall shows red, and **Nearest free place** moves it clear. The plan lists every such warning with **Go to** and **Repair**.
   - What stands on a table or a chest moves and turns with it.
   - **Trace a picture** on a floor lays a photo or scan of a floor plan under the plan. Measure one known wall on it with the Measure tool to set its scale. The picture stays in the browser.
   - **Furniture packs.** Put a pack in the `home3d-pack` format (version 2) into `house_plan/packs/` in the Home Assistant configuration folder and restart. Its items show up under **Variant** on the kind they suit, drawn from the pack's own parts in the plan and in 3D. **Settings → Furniture packs** lists each pack with its publisher and licence.
   - **Settings → Restore points** lists the last 30 saved plans. Restoring one saves it as the plan.
   - **Cover** says how the LEDs meet the room. Bare shows each LED, a diffuser shows one even line, and a recessed strip, as in a drop ceiling, shows only its glow.
   - **First LED** is the number the controller gives the strip's first LED. Draw a second strip for a run on another output of the same controller, and start it where the first one ends.
   - Enter its LED count, then add a segment for each run of LEDs with its name, first LED and end. A selected strip shows each segment's name and LEDs on the plan.
   - A shower fills the room's height, and its Shape sets which wall the head hangs from. A glass screen is an item of its own.
8. Press **Save**.

| Tab | Use |
|---|---|
| Plan | The editor. Switch between **Plan** and **3D**, and between the **Floor** and **Ceiling** layers. Show the whole house, one floor or one room. **Live edit**, beside Save, shows real device states while you edit. A click selects a device, and **Open in Home Assistant** beside the plan opens its dialog. |
| Devices | Which Home Assistant devices are placed, and where. |
| Settings | Floors, heights, grid, import and export. |

The address can name the view: `?view=3d&floor=<name or id>&room=<name or area>&layer=ceiling`. Press `?` in the Plan tab for the keyboard shortcuts.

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

1. Add an entry to `custom_components/house_plan/catalogue.json`: id, label, category, default size, how it is mounted, and for a light its pattern. `place` says how the editor places it (`floor`, `ceiling` or `free`) and follows `mount` when left out. `shapes` lists the outlines an item may take.
2. Add a drawing with the same `symbol` name under `frontend/symbols/`. It receives the item and its state and returns SVG drawn in millimetres. `top` is the plan view and `solid` is the 3D body, built with the shapes in `symbols/iso.js`. Add `thumb` where the plan view makes a poor palette picture.

## Adding your own products

The package lists kinds only. A house lists the products it owns in its own config folder, so they survive an update and stay private.

1. Create `<config>/house_plan/models.json`, a list of `{"names": [...], "kind": "...", "size": [width, depth, height], "drawing": "..."}`. `names` are the model names Home Assistant reports for the device. Sizes are millimetres. `drawing` is optional.
2. To give a product its own look, create `<config>/house_plan/models.js` beside it. Its default export takes the drawing helpers and returns drawings by name, each with `top`, `solid` or both. The kind's drawing stands in for the part a product leaves out.

```js
export default function drawings(kit) {
  const { g, circle } = kit;
  return { round_fan: { top: (item) => g(null, circle(0, 0, item.size[0] / 2, "hp-b")) } };
}
```

Both files are read when the integration loads. An item whose `model` matches a name takes the product's size when it is added and its drawing from then on.

## Licence

MIT
