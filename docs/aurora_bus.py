"""Пример для команды «Пульса». Ночной рейс по Авроре, задания 5–10."""


def board(waiting, free):
    if waiting < free:
        return waiting
    return free


def after_stop(onboard, waiting, capacity):
    free = capacity - onboard
    boarded = board(waiting, free)
    return onboard + boarded


def night_bus(route, waiting, capacity):
    """Все пассажиры едут до университета. В route только остановки посадки."""
    onboard = 0
    left = 0
    for stop in route:
        before = onboard
        onboard = after_stop(onboard, waiting[stop], capacity)
        boarded = onboard - before
        remaining = waiting[stop] - boarded
        left = left + remaining
        print(stop, "Вошли", boarded, "В салоне", onboard, "Ждут", remaining)
    print("Университет. Приехали", onboard, "Ждут следующего рейса", left)
    return onboard, left


if __name__ == "__main__":
    route = ["Вокзал", "Мэрия", "Парк"]
    waiting = {"Вокзал": 3, "Мэрия": 4, "Парк": 3}
    assert after_stop(7, 3, 8) == 8
    assert after_stop(8, 2, 8) == 8
    assert after_stop(4, 0, 8) == 4
    assert after_stop(0, 3, 8) == 3
    night_bus(route, waiting, 8)
