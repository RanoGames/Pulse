"""Deterministic anti-hallucination guard for catalog entities in guillemets («...»)."""
from __future__ import annotations

import re
import sqlite3
from typing import Iterable

UNVERIFIED_SUFFIX = " (нет в каталоге)"

_FENCE_RE = re.compile(r"```[\s\S]*?```")
_ALPHA_RE = re.compile(r"[а-яёa-z]", re.I)
_CODE_EXPR_RE = re.compile(r"(?:SELECT\s|FROM\s|\(\)|==|!=|;)")
_SQL_EXPR_RE = re.compile(r"\bselect\b.+\bfrom\b", re.I)
_DASH_SPACE_RE = re.compile(r"\s*[–—-]\s*")
_PRECEDING_COURSE_RE = re.compile(r"(?i)\bкурс[а-яё]*\s+$")
_ALREADY_MARKED_RE = re.compile(r"\s*\(?\s*нет в каталоге", re.I)
_DIGITS_RE = re.compile(r"\d{3,}")
_CONTROL_RE = re.compile(r"[\r\n\x00-\x1f\x7f]+")

_UI_LABELS = (
    "Пульс",
    "Развитие",
    "Портфолио",
    "Доступ",
    "Вузы",
    "Мой кабинет",
    "Разбор и мини-тест",
    "Ещё",
)


def _fence_ranges(text: str) -> list[tuple[int, int]]:
    return [(m.start(), m.end()) for m in _FENCE_RE.finditer(text)]


def _in_ranges(idx: int, ranges: list[tuple[int, int]]) -> bool:
    return any(start <= idx < end for start, end in ranges)


def _top_level_guillemet_spans(text: str, *, skip_fences: bool = True) -> list[tuple[int, int]]:
    """Return top-level balanced (start, end) spans for «...» using an opening-index stack."""
    fences = _fence_ranges(text) if skip_fences and "```" in text else []
    stack: list[int] = []
    balanced: list[tuple[int, int]] = []
    for idx, ch in enumerate(text):
        if fences and _in_ranges(idx, fences):
            continue
        if ch == "«":
            stack.append(idx)
        elif ch == "»" and stack:
            start = stack.pop()
            balanced.append((start, idx))
    if not balanced:
        return []
    top_level = [
        (s, e)
        for s, e in balanced
        if not any(os <= s and e <= oe and (os, oe) != (s, e) for os, oe in balanced)
    ]
    top_level.sort(key=lambda pair: pair[0])
    return top_level


def extract_guillemets(text: str) -> list[str]:
    """Extract trimmed non-empty top-level «...» spans outside triple-backtick fences."""
    if not isinstance(text, str) or "«" not in text or "»" not in text:
        return []
    seen: list[str] = []
    seen_set: set[str] = set()
    for start, end in _top_level_guillemet_spans(text, skip_fences=True):
        span = text[start + 1 : end].strip()
        if span and span not in seen_set:
            seen_set.add(span)
            seen.append(span)
    return seen


def is_entity_candidate(span: str) -> bool:
    """Filter out single-letter tokens, operators, and code/SQL expressions."""
    if not isinstance(span, str):
        return False
    cleaned = span.strip()
    if len(_ALPHA_RE.findall(cleaned)) < 2:
        return False
    if _CODE_EXPR_RE.search(cleaned) or _SQL_EXPR_RE.search(cleaned):
        return False
    return True


def _strip_outer_quotes(text: str) -> str:
    pairs = {("«", "»"), ('"', '"'), ("'", "'"), ("„", "“"), ("“", "”")}
    while len(text) >= 2:
        trimmed = text.strip(" \t\r\n.,!?:;")
        if trimmed != text:
            text = trimmed
            continue
        pair = (text[0], text[-1])
        if pair not in pairs:
            break
        if pair == ("«", "»"):
            depth = 0
            closed_early = False
            for i, ch in enumerate(text):
                if ch == "«":
                    depth += 1
                elif ch == "»":
                    depth -= 1
                    if depth == 0 and i < len(text) - 1:
                        closed_early = True
                        break
            if closed_early or depth != 0:
                break
        elif pair[0] == pair[1] and text.count(pair[0]) > 2:
            break
        text = text[1:-1]
    return text.strip(" \t\r\n.,!?:;")


def normalize_title(text: str) -> str:
    """Normalize title for deterministic catalog matching."""
    if not isinstance(text, str):
        return ""
    norm = text.casefold().replace("ё", "е")
    norm = _DASH_SPACE_RE.sub("-", norm)
    norm = _strip_outer_quotes(norm)
    return " ".join(norm.split())


def _collect_extra(extra: object, out: list[str]) -> None:
    if not extra:
        return
    if isinstance(extra, str):
        out.append(extra)
        return
    if isinstance(extra, dict):
        if extra.get("режим") == "greeting":
            out.append("Привет")
        for key in ("роль", "материалы", "навыки", "ближайшая практика", "предыдущая тема", "extra"):
            if key in extra:
                _collect_extra(extra[key], out)
        second = extra.get("вторая роль")
        if isinstance(second, dict):
            _collect_extra(second.get("роль"), out)
        return
    if isinstance(extra, Iterable):
        for item in extra:
            _collect_extra(item, out)


def known_entities(extra: object = ()) -> set[str]:
    """Collect normalized entity titles dynamically from catalogs, feeds, UI labels, and extra."""
    # Lazy imports prevent circular import across coach.py <-> mentor.py.
    import admission_catalog
    import catalogue
    import events
    import hr_catalog
    import mentor
    import opportunities
    import trajectory

    titles: list[str] = []

    for role in getattr(catalogue, "ROLES", ()):
        if getattr(role, "title", None):
            titles.append(role.title)

    roles_json = getattr(trajectory, "ROLES", {})
    if isinstance(roles_json, dict):
        for row in roles_json.values():
            if isinstance(row, dict) and isinstance(row.get("title"), str):
                titles.append(row["title"])

    catalog_json = getattr(trajectory, "CATALOG", {})
    if isinstance(catalog_json, dict):
        for row in catalog_json.values():
            if isinstance(row, dict) and isinstance(row.get("title"), str):
                titles.append(row["title"])

    practice_json = getattr(trajectory, "PRACTICE", {})
    if isinstance(practice_json, dict):
        for row in practice_json.values():
            if isinstance(row, dict) and isinstance(row.get("name"), str):
                titles.append(row["name"])

    try:
        for item in admission_catalog._directory():
            if isinstance(item, dict):
                if isinstance(item.get("title"), str):
                    titles.append(item["title"])
                if isinstance(item.get("university"), str):
                    titles.append(item["university"])
    except (OSError, ValueError, TypeError):
        pass

    faculty = getattr(mentor, "FACULTY", {})
    if isinstance(faculty, dict):
        for name in faculty.values():
            if isinstance(name, str):
                titles.append(name)

    titles.extend(_UI_LABELS)

    for loader in (events.schedule, hr_catalog.rows, opportunities.list_open):
        try:
            for row in loader():
                if isinstance(row, dict) and isinstance(row.get("title"), str):
                    titles.append(row["title"])
        except (OSError, sqlite3.Error, ValueError, TypeError, Exception):
            pass

    _collect_extra(extra, titles)

    return {norm for raw in titles if (norm := normalize_title(raw))}


def find_invalid_entities(text: str, extra: object = ()) -> list[str]:
    """Return candidate «...» spans in text that are absent from known_entities(extra)."""
    candidates = [span for span in extract_guillemets(text) if is_entity_candidate(span)]
    if not candidates:
        return []
    known = known_entities(extra)
    return [span for span in candidates if normalize_title(span) not in known]


def mask_guillemets(
    text: str,
    *,
    include_preceding_course: bool = False,
    only_verified: bool = False,
    extra: object = (),
    mask_digits_only: bool = False,
) -> str:
    """Replace balanced «...» spans (or digits inside verified spans) with a safe placeholder."""
    if not isinstance(text, str) or "«" not in text or "»" not in text:
        return text
    spans = _top_level_guillemet_spans(text, skip_fences=False)
    if not spans:
        return text
    known = known_entities(extra) if only_verified else None
    out: list[str] = []
    pos = 0
    for start, end in spans:
        inner = text[start + 1 : end]
        if known is not None:
            if normalize_title(inner) not in known:
                continue
        elif not is_entity_candidate(inner):
            continue
        if mask_digits_only:
            masked_inner = _DIGITS_RE.sub("число", inner)
            if masked_inner == inner:
                continue
            out.append(text[pos : start + 1])
            out.append(masked_inner)
            out.append("»")
            pos = end + 1
        else:
            rep_start = start
            if include_preceding_course:
                prefix = text[pos:start]
                if m := _PRECEDING_COURSE_RE.search(prefix):
                    rep_start = pos + m.start()
            out.append(text[pos:rep_start])
            out.append("название")
            pos = end + 1
    out.append(text[pos:])
    return "".join(out)


def retry_instruction(invalid: list[str]) -> str:
    """Build a sanitized Russian retry instruction naming up to 5 invalid titles."""
    safe: list[str] = []
    seen: set[str] = set()
    for item in invalid:
        if not isinstance(item, str):
            continue
        cleaned = " ".join(_CONTROL_RE.sub(" ", item).split())[:80].strip()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            safe.append(cleaned)
        if len(safe) >= 5:
            break
    if not safe:
        return ""
    joined = ", ".join(f"«{x}»" for x in safe)
    return (
        f"В предыдущем ответе указаны названия, которых нет в каталоге Пульса: {joined}. "
        "Повтори ответ без выдуманных курсов, ролей и событий; используй только реальные названия "
        "из переданного контекста или не указывай названия в кавычках."
    )


def _compact_with_max_len(
    segments: list[str],
    marked_entities: list[str],
    trailing_q: str,
    max_len: int,
) -> str:
    """Compact prose outside marked entities to fit within max_len while preserving entities and trailing ?."""
    # segments has len == len(marked_entities) + 1
    segs = [" ".join(s.split()) for s in segments]
    if trailing_q and segs[-1].endswith("?"):
        segs[-1] = segs[-1][:-1].rstrip()

    def render() -> str:
        parts: list[str] = []
        for idx, ent in enumerate(marked_entities):
            left = segs[idx]
            if left:
                if idx == 0:
                    parts.append(left + " ")
                else:
                    parts.append((" " if not left.startswith((",", ".", ":", ";", "!", "?")) else "") + left + " ")
            elif idx > 0:
                parts.append(" ")
            parts.append(ent)
        tail = segs[-1]
        if tail:
            sep = "" if tail.startswith((",", ".", ":", ";", "!")) else " "
            parts.append(sep + tail)
        body = " ".join("".join(parts).split())
        if trailing_q:
            body = body.rstrip(" ,;:-—–") + trailing_q
        return body

    candidate = render()
    if len(candidate) <= max_len:
        return candidate

    # 1. Trim words from the right of the tail segment (after the last marked entity).
    tail_words = segs[-1].split()
    while tail_words and len(render()) > max_len:
        tail_words.pop()
        segs[-1] = " ".join(tail_words).rstrip(" ,;:-—–")
    if len(render()) <= max_len:
        return render()

    # 2. Trim words from middle segments between marked entities.
    for idx in range(len(segs) - 2, 0, -1):
        words = segs[idx].split()
        while words and len(render()) > max_len:
            words.pop()
            segs[idx] = " ".join(words).rstrip(" ,;:-—–")
        if len(render()) <= max_len:
            return render()

    # 3. Trim words from the left of the leading prefix segment.
    lead_words = segs[0].split()
    while lead_words and len(render()) > max_len:
        lead_words.pop(0)
        trimmed = " ".join(lead_words).lstrip(" ,;:-—–")
        if trimmed and trimmed[0].isalpha() and trimmed[0].islower():
            trimmed = trimmed[0].upper() + trimmed[1:]
        segs[0] = trimmed

    final = render()
    if len(final) <= max_len and all(ent in final for ent in marked_entities):
        if not trailing_q or final.endswith(trailing_q):
            return final
    return ""


def mark_unverified(
    text: str,
    invalid: list[str],
    *,
    suffix: str = UNVERIFIED_SUFFIX,
    max_len: int | None = None,
) -> str:
    """Append suffix right after each unverified «entity» without double-marking."""
    if not isinstance(text, str) or not text:
        return ""
    invalid_norm = {norm for item in invalid if (norm := normalize_title(item))}
    if not invalid_norm:
        if max_len is not None and len(text) > max_len:
            compact = " ".join(text.split())
            return compact if len(compact) <= max_len else ""
        return text

    spans = _top_level_guillemet_spans(text, skip_fences=True)
    mark_ranges: list[tuple[int, int]] = []
    for start, end in spans:
        inner = text[start + 1 : end].strip()
        if normalize_title(inner) in invalid_norm:
            mark_ranges.append((start, end))

    if not mark_ranges:
        if max_len is not None and len(text) > max_len:
            compact = " ".join(text.split())
            return compact if len(compact) <= max_len else ""
        return text

    segments: list[str] = []
    marked_entities: list[str] = []
    pos = 0
    for start, end in mark_ranges:
        segments.append(text[pos:start])
        after = text[end + 1 :]
        already = after.startswith(suffix) or bool(_ALREADY_MARKED_RE.match(after))
        entity_text = text[start : end + 1]
        if already:
            if m := _ALREADY_MARKED_RE.match(after):
                # Preserve existing marking cleanly without duplicating it.
                extra_end = end + 1 + m.end()
                if extra_end < len(text) and text[extra_end] == ")":
                    extra_end += 1
                marked_entities.append(entity_text + text[end + 1 : extra_end])
                pos = extra_end
            else:
                marked_entities.append(entity_text + suffix)
                pos = end + 1 + len(suffix)
        else:
            marked_entities.append(entity_text + suffix)
            pos = end + 1
    segments.append(text[pos:])

    joined = "".join(
        seg + ent for seg, ent in zip(segments[:-1], marked_entities)
    ) + segments[-1]

    if max_len is None or len(joined) <= max_len:
        return joined

    trailing_q = "?" if text.rstrip().endswith("?") else ""
    return _compact_with_max_len(segments, marked_entities, trailing_q, max_len)
