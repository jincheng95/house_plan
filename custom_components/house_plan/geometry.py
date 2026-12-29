"""Pure plan geometry. Lengths are millimetres, angles are degrees.

Every function takes plain lists and dicts in the stored plan shape, so the
frontend's `lib/geometry.js` can mirror it line by line. A point within
half a millimetre of a polygon's edge counts as inside.
"""

from __future__ import annotations

from math import ceil, cos, gcd, hypot, radians, sin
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

# A light this close to a wall counts as mounted on it.

WALL_REACH = 250

# A path is sampled at this spacing, with at most this many steps.

SAMPLE_STEP = 100
SAMPLE_LIMIT = 64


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


def segment_crossing(a: Point, b: Point, c: Point, d: Point) -> list[float] | None:
    """The plan-view point where segments a-b and c-d pass through each other, or None.

    An end that lies within half a millimetre of the other segment's line only
    touches it, so touching ends, segments on one line and parallel segments
    all give None.
    """
    length_ab, length_cd = hypot(b[0] - a[0], b[1] - a[1]), hypot(d[0] - c[0], d[1] - c[1])
    if length_ab == 0 or length_cd == 0:
        return None
    d1, d2 = _cross(c, d, a) / length_cd, _cross(c, d, b) / length_cd
    d3, d4 = _cross(a, b, c) / length_ab, _cross(a, b, d) / length_ab
    if min(abs(d1), abs(d2), abs(d3), abs(d4)) <= EDGE_REACH or (d1 > 0) == (d2 > 0) or (d3 > 0) == (d4 > 0):
        return None
    t = d1 / (d1 - d2)
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]


def _dot(a: list[float], b: list[float]) -> float:
    return sum(p * q for p, q in zip(a, b, strict=True))


def _clamp(value: float) -> float:
    return max(0.0, min(1.0, value))


def segment_gap(a: list[float], b: list[float], c: list[float], d: list[float]) -> tuple[float, list[float], list[float]]:
    """The shortest distance between segments a-b and c-d, with the closest point on each.

    The points share one dimension, 2D or 3D. A segment whose ends are equal
    is a point. Parallel segments give the closest pair nearest to `a`.
    """
    along, other = [q - p for p, q in zip(a, b, strict=True)], [q - p for p, q in zip(c, d, strict=True)]
    apart = [p - q for p, q in zip(a, c, strict=True)]
    aa, bb, ab = _dot(along, along), _dot(other, other), _dot(along, other)
    a_apart, b_apart = _dot(along, apart), _dot(other, apart)
    if aa == 0:
        s, t = 0.0, _clamp(b_apart / bb) if bb else 0.0
    elif bb == 0:
        s, t = _clamp(-a_apart / aa), 0.0
    else:
        spread = aa * bb - ab * ab
        s = _clamp((ab * b_apart - a_apart * bb) / spread) if spread > 1e-9 * aa * bb else 0.0
        t = (ab * s + b_apart) / bb
        if t < 0 or t > 1:
            t = _clamp(t)
            s = _clamp((ab * t - a_apart) / aa)
    one = [p + s * v for p, v in zip(a, along, strict=True)]
    two = [p + t * v for p, v in zip(c, other, strict=True)]
    return distance(one, two), one, two


def _pieces(shape: list[list[float]]) -> list[tuple[list[float], list[float]]]:
    return list(zip(shape, shape[1:], strict=False)) or [(shape[0], shape[0])]


def shape_gap(one: list[list[float]], other: list[list[float]]) -> tuple[float, list[float], list[float]]:
    """The shortest distance between two shapes, with the closest point on each.

    A shape is a list of points: one point for a spot, several for a path.
    """
    return min((segment_gap(a, b, c, d) for a, b in _pieces(one) for c, d in _pieces(other)), key=lambda found: found[0])


def distance_to_path(pt: list[float], path: list[list[float]]) -> float:
    """The shortest distance from a point to a path of points."""
    return shape_gap([pt], path)[0]


# --- Polygons --------------------------------------------------------------------


def _twice_signed_area(polygon: Polygon) -> float:
    """Twice the area, positive when the corners turn from +x toward +y."""
    total = 0
    for i, (x1, y1) in enumerate(polygon):
        x2, y2 = polygon[(i + 1) % len(polygon)]
        total += x1 * y2 - x2 * y1
    return total


def polygon_area(polygon: Polygon) -> float:
    """The area in mm², positive for either winding."""
    return abs(_twice_signed_area(polygon)) / 2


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


WALL_REACH = 150


def outline_distance(pt: Point, polygon: Polygon) -> float:
    """How far a point is from the nearest side of a polygon."""
    return min(distance_to_segment(pt, a, polygon[(n + 1) % len(polygon)]) for n, a in enumerate(polygon))


def room_at(floor: dict[str, Any], pt: Point) -> dict[str, Any] | None:
    """The smallest room of the floor that holds the point, or None. A room drawn inside another wins.

    A point in no room but within `WALL_REACH` of one belongs to the nearest
    such room, so a fixture set into a wall stays with the room it faces.
    """
    holders = [room for room in floor["rooms"] if point_in_polygon(pt, room["polygon"])]
    if holders:
        return min(holders, key=lambda room: polygon_area(room["polygon"]))
    near = [(outline_distance(pt, room["polygon"]), room) for room in floor["rooms"]]
    return min((entry for entry in near if entry[0] <= WALL_REACH), key=lambda entry: entry[0], default=(0, None))[1]


def zone_at(room: dict[str, Any], pt: Point) -> dict[str, Any] | None:
    """The first zone of the room that holds the point, or None."""
    return next((zone for zone in room["zones"] if point_in_polygon(pt, zone["polygon"])), None)


def _line_key(a: Point, b: Point) -> tuple[int, int, int] | None:
    """The key of the line through two whole-millimetre points, or None when they are equal.

    The key is the line's shortest whole direction, pointing right or up, plus
    its offset from the origin. Every segment on that line gets the same key.
    """
    dx, dy = b[0] - a[0], b[1] - a[1]
    if dx == 0 and dy == 0:
        return None
    scale = gcd(dx, dy)
    dx, dy = dx // scale, dy // scale
    if dx < 0 or (dx == 0 and dy < 0):
        dx, dy = -dx, -dy
    return dx, dy, dx * a[1] - dy * a[0]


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
            line = _line_key(a, b)
            if line is None:
                continue
            dx, dy, _ = line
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


def wall_runs(walls: list[dict[str, Any]]) -> list[tuple[Point, Point]]:
    """The walls joined into unbroken straight runs, each as its two ends.

    Walls on one line that touch or overlap become one run, so a sight line
    cannot slip through the point where two wall pieces meet.
    """
    lines: dict[tuple[int, int, int], list[tuple[int, int, Point, Point]]] = {}
    for wall in walls:
        line = _line_key(wall["a"], wall["b"])
        if line is None:
            continue
        low, high = sorted((wall["a"], wall["b"]), key=lambda end: line[0] * end[0] + line[1] * end[1])
        lines.setdefault(line, []).append((line[0] * low[0] + line[1] * low[1], line[0] * high[0] + line[1] * high[1], low, high))
    runs = []
    for pieces in lines.values():
        pieces.sort(key=lambda piece: piece[:2])
        _, reach, start, end = pieces[0]
        for low, high, a, b in pieces[1:]:
            if low > reach:
                runs.append((start, end))
                start, end, reach = a, b, high
            elif high > reach:
                end, reach = b, high
        runs.append((start, end))
    return runs


def _in_span(pt: list[float], a: Point, b: Point, reach: float) -> bool:
    """True when a point sits beside the segment a-b, between its ends and within `reach` of its line."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    length2 = dx * dx + dy * dy
    if length2 == 0:
        return False
    t = ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / length2
    return 0 <= t <= 1 and abs(_cross(a, b, pt)) <= reach * length2**0.5


def sight(p: list[float], q: list[float], runs: list[tuple[Point, Point]], openings: list[dict[str, Any]]) -> tuple[bool, str | None]:
    """Whether the straight line p-q is clear in plan view, and the id of the opening it passes through.

    `runs` come from `wall_runs`. `openings` are the ones a line may pass
    through, so the caller leaves windows out. A run blocks the line where the
    two cross, unless the crossing lies in an opening's span. A line that only
    touches a run's end is clear. The opening is the first one along a clear
    line, and None for a blocked line. Heights are ignored.
    """
    used = []
    for a, b in runs:
        hit = segment_crossing(p, q, a, b)
        if hit is None:
            continue
        through = next((opening for opening in openings if _in_span(hit, opening["a"], opening["b"], OPENING_REACH)), None)
        if through is None:
            return False, None
        used.append((distance(p[:2], hit), through["id"]))
    return True, min(used, default=(0, None))[1]


def nearest_wall(polygon: Polygon, points: list[list[float]], reach: float = WALL_REACH) -> dict[str, Any] | None:
    """The polygon edge that more than half of the points lie within `reach` of, or None.

    The edge with the most near points wins, then the closest. The result is
    `{a, b, distance, side, at}`. `distance` is the mean over the near points,
    `side` is the unit normal that points from the edge into the polygon, and
    `at` is the middle near point.
    """
    turn = 1 if _twice_signed_area(polygon) > 0 else -1
    best = None
    for a, b in _edges(polygon):
        near = [(distance_to_segment(pt, a, b), pt) for pt in points]
        near = [found for found in near if found[0] <= reach]
        length = hypot(b[0] - a[0], b[1] - a[1])
        if length == 0 or 2 * len(near) <= len(points):
            continue
        rank = (-len(near), sum(gap for gap, _ in near) / len(near))
        if best is None or rank < best[0]:
            side = [-(b[1] - a[1]) / length * turn + 0.0, (b[0] - a[0]) / length * turn + 0.0]
            best = (rank, {"a": a, "b": b, "distance": rank[1], "side": side, "at": near[len(near) // 2][1]})
    return None if best is None else best[1]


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


def sub_path(path: list[list[float]], start: float, end: float) -> list[list[float]]:
    """The part of a path between two distances along it, with every corner in between."""
    points = [point_along(path, start)]
    along = 0.0
    for a, b in zip(path, path[1:], strict=False):
        along += distance(a, b)
        if start < along < end:
            points.append([float(v) for v in b])
    return [*points, point_along(path, end)]


def sample_path(path: list[list[float]], step: float = SAMPLE_STEP) -> list[list[float]]:
    """Evenly spaced points along a path, both ends included, about `step` apart."""
    length = path_length(path)
    count = max(1, min(SAMPLE_LIMIT, ceil(length / step)))
    return [point_along(path, length * n / count) for n in range(count + 1)]
