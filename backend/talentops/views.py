from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date
from statistics import median
from typing import Any

from talentops.access import (
    COMPENSATION_FIELDS,
    HR_FIELDS,
    ROLE_DETAILS,
    Viewer,
    issue_allowed,
    mask_issue,
    masked_object,
    row_allowed,
)
from talentops.rules import RULES, SEVERITY_ORDER, sort_issues
from talentops.sources import SourceData
from talentops.trusted import linked_employee_ids, trusted_statuses

PIPELINE_FILE = "recruiting_pipeline.csv"
OFFER_FILE = "offer_log.csv"
PEOPLE_FILE = "people_events.csv"
PLAN_FILE = "headcount_plan.csv"
PIPELINE_STAGES = [
    "Applied",
    "Phone Screen",
    "Technical/Assessment",
    "Hiring Manager Interview",
    "Final Round",
    "Offer Extended",
    "Offer Accepted",
    "Rejected",
    "Withdrew",
]


def _index(rows: list[dict[str, Any]], key: str) -> dict[str, dict[str, Any]]:
    return {row[key]: row for row in rows}


def _as_date(value: str | None) -> date | None:
    return date.fromisoformat(value) if value else None


def _candidate_rows(data: SourceData, viewer: Viewer) -> list[dict[str, Any]]:
    return [
        row for row in data.tables[PIPELINE_FILE] if row_allowed(viewer, row)
    ]


def _offer_for_candidate(data: SourceData) -> dict[str, dict[str, Any]]:
    return _index(data.tables[OFFER_FILE], "candidate_id")


def _issue_summary(issue: dict[str, Any]) -> dict[str, Any]:
    return {
        key: issue[key]
        for key in (
            "id",
            "rule",
            "rule_label",
            "category",
            "severity",
            "owner",
            "title",
            "entity_type",
            "entity_id",
            "candidate_id",
            "candidate_name",
            "department",
            "hiring_manager",
            "status",
            "masked",
        )
    }


def candidate_summary(
    data: SourceData,
    candidate: dict[str, Any],
    trusted: dict[str, str],
    issues: list[dict[str, Any]],
) -> dict[str, Any]:
    offer = _offer_for_candidate(data).get(candidate["candidate_id"])
    open_count = sum(
        issue["candidate_id"] == candidate["candidate_id"] and issue["status"] == "open"
        for issue in issues
    )
    return {
        "candidate_id": candidate["candidate_id"],
        "candidate_name": candidate["candidate_name"],
        "role": candidate["role"],
        "department": candidate["department"],
        "level": candidate["level"],
        "hiring_manager": candidate["hiring_manager"],
        "source": candidate["source"],
        "applied_date": candidate["applied_date"],
        "current_stage": candidate["current_stage"],
        "disposition": candidate["disposition"],
        "trusted_status": trusted.get(candidate["candidate_id"], candidate["disposition"]),
        "days_in_current_stage": candidate["days_in_current_stage"],
        "total_days_in_process": candidate["total_days_in_process"],
        "offer_id": offer["offer_id"] if offer else None,
        "open_issue_count": open_count,
        "masked": [],
    }


def _scoped_issues(
    issues: list[dict[str, Any]], viewer: Viewer
) -> list[dict[str, Any]]:
    return [issue for issue in issues if issue_allowed(viewer, issue)]


def _top_issues(issues: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    rule_order = {rule: index for index, rule in enumerate(RULES)}
    ordered = sorted(
        issues,
        key=lambda issue: (
            SEVERITY_ORDER[issue["severity"]],
            rule_order[issue["rule"]],
            issue["id"],
        ),
    )
    by_rule: dict[str, list[dict[str, Any]]] = defaultdict(list)
    rule_sequence = []
    for issue in ordered:
        rule = issue["rule"]
        if rule not in by_rule:
            rule_sequence.append(rule)
        by_rule[rule].append(issue)

    result = []
    index = 0
    while len(result) < limit:
        selected = False
        for rule in rule_sequence:
            if index < len(by_rule[rule]):
                result.append(by_rule[rule][index])
                selected = True
                if len(result) == limit:
                    break
        if not selected:
            break
        index += 1
    return result


def _hr_confirmed(
    data: SourceData,
    statuses: dict[str, str],
    resolutions: dict[str, dict[str, Any]],
    as_of_date: date,
    candidate_ids: set[str] | None = None,
) -> int:
    hires = [row for row in data.tables[PEOPLE_FILE] if row["event_type"] == "Hire"]
    hire_names = {row["employee_name"] for row in hires}
    hire_ids = {row["employee_id"] for row in hires}
    count = 0
    for offer in data.tables[OFFER_FILE]:
        if candidate_ids is not None and offer["candidate_id"] not in candidate_ids:
            continue
        if statuses.get(offer["candidate_id"]) != "Hired":
            continue
        start_date = _as_date(offer["start_date"])
        if not start_date or start_date > as_of_date:
            continue
        candidate = next(
            (
                row
                for row in data.tables[PIPELINE_FILE]
                if row["candidate_id"] == offer["candidate_id"]
            ),
            None,
        )
        if not candidate:
            continue
        linked = linked_employee_ids(
            offer["candidate_id"], resolutions, offer["offer_id"]
        )
        if candidate["candidate_name"] in hire_names or linked.intersection(hire_ids):
            count += 1
    return count


def _plan_rows(
    data: SourceData,
    as_of_date: date,
    statuses: dict[str, str],
    viewer: Viewer,
) -> list[dict[str, Any]]:
    candidates = data.tables[PIPELINE_FILE]
    manager_departments = {
        candidate["department"] for candidate in _candidate_rows(data, viewer)
    }
    offers = _offer_for_candidate(data)
    grouped: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for candidate in candidates:
        grouped[(candidate["department"], candidate["level"])].append(candidate)

    rows = []
    for plan in data.tables[PLAN_FILE]:
        if viewer.role == "hiring_manager" and plan["department"] not in manager_departments:
            continue
        key = (plan["department"], plan["level"])
        matching = grouped[key]
        active = [row for row in matching if row["disposition"] == "Active"]
        late_stage = [
            row
            for row in active
            if row["current_stage"] in {"Final Round", "Offer Extended"}
        ]
        accepted_future = []
        for candidate in matching:
            offer = offers.get(candidate["candidate_id"])
            start_date = _as_date(offer["start_date"]) if offer else None
            if (
                offer
                and statuses.get(candidate["candidate_id"]) == "Hired"
                and start_date
                and start_date > as_of_date
            ):
                accepted_future.append(candidate)
        approved = plan["approved_headcount"]
        filled = plan["filled_seats"]
        open_seats = plan["open_seats"]
        committed = len(active) + len(accepted_future)
        coverage = committed / open_seats if open_seats else None
        target_date = _as_date(plan["target_start_date"])
        overdue = bool(open_seats > 0 and target_date and target_date < as_of_date)
        days_overdue = (as_of_date - target_date).days if overdue and target_date else 0
        median_stage = (
            median(row["days_in_current_stage"] for row in active) if active else None
        )
        if open_seats == 0:
            status = "filled"
        elif (overdue and coverage is not None and coverage < 1) or (
            plan["priority"] == "High" and not active
        ):
            status = "critical"
        elif overdue or (coverage is not None and coverage < 1):
            status = "at_risk"
        else:
            status = "on_track"
        drivers = []
        if not active:
            drivers.append("no_pipeline")
        if coverage is not None and coverage < 1:
            drivers.append("low_coverage")
        if overdue:
            drivers.append("overdue")
        if median_stage is not None and median_stage >= 21:
            drivers.append("stalled_pipeline")
        plan_row = {
                "department": plan["department"],
                "level": plan["level"],
                "priority": plan["priority"],
                "target_start_date": plan["target_start_date"],
                "notes": plan["notes"],
                "approved": approved,
                "filled": filled,
                "open": open_seats,
                "annual_budget_usd": plan["annual_budget_usd"],
                "active_candidates": len(active),
                "late_stage_candidates": len(late_stage),
                "accepted_future_starts": len(accepted_future),
                "committed": committed,
                "coverage_ratio": coverage,
                "overdue": overdue,
                "days_overdue": days_overdue,
                "median_days_in_stage": median_stage,
                "status": status,
                "drivers": drivers,
                "masked": [],
            }
        rows.append(
            masked_object(viewer, plan_row, {"annual_budget_usd"})
            if viewer.role == "hiring_manager"
            else plan_row
        )
    return rows


def _plan_department_summary(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    departments: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        departments[row["department"]].append(row)
    result = []
    for department, records in sorted(departments.items()):
        open_count = sum(row["open"] for row in records)
        committed = sum(row["committed"] for row in records)
        budgets = [row["annual_budget_usd"] for row in records if row["annual_budget_usd"] is not None]
        result.append(
            {
                "department": department,
                "approved": sum(row["approved"] for row in records),
                "filled": sum(row["filled"] for row in records),
                "open": open_count,
                "overdue_open": sum(row["open"] for row in records if row["overdue"]),
                "committed": committed,
                "coverage_ratio": committed / open_count if open_count else None,
                "critical_rows": sum(row["status"] == "critical" for row in records),
                "annual_budget_usd": sum(budgets) if budgets else None,
            }
        )
    return result


def hiring_plan(
    data: SourceData,
    as_of_date: date,
    statuses: dict[str, str],
    viewer: Viewer,
) -> dict[str, Any]:
    rows = _plan_rows(data, as_of_date, statuses, viewer)
    by_department = _plan_department_summary(rows)
    if viewer.role == "hiring_manager":
        for row in by_department:
            row["annual_budget_usd"] = None
    return {
        "rows": rows,
        "by_department": by_department,
        "totals": {
            "approved": sum(row["approved"] for row in rows),
            "filled": sum(row["filled"] for row in rows),
            "open": sum(row["open"] for row in rows),
            "overdue_open": sum(row["open"] for row in rows if row["overdue"]),
            "committed": sum(row["committed"] for row in rows),
        },
    }


def overview(
    data: SourceData,
    as_of_date: date,
    issues: list[dict[str, Any]],
    resolutions: dict[str, dict[str, Any]],
    viewer: Viewer,
) -> dict[str, Any]:
    scoped_candidates = _candidate_rows(data, viewer)
    scoped_issues = _scoped_issues(issues, viewer)
    statuses = trusted_statuses(
        data,
        resolutions,
        {
            issue["id"]
            for issue in issues
            if issue["status"] in {"open", "follow_up", "dismissed"}
        },
    )
    open_issues = [issue for issue in scoped_issues if issue["status"] == "open"]
    severity_counts = {severity: 0 for severity in SEVERITY_ORDER}
    for issue in open_issues:
        severity_counts[issue["severity"]] += 1
    offers = _offer_for_candidate(data)
    upcoming = []
    for candidate in scoped_candidates:
        offer = offers.get(candidate["candidate_id"])
        start_date = _as_date(offer["start_date"]) if offer else None
        if (
            offer
            and statuses.get(candidate["candidate_id"]) == "Hired"
            and start_date
            and start_date > as_of_date
        ):
            upcoming.append(
                {
                    "candidate_id": candidate["candidate_id"],
                    "candidate_name": candidate["candidate_name"],
                    "role": candidate["role"],
                    "department": candidate["department"],
                    "level": candidate["level"],
                    "start_date": offer["start_date"],
                    "hiring_manager": candidate["hiring_manager"],
                }
            )
    upcoming.sort(key=lambda row: (row["start_date"], row["candidate_id"]))
    summaries = {
        row["candidate_id"]: candidate_summary(data, row, statuses, scoped_issues)
        for row in scoped_candidates
    }
    stuck = [
        summaries[row["candidate_id"]]
        for row in scoped_candidates
        if row["disposition"] == "Active" and row["days_in_current_stage"] >= 21
    ]
    stuck.sort(
        key=lambda row: (-row["days_in_current_stage"], row["candidate_id"])
    )
    plan_rows = _plan_rows(data, as_of_date, statuses, viewer)
    plan_risks = sorted(
        plan_rows,
        key=lambda row: (
            row["status"] != "critical",
            -(row["open"] - row["committed"]),
            row["department"],
            row["level"],
        ),
    )[:5]
    candidate_ids = {row["candidate_id"] for row in scoped_candidates}
    hr_confirmed = _hr_confirmed(
        data,
        statuses,
        resolutions,
        as_of_date,
        candidate_ids,
    )
    offer_log_accepted = [
        offer
        for offer in data.tables[OFFER_FILE]
        if offer["candidate_id"] in candidate_ids
        and statuses.get(offer["candidate_id"]) == "Hired"
    ]
    due_to_start = sum(
        (start_date := _as_date(offer["start_date"])) is not None
        and start_date <= as_of_date
        for offer in offer_log_accepted
    )
    checks = [
        {
            "rule": rule,
            "label": definition[0],
            "severity": definition[1],
            "owner": definition[3],
            "open": sum(
                issue["rule"] == rule and issue["status"] == "open"
                for issue in scoped_issues
            ),
            "total": sum(issue["rule"] == rule for issue in scoped_issues),
        }
        for rule, definition in RULES.items()
    ]
    return {
        "kpis": {
            "reported_hires": sum(
                row["disposition"] == "Hired" for row in scoped_candidates
            ),
            "trusted_hires": sum(
                statuses.get(row["candidate_id"]) == "Hired"
                for row in scoped_candidates
            ),
            "hr_confirmed_starts": hr_confirmed,
            "open_issues": severity_counts,
            "open_seats": sum(row["open"] for row in plan_rows),
            "overdue_seats": sum(
                row["open"] for row in plan_rows if row["overdue"]
            ),
            "active_candidates": sum(
                row["disposition"] == "Active" for row in scoped_candidates
            ),
        },
        "top_issues": [
            mask_issue(viewer, _issue_summary(issue))
            for issue in _top_issues(open_issues, 6)
        ],
        "hire_bridge": {
            "pipeline_hired": sum(
                row["disposition"] == "Hired" for row in scoped_candidates
            ),
            "offer_conflicts_open": sum(
                issue["rule"] == "OFFER_STATUS_CONFLICT" for issue in open_issues
            ),
            "offer_log_accepted": len(offer_log_accepted),
            "due_to_start": due_to_start,
            "hr_confirmed": hr_confirmed,
        },
        "checks": checks,
        "upcoming_starts": upcoming,
        "plan_risks": plan_risks,
        "stuck_candidates": stuck[:8],
    }


def issue_list(
    issues: list[dict[str, Any]],
    viewer: Viewer,
    filters: dict[str, str | None],
) -> dict[str, Any]:
    scoped = _scoped_issues(issues, viewer)
    counts = {
        "by_status": {
            status: sum(issue["status"] == status for issue in scoped)
            for status in ("open", "follow_up", "resolved", "dismissed")
        },
        "by_severity": {
            severity: sum(issue["severity"] == severity for issue in scoped)
            for severity in SEVERITY_ORDER
        },
        "open_by_severity": {
            severity: sum(
                issue["severity"] == severity and issue["status"] == "open"
                for issue in scoped
            )
            for severity in SEVERITY_ORDER
        },
        "by_rule": {
            rule: sum(issue["rule"] == rule for issue in scoped) for rule in RULES
        },
    }
    result = []
    for issue in scoped:
        if filters["status"] and issue["status"] != filters["status"]:
            continue
        if filters["severity"] and issue["severity"] != filters["severity"]:
            continue
        if filters["category"] and issue["category"] != filters["category"]:
            continue
        if filters["rule"] and issue["rule"] != filters["rule"]:
            continue
        if filters["department"] and issue["department"] != filters["department"]:
            continue
        if filters["owner"] and issue["owner"] != filters["owner"]:
            continue
        query = filters["q"]
        if query and query.lower() not in " ".join(
            str(issue.get(field) or "")
            for field in ("title", "candidate_name", "candidate_id", "department")
        ).lower():
            continue
        result.append(mask_issue(viewer, _issue_summary(issue)))
    return {
        "issues": sort_issues(result),
        "counts": counts,
    }


def issue_detail(issue: dict[str, Any], viewer: Viewer) -> dict[str, Any]:
    result = dict(issue)
    if viewer.role == "leadership" and issue["category"] == "Offer terms":
        result["title"] = "Offer terms require review"
    return mask_issue(viewer, result)


def candidates(
    data: SourceData,
    issues: list[dict[str, Any]],
    resolutions: dict[str, dict[str, Any]],
    viewer: Viewer,
    filters: dict[str, Any],
) -> list[dict[str, Any]]:
    statuses = trusted_statuses(
        data,
        resolutions,
        {
            issue["id"]
            for issue in issues
            if issue["status"] in {"open", "follow_up", "dismissed"}
        },
    )
    scoped_issues = _scoped_issues(issues, viewer)
    result = []
    for candidate in _candidate_rows(data, viewer):
        summary = candidate_summary(data, candidate, statuses, scoped_issues)
        matched = (
            ("q", lambda value: value.lower() in candidate["candidate_name"].lower() or value.lower() in candidate["candidate_id"].lower() or value.lower() in candidate["role"].lower()),
            ("department", lambda value: candidate["department"] == value),
            ("level", lambda value: candidate["level"] == value),
            ("stage", lambda value: candidate["current_stage"] == value),
            ("disposition", lambda value: candidate["disposition"] == value),
            ("trusted_status", lambda value: summary["trusted_status"] == value),
            ("manager", lambda value: candidate["hiring_manager"] == value),
            ("source", lambda value: candidate["source"] == value),
        )
        if any(value and not predicate(value) for key, predicate in matched if (value := filters.get(key))):
            continue
        if filters.get("has_issues") is True and summary["open_issue_count"] == 0:
            continue
        result.append(summary)
    result.sort(key=lambda row: (row["candidate_name"].lower(), row["candidate_id"]))
    return result


def candidate_export_rows(
    data: SourceData,
    issues: list[dict[str, Any]],
    resolutions: dict[str, dict[str, Any]],
    viewer: Viewer,
    filters: dict[str, Any],
) -> list[dict[str, Any]]:
    offer_fields = (
        "offer_date",
        "start_date",
        "offer_status",
        "base_salary",
        "bonus_target_pct",
        "bonus_target_usd",
        "commission_plan",
        "commission_detail",
        "ote_usd",
        "equity_grant_usd",
        "signing_bonus_usd",
    )
    offers = _offer_for_candidate(data)
    result = []
    for candidate in candidates(data, issues, resolutions, viewer, filters):
        offer = offers.get(candidate["candidate_id"])
        offer_data = {
            key: offer.get(source_key) if offer else None
            for key, source_key in (
                ("offer_date", "offer_date"),
                ("start_date", "start_date"),
                ("offer_status", "offer_status"),
                ("base_salary", "base_salary_usd"),
                ("bonus_target_pct", "bonus_target_pct"),
                ("bonus_target_usd", "bonus_target_usd"),
                ("commission_plan", "commission_plan"),
                ("commission_detail", "commission_detail"),
                ("ote_usd", "ote_usd"),
                ("equity_grant_usd", "equity_grant_usd"),
                ("signing_bonus_usd", "signing_bonus_usd"),
            )
        }
        visible_offer = masked_object(viewer, offer_data, COMPENSATION_FIELDS)
        result.append(
            {
                **{key: value for key, value in candidate.items() if key != "masked"},
                **{key: visible_offer[key] for key in offer_fields},
            }
        )
    return result


def candidate_detail(
    data: SourceData,
    candidate_id: str,
    issues: list[dict[str, Any]],
    resolutions: dict[str, dict[str, Any]],
    viewer: Viewer,
    as_of_date: date,
) -> dict[str, Any] | None:
    candidate = next(
        (row for row in data.tables[PIPELINE_FILE] if row["candidate_id"] == candidate_id),
        None,
    )
    if not candidate or not row_allowed(viewer, candidate):
        return None
    statuses = trusted_statuses(
        data,
        resolutions,
        {
            issue["id"]
            for issue in issues
            if issue["status"] in {"open", "follow_up", "dismissed"}
        },
    )
    scoped_issues = _scoped_issues(issues, viewer)
    summary = candidate_summary(data, candidate, statuses, scoped_issues)
    candidate_view = {
        **summary,
        "rejection_reason": candidate["rejection_reason"],
        "location": _offer_for_candidate(data).get(candidate_id, {}).get("location"),
    }
    milestones = [
        {
            "stage": label,
            "date": candidate[field],
            "source": data.source(PIPELINE_FILE, candidate, field),
        }
        for field, label in (
            ("applied_date", "Applied"),
            ("phone_screen_date", "Phone Screen"),
            ("assessment_date", "Assessment"),
            ("hm_interview_date", "HM Interview"),
            ("final_round_date", "Final Round"),
            ("offer_extended_date", "Offer Extended"),
            ("offer_close_date", "Offer Closed"),
        )
    ]
    offer = _offer_for_candidate(data).get(candidate_id)
    offer_view = _offer_view(data, offer) if offer else None
    if offer_view:
        offer_view = masked_object(
            viewer,
            offer_view,
            COMPENSATION_FIELDS,
        )
    letter = data.letters.get(candidate_id)
    letter_view = _letter_view(letter) if letter else None
    if letter_view:
        letter_view = masked_object(
            viewer,
            letter_view,
            {
                "base_salary",
                "bonus_pct",
                "variable_label",
                "variable_text",
                "ote_usd",
                "equity_usd",
                "signing_bonus_usd",
                "clauses",
                "text",
            },
        )
    employees = [
        row for row in data.tables[PEOPLE_FILE]
        if row["employee_name"] == candidate["candidate_name"]
        or row["employee_id"] in linked_employee_ids(
            candidate_id, resolutions, offer["offer_id"] if offer else None
        )
    ]
    hr_events = [
        {
            "employee_id": row["employee_id"],
            "event_type": row["event_type"],
            "event_date": row["event_date"],
            "department": row["department"],
            "level": row["level"],
            "role": row["role"],
            "source": data.source(PEOPLE_FILE, row, None),
        }
        for row in employees
    ]
    return {
        "candidate": candidate_view,
        "milestones": milestones,
        "offer": offer_view,
        "letter": letter_view,
        "hr_events": hr_events,
        "issues": [
            mask_issue(viewer, _issue_summary(issue))
            for issue in scoped_issues
            if issue["candidate_id"] == candidate_id
        ],
    }


def _offer_view(data: SourceData, offer: dict[str, Any]) -> dict[str, Any]:
    return {
        "offer_id": offer["offer_id"],
        "offer_date": offer["offer_date"],
        "start_date": offer["start_date"],
        "location": offer["location"],
        "base_salary": offer["base_salary_usd"],
        "bonus_target_pct": offer["bonus_target_pct"],
        "bonus_target_usd": offer["bonus_target_usd"],
        "commission_plan": offer["commission_plan"],
        "commission_detail": offer["commission_detail"],
        "ote_usd": offer["ote_usd"],
        "equity_grant_usd": offer["equity_grant_usd"],
        "signing_bonus_usd": offer["signing_bonus_usd"],
        "offer_status": offer["offer_status"],
        "close_date": offer["close_date"],
        "days_to_close": offer["days_to_close"],
        "competing_offer": offer["competing_offer"],
        "decline_reason": offer["decline_reason"],
        "masked": [],
        "source": data.source(OFFER_FILE, offer, None),
    }


def _letter_view(letter: dict[str, Any]) -> dict[str, Any]:
    clauses = []
    variable_line = letter["lines"].get("variable")
    for clause, line_number in zip(
        letter["clauses"], letter["lines"]["clauses"], strict=True
    ):
        if line_number == variable_line:
            clauses.extend(
                normalized
                for normalized in (" ".join(part.split()) for part in clause.split(";"))
                if "uncapped" in normalized.lower()
            )
        else:
            clauses.append(" ".join(clause.split()))
    return {
        "file": letter["file"],
        "offer_date": letter["offer_date"],
        "start_date": letter["start_date"],
        "base_salary": letter["base_salary_usd"],
        "bonus_pct": letter["bonus_pct"],
        "variable_label": letter["variable_label"],
        "variable_text": letter["variable_text"],
        "ote_usd": letter["ote_usd"],
        "equity_usd": letter["equity_usd"],
        "signing_bonus_usd": letter["signing_bonus_usd"],
        "clauses": clauses,
        "text": letter["text"],
        "masked": [],
    }


def people(
    data: SourceData,
    viewer: Viewer,
    filters: dict[str, str | None],
) -> dict[str, Any]:
    events = []
    for row in data.tables[PEOPLE_FILE]:
        if any(
            value and str(row.get(key) or "") != value
            for key, value in (
                ("department", filters.get("department")),
                ("level", filters.get("level")),
                ("location", filters.get("location")),
                ("manager", filters.get("manager")),
                ("event_type", filters.get("event_type")),
            )
        ):
            continue
        query = filters.get("q")
        if query and query.lower() not in row["employee_name"].lower() and query.lower() not in row["employee_id"].lower() and query.lower() not in row["role"].lower():
            continue
        event = {
            "employee_id": row["employee_id"],
            "employee_name": row["employee_name"],
            "event_type": row["event_type"],
            "event_date": row["event_date"],
            "department": row["department"],
            "to_department": row["to_department"],
            "role": row["role"],
            "level": row["level"],
            "manager": row["manager"],
            "location": row["location"],
            "base_salary_usd": row["base_salary_usd"],
            "termination_reason": row["termination_reason"],
            "tenure_months": row["tenure_months"],
            "masked": [],
            "source": data.source(PEOPLE_FILE, row, None),
        }
        events.append(
            masked_object(
                viewer,
                event,
                HR_FIELDS,
                people_explorer=True,
            )
        )
    events.sort(key=lambda row: (row["event_date"] or "", row["employee_id"]), reverse=True)
    departments = sorted({row["department"] for row in events if row["department"]})
    by_department = []
    for department in departments:
        records = [row for row in events if row["department"] == department]
        hires = sum(row["event_type"] == "Hire" for row in records)
        terminations = sum(row["event_type"] == "Termination" for row in records)
        transfers_out = sum(row["event_type"] == "Transfer" for row in records)
        transfers_in = sum(
            row["event_type"] == "Transfer" and row["to_department"] == department
            for row in events
        )
        by_department.append(
            {
                "department": department,
                "hires": hires,
                "terminations": terminations,
                "transfers_out": transfers_out,
                "transfers_in": transfers_in,
                "promotions": sum(row["event_type"] == "Promotion" for row in records),
                "leaves": sum(row["event_type"] == "Leave of Absence" for row in records),
                "net_change": hires - terminations - transfers_out + transfers_in,
            }
        )
    by_location = [
        {"location": location, "events": count}
        for location, count in sorted(
            Counter(row["location"] for row in events if row["location"]).items()
        )
    ]
    return {
        "events": events,
        "summary": {"by_department": by_department, "by_location": by_location},
        "caveat": "A log of HR events, not a full employee list. It has no candidate or offer ID, so it can't be matched to recruiting.",
    }


def reports(
    data: SourceData,
    as_of_date: date,
    issues: list[dict[str, Any]],
    resolutions: dict[str, dict[str, Any]],
    viewer: Viewer,
) -> dict[str, Any]:
    pipeline = _candidate_rows(data, viewer)
    statuses = trusted_statuses(
        data,
        resolutions,
        {
            issue["id"]
            for issue in issues
            if issue["status"] in {"open", "follow_up", "dismissed"}
        },
    )
    offers_by_candidate = _offer_for_candidate(data)
    by_department: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in pipeline:
        by_department[row["department"]].append(row)

    def funnel_row(department: str, records: list[dict[str, Any]]) -> dict[str, Any]:
        return {
            "department": department,
            "applied": sum(bool(row["applied_date"]) for row in records),
            "phone_screen": sum(bool(row["phone_screen_date"]) for row in records),
            "assessment": sum(bool(row["assessment_date"]) for row in records),
            "hm_interview": sum(bool(row["hm_interview_date"]) for row in records),
            "final_round": sum(bool(row["final_round_date"]) for row in records),
            "offer": sum(bool(row["offer_extended_date"]) for row in records),
            "hired_reported": sum(row["disposition"] == "Hired" for row in records),
            "hired_trusted": sum(statuses.get(row["candidate_id"]) == "Hired" for row in records),
        }

    funnel = [
        funnel_row(department, records)
        for department, records in sorted(by_department.items())
    ]
    funnel.append(funnel_row("All", pipeline))
    active = [row for row in pipeline if row["disposition"] == "Active"]
    aging_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in active:
        aging_groups[row["department"]].append(row)
    stage_aging = [
        {
            "department": department,
            "active": len(records),
            "median_days_in_stage": median(
                row["days_in_current_stage"] for row in records
            ),
            "over_21_days": sum(row["days_in_current_stage"] >= 21 for row in records),
        }
        for department, records in sorted(aging_groups.items())
    ]
    reasons = []
    for disposition in ("Rejected", "Withdrew"):
        records = [row for row in pipeline if row["disposition"] == disposition]
        reason_counts = Counter(row["rejection_reason"] for row in records if row["rejection_reason"])
        reasons.append(
            {
                "disposition": disposition,
                "total": len(records),
                "missing": sum(not row["rejection_reason"] for row in records),
                "by_reason": [
                    {"reason": reason, "count": count}
                    for reason, count in sorted(reason_counts.items())
                ],
            }
        )

    offers = [
        row
        for row in data.tables[OFFER_FILE]
        if any(candidate["candidate_id"] == row["candidate_id"] for candidate in pipeline)
    ]
    status_counts = Counter(row["offer_status"] for row in offers)
    close_days = [row["days_to_close"] for row in offers if row["days_to_close"] is not None]
    decline_reasons = Counter(
        row["decline_reason"]
        for row in offers
        if row["offer_status"] == "Declined" and row["decline_reason"]
    )
    pipeline_time_to_offer = [
        row["time_to_offer_days"]
        for row in pipeline
        if row["time_to_offer_days"] is not None
    ]
    offer_log_time_to_offer = []
    for offer in offers:
        candidate = next(
            (row for row in pipeline if row["candidate_id"] == offer["candidate_id"]),
            None,
        )
        applied = _as_date(candidate["applied_date"]) if candidate else None
        offer_date = _as_date(offer["offer_date"])
        if applied and offer_date:
            offer_log_time_to_offer.append((offer_date - applied).days)
    scoped_issues = _scoped_issues(issues, viewer)
    health_counts: dict[str, dict[str, int]] = defaultdict(
        lambda: {"total": 0, "open": 0, "resolved": 0}
    )
    for issue in scoped_issues:
        values = health_counts[issue["rule"]]
        values["total"] += 1
        values["open"] += issue["status"] == "open"
        values["resolved"] += issue["status"] == "resolved"
    data_health = [
        {
            "rule": rule,
            "label": RULES[rule][0],
            **health_counts[rule],
        }
        for rule in RULES
    ]
    stage_age_failures = sum(
        row["days_in_current_stage"] > row["total_days_in_process"]
        for row in active
    )
    offer_date_failures = sum(
        bool(row["offer_extended_date"])
        and row["offer_extended_date"] != offers_by_candidate.get(row["candidate_id"], {}).get("offer_date")
        for row in pipeline
    )
    withdrawal_records = [row for row in pipeline if row["disposition"] == "Withdrew"]
    source_checks = [
        {
            "check": "Active candidates with stage age > process age",
            "failing": stage_age_failures,
            "total": len(active),
        },
        {
            "check": "Offer date differs between pipeline and offer log",
            "failing": offer_date_failures,
            "total": len(offers),
        },
        {
            "check": "Withdrawals missing reason",
            "failing": sum(not row["rejection_reason"] for row in withdrawal_records),
            "total": len(withdrawal_records),
        },
    ]
    trusted_hires = sum(statuses.get(row["candidate_id"]) == "Hired" for row in pipeline)
    reported_hires = sum(row["disposition"] == "Hired" for row in pipeline)
    hr_confirmed = _hr_confirmed(
        data,
        statuses,
        resolutions,
        as_of_date,
        {row["candidate_id"] for row in pipeline},
    )
    return {
        "funnel": funnel,
        "stage_aging": stage_aging,
        "reasons": reasons,
        "offers": {
            "by_status": [
                {"status": status, "count": count}
                for status, count in sorted(status_counts.items())
            ],
            "median_days_to_close": median(close_days) if close_days else None,
            "decline_reasons": [
                {"reason": reason, "count": count}
                for reason, count in sorted(decline_reasons.items())
            ],
            "median_time_to_offer_pipeline": (
                median(pipeline_time_to_offer) if pipeline_time_to_offer else None
            ),
            "median_time_to_offer_offer_log": (
                median(offer_log_time_to_offer) if offer_log_time_to_offer else None
            ),
        },
        "hires": {
            "reported": reported_hires,
            "trusted": trusted_hires,
            "hr_confirmed": hr_confirmed,
        },
        "data_health": data_health,
        "source_checks": source_checks,
    }


def meta(data: SourceData, as_of_date: date) -> dict[str, Any]:
    pipeline = data.tables[PIPELINE_FILE]
    offers = data.tables[OFFER_FILE]
    people_events = data.tables[PEOPLE_FILE]
    plans = data.tables[PLAN_FILE]
    records = (pipeline, offers, people_events, plans)
    managers = sorted(
        {row["hiring_manager"] for row in pipeline if row["hiring_manager"]}
    )
    candidate_sources = sorted({row["source"] for row in pipeline if row["source"]})
    plan_levels_by_department: dict[str, set[str]] = defaultdict(set)
    for row in plans:
        if row["department"] and row["level"]:
            plan_levels_by_department[row["department"]].add(row["level"])
    return {
        "product": "Cognition Talent Ops",
        "as_of_date": as_of_date.isoformat(),
        "roles": [
            {
                "id": role,
                **ROLE_DETAILS[role],
            }
            for role in ROLE_DETAILS
        ],
        "managers": managers,
        "candidate_sources": candidate_sources,
        "plan_levels": {
            department: sorted(levels)
            for department, levels in sorted(plan_levels_by_department.items())
        },
        "stages": PIPELINE_STAGES,
        "departments": sorted(
            {
                row["department"]
                for table in records
                for row in table
                if row["department"]
            }
        ),
        "levels": sorted(
            {
                row["level"]
                for table in records
                for row in table
                if row["level"]
            }
        ),
        "locations": sorted(
            {
                row["location"]
                for row in offers + people_events
                if row["location"]
            }
        ),
        "sources": data.metadata,
        "rules": [
            {
                "rule": rule,
                "label": value[0],
                "severity": value[1],
                "category": value[2],
                "owner": value[3],
                "description": value[4],
            }
            for rule, value in RULES.items()
        ],
    }


def source_files(data: SourceData, issues: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "files": [
            {
                "file": source["file"],
                "kind": "csv" if source["file"].endswith(".csv") else "letter",
                "rows": source["rows"],
                "sha256": source["sha256"],
                "loaded_at": source["loaded_at"],
                "origin": source["origin"],
                "uploaded_at": source["uploaded_at"],
                "open_issues": sum(
                    issue["status"] == "open"
                    and any(
                        (evidence.get("source") or {}).get("file") == source["file"]
                        for evidence in issue["evidence"]
                    )
                    for issue in issues
                ),
            }
            for source in data.metadata
        ]
    }
