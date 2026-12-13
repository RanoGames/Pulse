"""Проверка одной выгрузки из режима ?study=1. Только стандартная библиотека."""
import argparse
import csv
import re
import sys
from collections import namedtuple
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

HEADER = [
    "Участник", "Порядок", "Этап", "Способ", "Статус", "До остановки, с",
    "До выбора, с", "Роль", "Причина", "Следующий шаг", "Самостоятельно",
    "Осознанный выбор по самоотчёту", "Удобство от 1 до 5", "Отзыв",
    "Экономия в полной паре, с", "Причина исключения пары ведущим", "Условия теста",
]
Row = namedtuple("Row", "code order step route status elapsed chosen role reason action "
                        "solo informed ease note delta exclusion setting")
SAFE_HEADER = HEADER[:7] + HEADER[10:13] + ["Исключена ведущим", "В среднем", HEADER[14]]
FORM, ASSISTANT = "Опросник", "Помощник"
CHOICE, SKIP, ERROR = "Выбрано", "Без выбора", "Технический сбой"
ORDER_ERROR = ("Нарушен порядок У1, У2, У3 или этапов. Возможны разные вкладки. "
               "Выгрузки нельзя объединять автоматически.")


class InvalidStudy(ValueError):
    pass


def flag(value):
    return "Да" if value else "Нет"


def number(value):
    return str(value.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)).replace(".", ",")


def validate(row, i):
    code = f"У{i // 2 + 1}"
    order = (ASSISTANT, FORM) if code == "У2" else (FORM, ASSISTANT)
    if (row.code, row.order, row.step, row.route) != (
            code, " → ".join(order), str(i % 2 + 1), order[i % 2]):
        raise InvalidStudy(ORDER_ERROR)
    if not re.fullmatch(r"(?:0|[1-9][0-9]{0,14}),[0-9]", row.elapsed):
        raise InvalidStudy("Пропущено или некорректно время до остановки.")
    if row.ease not in ("", "1", "2", "3", "4", "5"):
        raise InvalidStudy("Оценка должна быть пустой или от 1 до 5.")
    if row.status == CHOICE:
        if not row.role.strip() or row.chosen != row.elapsed or row.solo not in ("Да", "Нет"):
            raise InvalidStudy("Проверьте роль, время выбора и самостоятельность.")
    elif row.status not in (SKIP, ERROR) or any(
            (row.chosen, row.role, row.reason, row.action, row.solo)):
        raise InvalidStudy("Статус противоречит полям выбора.")
    informed = row.solo == "Да" and row.reason.strip() and row.action.strip()
    if row.informed != flag(informed):
        raise InvalidStudy("Критерий самоотчёта не совпадает с ответами.")


def read_study(path):
    if path.name.casefold() == "technical.csv":
        raise InvalidStudy("Технический прогон нельзя использовать как исследование.")
    rows = []
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream, delimiter=";", strict=True)
        if next(reader, None) != HEADER:
            raise InvalidStudy("Нужны исходные заголовки pulse-study.csv.")
        for i, fields in enumerate(reader):
            if i >= 6 or fields == HEADER:
                raise InvalidStudy(ORDER_ERROR)
            if len(fields) != len(HEADER):
                raise InvalidStudy(f"Строка {i + 2}. Неверное число полей.")
            row = Row(*fields)
            try:
                validate(row, i)
            except InvalidStudy as exc:
                raise InvalidStudy(f"Строка {i + 2}. {exc}") from exc
            if rows and row.setting != rows[0].setting:
                raise InvalidStudy("Условия теста различаются. Проверьте, не смешаны ли вкладки.")
            rows.append(row)
    if not rows:
        raise InvalidStudy("В файле нет попыток.")
    return rows


def summarize(rows):
    safe, diffs, notes = [], [], []
    for i in range(0, len(rows), 2):
        pair = rows[i:i + 2]
        first = pair[0]
        excluded = bool(first.exclusion.strip())
        if any(r.exclusion != first.exclusion for r in pair) or (len(pair) == 1 and excluded):
            raise InvalidStudy(f"{first.code}. Проверьте исключение пары ведущим.")
        delta = ""
        if len(pair) == 1:
            result = "нет второй попытки"
        elif excluded:
            result = "исключена ведущим"
        elif any(r.informed != "Да" for r in pair):
            result = "критерий не выполнен в обеих попытках или в одной из них"
        else:
            times = {r.route: Decimal(r.chosen.replace(",", ".")) for r in pair}
            diffs.append(times[FORM] - times[ASSISTANT])
            delta = number(diffs[-1])
            result = f"опросник минус помощник {delta} с"
        if first.delta or (len(pair) == 2 and pair[1].delta != delta):
            raise InvalidStudy(f"{first.code}. Экономия не совпадает с пересчётом.")
        notes.append(f"{first.code} — {result}.")
        for r in pair:
            # Only validated codes, enums and numbers are copied. No free text.
            safe.append([*r[:7], r.solo, r.informed, r.ease, flag(excluded), flag(delta), r.delta])
    for method in (FORM, ASSISTANT):
        group = [r for r in rows if r.route == method]
        notes.append(f"{method} — попыток {len(group)}, самостоятельно выбрали "
                     f"{sum(r.solo == 'Да' for r in group)}, по критерию "
                     f"{sum(r.informed == 'Да' for r in group)}, без выбора "
                     f"{sum(r.status == SKIP for r in group)}, сбоев "
                     f"{sum(r.status == ERROR for r in group)}.")
    notes.append(f"Полных пар для расчёта — {len(diffs)}.")
    if len(diffs) >= 2:
        notes.append(f"Средняя разность (опросник минус помощник) — {number(sum(diffs) / len(diffs))} с.")
    else:
        notes.append("Для среднего нужны минимум две полные пары.")
    return safe, notes


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Один исходный pulse-study.csv")
    parser.add_argument("--out", type=Path, help="Создать новый CSV без свободного текста")
    args = parser.parse_args(argv)
    try:
        safe, notes = summarize(read_study(args.source))
        if args.out:
            with args.out.open("x", encoding="utf-8-sig", newline="") as stream:
                csv.writer(stream, delimiter=";").writerows([SAFE_HEADER, *safe])
    except InvalidStudy as exc:
        print(exc, file=sys.stderr)
        return 2
    except FileExistsError:
        print("Выходной файл уже существует. Выберите новое имя.", file=sys.stderr)
        return 2
    except (OSError, UnicodeError, csv.Error):
        print("Проверьте доступ к файлам и формат CSV в UTF-8.", file=sys.stderr)
        return 2
    print(*notes, sep="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
