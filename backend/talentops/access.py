from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException, Request

ROLE_DETAILS = {
    "people_ops": {
        "label": "People Ops Admin",
        "description": "Full access to people, recruiting, compensation, and resolutions.",
        "can_resolve": True,
        "pages": [
            "overview",
            "reconciliation",
            "candidates",
            "hiring_plan",
            "people",
            "reports",
            "sources",
        ],
    },
    "recruiting": {
        "label": "Recruiting Ops",
        "description": "Access to recruiting, directory, and compensation data.",
        "can_resolve": True,
        "pages": [
            "overview",
            "reconciliation",
            "candidates",
            "hiring_plan",
            "reports",
        ],
    },
    "hiring_manager": {
        "label": "Hiring Manager",
        "description": "Access to recruiting data for the selected manager's candidates.",
        "can_resolve": False,
        "pages": ["candidates", "hiring_plan"],
    },
    "leadership": {
        "label": "Leadership",
        "description": "Access to recruiting data and compensation aggregates.",
        "can_resolve": False,
        "pages": ["overview", "hiring_plan", "people", "reports"],
    },
}

COMPENSATION_FIELDS = {
    "base_salary",
    "base_salary_usd",
    "bonus_target_pct",
    "bonus_target_usd",
    "bonus_pct",
    "commission_plan",
    "commission_detail",
    "commission_pct",
    "ote",
    "ote_usd",
    "equity",
    "equity_usd",
    "equity_grant_usd",
    "signing_bonus",
    "signing_bonus_usd",
    "annual_budget_usd",
}
HR_FIELDS = {"termination_reason", "tenure_months", "base_salary_usd"}


@dataclass(frozen=True)
class Viewer:
    role: str
    manager: str | None

    @property
    def can_resolve(self) -> bool:
        return ROLE_DETAILS[self.role]["can_resolve"]


def viewer_from_request(request: Request, managers: list[str]) -> Viewer:
    role = request.headers.get("X-View-As", "people_ops")
    if role not in ROLE_DETAILS:
        raise HTTPException(status_code=400, detail=f"Unknown viewer role: {role}")
    manager = None
    if role == "hiring_manager":
        manager = request.headers.get("X-Manager") or (managers[0] if managers else "")
    return Viewer(role, manager)


def require_resolver(viewer: Viewer) -> None:
    if not viewer.can_resolve:
        raise HTTPException(status_code=403, detail="This role cannot resolve issues.")


def require_page(viewer: Viewer, page: str) -> None:
    if page not in ROLE_DETAILS[viewer.role]["pages"]:
        raise HTTPException(
            status_code=403,
            detail="This role cannot open this page.",
        )


def row_allowed(viewer: Viewer, row: dict[str, Any]) -> bool:
    return viewer.role != "hiring_manager" or row.get("hiring_manager") == viewer.manager


def issue_allowed(viewer: Viewer, issue: dict[str, Any]) -> bool:
    if viewer.role == "hiring_manager":
        return (
            issue.get("category") != "Offer terms"
            and issue.get("hiring_manager") == viewer.manager
        )
    return True


def masked_object(
    viewer: Viewer,
    data: dict[str, Any],
    fields: set[str],
    *,
    people_explorer: bool = False,
) -> dict[str, Any]:
    result = dict(data)
    masked = list(result.get("masked", []))
    should_mask = (people_explorer and viewer.role != "people_ops") or viewer.role in {
        "hiring_manager",
        "leadership",
    }
    if should_mask:
        for field in fields:
            if field in result:
                result[field] = None
                masked.append(field)
    result["masked"] = sorted(set(masked))
    return result


def mask_issue(viewer: Viewer, issue: dict[str, Any]) -> dict[str, Any]:
    result = dict(issue)
    if viewer.role == "leadership" and issue.get("category") == "Offer terms":
        if "title" in result:
            result["title"] = "Offer terms require review"
        if "evidence" in result:
            result["evidence"] = [
                {**entry, "value": None} for entry in issue["evidence"]
            ]
            result["masked"] = sorted(
                set(result["masked"]) | {"evidence.value"}
            )
        if "options" in result:
            result["options"] = [
                {
                    **entry,
                    "label": (
                        "Signed letter"
                        if entry["id"] == "letter"
                        else "Offer record"
                        if entry["id"]
                        in {"offer_log", "commission_detail", "bonus_target_pct"}
                        else "Offer term option"
                    ),
                    "value": None,
                }
                for entry in result["options"]
            ]
            result["masked"] = sorted(set(result["masked"]) | {"options.value"})
        if result.get("resolution"):
            result["resolution"] = {**result["resolution"], "value": None}
            result["masked"] = sorted(set(result["masked"]) | {"resolution.value"})
        if result.get("history"):
            result["history"] = [
                {**event, "value": None, "note": None}
                for event in result["history"]
            ]
            result["masked"] = sorted(
                set(result["masked"]) | {"history.value", "history.note"}
            )
    return result
