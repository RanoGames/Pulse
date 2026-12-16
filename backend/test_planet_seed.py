"""Client-made planet seeds belong to the private cabinet, not a plan revision."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

from cabinet_store import archive
from test_cabinet import ADMIN, call, create, isolated, journey, save


SEED = "0123456789abcdef" * 2
OTHER = "b" * 32


def test_seed_on_create_is_stable_and_private(journey):
    created = call("/create", data={"consent": True, "planet_seed": SEED})
    key = created["token"]
    assert created["state"]["planet_seed"] == SEED
    assert call("/planet", key, {"planet_seed": OTHER}) == {"planet_seed": SEED}
    assert call("/me", key)["version"] == 0
    assert save(key, journey)["planet_seed"] == SEED
    call("/preferences", key, {"share": True})
    assert call("/me", key)["planet_seed"] == SEED
    assert call("/versions/1", key) == journey
    candidates = call("/hr", ADMIN)["candidates"]
    assert len(candidates) == 1 and "planet_seed" not in candidates[0]
    with archive(write=False) as db:
        state, projection = db.execute("SELECT state,projection FROM pulse_profiles").fetchone()
        assert SEED not in state + projection


def test_existing_cabinet_first_device_wins(journey):
    key = create()
    before = save(key, journey)
    assert before.get("planet_seed") is None
    gate = Barrier(4)

    def initialize(seed):
        gate.wait(timeout=10)
        return call("/planet", key, {"planet_seed": seed})["planet_seed"]

    seeds = [f"{i:032x}" for i in range(4)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(initialize, seeds))
    assert len(set(results)) == 1 and results[0] in seeds
    assert call("/me", key) == {**before, "planet_seed": results[0]}
    assert call("/versions/1", key) == journey
    other_key = create()
    assert call("/planet", other_key, {"planet_seed": OTHER}) == {"planet_seed": OTHER}
    assert call("/me", key)["planet_seed"] == results[0]


@pytest.mark.parametrize("bad", [SEED.upper(), SEED[:-1], SEED + "0", " " + SEED, "z" * 32, 123, {}])
def test_only_lowercase_hex_accepted(bad):
    call("/create", data={"consent": True, "planet_seed": bad}, code=422)
    key = create()
    call("/planet", key, {"planet_seed": bad}, code=422)
    assert call("/me", key).get("planet_seed") is None


def test_requires_logged_in_unlocked_owner():
    call("/planet", data={"planet_seed": SEED}, code=401)
    call("/planet", "unknown", {"planet_seed": SEED}, code=401)
    key = call("/create", data={"consent": True, "minor": True, "guardian": True,
                                "planet_seed": SEED})["token"]
    call("/guardian", key, {"agree": False})
    assert "planet_seed" not in call("/me", key)
    call("/planet", key, {"planet_seed": OTHER}, code=403)
    assert call("/guardian", key, {"agree": True})["planet_seed"] == SEED
