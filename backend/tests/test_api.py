from __future__ import annotations

import csv
import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from talentops.api import create_app
from talentops.letters import parse_letter
from talentops.rules import RULES
from talentops.store import default_upload_dir

REPO_ROOT = Path(__file__).resolve().parents[2]
LETTER_EXPECTATIONS = [
    (
        "C0001",
        "offer_letter_alex_martinez.txt",
        135000,
        15,
        20250,
        "Performance Bonus",
        155250,
        50000,
        10000,
        True,
        False,
        False,
        "2025-06-02",
    ),
    (
        "C0002",
        "offer_letter_priya_sharma.txt",
        95000,
        20,
        19000,
        "Commission",
        142500,
        0,
        5000,
        True,
        True,
        False,
        "2025-06-09",
    ),
    (
        "C0003",
        "offer_letter_jordan_wu.txt",
        125000,
        15,
        18750,
        "Performance Bonus",
        143750,
        40000,
        0,
        False,
        False,
        False,
        "2025-06-16",
    ),
    (
        "C0004",
        "offer_letter_casey_thompson.txt",
        105000,
        10,
        10500,
        "Pipeline Bonus",
        117000,
        30000,
        7500,
        True,
        False,
        False,
        "2025-06-23",
    ),
    (
        "C0005",
        "offer_letter_riley_nguyen.txt",
        90000,
        10,
        9000,
        "Commission",
        103500,
        15000,
        5000,
        True,
        False,
        False,
        "2025-06-30",
    ),
    (
        "C0006",
        "offer_letter_sam_patel.txt",
        85000,
        10,
        8500,
        "Hiring Bonus",
        93500,
        10000,
        0,
        False,
        False,
        False,
        "2025-07-07",
    ),
    (
        "C0007",
        "offer_letter_morgan_davis.txt",
        165000,
        20,
        33000,
        "Performance Bonus",
        198000,
        100000,
        15000,
        True,
        False,
        True,
        "2025-06-16",
    ),
    (
        "C0008",
        "offer_letter_drew_kim.txt",
        75000,
        5,
        3750,
        None,
        None,
        0,
        0,
        False,
        False,
        False,
        "2025-07-14",
    ),
]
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
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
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
        monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / f"uploads-{index}"))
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


def test_overview_hire_bridge_and_rule_checks_are_scoped(client: TestClient):
    overview = client.get("/api/overview").json()
    bridge = overview["hire_bridge"]
    assert bridge["pipeline_hired"] == 52
    assert bridge["offer_conflicts_open"] == 9
    assert bridge["offer_log_accepted"] == 43
    assert bridge["due_to_start"] == 32
    assert bridge["hr_confirmed"] == 0
    assert set(bridge) == {
        "pipeline_hired",
        "offer_conflicts_open",
        "offer_log_accepted",
        "due_to_start",
        "hr_confirmed",
    }
    assert [check["rule"] for check in overview["checks"]] == list(RULES)
    assert all(
        set(check) == {"rule", "label", "severity", "owner", "open", "total"}
        for check in overview["checks"]
    )

    leadership_headers = {"X-View-As": "leadership"}
    leadership_counts = client.get(
        "/api/issues", headers=leadership_headers
    ).json()["counts"]["by_rule"]
    leadership_checks = client.get(
        "/api/overview", headers=leadership_headers
    ).json()["checks"]
    assert all(
        check["total"] == leadership_counts[check["rule"]]
        for check in leadership_checks
    )


def test_default_upload_dir_is_next_to_database(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "state" / "talentops.db"))
    monkeypatch.delenv("UPLOAD_DIR", raising=False)
    assert default_upload_dir() == tmp_path / "state" / "uploads"


@pytest.mark.parametrize("expected", LETTER_EXPECTATIONS)
def test_letter_parser_literal_expectations(expected):
    (
        candidate_id,
        filename,
        base_salary,
        bonus_pct,
        bonus_target,
        variable_label,
        ote,
        equity,
        signing_bonus,
        repayment,
        uncapped,
        accelerated,
        start_date,
    ) = expected
    path = REPO_ROOT / "data" / "offer_letters" / filename
    parsed = parse_letter(path.read_text(encoding="utf-8"), f"offer_letters/{filename}")
    assert (
        parsed["candidate_id"],
        parsed["base_salary_usd"],
        parsed["bonus_pct"],
        parsed["bonus_target_usd"],
        parsed["variable_label"],
        parsed["ote_usd"],
        parsed["equity_usd"],
        parsed["signing_bonus_usd"],
        parsed["has_signing_repayment"],
        parsed["has_uncapped_commission"],
        parsed["has_accelerated_vesting"],
        parsed["start_date"],
    ) == (
        candidate_id,
        base_salary,
        bonus_pct,
        bonus_target,
        variable_label,
        ote,
        equity,
        signing_bonus,
        repayment,
        uncapped,
        accelerated,
        start_date,
    )


def test_letter_api_clauses_match_source_text_contract(client: TestClient):
    for (
        candidate_id,
        _filename,
        _base_salary,
        _bonus_pct,
        _bonus_target,
        _variable_label,
        _ote,
        _equity,
        _signing_bonus,
        repayment,
        _uncapped,
        accelerated,
        _start_date,
    ) in LETTER_EXPECTATIONS:
        letter = client.get(f"/api/candidates/{candidate_id}").json()["letter"]
        clauses = letter["clauses"]
        assert all(
            "  " not in clause and "\n" not in clause and "\r" not in clause
            for clause in clauses
        )
        assert all(clause != letter["variable_text"] for clause in clauses)
        if repayment:
            assert any("12-month repayment obligation" in clause for clause in clauses)
        if accelerated:
            assert any(
                "accelerated vesting on change of control" in clause
                for clause in clauses
            )
    c0002_clauses = client.get("/api/candidates/C0002").json()["letter"]["clauses"]
    assert sum("uncapped" in clause.lower() for clause in c0002_clauses) == 1


def _csv_payload(
    filename: str,
    *,
    update=None,
    omit_column: str | None = None,
) -> bytes:
    path = REPO_ROOT / "data" / filename
    with path.open(encoding="utf-8", newline="") as source:
        reader = csv.DictReader(source)
        columns = list(reader.fieldnames or [])
        rows = list(reader)
    if update:
        for row in rows:
            update(row)
    if omit_column:
        columns.remove(omit_column)
    output = io.StringIO(newline="")
    writer = csv.DictWriter(output, fieldnames=columns)
    writer.writeheader()
    writer.writerows({column: row[column] for column in columns} for row in rows)
    return output.getvalue().encode("utf-8")


def test_sources_list_download_permissions_and_offer_upload(client: TestClient):
    sources = client.get("/api/sources").json()["files"]
    assert len(sources) == 12
    assert set(sources[0]) == {
        "file",
        "kind",
        "rows",
        "sha256",
        "loaded_at",
        "origin",
        "uploaded_at",
        "open_issues",
    }
    offer = next(source for source in sources if source["file"] == "offer_log.csv")
    assert offer["kind"] == "csv"
    assert offer["origin"] == "original"
    assert offer["uploaded_at"] is None
    assert client.get(
        "/api/sources", headers={"X-View-As": "leadership"}
    ).status_code == 200

    source_path = REPO_ROOT / "data" / "offer_log.csv"
    source_bytes = source_path.read_bytes()
    original = _csv_payload(
        "offer_log.csv",
        update=lambda row: row.update(
            offer_status="Accepted"
        )
        if row["candidate_id"] == "C1055"
        else None,
    )
    upload = client.post(
        "/api/sources/offer_log.csv",
        files={"file": ("offer_log.csv", original, "text/csv")},
    )
    assert upload.status_code == 200
    result = upload.json()
    assert set(result) == {
        "file",
        "origin",
        "added",
        "cleared",
        "open_total",
        "open_by_severity",
    }
    assert "OFFER_STATUS_CONFLICT:C1055" in result["cleared"]
    assert source_path.read_bytes() == source_bytes
    assert client.get("/api/overview").json()["hire_bridge"]["offer_log_accepted"] == 44
    current = next(
        source
        for source in client.get("/api/sources").json()["files"]
        if source["file"] == "offer_log.csv"
    )
    assert current["origin"] == "uploaded"
    assert current["uploaded_at"] is not None
    assert client.get("/api/sources/offer_log.csv").content == original
    audit = client.get("/api/audit").json()
    source_event = next(event for event in audit if event["action"] == "source_uploaded")
    assert source_event["file"] == "offer_log.csv"
    assert source_event["sha256"] == current["sha256"]

    assert client.get(
        "/api/sources/offer_log.csv",
        headers={"X-View-As": "hiring_manager", "X-Manager": "Alex Rivera"},
    ).status_code == 403
    assert client.post(
        "/api/sources/offer_log.csv",
        headers={"X-View-As": "leadership"},
        files={"file": ("offer_log.csv", original, "text/csv")},
    ).status_code == 403
    assert client.get("/api/sources/unknown.csv").status_code == 404
    assert client.get(
        "/api/sources/offer_log.csv",
        headers={"X-View-As": "recruiting"},
    ).status_code == 200


def test_letter_upload_and_invalid_csv_are_atomic(client: TestClient):
    letter_file = "offer_letters/offer_letter_alex_martinez.txt"
    letter_path = REPO_ROOT / "data" / letter_file
    original_letter = letter_path.read_bytes()
    changed_letter = original_letter.replace(b"$135,000", b"$136,000", 1)
    letter_upload = client.post(
        f"/api/sources/{letter_file}",
        files={"file": (Path(letter_file).name, changed_letter, "text/plain")},
    )
    assert letter_upload.status_code == 200
    assert any(
        issue_id.startswith("LETTER_TERM_MISMATCH:")
        and issue_id.endswith(":base_salary")
        for issue_id in letter_upload.json()["added"]
    )

    mismatched_id = original_letter.replace(b"C0001", b"C0002", 1)
    rejected_letter = client.post(
        f"/api/sources/{letter_file}",
        files={"file": (Path(letter_file).name, mismatched_id, "text/plain")},
    )
    assert rejected_letter.status_code == 422
    assert rejected_letter.json()["detail"] == "Validation failed"

    before = client.get("/api/issues").json()
    invalid = _csv_payload("offer_log.csv", omit_column="offer_status")
    rejected = client.post(
        "/api/sources/offer_log.csv",
        files={"file": ("offer_log.csv", invalid, "text/csv")},
    )
    assert rejected.status_code == 422
    assert rejected.json()["detail"] == "Validation failed"
    assert rejected.json()["errors"][0]["column"] == "offer_status"
    assert client.get("/api/issues").json() == before


def test_source_upload_rejects_files_over_five_megabytes(client: TestClient):
    before = client.get("/api/issues").json()
    response = client.post(
        "/api/sources/offer_log.csv",
        files={"file": ("offer_log.csv", b"x" * (5 * 1024 * 1024 + 1), "text/csv")},
    )
    assert response.status_code == 413
    assert client.get("/api/issues").json() == before


def test_reset_restores_uploaded_sources(client: TestClient):
    offer_csv = _csv_payload(
        "offer_log.csv",
        update=lambda row: row.update(offer_status="Accepted")
        if row["candidate_id"] == "C1055"
        else None,
    )
    assert client.post(
        "/api/sources/offer_log.csv",
        files={"file": ("offer_log.csv", offer_csv, "text/csv")},
    ).status_code == 200
    reset = client.post("/api/admin/reset")
    assert reset.status_code == 200
    assert client.get("/api/issues").json()["counts"]["by_status"]["open"] == 253
    assert {
        source["origin"] for source in client.get("/api/sources").json()["files"]
    } == {"original"}


def test_bulk_resolve_and_csv_exports(client: TestClient):
    issue_response = client.get(
        "/api/issues", params={"rule": "OFFER_DATE_MISMATCH"}
    ).json()
    issue_ids = [issue["id"] for issue in issue_response["issues"]]
    first_issue = client.get(f"/api/issues/{issue_ids[0]}").json()
    option_id = first_issue["options"][0]["id"]

    assert client.post(
        "/api/issues/bulk-resolve",
        json={"rule": "OFFER_DATE_MISMATCH", "option_id": "not-an-option"},
    ).status_code == 422
    assert client.post(
        "/api/issues/bulk-resolve",
        headers={"X-View-As": "leadership"},
        json={"rule": "OFFER_DATE_MISMATCH", "option_id": option_id},
    ).status_code == 403
    bulk = client.post(
        "/api/issues/bulk-resolve",
        json={"rule": "OFFER_DATE_MISMATCH", "option_id": option_id},
    )
    assert bulk.status_code == 200
    assert bulk.json() == {"resolved": 52, "ids": sorted(issue_ids)}
    events = client.get("/api/audit").json()
    assert sum(
        event["action"] == "select_option" and event["issue_id"] in set(issue_ids)
        for event in events
    ) == 52

    open_issues = client.get("/api/issues", params={"status": "open"}).json()["issues"]
    issue_csv = client.get("/api/issues.csv", params={"status": "open"})
    issue_rows = list(csv.DictReader(io.StringIO(issue_csv.text)))
    assert len(issue_rows) == len(open_issues)
    assert list(issue_rows[0]) == [
        "id",
        "rule",
        "severity",
        "title",
        "entity_id",
        "owner",
        "status",
        "resolution_option_label",
    ]

    params = {"department": "Engineering"}
    json_candidates = client.get("/api/candidates", params=params).json()
    candidate_csv = client.get("/api/candidates.csv", params=params)
    candidate_rows = list(csv.DictReader(io.StringIO(candidate_csv.text)))
    assert [row["candidate_id"] for row in candidate_rows] == [
        row["candidate_id"] for row in json_candidates
    ]
    leadership_csv = client.get(
        "/api/candidates.csv",
        headers={"X-View-As": "leadership"},
    )
    leadership_rows = list(csv.DictReader(io.StringIO(leadership_csv.text)))
    compensation_columns = (
        "base_salary",
        "bonus_target_pct",
        "bonus_target_usd",
        "commission_plan",
        "commission_detail",
        "ote_usd",
        "equity_grant_usd",
        "signing_bonus_usd",
    )
    assert leadership_rows
    assert all(
        row[column] == ""
        for row in leadership_rows
        for column in compensation_columns
    )
