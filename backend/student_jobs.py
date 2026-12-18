"""Job matching and public skills built only from a validated, signed journey."""
import re
import unicodedata

from fastapi import HTTPException


def check_letter(letter):
    from interview import ABUSE, HEALTH, INJECTION, PRIVACY

    text = unicodedata.normalize("NFKC", letter)
    if (any(unicodedata.category(c) in {"Cf", "Cc"} and c not in "\r\n\t" for c in text)
            or any(pattern.search(text) for pattern in (PRIVACY, HEALTH, INJECTION, ABUSE))
            or re.search(r"@|(?:\d[ ().+-]*){7}|://|www\.|\b[\w-]+\.(?:ru|com|net|org|io|me|рф)\b|[<>]", text, re.I)):
        raise HTTPException(422, "В письме оставь опыт и мотивацию. Убери контакты, ссылки и личные данные.")


def validate_answers(track, answers):
    scenes = track["scene"]
    if len(answers) > len(scenes) or any(
            n < 0 or n >= len(scene["choices"]) for scene, n in zip(scenes, answers)):
        raise HTTPException(422, "Проверь ответы примерки.")
    # The current tab may have extra, unsaved answers. A plan transferred
    # without local history can omit them. Neither can replace a signed answer.
    if any(saved != answer for saved, answer in zip(track.get("attempt", []), answers)):
        raise HTTPException(409, "Ответы примерки расходятся с картой. Обнови карту.")


def validate_progress(tracks, done, played, started):
    if (set(done) | set(played) | set(started)) - set(tracks):
        raise HTTPException(422, "Этих направлений нет в карте.")
    if len(set(started)) != len(started):
        raise HTTPException(422, "Направление добавлено дважды.")
    for key, track in tracks.items():
        ids, answers = done.get(key, []), played.get(key, [])
        if len(ids) != len(set(ids)) or set(ids) - {s["id"] for s in track["steps"]}:
            raise HTTPException(422, "Проверь пройденные шаги.")
        validate_answers(track, answers)


def learning(j):
    # A suggested alternative is not an enrolled direction. Old snapshots
    # retain any track with a completed step or attempted practice exercise.
    started = set(j.get("started", []))
    started.add(j["selected"])
    roles, skills = [], {}
    solved, completed, examples = set(), set(), set()
    for track in j["plan"]["tracks"]:
        key = track["id"]
        done = set(j["done"].get(key, []))
        played = j["played"].get(key, [])
        if key not in started and not (track.get("added") or done or played):
            continue
        roles.append({"id": key, "title": track["title"], "done": len(done),
                      "total": len(track["steps"])})
        for skill in track["skills"]:
            name = skill["name"]
            skills[name] = None
            if skill.get("status") == "Есть пример":
                examples.add(name)
        solved.update(s["skill"] for s, n in zip(track["scene"], played)
                      if s.get("skill") and s["choices"][n]["correct"])
        completed.update(s["skill"] for s in track["steps"] if s["id"] in done and s.get("skill"))
    # Never present a manually checked lesson as a correctly solved exercise.
    known = solved | completed | examples
    return {"roles": roles, "skills": [s for s in skills if s in solved],
            "completed_skills": [s for s in skills if s in completed],
            "example_skills": [s for s in skills if s in examples],
            "studying": [s for s in skills if s not in known]}


def offers(j, *, db=None, minor=False, include_courses=False, recommendations=False):
    import opportunities

    portrait = j["plan"].get("portrait", {})
    restricted = (minor or portrait.get("minor") or portrait.get("grade")
                  or any(t.get("school_area") for t in j["plan"]["tracks"]))
    if restricted and not include_courses:
        return []
    student = learning(j)
    roles = {value.casefold() for t in student["roles"] for value in (t["id"], t["title"])}
    skills = {s.casefold() for s in student["skills"] + student["completed_skills"] + student["example_skills"]}
    studying = {s.casefold() for s in student["studying"]}
    all_topics = skills | studying
    ranked = []
    for item in opportunities.list_open(db=db):
        required_roles = {role.casefold() for role in item["roles"]}
        direct = bool(roles & required_roles)
        tags = list(dict.fromkeys(item["skills"]))
        if item["kind"] == "course":
            if not include_courses:
                continue
            # Retain educational recommendations, including skills still in progress.
            if (required_roles or tags) and not direct and not any(s.casefold() in all_topics for s in tags):
                continue
            ranked.append((2, 0, 0, item))
            continue
        if restricted:
            continue
        matched = [s for s in tags if s.casefold() in skills]
        missing = [s for s in tags if s.casefold() not in skills]
        if item.get("role_only"):
            missing = []
        fits = (not required_roles or direct) and not missing
        if not fits and not item.get("accept_partial"):
            # Older archives also presented study-topic internships as external
            # reading. Keep their links, never treat them as eligible applications.
            if (recommendations and "started" not in j and item["kind"] == "internship"
                    and not required_roles and any(s.casefold() in studying for s in tags)):
                ranked.append((1, 0, 0, {**item, "can_apply": False}))
            continue
        offer = {**item, "matched": matched, "missing": missing, "fit": "match" if fits else "open"}
        ranked.append((0 if fits else 1, -len(matched), -int(direct), offer))
    # list_open already guarantees a deterministic deadline/id tie break.
    return [entry[-1] for entry in sorted(ranked, key=lambda x: x[:-1])]
