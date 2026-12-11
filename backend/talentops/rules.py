from __future__ import annotations

import re
from datetime import date
from typing import Any, Callable

from talentops.sources import SourceData
from talentops.trusted import linked_employee_ids, trusted_statuses

RULES = {
    "OFFER_STATUS_CONFLICT": (
        "Offer outcome conflict",
        "critical",
        "Hiring outcome",
        "Recruiting Ops",
        "Pipeline and offer-log offer outcomes disagree.",
    ),
    "HR_HIRE_ATS_CONFLICT": (
        "Hired in HR, still open in recruiting",
        "critical",
        "Hiring outcome",
        "People Ops",
        "An HR hire event matches a pipeline candidate not marked Hired.",
    ),
    "ACCEPTED_NOT_IN_HR": (
        "Accepted offer missing from HR",
        "high",
        "Hiring outcome",
        "People Ops",
        "An accepted offer has started but has no linked HR hire event.",
    ),
    "LETTER_TERM_MISMATCH": (
        "Offer letter term missing from offer record",
        "high",
        "Offer terms",
        "Compensation",
        "A signed offer letter term is missing or differs in the offer log.",
    ),
    "BONUS_TERMS_CONFLICT": (
        "Bonus terms disagree",
        "medium",
        "Offer terms",
        "Compensation",
        "The performance-bonus detail percentage differs from the bonus target.",
    ),
    "OFFER_DATE_MISMATCH": (
        "Offer date mismatch",
        "medium",
        "Dates",
        "Recruiting Ops",
        "The pipeline offer-extended date differs from the offer-log date.",
    ),
    "CLOSE_BEFORE_OFFER": (
        "Offer closed before it was sent",
        "high",
        "Dates",
        "Recruiting Ops",
        "The pipeline close date is earlier than the offer-extended date.",
    ),
    "STALE_NEGOTIATION": (
        "Offer negotiation overdue",
        "medium",
        "Dates",
        "Recruiting Ops",
        "An offer has remained in Negotiating for more than 14 days.",
    ),
    "STAGE_AGE_INVALID": (
        "Stage age exceeds process age",
        "low",
        "Dates",
        "Recruiting Ops",
        "Days in the current stage exceed total days in process.",
    ),
    "MISSING_EXIT_REASON": (
        "Missing exit reason",
        "low",
        "Process data",
        "Recruiting Ops",
        "A rejected or withdrawn candidate has no rejection reason.",
    ),
}

SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}


def _option(
    option_id: str,
    label: str,
    value: str | int | float | None,
    source: dict[str, Any] | None,
) -> dict[str, Any]:
    return {"id": option_id, "label": label, "value": value, "source": source}


def _evidence(
    label: str,
    value: str | int | float | None,
    source: dict[str, Any],
) -> dict[str, Any]:
    return {"label": label, "value": value, "source": source}


def _issue(
    data: SourceData,
    rule: str,
    entity_type: str,
    entity_id: str,
    candidate: dict[str, Any] | None,
    *,
    title: str,
    evidence: list[dict[str, Any]],
    options: list[dict[str, Any]],
    candidate_id: str | None = None,
    term: str | None = None,
    suggested_option_id: str | None = None,
    suggestion_reason: str | None = None,
    allows_custom_value: bool = False,
) -> dict[str, Any]:
    label, severity, category, owner, _ = RULES[rule]
    identifier = f"{rule}:{entity_id}"
    if term:
        identifier = f"{identifier}:{term}"
    return {
        "id": identifier,
        "rule": rule,
        "rule_label": label,
        "category": category,
        "severity": severity,
        "owner": owner,
        "title": title,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "candidate_id": candidate_id or (candidate or {}).get("candidate_id"),
        "candidate_name": (candidate or {}).get("candidate_name"),
        "department": (candidate or {}).get("department"),
        "hiring_manager": (candidate or {}).get("hiring_manager"),
        "status": "open",
        "masked": [],
        "evidence": evidence,
        "options": options,
        "suggested_option_id": suggested_option_id,
        "suggestion_reason": suggestion_reason,
        "allows_custom_value": allows_custom_value,
        "resolution": None,
        "history": [],
    }


def _index(records: list[dict[str, Any]], key: str) -> dict[str, dict[str, Any]]:
    return {record[key]: record for record in records}


def _as_date(value: str | None) -> date | None:
    return date.fromisoformat(value) if value else None


def _offer_for_candidate(data: SourceData) -> dict[str, dict[str, Any]]:
    return _index(data.tables["offer_log.csv"], "candidate_id")


def offer_status_conflicts(data: SourceData) -> list[dict[str, Any]]:
    pipeline = _index(data.tables["recruiting_pipeline.csv"], "candidate_id")
    issues = []
    for offer in data.tables["offer_log.csv"]:
        candidate = pipeline.get(offer["candidate_id"])
        if not candidate:
            continue
        if not (
            candidate["disposition"] == "Hired" or candidate["current_stage"] == "Offer Accepted"
        ) or offer["offer_status"] == "Accepted":
            continue
        issues.append(
            _issue(
                data,
                "OFFER_STATUS_CONFLICT",
                "candidate",
                candidate["candidate_id"],
                candidate,
                title=(
                    f"Pipeline says {candidate['disposition']}; offer log says "
                    f"{offer['offer_status']}"
                ),
                evidence=[
                    _evidence(
                        "Pipeline disposition",
                        candidate["disposition"],
                        data.source("recruiting_pipeline.csv", candidate, "disposition"),
                    ),
                    _evidence(
                        "Pipeline stage",
                        candidate["current_stage"],
                        data.source("recruiting_pipeline.csv", candidate, "current_stage"),
                    ),
                    _evidence(
                        "Offer log status",
                        offer["offer_status"],
                        data.source("offer_log.csv", offer, "offer_status"),
                    ),
                ],
                options=[
                    _option(
                        "pipeline",
                        "Accepted (pipeline)",
                        "Accepted",
                        data.source("recruiting_pipeline.csv", candidate, "disposition"),
                    ),
                    _option(
                        "offer_log",
                        f"{offer['offer_status']} (offer log)",
                        offer["offer_status"],
                        data.source("offer_log.csv", offer, "offer_status"),
                    ),
                ],
                suggestion_reason="Offer log has an explicit status and close date.",
                suggested_option_id="offer_log",
            )
        )
    return issues


def hr_hire_ats_conflicts(data: SourceData) -> list[dict[str, Any]]:
    pipeline_by_name: dict[str, list[dict[str, Any]]] = {}
    for row in data.tables["recruiting_pipeline.csv"]:
        pipeline_by_name.setdefault(row["candidate_name"], []).append(row)
    issues = []
    for employee in data.tables["people_events.csv"]:
        if employee["event_type"] != "Hire":
            continue
        for candidate in pipeline_by_name.get(employee["employee_name"], []):
            if candidate["disposition"] == "Hired":
                continue
            issues.append(
                _issue(
                    data,
                    "HR_HIRE_ATS_CONFLICT",
                    "employee",
                    employee["employee_id"],
                    candidate,
                    title=f"HR records a hire; pipeline disposition is {candidate['disposition']}",
                    candidate_id=candidate["candidate_id"],
                    evidence=[
                        _evidence(
                            "HR event",
                            f"Hire on {employee['event_date']}",
                            data.source("people_events.csv", employee, "event_type"),
                        ),
                        _evidence(
                            "Pipeline disposition",
                            candidate["disposition"],
                            data.source("recruiting_pipeline.csv", candidate, "disposition"),
                        ),
                    ],
                    options=[
                        _option(
                            "people_events",
                            "Hired (people events)",
                            "Hired",
                            data.source("people_events.csv", employee, "event_type"),
                        ),
                        _option(
                            "pipeline",
                            candidate["disposition"],
                            candidate["disposition"],
                            data.source("recruiting_pipeline.csv", candidate, "disposition"),
                        ),
                    ],
                    suggested_option_id="people_events",
                    suggestion_reason="HR has a dated hire event.",
                )
            )
    return issues


def accepted_not_in_hr(
    data: SourceData,
    as_of_date: date,
    resolutions: dict[str, dict[str, Any]],
    open_issue_ids: set[str],
) -> list[dict[str, Any]]:
    statuses = trusted_statuses(data, resolutions, open_issue_ids)
    pipeline = _index(data.tables["recruiting_pipeline.csv"], "candidate_id")
    hires = [row for row in data.tables["people_events.csv"] if row["event_type"] == "Hire"]
    by_name = {row["employee_name"] for row in hires}
    offers = _offer_for_candidate(data)
    issues = []

    for candidate_id, offer in offers.items():
        candidate = pipeline.get(candidate_id)
        start_date = _as_date(offer["start_date"])
        if (
            not candidate
            or statuses.get(candidate_id) != "Hired"
            or not start_date
            or start_date > as_of_date
        ):
            continue
        linked = linked_employee_ids(candidate_id, resolutions, offer["offer_id"])
        if candidate["candidate_name"] in by_name:
            continue
        nearby = []
        for employee in hires:
            if employee["department"] != candidate["department"] or employee["level"] != candidate["level"]:
                continue
            event_date = _as_date(employee["event_date"])
            if event_date and abs((event_date - start_date).days) <= 30:
                nearby.append((abs((event_date - start_date).days), event_date, employee))
        nearby.sort(key=lambda item: (item[0], item[1], item[2]["employee_id"]))
        options = [
            _option(
                employee["employee_id"],
                f"Link {employee['employee_id']} (hired {employee['event_date']})",
                employee["employee_id"],
                data.source("people_events.csv", employee, "employee_id"),
            )
            for _, _, employee in nearby[:5]
        ]
        options.append(_option("not_started", "Not started yet", "not_started", None))
        issues.append(
            _issue(
                data,
                "ACCEPTED_NOT_IN_HR",
                "offer",
                offer["offer_id"],
                candidate,
                candidate_id=candidate_id,
                title="Accepted offer has no linked HR hire event",
                evidence=[
                    _evidence(
                        "Offer status",
                        "Accepted",
                        data.source("offer_log.csv", offer, "offer_status"),
                    ),
                    _evidence(
                        "Start date",
                        offer["start_date"],
                        data.source("offer_log.csv", offer, "start_date"),
                    ),
                ],
                options=options,
            )
        )
    return issues


def letter_term_mismatches(data: SourceData) -> list[dict[str, Any]]:
    offers = _offer_for_candidate(data)
    pipeline = _index(data.tables["recruiting_pipeline.csv"], "candidate_id")
    issues = []
    for candidate_id, letter in data.letters.items():
        offer = offers.get(candidate_id)
        candidate = pipeline.get(candidate_id)
        if not offer or not candidate:
            continue

        comparisons = [
            (
                "base_salary",
                "Base salary",
                letter["base_salary_usd"],
                offer["base_salary_usd"],
                "base_salary_usd",
                "base_salary_usd",
            ),
            (
                "bonus_pct",
                "Annual bonus target",
                letter["bonus_pct"],
                offer["bonus_target_pct"],
                "bonus_pct",
                "bonus_target_pct",
            ),
            (
                "equity",
                "Equity grant",
                letter["equity_usd"],
                offer["equity_grant_usd"],
                "equity_usd",
                "equity_grant_usd",
            ),
            (
                "signing_bonus",
                "Signing bonus",
                letter["signing_bonus_usd"],
                offer["signing_bonus_usd"],
                "signing_bonus_usd",
                "signing_bonus_usd",
            ),
            (
                "start_date",
                "Start date",
                letter["start_date"],
                offer["start_date"],
                "start_date",
                "start_date",
            ),
        ]
        for term, label, left, right, letter_field, offer_field in comparisons:
            if left == right:
                continue
            letter_source = data.letter_source(letter, letter["lines"].get(letter_field))
            offer_source = data.source("offer_log.csv", offer, offer_field)
            issues.append(
                _issue(
                    data,
                    "LETTER_TERM_MISMATCH",
                    "offer",
                    offer["offer_id"],
                    candidate,
                    candidate_id=candidate_id,
                    term=term,
                    title=f"{label} differs between signed letter and offer log",
                    evidence=[
                        _evidence("Offer letter", left, letter_source),
                        _evidence("Offer log", right, offer_source),
                    ],
                    options=[
                        _option("letter", f"Use letter: {left}", left, letter_source),
                        _option(
                            "offer_log",
                            f'Use offer log: {right if right is not None else "blank"}',
                            right,
                            offer_source,
                        ),
                    ],
                    suggested_option_id="letter",
                    suggestion_reason="Signed letter is the contractual source.",
                )
            )

        csv_variable = {
            "label": offer["commission_plan"],
            "detail": offer["commission_detail"],
            "ote": offer["ote_usd"],
        }
        letter_variable = {
            "label": letter["variable_label"],
            "detail": letter["variable_text"],
            "ote": letter["ote_usd"],
        }
        if letter_variable["label"] and any(
            letter_variable[key] != csv_variable[key] for key in letter_variable
        ):
            letter_value = _variable_label(letter_variable)
            csv_value = _variable_label(csv_variable)
            letter_source = data.letter_source(letter, letter["lines"].get("variable"))
            offer_source = data.source("offer_log.csv", offer, "commission_plan")
            issues.append(
                _issue(
                    data,
                    "LETTER_TERM_MISMATCH",
                    "offer",
                    offer["offer_id"],
                    candidate,
                    candidate_id=candidate_id,
                    term="variable_comp",
                    title="Variable compensation terms differ between signed letter and offer log",
                    evidence=[
                        _evidence("Offer letter variable plan", letter_value, letter_source),
                        _evidence("Offer log variable plan", csv_value, offer_source),
                    ],
                    options=[
                        _option("letter", f"Use letter: {letter_value}", letter_value, letter_source),
                        _option("offer_log", f"Use offer log: {csv_value}", csv_value, offer_source),
                    ],
                    suggested_option_id="letter",
                    suggestion_reason="Signed letter is the contractual source.",
                )
            )

        clauses = (
            ("signing_bonus_repayment", "Signing-bonus repayment", letter["has_signing_repayment"]),
            ("uncapped_commission", "Uncapped commission", letter["has_uncapped_commission"]),
            ("accelerated_vesting", "Accelerated vesting", letter["has_accelerated_vesting"]),
        )
        for term, label, present in clauses:
            if not present:
                continue
            offer_source = data.source("offer_log.csv", offer, "commission_detail")
            clause = next(
                line for line in letter["clauses"] if _clause_matches(term, line)
            )
            letter_source = data.letter_source(
                letter,
                next(
                    (
                        number
                        for number, line in zip(
                            letter["lines"]["clauses"], letter["clauses"], strict=False
                        )
                        if line == clause
                    ),
                    None,
                ),
            )
            issues.append(
                _issue(
                    data,
                    "LETTER_TERM_MISMATCH",
                    "offer",
                    offer["offer_id"],
                    candidate,
                    candidate_id=candidate_id,
                    term=term,
                    title=f"{label} is missing from the offer record",
                    evidence=[
                        _evidence("Offer letter clause", clause, letter_source),
                        _evidence("Offer log clause", None, offer_source),
                    ],
                    options=[
                        _option("letter", f"Use letter: {clause}", clause, letter_source),
                        _option("offer_log", "Use offer log: blank", None, offer_source),
                    ],
                    suggested_option_id="letter",
                    suggestion_reason="Signed letter is the contractual source.",
                )
            )
    return issues


def _variable_label(variable: dict[str, Any]) -> str:
    parts = [variable["label"] or ""]
    if variable["detail"]:
        parts.append(str(variable["detail"]))
    if variable["ote"] is not None:
        parts.append(f"OTE ${variable['ote']:,}")
    return " — ".join(parts) if any(parts) else "blank"


def _clause_matches(term: str, clause: str) -> bool:
    markers = {
        "signing_bonus_repayment": "repayment obligation",
        "uncapped_commission": "uncapped",
        "accelerated_vesting": "accelerated vesting",
    }
    return markers[term] in clause.lower()


def bonus_terms_conflicts(data: SourceData) -> list[dict[str, Any]]:
    issues = []
    for offer in data.tables["offer_log.csv"]:
        if offer["commission_plan"] != "Performance Bonus":
            continue
        detail = offer["commission_detail"] or ""
        match = re.search(r"Up to\s+(\d+)%", detail, re.I)
        if not match:
            continue
        detail_pct = int(match.group(1))
        if detail_pct == offer["bonus_target_pct"]:
            continue
        candidate = {
            key: offer[key]
            for key in ("candidate_id", "candidate_name", "department", "hiring_manager")
        }
        issues.append(
            _issue(
                data,
                "BONUS_TERMS_CONFLICT",
                "offer",
                offer["offer_id"],
                candidate,
                title=(
                    f"Commission detail says up to {detail_pct}%; "
                    f"bonus target is {offer['bonus_target_pct']}%"
                ),
                evidence=[
                    _evidence(
                        "Commission detail percentage",
                        detail_pct,
                        data.source("offer_log.csv", offer, "commission_detail"),
                    ),
                    _evidence(
                        "Bonus target percentage",
                        offer["bonus_target_pct"],
                        data.source("offer_log.csv", offer, "bonus_target_pct"),
                    ),
                ],
                options=[
                    _option(
                        "commission_detail",
                        f"{detail_pct}%",
                        detail_pct,
                        data.source("offer_log.csv", offer, "commission_detail"),
                    ),
                    _option(
                        "bonus_target_pct",
                        f"{offer['bonus_target_pct']}%",
                        offer["bonus_target_pct"],
                        data.source("offer_log.csv", offer, "bonus_target_pct"),
                    ),
                ],
            )
        )
    return issues


def offer_date_mismatches(data: SourceData) -> list[dict[str, Any]]:
    pipeline = _index(data.tables["recruiting_pipeline.csv"], "candidate_id")
    letters = data.letters
    issues = []
    for offer in data.tables["offer_log.csv"]:
        candidate = pipeline.get(offer["candidate_id"])
        if not candidate or candidate["offer_extended_date"] == offer["offer_date"]:
            continue
        letter = letters.get(offer["candidate_id"])
        suggested = bool(letter and letter["offer_date"] == offer["offer_date"])
        issues.append(
            _issue(
                data,
                "OFFER_DATE_MISMATCH",
                "offer",
                offer["offer_id"],
                candidate,
                title="Pipeline offer date differs from offer log",
                evidence=[
                    _evidence(
                        "Pipeline offer-extended date",
                        candidate["offer_extended_date"],
                        data.source(
                            "recruiting_pipeline.csv", candidate, "offer_extended_date"
                        ),
                    ),
                    _evidence(
                        "Offer-log date",
                        offer["offer_date"],
                        data.source("offer_log.csv", offer, "offer_date"),
                    ),
                ],
                options=[
                    _option(
                        "pipeline",
                        f"Pipeline: {candidate['offer_extended_date'] or 'blank'}",
                        candidate["offer_extended_date"],
                        data.source(
                            "recruiting_pipeline.csv", candidate, "offer_extended_date"
                        ),
                    ),
                    _option(
                        "offer_log",
                        f"Offer log: {offer['offer_date'] or 'blank'}",
                        offer["offer_date"],
                        data.source("offer_log.csv", offer, "offer_date"),
                    ),
                ],
                suggested_option_id="offer_log" if suggested else None,
                suggestion_reason=(
                    "Matches the offer letter date." if suggested else None
                ),
            )
        )
    return issues


def close_before_offer(data: SourceData) -> list[dict[str, Any]]:
    offers = _offer_for_candidate(data)
    issues = []
    for candidate in data.tables["recruiting_pipeline.csv"]:
        close_date = _as_date(candidate["offer_close_date"])
        extended_date = _as_date(candidate["offer_extended_date"])
        if not close_date or not extended_date or close_date >= extended_date:
            continue
        offer = offers.get(candidate["candidate_id"])
        evidence = [
            _evidence(
                "Pipeline close date",
                candidate["offer_close_date"],
                data.source("recruiting_pipeline.csv", candidate, "offer_close_date"),
            ),
            _evidence(
                "Pipeline offer-extended date",
                candidate["offer_extended_date"],
                data.source(
                    "recruiting_pipeline.csv", candidate, "offer_extended_date"
                ),
            ),
        ]
        options = [
            _option(
                "pipeline",
                f"Pipeline: {candidate['offer_close_date']}",
                candidate["offer_close_date"],
                data.source("recruiting_pipeline.csv", candidate, "offer_close_date"),
            )
        ]
        if offer:
            evidence.append(
                _evidence(
                    "Offer-log close date",
                    offer["close_date"],
                    data.source("offer_log.csv", offer, "close_date"),
                )
            )
            options.append(
                _option(
                    "offer_log",
                    f"Offer log: {offer['close_date'] or 'blank'}",
                    offer["close_date"],
                    data.source("offer_log.csv", offer, "close_date"),
                )
            )
        issues.append(
            _issue(
                data,
                "CLOSE_BEFORE_OFFER",
                "candidate",
                candidate["candidate_id"],
                candidate,
                title="Pipeline offer closes before it is extended",
                evidence=evidence,
                options=options,
                allows_custom_value=True,
            )
        )
    return issues


def stale_negotiations(data: SourceData, as_of_date: date) -> list[dict[str, Any]]:
    pipeline = _index(data.tables["recruiting_pipeline.csv"], "candidate_id")
    issues = []
    for offer in data.tables["offer_log.csv"]:
        offer_date = _as_date(offer["offer_date"])
        if (
            offer["offer_status"] != "Negotiating"
            or not offer_date
            or (as_of_date - offer_date).days <= 14
        ):
            continue
        candidate = pipeline.get(offer["candidate_id"])
        issues.append(
            _issue(
                data,
                "STALE_NEGOTIATION",
                "offer",
                offer["offer_id"],
                candidate,
                title=f"Negotiation has been open for {(as_of_date - offer_date).days} days",
                evidence=[
                    _evidence(
                        "Offer status",
                        offer["offer_status"],
                        data.source("offer_log.csv", offer, "offer_status"),
                    ),
                    _evidence(
                        "Offer date",
                        offer["offer_date"],
                        data.source("offer_log.csv", offer, "offer_date"),
                    ),
                ],
                options=[
                    _option(
                        value.lower().replace(" ", "_"),
                        value,
                        value,
                        data.source("offer_log.csv", offer, "offer_status"),
                    )
                    for value in ("Accepted", "Declined", "Still negotiating")
                ],
            )
        )
    return issues


def stage_age_invalid(data: SourceData) -> list[dict[str, Any]]:
    issues = []
    for candidate in data.tables["recruiting_pipeline.csv"]:
        if (
            candidate["disposition"] != "Active"
            or candidate["days_in_current_stage"] <= candidate["total_days_in_process"]
        ):
            continue
        issues.append(
            _issue(
                data,
                "STAGE_AGE_INVALID",
                "candidate",
                candidate["candidate_id"],
                candidate,
                title="Days in current stage exceed total days in process",
                evidence=[
                    _evidence(
                        "Days in current stage",
                        candidate["days_in_current_stage"],
                        data.source(
                            "recruiting_pipeline.csv", candidate, "days_in_current_stage"
                        ),
                    ),
                    _evidence(
                        "Total days in process",
                        candidate["total_days_in_process"],
                        data.source(
                            "recruiting_pipeline.csv", candidate, "total_days_in_process"
                        ),
                    ),
                ],
                options=[
                    _option(
                        "stage_age",
                        str(candidate["days_in_current_stage"]),
                        candidate["days_in_current_stage"],
                        data.source(
                            "recruiting_pipeline.csv", candidate, "days_in_current_stage"
                        ),
                    ),
                    _option(
                        "process_age",
                        str(candidate["total_days_in_process"]),
                        candidate["total_days_in_process"],
                        data.source(
                            "recruiting_pipeline.csv", candidate, "total_days_in_process"
                        ),
                    ),
                ],
                allows_custom_value=True,
            )
        )
    return issues


def missing_exit_reasons(data: SourceData) -> list[dict[str, Any]]:
    reason_records = {}
    for row in data.tables["recruiting_pipeline.csv"]:
        if row["disposition"] == "Rejected" and row["rejection_reason"]:
            reason_records.setdefault(row["rejection_reason"], row)
    rejected_reasons = sorted(reason_records)
    issues = []
    for candidate in data.tables["recruiting_pipeline.csv"]:
        if candidate["disposition"] not in {"Rejected", "Withdrew"} or candidate["rejection_reason"]:
            continue
        if candidate["disposition"] == "Rejected":
            reasons = rejected_reasons
            options = [
                _option(
                    f"reason_{index}",
                    reason,
                    reason,
                    data.source(
                        "recruiting_pipeline.csv",
                        reason_records[reason],
                        "rejection_reason",
                    ),
                )
                for index, reason in enumerate(reasons, start=1)
            ]
        else:
            reasons = (
                "Accepted another offer",
                "Compensation",
                "Role fit",
                "Personal reasons",
                "Unresponsive",
            )
            options = [
                _option(
                    reason.lower().replace(" ", "_"),
                    reason,
                    reason,
                    None,
                )
                for reason in reasons
            ]
        issues.append(
            _issue(
                data,
                "MISSING_EXIT_REASON",
                "candidate",
                candidate["candidate_id"],
                candidate,
                title=f"{candidate['disposition']} candidate has no reason recorded",
                evidence=[
                    _evidence(
                        "Disposition",
                        candidate["disposition"],
                        data.source("recruiting_pipeline.csv", candidate, "disposition"),
                    ),
                    _evidence(
                        "Rejection reason",
                        candidate["rejection_reason"],
                        data.source(
                            "recruiting_pipeline.csv", candidate, "rejection_reason"
                        ),
                    ),
                ],
                options=options,
                allows_custom_value=True,
            )
        )
    return issues


RULE_FUNCTIONS: tuple[Callable[..., list[dict[str, Any]]], ...] = (
    offer_status_conflicts,
    hr_hire_ats_conflicts,
    letter_term_mismatches,
    bonus_terms_conflicts,
    offer_date_mismatches,
    close_before_offer,
    stage_age_invalid,
    missing_exit_reasons,
)


def compute_issues(
    data: SourceData,
    as_of_date: date,
    resolutions: dict[str, dict[str, Any]],
    audit_lookup: Callable[[str], list[dict[str, Any]]],
) -> list[dict[str, Any]]:
    issues = []
    for rule_function in RULE_FUNCTIONS:
        issues.extend(rule_function(data))
    issues.extend(stale_negotiations(data, as_of_date))
    open_issue_ids = {
        issue["id"]
        for issue in issues
        if issue["id"] not in resolutions
        or resolutions[issue["id"]]["action"] in {"follow_up", "dismiss"}
    }
    issues.extend(
        accepted_not_in_hr(data, as_of_date, resolutions, open_issue_ids)
    )
    for issue in issues:
        resolution = resolutions.get(issue["id"])
        if resolution:
            action = resolution["action"]
            issue["status"] = {
                "select_option": "resolved",
                "custom_value": "resolved",
                "follow_up": "follow_up",
                "dismiss": "dismissed",
            }[action]
            issue["resolution"] = {
                key: resolution.get(key)
                for key in (
                    "action",
                    "option_id",
                    "value",
                    "note",
                    "resolved_by_role",
                    "resolved_at",
                )
            }
        issue["history"] = audit_lookup(issue["id"])
    return issues


def sort_issues(issues: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(
        issues,
        key=lambda issue: (
            SEVERITY_ORDER[issue["severity"]],
            issue["rule"],
            issue["entity_id"],
        ),
    )
