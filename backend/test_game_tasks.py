"""All Aurora solutions, including alternate answers and limits on Python."""
import pytest

from game_progress import TASKS, Mission, _correct
from game_python import check_lesson

SOLUTIONS = [
    'print("Ав" + "рора")',
    "power = 10\npower += 90\nprint(power)",
    "for lamp in range(1, 5):\n    print(lamp)",
    'print("ВКЛ" if lux < 30 else "ВЫКЛ")',
    "free = capacity - onboard\nprint(free)",
    'route = ["Вокзал", "Мэрия", "Парк"]\nfor stop in route: print(stop)',
    "for stop in route:\n    print(waiting[stop])",
    "def board(waiting, free):\n    if waiting < free:\n        return waiting\n    return free",
    "def after_stop(onboard, waiting, capacity):\n"
    "    free = capacity - onboard\n    boarded = board(waiting, free)\n    return onboard + boarded\n"
    "assert after_stop(7, 3, 8) == 8",
    "onboard = 0\ntotal = 0\nfor stop in route:\n"
    "    queue = waiting[stop]\n    total += queue\n"
    "    onboard = after_stop(onboard, queue, capacity)\n    print(onboard)\nprint(total - onboard)",
]


def accepted(track, stage, answers):
    return _correct(Mission(planet_seed="ab"*16, track=track, id=stage, answers=answers))


def test_all_360_missions_check_actual_answers():
    assert set(TASKS) == {str(n) for n in range(1, 37)} - {"14"}
    assert len(SOLUTIONS) == 10
    for stage, code in enumerate(SOLUTIONS, 1):
        assert accepted("14", stage, [code]), stage
        assert not accepted("14", stage, ['print("неверно")'])
        assert not accepted("14", stage, [code, code])
    kinds = set()
    for track, tasks in TASKS.items():
        assert len(tasks) == 10
        for stage, task in enumerate(tasks, 1):
            values, kind = task["answers"], task["kind"]
            kinds.add(kind)
            assert accepted(track, stage, values), (track, stage)
            assert not accepted(track, stage, ["неверно", *values[1:]]), (track, stage)
            if kind in ("pick", "grid"):
                assert accepted(track, stage, values[::-1])
                if len(values) > 1:
                    assert not accepted(track, stage, [values[1], *values[1:]])
            elif kind in ("order", "match", "slots") and values != values[::-1]:
                assert not accepted(track, stage, values[::-1])
            elif kind == "write":
                assert "note" not in task
                assert not accepted(track, stage, [values[0] + "а"*700])
            elif kind in ("number", "tune"):
                assert accepted(track, stage, [v.replace(".", ",").replace("-", "−") for v in values])
                assert not accepted(track, stage, ["NaN", *values[1:]])
    assert kinds == {"pick", "order", "match", "number", "write", "grid", "tune", "slots"}


def test_python_solutions_are_checked_against_other_inputs_and_actions():
    assert check_lesson(4, 'if lux >= 30:\n    print("ВЫКЛ")\nelse:\n    print("ВКЛ")')
    assert check_lesson(8, "def board(w, f): return min(w, f)")
    assert not check_lesson(2, "power = 100\nprint(100)")
    assert not check_lesson(3, "print(1)\nprint(2)\nprint(3)\nprint(4)")
    assert not check_lesson(4, 'print("ВКЛ" if lux <= 30 else "ВЫКЛ")')
    assert not check_lesson(5, "free = 3\nprint(free)")
    assert not check_lesson(6, 'route = ["Вокзал", "Мэрия", "Парк"]\nprint(route[0])\nprint(route[1])\nprint(route[2])')
    assert not check_lesson(7, "for n in [3, 4, 3]: print(n)")
    assert not check_lesson(8, "def board(w, f): return 2")
    assert not check_lesson(9, "def after_stop(o, w, c): return 8")
    assert not check_lesson(10, "for n in [3, 7, 8]: print(n)\nprint(2)")


@pytest.mark.parametrize("extra", [
    "import math", "print.__call__()", "x = (1).__class__", "x = [n for n in range(4)]",
    "if 1 < 0: open('invalid')", "while 1: x = 1", "x = True", "x = 2 ** 100",
    "x = range(21)", "x = range(1, 5, 0)", "x = [1][-2]", "x = [1][[]]",
    "x = 'ab'\nfor i in range(20): x += x", "x = [1]\nfor i in range(20): x += x",
    "def f(): return f()\na = f()", "for i in range(20):\n for j in range(20):\n  for k in range(20): x = 0",
    "x = 'a' " * 200, "x = " + "-"*800 + "1", "def f(x, x): return x", "print(", "\0", "assert 2 < 1",
])
def test_unsupported_python_invalidates_the_whole_answer(extra):
    assert not check_lesson(1, SOLUTIONS[0] + "\n" + extra)
