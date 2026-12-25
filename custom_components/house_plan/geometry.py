"""Pure plan geometry. Lengths are millimetres, angles are degrees.

Every function takes plain lists and dicts in the stored plan shape, so the
frontend's `lib/geometry.js` can mirror it line by line. A point within
half a millimetre of a polygon's edge counts as inside.
"""

from __future__ import annotations

from math import cos, gcd, hypot, radians, sin
from typing import Any

type Point = list[int] | tuple[int, int]
type Polygon = list[Point]

# A point this close to a polygon's edge counts as inside it.

EDGE_REACH = 0.5

# An opening belongs to a room whose edge passes this close to its midpoint.

OPENING_REACH = 150

# Two directions count as parallel below this sine of the angle between them.

PARALLEL_SINE = 0.05

# Rooms overlap when they share more floor than this, in mm².

OVERLAP_SLIVER = 50_000


# --- Points and segments ---------------------------------------------------------


def whole(values: list[float]) -> list[int]:
    """The values rounded to whole millimetres."""
    return [round(v) for v in values]


def distance(a: list[float], b: list[float]) -> float:
    """The straight-line distance between two points of the same dimension."""
    return sum((p - q) ** 2 for p, q in zip(a, b, strict=True)) ** 0.5


def distance_to_segment(pt: Point, a: Point, b: Point) -> float:
    """The shortest distance from a point to the segment a-b."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    length2 = dx * dx + dy * dy
    if length2 == 0:
        return hypot(pt[0] - a[0], pt[1] - a[1])
    t = max(0.0, min(1.0, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / length2))
    return hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy))


def _cross(o: Point, a: Point, b: Point) -> float:
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def _on_segment(pt: Point, a: Point, b: Point) -> bool:
    """True when a point known to be on the line a-b lies between a and b."""
    return min(a[0], b[0]) <= pt[0] <= max(a[0], b[0]) and min(a[1], b[1]) <= pt[1] <= max(a[1], b[1])


def segments_touch(a: Point, b: Point, c: Point, d: Point) -> bool:
    """True when segments a-b and c-d share at least one point."""
    d1, d2 = _cross(c, d, a), _cross(c, d, b)
    d3, d4 = _cross(a, b, c), _cross(a, b, d)
    if ((d1 > 0) != (d2 > 0)) and d1 != 0 and d2 != 0 and ((d3 > 0) != (d4 > 0)) and d3 != 0 and d4 != 0:
        return True
    return (
        (d1 == 0 and _on_segment(a, c, d))
        or (d2 == 0 and _on_segment(b, c, d))
        or (d3 == 0 and _on_segment(c, a, b))
        or (d4 == 0 and _on_segment(d, a, b))
    )


# --- Polygons --------------------------------------------------------------------


def polygon_area(polygon: Polygon) -> float:
    """The area in mm², positive for either winding."""
    total = 0
    for i, (x1, y1) in enumerate(polygon):
        x2, y2 = polygon[(i + 1) % len(polygon)]
        total += x1 * y2 - x2 * y1
    return abs(total) / 2


def centroid(polygon: Polygon) -> list[int]:
    """The centre of area, rounded to whole millimetres. A flat polygon gives the mean of its points."""
    twice_area = cx = cy = 0
    for i, (x1, y1) in enumerate(polygon):
        x2, y2 = polygon[(i + 1) % len(polygon)]
        step = x1 * y2 - x2 * y1
        twice_area += step
        cx += (x1 + x2) * step
        cy += (y1 + y2) * step
    if twice_area == 0:
        return [round(sum(p[0] for p in polygon) / len(polygon)), round(sum(p[1] for p in polygon) / len(polygon))]
    return [round(cx / (3 * twice_area)), round(cy / (3 * twice_area))]


def bbox(points: list[Any]) -> dict[str, int]:
    """The box around the points as `{x, y, w, h}`. Extra coordinates are ignored."""
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return {"x": min(xs), "y": min(ys), "w": max(xs) - min(xs), "h": max(ys) - min(ys)}


def point_in_polygon(pt: Point, polygon: Polygon) -> bool:
    """True when the point is inside the polygon or within half a millimetre of its edge."""
    x, y = pt[0], pt[1]
    inside = False
    for a, b in _edges(polygon):
        if distance_to_segment(pt, a, b) <= EDGE_REACH:
            return True
        if (a[1] > y) != (b[1] > y) and x < a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]):
            inside = not inside
    return inside


def in_line(points: list[Point]) -> bool:
    """True when every point lies on the line through the first two."""
    return all(_cross(points[0], points[1], p) == 0 for p in points[2:])


def _row_spans(polygon: Polygon, y: float) -> list[tuple[float, float]]:
    """The x ranges inside the polygon along the horizontal line at y."""
    hits = sorted(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]) for a, b in _edges(polygon) if (a[1] > y) != (b[1] > y))
    return list(zip(hits[::2], hits[1::2], strict=False))


def interior_point(polygon: Polygon) -> list[int]:
    """A whole-millimetre point inside the polygon.

    The centroid is used when it is inside. A U- or L-shaped polygon can leave
    it outside, so the next tries are the middles of the stretches a
    horizontal line cuts through the polygon, widest first, at a half, a
    quarter and three quarters of its height. Each try is checked with
    `point_in_polygon`. A polygon too thin to hold any of them gives the
    centroid.
    """
    middle = centroid(polygon)
    box = bbox(polygon)
    tries = [middle]
    for share in (0.5, 0.25, 0.75):
        y = box["y"] + round(box["h"] * share)
        tries += [[round((lo + hi) / 2), y] for lo, hi in sorted(_row_spans(polygon, y), key=lambda span: span[0] - span[1])]
    return next((point for point in tries if point_in_polygon(point, polygon)), middle)


def is_simple(polygon: Polygon) -> bool:
    """True when no two edges meet, other than neighbours at their shared corner."""
    n = len(polygon)
    for i in range(n):
        a, b = polygon[i], polygon[(i + 1) % n]
        for j in range(i + 1, n):
            c, d = polygon[j], polygon[(j + 1) % n]
            if j == i + 1 or (i == 0 and j == n - 1):
                # Neighbours share one corner. They cross only when one folds back over the other.

                shared, p, q = (b, a, d) if j == i + 1 else (a, b, c)
                if _cross(shared, p, q) == 0 and (p[0] - shared[0]) * (q[0] - shared[0]) + (p[1] - shared[1]) * (q[1] - shared[1]) > 0:
                    return False
            elif segments_touch(a, b, c, d):
                return False
    return True


def _spans(polygon: Polygon, x: float) -> list[tuple[float, float]]:
    """The y ranges inside the polygon along the vertical line at x."""
    hits = sorted(a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0]) for a, b in _edges(polygon) if (a[0] > x) != (b[0] > x))
    return list(zip(hits[::2], hits[1::2], strict=False))


def _edges(polygon: Polygon) -> list[tuple[Point, Point]]:
    return [(p, polygon[(i + 1) % len(polygon)]) for i, p in enumerate(polygon)]


def _crossing_x(a: Point, b: Point, c: Point, d: Point) -> float | None:
    """The x where two non-parallel segments cross, or None."""
    den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0])
    if den == 0:
        return None
    t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den
    u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den
    return a[0] + t * (b[0] - a[0]) if 0 <= t <= 1 and 0 <= u <= 1 else None


def overlap_area(one: Polygon, two: Polygon) -> float:
    """The area two simple polygons share, in mm².

    The plane is cut into vertical strips at every corner and crossing. Inside
    a strip no edges cross, so the shared height at its middle times its width
    is exact.
    """
    box1, box2 = bbox(one), bbox(two)
    if box1["x"] + box1["w"] <= box2["x"] or box2["x"] + box2["w"] <= box1["x"] or box1["y"] + box1["h"] <= box2["y"] or box2["y"] + box2["h"] <= box1["y"]:
        return 0.0
    cuts = {float(p[0]) for p in one} | {float(p[0]) for p in two}
    for a, b in _edges(one):
        for c, d in _edges(two):
            if (x := _crossing_x(a, b, c, d)) is not None:
                cuts.add(x)
    xs = sorted(cuts)
    total = 0.0
    for left, right in zip(xs, xs[1:], strict=False):
        mid = (left + right) / 2
        shared = sum(max(0.0, min(hi1, hi2) - max(lo1, lo2)) for lo1, hi1 in _spans(one, mid) for lo2, hi2 in _spans(two, mid))
        total += shared * (right - left)
    return total


def rooms_clash(one: Polygon, two: Polygon) -> bool:
    """True when two rooms share more than a sliver of floor, unless one lies inside the other."""
    shared = overlap_area(one, two)
    return shared > OVERLAP_SLIVER and shared < 0.99 * min(polygon_area(one), polygon_area(two))


# --- Rooms, zones and walls ------------------------------------------------------


def room_at(floor: dict[str, Any], pt: Point) -> dict[str, Any] | None:
    """The smallest room of the floor that holds the point, or None. A room drawn inside another wins."""
    holders = [room for room in floor["rooms"] if point_in_polygon(pt, room["polygon"])]
    return min(holders, key=lambda room: polygon_area(room["polygon"]), default=None)


def zone_at(room: dict[str, Any], pt: Point) -> dict[str, Any] | None:
    """The first zone of the room that holds the point, or None."""
    return next((zone for zone in room["zones"] if point_in_polygon(pt, zone["polygon"])), None)


def derive_walls(floor: dict[str, Any]) -> list[dict[str, Any]]:
    """The walls of a floor as `{a, b, rooms, exterior}`.

    Room edges on one line are cut at each other's ends, and equal pieces are
    merged. A piece two rooms use is interior. Walls come sorted by `a`, then
    `b`, with `a` the lower end and `rooms` in floor order.
    """
    runs: dict[tuple[int, int, int], list[tuple[int, int, str]]] = {}
    corners: dict[tuple[int, int, int, int], list[int]] = {}
    for room in floor["rooms"]:
        for a, b in _edges(room["polygon"]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            if dx == 0 and dy == 0:
                continue
            scale = gcd(dx, dy)
            dx, dy = dx // scale, dy // scale
            if dx < 0 or (dx == 0 and dy < 0):
                dx, dy = -dx, -dy

            # A line's key is its shortest whole direction, pointing right or up, plus its offset
            # from the origin. Every edge on that line gets the same key.

            line = (dx, dy, dx * a[1] - dy * a[0])
            start, end = dx * a[0] + dy * a[1], dx * b[0] + dy * b[1]
            corners[(*line, start)] = [a[0], a[1]]
            corners[(*line, end)] = [b[0], b[1]]
            runs.setdefault(line, []).append((min(start, end), max(start, end), room["id"]))
    order = {room["id"]: n for n, room in enumerate(floor["rooms"])}
    walls = []
    for line, edges in runs.items():
        cuts = sorted({along for low, high, _ in edges for along in (low, high)})
        for low, high in zip(cuts, cuts[1:], strict=False):
            rooms = sorted({room for edge_low, edge_high, room in edges if edge_low <= low and high <= edge_high}, key=order.__getitem__)
            if rooms:
                walls.append({"a": corners[(*line, low)], "b": corners[(*line, high)], "rooms": rooms, "exterior": len(rooms) < 2})
    walls.sort(key=lambda wall: (wall["a"], wall["b"]))
    return walls


def opening_rooms(floor: dict[str, Any], opening: dict[str, Any]) -> list[str]:
    """The rooms with an edge near the opening's midpoint and parallel to it, in floor order."""
    a, b = opening["a"], opening["b"]
    mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = hypot(dx, dy)
    found = []
    for room in floor["rooms"]:
        for c, d in _edges(room["polygon"]):
            ex, ey = d[0] - c[0], d[1] - c[1]
            edge = hypot(ex, ey)
            if edge == 0 or length == 0:
                continue
            if abs(dx * ey - dy * ex) <= PARALLEL_SINE * length * edge and distance_to_segment(mid, c, d) <= OPENING_REACH:
                found.append(room["id"])
                break
    return found


def neighbours(plan: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    """For every room, the rooms it connects to as `{room_id, floor_id, via, id}`.

    `via` is `door`, `archway` or `stairs`, and `id` names the opening or the
    stairs item. Stairs join the room they stand in to the room at the same
    spot on the floor they reach. Windows join nothing.
    """
    out: dict[str, list[dict[str, Any]]] = {room["id"]: [] for floor in plan["floors"] for room in floor["rooms"]}
    floors = {floor["id"]: floor for floor in plan["floors"]}

    def join(room: str, floor: str, other: str, other_floor: str, via: str, ref: str) -> None:
        for here, there, there_floor in ((room, other, other_floor), (other, room, floor)):
            link = {"room_id": there, "floor_id": there_floor, "via": via, "id": ref}
            if link not in out[here]:
                out[here].append(link)

    for floor in plan["floors"]:
        for opening in floor["openings"]:
            if opening["kind"] == "window":
                continue
            rooms = opening_rooms(floor, opening)
            for n, room in enumerate(rooms):
                for other in rooms[n + 1 :]:
                    join(room, floor["id"], other, floor["id"], opening["kind"], opening["id"])
        for item in floor["items"]:
            target = floors.get(item.get("links_floor"))
            if target is None or target is floor:
                continue
            here, there = room_at(floor, item["position"]), room_at(target, item["position"])
            if here is not None and there is not None:
                join(here["id"], floor["id"], there["id"], target["id"], "stairs", item["id"])
    return out


def floor_links(plan: dict[str, Any]) -> list[dict[str, str]]:
    """Every stairs link as `{from, to, id}`, in plan order."""
    known = {floor["id"] for floor in plan["floors"]}
    return [
        {"from": floor["id"], "to": item["links_floor"], "id": item["id"]}
        for floor in plan["floors"]
        for item in floor["items"]
        if item.get("links_floor") in known and item["links_floor"] != floor["id"]
    ]


# --- Items and lights ------------------------------------------------------------


def front_vector(rotation: float) -> list[float]:
    """The unit vector an item's front faces. Rotation 0 faces +y and turns clockwise on screen."""
    angle = radians(rotation)
    return [-sin(angle), cos(angle)]


def aim_vector(rotation: float, tilt: float) -> list[float]:
    """The unit vector a light points along. Tilt 0 is straight down, 90 level, 180 straight up."""
    fx, fy = front_vector(rotation)
    lift = radians(tilt)
    return [fx * sin(lift), fy * sin(lift), -cos(lift)]


def default_path(item: dict[str, Any]) -> list[list[float]]:
    """A straight path along the item's width, for a linear item that has none."""
    x, y, z = item["position"]
    angle = radians(item["rotation"])
    half = item["size"][0] / 2
    return [[x - half * cos(angle), y - half * sin(angle), z], [x + half * cos(angle), y + half * sin(angle), z]]


def path_length(path: list[list[float]]) -> float:
    """The length of a path of 3D points."""
    return sum(distance(a, b) for a, b in zip(path, path[1:], strict=False))


def point_along(path: list[list[float]], along: float) -> list[float]:
    """The point at a distance along the path, held to its two ends."""
    if along <= 0:
        return [float(v) for v in path[0]]
    for a, b in zip(path, path[1:], strict=False):
        step = distance(a, b)
        if along <= step and step > 0:
            return [a[i] + (b[i] - a[i]) * along / step for i in range(3)]
        along -= step
    return [float(v) for v in path[-1]]
