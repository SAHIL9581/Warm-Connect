"""Open-path routing from a hub: nearest neighbour, then 2-opt (plan §9.5 step 4)."""

from __future__ import annotations

from app.geo import road_km

Point = tuple[float, float]


def path_km(start: Point, pts: list[Point]) -> float:
    total, cur = 0.0, start
    for p in pts:
        total += road_km(cur, p)
        cur = p
    return total


def nearest_neighbour(start: Point, pts: list[Point]) -> list[int]:
    left, order, cur = set(range(len(pts))), [], start
    while left:
        nxt = min(left, key=lambda i: road_km(cur, pts[i]))
        order.append(nxt)
        left.remove(nxt)
        cur = pts[nxt]
    return order


def two_opt(start: Point, pts: list[Point], order: list[int], max_iter: int = 200) -> list[int]:
    best = order[:]
    best_d = path_km(start, [pts[i] for i in best])
    for _ in range(max_iter):
        improved = False
        for i in range(len(best) - 1):
            for j in range(i + 1, len(best)):
                cand = best[:i] + best[i:j + 1][::-1] + best[j + 1:]
                d = path_km(start, [pts[k] for k in cand])
                if d < best_d - 1e-9:
                    best, best_d, improved = cand, d, True
        if not improved:
            break
    return best


def route(start: Point, pts: list[Point]) -> tuple[list[int], float]:
    """Returns (visit order as indexes into pts, total road km)."""
    if not pts:
        return [], 0.0
    order = two_opt(start, pts, nearest_neighbour(start, pts))
    return order, round(path_km(start, [pts[i] for i in order]), 2)
