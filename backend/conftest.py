"""Isolate pre-account curriculum tests from the HTTP login and site budget.

Only these existing suites simulate an admitted student and synthetic providers.
New suites (including access, visits, auth and transport integration) exercise
the deployed middleware by default. This file is not part of the application.
"""
import pytest


_CURRICULUM = set("""
    test_access_policy test_advantages test_admission test_answer_quality
    test_audit_fixes test_bot test_calibration test_cabinet test_career_filter
    test_career_life test_chat_context test_directions test_economy
    test_event_documents test_exports test_gigachat_compose test_hallucination_guard
    test_hr_demo_flow test_hr_live test_hr_partners test_interview test_mentor
    test_mentor_dialogue test_pivot_experience test_project_generation
    test_repository_review test_resume_pdf
""".split())


@pytest.fixture(autouse=True)
def curriculum_visitor(request, monkeypatch):
    if request.path.stem not in _CURRICULUM:
        return
    import site_stats

    async def simulated_dispatch():
        return True

    monkeypatch.setattr(site_stats, "require_student", lambda request: None)
    monkeypatch.setattr(site_stats, "admit_ai", simulated_dispatch)
    monkeypatch.setattr(site_stats, "ai_automatic_disabled", lambda: False)
