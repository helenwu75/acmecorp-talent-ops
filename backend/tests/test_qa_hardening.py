from __future__ import annotations

import csv
import io
from pathlib import Path

from fastapi.testclient import TestClient

from talentops.api import create_app
from talentops.letters import parse_letter

DATA_DIR = Path(__file__).resolve().parents[2] / "data"


def _client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("DATA_DIR", str(DATA_DIR))
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("DB_PATH", str(tmp_path / "talentops.db"))
    return TestClient(create_app())


def test_cross_page_invariants_before_and_after_resolve_and_reopen(tmp_path: Path, monkeypatch):
    with _client(tmp_path, monkeypatch) as client:
        headers = {"X-View-As": "people_ops"}

        def assert_invariants():
            ov = client.get("/api/overview", headers=headers).json()
            rep = client.get("/api/reports", headers=headers).json()
            iss = client.get("/api/issues?status=open", headers=headers).json()
            cands = client.get("/api/candidates", headers=headers).json()
            plan = client.get("/api/hiring-plan", headers=headers).json()

            # 1. Overview open issues == Reconciliation open issues (including by severity!)
            assert sum(ov["kpis"]["open_issues"].values()) == iss["counts"]["by_status"]["open"]
            assert ov["kpis"]["open_issues"] == iss["counts"]["open_by_severity"]

            # 2. Hires match across Overview, Reports, and Candidates
            assert ov["kpis"]["reported_hires"] == rep["hires"]["reported"]
            assert ov["kpis"]["trusted_hires"] == rep["hires"]["trusted"]
            assert ov["kpis"]["hr_confirmed_starts"] == rep["hires"]["hr_confirmed"]
            assert ov["hire_bridge"]["hr_confirmed"] == ov["kpis"]["hr_confirmed_starts"]
            assert sum(c["trusted_status"] == "Hired" for c in cands) == ov["kpis"]["trusted_hires"]

            # 3. 21+ days in stage matches between Reports and Candidates
            active_over_21 = sum(
                c["disposition"] == "Active" and c["days_in_current_stage"] >= 21 for c in cands
            )
            assert sum(r["over_21_days"] for r in rep["stage_aging"]) == active_over_21

            # 4. Source check for stage age matches STAGE_AGE_INVALID rule total
            stage_check = next(
                c for c in rep["source_checks"] if "stage age" in c["check"].lower()
            )
            assert stage_check["failing"] == iss["counts"]["by_rule"]["STAGE_AGE_INVALID"]

            # 5. Open seats & overdue seats match between Overview and Hiring Plan
            assert ov["kpis"]["open_seats"] == plan["totals"]["open"]
            assert ov["kpis"]["overdue_seats"] == plan["totals"]["overdue_open"]

        assert_invariants()

        # Resolve OFFER_STATUS_CONFLICT:C1055 -> Accepted
        res = client.post(
            "/api/issues/OFFER_STATUS_CONFLICT:C1055/resolve",
            headers=headers,
            json={"action": "select_option", "option_id": "pipeline", "note": "Verified signed"},
        )
        assert res.status_code == 200
        assert res.json()["status"] == "resolved"
        ov_after = client.get("/api/overview", headers=headers).json()
        assert ov_after["kpis"]["trusted_hires"] == 44
        assert ov_after["hire_bridge"]["offer_log_accepted"] == 44
        assert ov_after["hire_bridge"]["offer_conflicts_open"] == 8
        assert_invariants()

        # Resolve first HR_HIRE_ATS_CONFLICT -> Hired (people_events)
        hr_issues = client.get("/api/issues?rule=HR_HIRE_ATS_CONFLICT", headers=headers).json()["issues"]
        assert len(hr_issues) > 0
        hr_issue_id = hr_issues[0]["id"]
        res_hr = client.post(
            f"/api/issues/{hr_issue_id}/resolve",
            headers=headers,
            json={"action": "select_option", "option_id": "people_events", "note": "Confirmed on payroll"},
        )
        assert res_hr.status_code == 200
        ov_hr = client.get("/api/overview", headers=headers).json()
        assert ov_hr["kpis"]["trusted_hires"] == 45
        assert_invariants()

        # Reopen both and verify return to baseline
        assert client.post("/api/issues/OFFER_STATUS_CONFLICT:C1055/reopen", headers=headers).status_code == 200
        assert client.post(f"/api/issues/{hr_issue_id}/reopen", headers=headers).status_code == 200
        ov_reopened = client.get("/api/overview", headers=headers).json()
        assert ov_reopened["kpis"]["trusted_hires"] == 43
        assert ov_reopened["hire_bridge"]["offer_log_accepted"] == 43
        assert_invariants()


def test_all_eight_offer_letters_parse_and_reconcile(tmp_path: Path, monkeypatch):
    letters_dir = DATA_DIR / "offer_letters"
    letter_files = sorted(letters_dir.glob("*.txt"))
    assert len(letter_files) == 8

    parsed = {}
    for path in letter_files:
        item = parse_letter(path.read_text(encoding="utf-8"), f"offer_letters/{path.name}")
        parsed[item["candidate_id"]] = item
        assert item["offer_date"]
        assert item["start_date"]
        assert item["base_salary_usd"] > 0

    # Specific tricky clauses verified across all 8 letters
    assert parsed["C0001"]["has_signing_repayment"] is True
    assert parsed["C0002"]["has_uncapped_commission"] is True
    assert parsed["C0002"]["ote_usd"] == 142500
    assert parsed["C0006"]["variable_label"] == "Hiring Bonus"
    assert parsed["C0007"]["has_accelerated_vesting"] is True
    assert parsed["C0007"]["equity_usd"] == 100000
    assert parsed["C0008"]["equity_usd"] == 0
    assert parsed["C0008"]["signing_bonus_usd"] == 0

    # Non-2025 year & hyphenated name parse cleanly
    sample_2026 = (
        (letters_dir / "offer_letter_alex_martinez.txt")
        .read_text(encoding="utf-8")
        .replace("2025", "2026")
        .replace("Alex Martinez", "Alex O'Connor-Martinez")
    )
    p2026 = parse_letter(sample_2026, "offer_letters/offer_letter_alex_martinez.txt")
    assert p2026["offer_date"].startswith("2026-")
    assert p2026["candidate_name"] == "Alex O'Connor-Martinez"


def test_adversarial_uploads_rejected_with_422_and_do_not_corrupt_state(tmp_path: Path, monkeypatch):
    with _client(tmp_path, monkeypatch) as client:
        headers = {"X-View-As": "people_ops"}
        raw_offers = (DATA_DIR / "offer_log.csv").read_text(encoding="utf-8")

        # 1. Malformed date returns 422 (NOT 500) and server stays healthy
        rows_bad_date = list(csv.DictReader(io.StringIO(raw_offers)))
        rows_bad_date[0]["offer_date"] = "not-a-date"
        buf_date = io.StringIO()
        wd = csv.DictWriter(buf_date, fieldnames=list(rows_bad_date[0].keys()), lineterminator="\n")
        wd.writeheader()
        wd.writerows(rows_bad_date)
        r1 = client.post(
            "/api/sources/offer_log.csv",
            headers=headers,
            files={"file": ("offer_log.csv", buf_date.getvalue().encode(), "text/csv")},
        )
        assert r1.status_code == 422
        assert any(e["column"] == "offer_date" for e in r1.json()["errors"])
        assert client.get("/api/overview", headers=headers).status_code == 200

        # 2. Blank unique key returns 422
        rows = list(csv.DictReader(io.StringIO(raw_offers)))
        rows[0]["candidate_id"] = ""
        buf = io.StringIO()
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
        r2 = client.post(
            "/api/sources/offer_log.csv",
            headers=headers,
            files={"file": ("offer_log.csv", buf.getvalue().encode(), "text/csv")},
        )
        assert r2.status_code == 422
        assert any(e["column"] == "candidate_id" for e in r2.json()["errors"])

        # 3. Non-finite float (NaN / Inf) returns 422
        rows_nan = list(csv.DictReader(io.StringIO(raw_offers)))
        rows_nan[0]["ote_usd"] = "NaN"
        buf2 = io.StringIO()
        w2 = csv.DictWriter(buf2, fieldnames=list(rows_nan[0].keys()), lineterminator="\n")
        w2.writeheader()
        w2.writerows(rows_nan)
        r3 = client.post(
            "/api/sources/offer_log.csv",
            headers=headers,
            files={"file": ("offer_log.csv", buf2.getvalue().encode(), "text/csv")},
        )
        assert r3.status_code == 422

        # 4. 2026-dated offer letter upload succeeds with 200
        letter_2026 = (DATA_DIR / "offer_letters" / "offer_letter_alex_martinez.txt").read_text(encoding="utf-8").replace("2025", "2026")
        r4 = client.post(
            "/api/sources/offer_letters/offer_letter_alex_martinez.txt",
            headers=headers,
            files={"file": ("offer_letter_alex_martinez.txt", letter_2026.encode(), "text/plain")},
        )
        assert r4.status_code == 200


def test_csv_formula_injection_escaped_on_export(tmp_path: Path, monkeypatch):
    with _client(tmp_path, monkeypatch) as client:
        headers = {"X-View-As": "people_ops"}
        created = client.post(
            "/api/candidates",
            headers=headers,
            json={
                "candidate_name": "=CMD|' /C calc'!A0",
                "role": "Staff Engineer",
                "department": "Engineering",
                "level": "L4",
                "hiring_manager": "Lisa Patel",
                "source": "Referral",
            },
        )
        assert created.status_code == 200
        cid = created.json()["candidate_id"]
        exported = client.get(f"/api/candidates.csv?q={cid}", headers=headers)
        assert exported.status_code == 200
        rows = list(csv.DictReader(io.StringIO(exported.text)))
        assert len(rows) == 1
        assert rows[0]["candidate_name"].startswith("'=")


def test_search_matches_role_in_candidates_and_people(tmp_path: Path, monkeypatch):
    with _client(tmp_path, monkeypatch) as client:
        headers = {"X-View-As": "people_ops"}
        cands = client.get("/api/candidates?q=Engineer", headers=headers).json()
        assert len(cands) > 0
        assert all(
            "engineer" in c["role"].lower()
            or "engineer" in c["candidate_name"].lower()
            or "engineer" in c["candidate_id"].lower()
            for c in cands
        )
        ppl = client.get("/api/people?q=Engineer", headers=headers).json()["events"]
        assert len(ppl) > 0


def test_audit_history_survives_after_source_upload_clears_issue(tmp_path: Path, monkeypatch):
    with _client(tmp_path, monkeypatch) as client:
        headers = {"X-View-As": "people_ops"}
        assert (
            client.post(
                "/api/issues/OFFER_STATUS_CONFLICT:C1055/resolve",
                headers=headers,
                json={"action": "select_option", "option_id": "pipeline", "note": "Keep audit"},
            ).status_code
            == 200
        )
        raw_offers = (DATA_DIR / "offer_log.csv").read_text(encoding="utf-8")
        rows = list(csv.DictReader(io.StringIO(raw_offers)))
        for row in rows:
            if row["candidate_id"] == "C1055":
                row["offer_status"] = "Accepted"
        buf = io.StringIO()
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
        demo_offers = buf.getvalue().encode()
        assert (
            client.post(
                "/api/sources/offer_log.csv",
                headers=headers,
                files={"file": ("offer_log.csv", demo_offers, "text/csv")},
            ).status_code
            == 200
        )
        audit = client.get("/api/audit?limit=50", headers=headers).json()
        assert any(e["issue_id"] == "OFFER_STATUS_CONFLICT:C1055" for e in audit)
        assert any(e["action"] == "source_uploaded" for e in audit)


def test_rbac_raw_api_masking_and_page_blocks(tmp_path: Path, monkeypatch):
    with _client(tmp_path, monkeypatch) as client:
        # Hiring manager: blocked from overview, issues, people, reports, sources
        manager = client.get("/api/meta", headers={"X-View-As": "people_ops"}).json()["managers"][0]
        hm = {"X-View-As": "hiring_manager", "X-Manager": manager}
        for path in ("/api/overview", "/api/issues", "/api/people", "/api/reports", "/api/sources", "/api/audit"):
            assert client.get(path, headers=hm).status_code == 403
        # Hiring manager: candidates strictly scoped to selected manager, plan budget masked
        hm_cands = client.get("/api/candidates", headers=hm).json()
        assert len(hm_cands) > 0
        assert all(c["hiring_manager"] == manager for c in hm_cands)
        hm_plan = client.get("/api/hiring-plan", headers=hm).json()
        assert all(r["annual_budget_usd"] is None for r in hm_plan["rows"])
        assert all(d["annual_budget_usd"] is None for d in hm_plan["by_department"])

        # Leadership: blocked from reconciliation, candidates, sources; People HR fields masked
        lead = {"X-View-As": "leadership"}
        for path in ("/api/issues", "/api/candidates", "/api/sources", "/api/audit"):
            assert client.get(path, headers=lead).status_code == 403
        lead_people = client.get("/api/people", headers=lead).json()["events"]
        assert len(lead_people) > 0
        assert all(e["base_salary_usd"] is None for e in lead_people)
        assert all(e["termination_reason"] is None for e in lead_people)
        assert all(e["tenure_months"] is None for e in lead_people)


def test_token_auth_mode_enforces_signed_bearer_tokens(tmp_path: Path, monkeypatch):
    from talentops.access import create_access_token

    secret = "test-hmac-secret-acmecorp"
    monkeypatch.setenv("AUTH_MODE", "token")
    monkeypatch.setenv("AUTH_SECRET", secret)
    with _client(tmp_path, monkeypatch) as client:
        assert client.get("/api/overview").status_code == 401
        assert (
            client.get("/api/overview", headers={"Authorization": "Bearer invalid.token.sig"}).status_code
            == 401
        )
        expired = create_access_token("people_ops", secret, exp_seconds=-10)
        assert (
            client.get("/api/overview", headers={"Authorization": f"Bearer {expired}"}).status_code
            == 401
        )
        lead_tok = create_access_token("leadership", secret)
        assert (
            client.get("/api/overview", headers={"Authorization": f"Bearer {lead_tok}"}).status_code
            == 200
        )
        assert (
            client.get("/api/sources", headers={"Authorization": f"Bearer {lead_tok}"}).status_code
            == 403
        )
        po_tok = create_access_token("people_ops", secret)
        manager = client.get("/api/meta", headers={"Authorization": f"Bearer {po_tok}"}).json()["managers"][0]
        hm_tok = create_access_token("hiring_manager", secret, manager=manager)
        cands = client.get("/api/candidates", headers={"Authorization": f"Bearer {hm_tok}"}).json()
        assert len(cands) > 0
        assert all(c["hiring_manager"] == manager for c in cands)


def test_sync_connector_endpoint_json_and_validation(tmp_path: Path, monkeypatch):
    with _client(tmp_path, monkeypatch) as client:
        headers = {"X-View-As": "people_ops"}
        connectors = client.get("/api/sync/connectors", headers=headers).json()["connectors"]
        assert {c["connector"] for c in connectors} == {"greenhouse", "offer_log", "rippling", "headcount_plan"}
        assert client.post("/api/sync/unknown", headers=headers, json={"records": []}).status_code == 404

        raw = client.get("/api/sources/offer_log.csv", headers=headers).text
        rows = list(csv.DictReader(io.StringIO(raw)))
        for row in rows:
            if row["candidate_id"] == "C1055":
                row["offer_status"] = "Accepted"
                row["offer_date"] = "2025-05-01"
                row["start_date"] = "2025-06-15"
        resp = client.post("/api/sync/offer_log", headers=headers, json={"records": rows})
        assert resp.status_code == 200
        body = resp.json()
        assert body["connector"] == "offer_log"
        assert body["origin"] == "synced"
        assert "OFFER_STATUS_CONFLICT:C1055" in body["cleared"]
