"""Synthetic records live only in temporary test directories."""
import csv
import io
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from study import pairs


def fixture():
    rows = []
    for i, t in enumerate(("9,0", "6,0", "8,0", "7,0")):
        order = ["Опросник", "Помощник"] if i < 2 else ["Помощник", "Опросник"]
        rows.append([f"У{i // 2 + 1}", " → ".join(order), str(i % 2 + 1), order[i % 2],
                     "Выбрано", t, t, "PRIVATE", "PRIVATE", "PRIVATE", "Да", "Да", "4",
                     'PRIVATE;"test"', ("", "3,0", "", "-1,0")[i], "", "PRIVATE"])
    return rows


class StudyPairs(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.src = Path(temp.name) / "pulse-study.csv"
        self.out = self.src.with_name("safe.csv")

    def check(self, rows, expected=0, header=pairs.HEADER):
        with self.src.open("w", encoding="utf-8-sig", newline="") as stream:
            csv.writer(stream, delimiter=";").writerows([header, *rows])
        output = io.StringIO()
        with redirect_stdout(output), redirect_stderr(output):
            code = pairs.main([str(self.src), "--out", str(self.out)])
        self.assertEqual(code, expected, output.getvalue())
        self.assertNotIn("PRIVATE", output.getvalue())
        if self.out.exists():
            self.assertNotIn("PRIVATE", self.out.read_text(encoding="utf-8-sig"))
        return output.getvalue()

    def test_reverse_order_and_exclusive_output(self):
        self.assertIn("помощник) — 1,0 с", self.check(fixture()))
        before = self.out.read_bytes()
        self.assertIn("уже существует", self.check(fixture()[:1], 2))
        self.assertEqual(before, self.out.read_bytes())

    def test_exclusion(self):
        rows = fixture()
        rows[0][15] = rows[1][15] = "PRIVATE"
        rows[1][14] = ""
        text = self.check(rows)
        self.assertIn("исключена ведущим", text)
        self.assertIn("расчёта — 1", text)
        self.assertNotIn("Средняя разность", text)

    def test_incomplete_and_failures(self):
        rows = fixture()[:3]
        for r, status in zip(rows, ["Без выбора", "Технический сбой"]):
            r[4], r[6:12], r[14] = status, ["", "", "", "", "", "Нет"], ""
        text = self.check(rows)
        for field in ("нет второй попытки", "без выбора 1", "сбоев 1", "расчёта — 0"):
            self.assertIn(field, text)
        with self.out.open(encoding="utf-8-sig", newline="") as stream:
            for record in list(csv.reader(stream, delimiter=";"))[1:3]:
                self.assertEqual((record[6], record[-1]), ("", ""))

    def test_mixed_tabs_and_malformed_exports(self):
        rows = fixture()
        self.assertIn("вкладки", self.check(rows[:2] * 2, 2))
        self.check(rows, 2, header=["technical"])
        self.check([], 2)
        for col, value in [(0, "PRIVATE"), (2, "2"), (3, "Помощник"), (5, ""),
                           (6, ""), (8, " "), (10, "Нет"), (11, "Нет"), (12, "7"),
                           (14, "1,0"), (15, "PRIVATE"), (16, "другие условия")]:
            with self.subTest(col=col):
                rows = fixture()
                rows[0][col] = value
                self.check(rows, 2)
        self.src = self.src.with_name("technical.csv")
        self.assertIn("Технический", self.check(fixture(), 2))
        self.assertFalse(self.out.exists())
