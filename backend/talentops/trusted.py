from __future__ import annotations

from typing import Any

from talentops.sources import SourceData

PIPELINE_STATUS = {
    "Accepted": "Hired",
    "Declined": "Declined",
    "Negotiating": "Negotiating",
    "Still negotiating": "Negotiating",
}


def offer_statuses(
    data: SourceData,
    resolutions: dict[str, dict[str, Any]],
    open_issue_ids: set[str],
) -> dict[str, str]:
    status_by_candidate: dict[str, str] = {}
    for offer in data.tables["offer_log.csv"]:
        candidate_id = offer["candidate_id"]
        conflict_id = f"OFFER_STATUS_CONFLICT:{candidate_id}"
        resolution = resolutions.get(conflict_id)
        if conflict_id in open_issue_ids and not (
            resolution and resolution["action"] in {"select_option", "custom_value"}
        ):
            status_by_candidate[candidate_id] = "Unverified"
            continue
        status = offer["offer_status"] or ""
        stale_id = f"STALE_NEGOTIATION:{offer['offer_id']}"
        stale_resolution = resolutions.get(stale_id)
        if stale_resolution and stale_resolution["action"] in {
            "select_option",
            "custom_value",
        }:
            status = str(stale_resolution["value"])
        elif resolution and resolution["action"] in {"select_option", "custom_value"}:
            status = str(resolution["value"])
        status_by_candidate[candidate_id] = PIPELINE_STATUS.get(status, status or "Unverified")
    return status_by_candidate


def trusted_statuses(
    data: SourceData,
    resolutions: dict[str, dict[str, Any]],
    open_issue_ids: set[str],
) -> dict[str, str]:
    statuses = {
        row["candidate_id"]: row["disposition"]
        for row in data.tables["recruiting_pipeline.csv"]
    }
    statuses.update(offer_statuses(data, resolutions, open_issue_ids))
    return statuses


def linked_employee_ids(
    candidate_id: str,
    resolutions: dict[str, dict[str, Any]],
    offer_id: str | None = None,
) -> set[str]:
    if not offer_id:
        return set()
    resolution = resolutions.get(f"ACCEPTED_NOT_IN_HR:{offer_id}")
    if not resolution or resolution["action"] != "select_option":
        return set()
    value = resolution.get("value")
    return {str(value)} if value else set()
