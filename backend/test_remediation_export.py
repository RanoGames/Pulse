"""Both exports must keep the entire review even when the checklist is complete."""
from copy import deepcopy
from io import BytesIO
from itertools import combinations

from pypdf import PdfReader
from pptx import Presentation

from deck import make_pptx
from handout import make_pdf


def track(role, title):
    return {"id": role, "title": title, "why": "Интерес к профессии.",
            "skills": [], "steps": [], "next": "Попробуй самостоятельно."}


def render(tracks):
    plan = {"tracks": tracks, "event": None}
    original = deepcopy(plan)
    selected = tracks[-1]
    done = [step["id"] for step in selected["steps"]]
    cards = {step["id"]: step for t in tracks for step in t["steps"]}
    def full_url(path):
        return "https://pulse.example" + path
    pdf = PdfReader(BytesIO(make_pdf(plan, selected["id"], done, full_url, cards.get)))
    deck = Presentation(BytesIO(make_pptx(plan, selected["id"], done, full_url)))
    assert plan == original
    return pdf, deck


def compact(text):
    return " ".join(text.split())


def slide_text(slide):
    return compact(" ".join(shape.text for shape in slide.shapes))


def test_no_review_for_unplayed_and_correct_attempts():
    a, b = track("1", "Аналитик"), track("2", "Дизайнер")
    b["remediation"] = {"answered": 3, "mistakes": 0, "items": []}
    pdf, deck = render([a, b])
    assert len(pdf.pages) == 2 and len(deck.slides) == 4
    assert all("Разбор примерки" not in p.extract_text() for p in pdf.pages)
    assert all("Разбор примерки" not in slide_text(s) for s in deck.slides)


def test_reviews_follow_selected_role_and_keep_full_tasks_feedback_and_links():
    a, b = track("1", "Аналитик"), track("2", "Дизайнер")
    step = {"id": "dev-11", "title": "Проверка прототипа", "kind": "Статья",
            "description": "Сделай первый эскиз.", "source": "Каталог",
            "url": "/api/v1/catalog/dev-11"}
    b["steps"] = [step]
    a["remediation"] = {"answered": 1, "mistakes": 1, "items": [
        {"skill": "SQL", "feedback": "Запрос пропустил часть строк.",
         "task": "Сравни результат с исходной таблицей."}]}
    b["remediation"] = {"answered": 3, "mistakes": 3, "items": [
        {"skill": "Прототипирование", "material_id": step["id"], "title": step["title"],
         "url": step["url"],
         "feedback": "Общее описание не разделит изменения. Для принятия одной части потребуется дополнительная работа.",
         "task": "Собери форму в двух состояниях и покажи, как исправить ошибку. Попроси коллегу пройти оба пути и сравни результаты проверки."},
        {"skill": "Исследования", "feedback": "Нужны наблюдения за выбором.",
         "task": "Спроси, на каком этапе впервые возникли трудности."},
        {"skill": "Дизайн", "feedback": "Заголовок теряется на фоне.",
         "task": "Сравни два варианта по контрастности."}]}
    pdf, deck = render([a, b])
    assert len(pdf.pages) == 5 and len(deck.slides) == 6
    assert "Выполнено" in pdf.pages[0].extract_text() and "Выполнено" in slide_text(deck.slides[1])
    for i, (role, summary) in enumerate(((b, "3 ответа · 3 ошибки"), (a, "1 ответ · 1 ошибка"))):
        page, slide = pdf.pages[2+i], deck.slides[4+i]
        for text in (compact(page.extract_text()), slide_text(slide)):
            assert "Разбор примерки" in text and summary in text and role["title"] in text
            for item in role["remediation"]["items"]:
                for key in ("skill", "feedback", "task"):
                    assert item[key] in text
        expected = [] if role is a else ["https://pulse.example" + step["url"]]
        assert [ref.get_object()["/A"]["/URI"] for ref in page.get("/Annots", [])] == expected
        assert [r.hyperlink.address for shape in slide.shapes for p in shape.text_frame.paragraphs
                for r in p.runs if r.hyperlink.address] == expected
        for shape in slide.shapes:
            assert 0 <= shape.left < shape.left + shape.width <= deck.slide_width
            assert 0 <= shape.top < shape.top + shape.height <= deck.slide_height
        for x, y in combinations(slide.shapes, 2):
            assert (x.top + x.height <= y.top or y.top + y.height <= x.top or
                    x.left + x.width <= y.left or y.left + y.width <= x.left), (x.name, y.name)
