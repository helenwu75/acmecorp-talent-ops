from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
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


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def create_access_token(
    role: str,
    secret: str,
    manager: str | None = None,
    exp_seconds: int = 3600,
) -> str:
    if role not in ROLE_DETAILS:
        raise ValueError(f"Unknown viewer role: {role}")
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload_dict: dict[str, Any] = {"role": role, "exp": int(time.time()) + exp_seconds}
    if manager:
        payload_dict["manager"] = manager
    payload = _b64url_encode(json.dumps(payload_dict, separators=(",", ":")).encode())
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = _b64url_encode(hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest())
    return f"{header}.{payload}.{sig}"


def verify_access_token(token: str, secret: str) -> dict[str, Any]:
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(status_code=401, detail="Invalid bearer token.")
    header_b64, payload_b64, sig_b64 = parts
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = _b64url_encode(
        hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    )
    if not hmac.compare_digest(sig_b64, expected_sig):
        raise HTTPException(status_code=401, detail="Invalid bearer token signature.")
    try:
        claims = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Malformed bearer token payload.") from exc
    exp = claims.get("exp")
    if exp is not None and time.time() > float(exp):
        raise HTTPException(status_code=401, detail="Bearer token expired.")
    return claims


def viewer_from_request(request: Request, managers: list[str]) -> Viewer:
    auth_mode = os.getenv("AUTH_MODE", "demo").strip().lower()
    if auth_mode == "token":
        secret = os.getenv("AUTH_SECRET", "")
        if not secret:
            raise HTTPException(status_code=500, detail="AUTH_SECRET is not configured.")
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Bearer token required.")
        claims = verify_access_token(auth_header[7:].strip(), secret)
        role = str(claims.get("role", ""))
        if role not in ROLE_DETAILS:
            raise HTTPException(status_code=401, detail="Invalid role claim in token.")
        manager = None
        if role == "hiring_manager":
            manager = str(claims.get("manager") or (managers[0] if managers else ""))
        return Viewer(role, manager)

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
