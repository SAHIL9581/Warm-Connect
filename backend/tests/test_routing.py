import random

from app.engine.routing import nearest_neighbour, path_km, route, two_opt


def test_empty_and_single():
    assert route((28.6, 77.2), []) == ([], 0.0)
    order, km = route((28.6, 77.2), [(28.61, 77.2)])
    assert order == [0] and km > 0


def test_two_opt_never_longer_and_is_permutation():
    rng = random.Random(7)
    for _ in range(30):
        start = (28.6, 77.2)
        pts = [(28.5 + rng.random() * 0.3, 77.0 + rng.random() * 0.3) for _ in range(rng.randint(2, 8))]
        nn = nearest_neighbour(start, pts)
        opt = two_opt(start, pts, nn)
        assert sorted(opt) == list(range(len(pts)))
        assert path_km(start, [pts[i] for i in opt]) <= path_km(start, [pts[i] for i in nn]) + 1e-9


def test_crossing_path_gets_uncrossed():
    start = (0.0, 0.0)
    pts = [(0.0, 0.01), (0.01, 0.0), (0.0, 0.02), (0.01, 0.02)]
    bad = [0, 3, 2, 1]
    better = two_opt(start, pts, bad)
    assert path_km(start, [pts[i] for i in better]) < path_km(start, [pts[i] for i in bad])
