from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from talentops.api import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]
LETTER_TERMS = {
    ("C0001", "variable_comp"),
    ("C0001", "signing_bonus_repayment"),
    ("C0002", "variable_comp"),
    ("C0002", "signing_bonus_repayment"),
    ("C0002", "uncapped_commission"),
    ("C0003", "variable_comp"),
    ("C0004", "variable_comp"),
    ("C0004", "signing_bonus_repayment"),
    ("C0005", "variable_comp"),
    ("C0005", "signing_bonus_repayment"),
    ("C0006", "variable_comp"),
    ("C0007", "variable_comp"),
    ("C0007", "signing_bonus_repayment"),
    ("C0007", "accelerated_vesting"),
}


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DATA_DIR", str(REPO_ROOT / "data"))
    monkeypatch.setenv("DB_PATH", str(tmp_path / "talentops.db"))
    monkeypatch.setenv("AS_OF_DATE", "2025-05-31")
    with TestClient(create_app()) as test_client:
        yield test_client


def test_reconciliation_rule_counts_and_letter_terms(client: TestClient):
    result = client.get("/api/issues").json()
    counts = result["counts"]["by_rule"]
    expected = {
        "OFFER_STATUS_CONFLICT": 9,
        "HR_HIRE_ATS_CONFLICT": 7,
        "ACCEPTED_NOT_IN_HR": 32,
        "BONUS_TERMS_CONFLICT": 14,
        "OFFER_DATE_MISMATCH": 52,
        "CLOSE_BEFORE_OFFER": 2,
        "STAGE_AGE_INVALID": 41,
        "MISSING_EXIT_REASON": 79,
    }
    for rule, count in expected.items():
        assert counts[rule] == count
    actual_letter_terms = {
        (issue["candidate_id"], issue["id"].rsplit(":", 1)[-1])
        for issue in result["issues"]
        if issue["rule"] == "LETTER_TERM_MISMATCH"
    }
    assert actual_letter_terms == LETTER_TERMS


def test_issue_ids_are_stable_across_independent_loads(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setenv("DATA_DIR", str(REPO_ROOT / "data"))
    monkeypatch.setenv("AS_OF_DATE", "2025-05-31")
    ids = []
    for index in range(2):
        monkeypatch.setenv("DB_PATH", str(tmp_path / f"independent-{index}.db"))
        with TestClient(create_app()) as test_client:
            response = test_client.get("/api/issues").json()
            ids.append({issue["id"] for issue in response["issues"]})
    assert ids[0] == ids[1]


def test_offer_status_resolution_updates_trusted_hires_and_audit(client: TestClient):
    overview = client.get("/api/overview").json()
    assert overview["kpis"]["reported_hires"] == 52
    assert overview["kpis"]["trusted_hires"] == 43

    conflicts = client.get(
        "/api/issues", params={"rule": "OFFER_STATUS_CONFLICT"}
    ).json()["issues"]
    issue_id = conflicts[0]["id"]
    resolved = client.post(
        f"/api/issues/{issue_id}/resolve",
        json={"action": "select_option", "option_id": "pipeline"},
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "resolved"
    assert client.get("/api/overview").json()["kpis"]["trusted_hires"] == 44

    reopened = client.post(f"/api/issues/{issue_id}/reopen")
    assert reopened.status_code == 200
    assert reopened.json()["status"] == "open"
    assert client.get("/api/overview").json()["kpis"]["trusted_hires"] == 43
    audit = client.get("/api/audit").json()
    assert [event["action"] for event in audit[:2]] == ["reopen", "select_option"]


def test_overview_top_issues_round_robin_rules(client: TestClient):
    overview = client.get("/api/overview").json()
    assert [issue["rule"] for issue in overview["top_issues"][:2]] == [
        "OFFER_STATUS_CONFLICT",
        "HR_HIRE_ATS_CONFLICT",
    ]


def test_candidate_letter_clauses_are_deduplicated_and_normalized(client: TestClient):
    c0002_letter = client.get("/api/candidates/C0002").json()["letter"]
    assert "Commission:" not in " ".join(c0002_letter["clauses"])
    assert "uncapped" in c0002_letter["clauses"]
    assert "uncapped" in c0002_letter["variable_text"]
    assert any("repayment obligation" in clause for clause in c0002_letter["clauses"])
    assert all(clause == " ".join(clause.split()) for clause in c0002_letter["clauses"])

    c0007_letter = client.get("/api/candidates/C0007").json()["letter"]
    assert any("accelerated vesting" in clause for clause in c0007_letter["clauses"])
    assert any("repayment obligation" in clause for clause in c0007_letter["clauses"])


def test_resolution_validation_and_role_permissions(client: TestClient):
    issue_id = client.get(
        "/api/issues", params={"rule": "OFFER_STATUS_CONFLICT"}
    ).json()["issues"][0]["id"]
    assert client.post(
        f"/api/issues/{issue_id}/resolve",
        json={"action": "select_option", "option_id": "not_an_option"},
    ).status_code == 400
    assert client.post(
        f"/api/issues/{issue_id}/resolve",
        json={"action": "custom_value", "value": "Accepted"},
    ).status_code == 400
    assert client.post(
        f"/api/issues/{issue_id}/resolve",
        json={"action": "dismiss"},
    ).status_code == 400
    for role in ("leadership", "hiring_manager"):
        response = client.post(
            f"/api/issues/{issue_id}/resolve",
            headers={"X-View-As": role},
            json={"action": "select_option", "option_id": "pipeline"},
        )
        assert response.status_code == 403


def test_hiring_plan_contract_values(client: TestClient):
    response = client.get("/api/hiring-plan")
    assert response.status_code == 200
    plan = response.json()
    assert {
        key: plan["totals"][key]
        for key in ("approved", "filled", "open", "overdue_open")
    } == {"approved": 203, "filled": 117, "open": 86, "overdue_open": 58}
    engineering = [row for row in plan["rows"] if row["department"] == "Engineering" and row["open"]]
    assert sum(row["open"] for row in engineering) == 18
    assert all(row["overdue"] for row in engineering)
    marketing = [row for row in plan["by_department"] if row["department"] == "Marketing"][0]
    assert (marketing["open"], marketing["overdue_open"], marketing["committed"]) == (24, 18, 10)
    marketing_l4 = next(
        row for row in plan["rows"] if row["department"] == "Marketing" and row["level"] == "L4"
    )
    assert marketing_l4["active_candidates"] == 0
    assert marketing_l4["status"] == "critical"


def test_hiring_manager_plan_uses_global_metrics_and_scoped_departments(
    client: TestClient,
):
    headers = {"X-View-As": "hiring_manager", "X-Manager": "Alex Rivera"}
    manager_candidates = client.get("/api/candidates", headers=headers).json()
    manager_departments = {candidate["department"] for candidate in manager_candidates}
    assert "Engineering" in manager_departments

    people_ops_plan = client.get("/api/hiring-plan").json()
    manager_plan = client.get("/api/hiring-plan", headers=headers).json()
    planned_departments = {row["department"] for row in people_ops_plan["rows"]}
    expected_departments = manager_departments & planned_departments
    assert {row["department"] for row in manager_plan["rows"]} == expected_departments
    assert {
        row["department"] for row in manager_plan["by_department"]
    } == expected_departments

    manager_engineering_l2 = next(
        row
        for row in manager_plan["rows"]
        if row["department"] == "Engineering" and row["level"] == "L2"
    )
    people_ops_engineering_l2 = next(
        row
        for row in people_ops_plan["rows"]
        if row["department"] == "Engineering" and row["level"] == "L2"
    )
    assert manager_engineering_l2["coverage_ratio"] == people_ops_engineering_l2[
        "coverage_ratio"
    ]

    overview = client.get("/api/overview", headers=headers).json()
    assert all(
        row["department"] in expected_departments for row in overview["plan_risks"]
    )
    assert overview["kpis"]["open_seats"] == manager_plan["totals"]["open"]
    assert overview["kpis"]["overdue_seats"] == manager_plan["totals"]["overdue_open"]


def test_role_scope_and_masking(client: TestClient):
    manager_headers = {
        "X-View-As": "hiring_manager",
        "X-Manager": "Jordan Kim",
    }
    manager_candidates = client.get(
        "/api/candidates", headers=manager_headers
    ).json()
    assert manager_candidates
    assert {row["hiring_manager"] for row in manager_candidates} == {"Jordan Kim"}
    assert client.get(
        "/api/issues",
        headers=manager_headers,
        params={"category": "Offer terms"},
    ).json()["issues"] == []
    manager_detail = client.get(
        "/api/candidates/C0001", headers=manager_headers
    ).json()
    manager_offer = manager_detail["offer"]
    assert manager_offer["base_salary"] is None
    assert "base_salary" in manager_offer["masked"]
    assert manager_offer["bonus_target_pct"] is None

    leadership = client.get(
        "/api/candidates/C0001",
        headers={"X-View-As": "leadership"},
    ).json()
    assert leadership["offer"]["base_salary"] is None

    recruiting = client.get(
        "/api/candidates/C0001",
        headers={"X-View-As": "recruiting"},
    ).json()
    assert recruiting["offer"]["base_salary"] == 135000
    people_events = client.get(
        "/api/people", headers={"X-View-As": "recruiting"}
    ).json()["events"]
    assert people_events
    assert all(event["base_salary_usd"] is None for event in people_events)
    assert all("base_salary_usd" in event["masked"] for event in people_events)
    people_ops_events = client.get("/api/people").json()["events"]
    assert any(event["base_salary_usd"] is not None for event in people_ops_events)
    assert all(event["masked"] == [] for event in people_ops_events)


def test_meta_and_reports_are_available(client: TestClient):
    meta = client.get("/api/meta").json()
    assert meta["product"] == "Cognition Talent Ops"
    assert meta["as_of_date"] == "2025-05-31"
    assert len(meta["sources"]) == 12
    reports = client.get("/api/reports").json()
    assert reports["hires"]["reported"] == 52
    assert reports["hires"]["trusted"] == 43
    assert len(reports["funnel"]) >= 2
