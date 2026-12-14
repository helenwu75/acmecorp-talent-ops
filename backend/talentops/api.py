from __future__ import annotations

import csv
import hashlib
import io
import os
import tempfile
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, ConfigDict, field_validator

from talentops.access import (
    issue_allowed,
    mask_issue,
    require_page,
    require_resolver,
    viewer_from_request,
)
from talentops.rules import compute_issues
from talentops.sources import (
    SourceData,
    default_data_dir,
    load_sources,
    validate_source_upload,
)
from talentops.store import ResolutionStore, default_db_path, default_upload_dir
from talentops.views import (
    PIPELINE_STAGES,
    candidate_detail,
    candidate_export_rows,
    candidates,
    hiring_plan,
    issue_detail,
    issue_list,
    meta,
    overview,
    people,
    reports,
    source_files,
)

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
ISSUE_CSV_FIELDS = (
    "id",
    "rule",
    "severity",
    "title",
    "entity_id",
    "owner",
    "status",
    "resolution_option_label",
)
CANDIDATE_CSV_FIELDS = (
    "candidate_id",
    "candidate_name",
    "role",
    "department",
    "level",
    "hiring_manager",
    "source",
    "applied_date",
    "current_stage",
    "disposition",
    "trusted_status",
    "days_in_current_stage",
    "total_days_in_process",
    "offer_id",
    "open_issue_count",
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
STAGE_DATE_FIELDS = {
    "Phone Screen": "phone_screen_date",
    "Technical/Assessment": "assessment_date",
    "Hiring Manager Interview": "hm_interview_date",
    "Final Round": "final_round_date",
    "Offer Extended": "offer_extended_date",
    "Offer Accepted": "offer_close_date",
}


class ResolveBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["select_option", "custom_value", "follow_up", "dismiss"]
    option_id: str | None = None
    value: str | int | float | None = None
    note: str | None = None


class BulkResolveBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rule: str
    option_id: str
    note: str | None = None


class ResetBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    restore_sources: bool = True


class CandidateCreateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    candidate_name: str
    role: str
    department: str
    level: str
    hiring_manager: str
    source: str
    applied_date: date | None = None

    @field_validator(
        "candidate_name",
        "role",
        "department",
        "level",
        "hiring_manager",
        "source",
    )
    @classmethod
    def non_empty_string(cls, value: str) -> str:
        result = value.strip()
        if not result:
            raise ValueError("Field must not be empty.")
        return result


class CandidateUpdateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stage: str
    rejection_reason: str | None = None

    @field_validator("stage")
    @classmethod
    def known_stage(cls, value: str) -> str:
        if value not in PIPELINE_STAGES:
            raise ValueError("Invalid stage.")
        return value

    @field_validator("rejection_reason")
    @classmethod
    def strip_rejection_reason(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class SourceValidationError(Exception):
    def __init__(self, errors: list[dict[str, Any]]):
        self.errors = errors[:50]


class Runtime:
    def __init__(
        self,
        data: SourceData,
        store: ResolutionStore,
        as_of_date: date,
        data_dir: Path,
        upload_dir: Path,
    ):
        self.data = data
        self.store = store
        self.as_of_date = as_of_date
        self.data_dir = data_dir
        self.upload_dir = upload_dir
        self.issues: list[dict[str, Any]] = []
        self.refresh()

    def reload_sources(self) -> None:
        self.data = load_sources(self.data_dir, self.upload_dir)
        self.refresh()

    def refresh(self) -> None:
        resolutions = self.store.resolutions()
        self.issues = compute_issues(
            self.data,
            self.as_of_date,
            resolutions,
            self.store.history,
        )

    def resolutions(self) -> dict[str, dict[str, Any]]:
        return self.store.resolutions()


def _runtime(request: Request) -> Runtime:
    runtime = getattr(request.app.state, "runtime", None)
    if runtime is None:
        raise HTTPException(status_code=503, detail="Data is not loaded.")
    return runtime


def _viewer(request: Request, runtime: Runtime):
    managers = sorted(
        {
            row["hiring_manager"]
            for row in runtime.data.tables["recruiting_pipeline.csv"]
            if row["hiring_manager"]
        }
    )
    return viewer_from_request(request, managers)


def _find_issue(runtime: Runtime, issue_id: str) -> dict[str, Any]:
    issue = next((item for item in runtime.issues if item["id"] == issue_id), None)
    if not issue:
        raise HTTPException(status_code=404, detail="Issue not found.")
    return issue


def _date_from_env() -> date:
    try:
        return date.fromisoformat(os.getenv("AS_OF_DATE", "2025-05-31"))
    except ValueError as error:
        raise RuntimeError("AS_OF_DATE must be an ISO date (YYYY-MM-DD).") from error


def _safe_csv_cell(value: Any) -> Any:
    if value is None:
        return ""
    if isinstance(value, str) and value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{value}"
    return value


def _csv_response(filename: str, fields: tuple[str, ...], rows: list[dict[str, Any]]) -> Response:
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(fields)
    for row in rows:
        writer.writerow(_safe_csv_cell(row.get(field)) for field in fields)
    return Response(
        output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _select_option(
    runtime: Runtime,
    issue: dict[str, Any],
    option_id: str,
    note: str | None,
    role: str,
) -> None:
    option = next((item for item in issue["options"] if item["id"] == option_id), None)
    if not option:
        raise HTTPException(status_code=400, detail="Invalid option_id.")
    runtime.store.resolve(
        issue["id"],
        "select_option",
        option["value"],
        option_id,
        note,
        role,
    )
    runtime.refresh()


def _apply_source(runtime: Runtime, source_name: str, content: bytes) -> dict[str, Any]:
    if source_name not in runtime.data.file_paths:
        raise HTTPException(status_code=404, detail="Source file not found.")
    errors = validate_source_upload(source_name, content, runtime.data.root)
    if errors:
        raise SourceValidationError(errors)
    previous_open = {
        issue["id"] for issue in runtime.issues if issue["status"] == "open"
    }
    destination = runtime.upload_dir / source_name
    destination.parent.mkdir(parents=True, exist_ok=True)
    if not destination.resolve().is_relative_to(runtime.upload_dir.resolve()):
        raise HTTPException(status_code=404, detail="Source file not found.")
    previous_bytes = destination.read_bytes() if destination.is_file() else None
    temporary_path = None
    try:
        with tempfile.NamedTemporaryFile(
            dir=destination.parent,
            prefix=f".{destination.name}.",
            delete=False,
        ) as temporary:
            temporary.write(content)
            temporary_path = Path(temporary.name)
        os.replace(temporary_path, destination)
    finally:
        if temporary_path and temporary_path.exists():
            temporary_path.unlink()
    try:
        runtime.reload_sources()
    except Exception:
        if previous_bytes is not None:
            destination.write_bytes(previous_bytes)
        elif destination.exists():
            destination.unlink()
        runtime.reload_sources()
        raise
    open_issues = [
        issue for issue in runtime.issues if issue["status"] == "open"
    ]
    current_open = {issue["id"] for issue in open_issues}
    return {
        "added": sorted(current_open - previous_open),
        "cleared": sorted(previous_open - current_open),
        "open_total": len(open_issues),
        "open_by_severity": {
            severity: sum(issue["severity"] == severity for issue in open_issues)
            for severity in ("critical", "high", "medium", "low")
        },
    }


def _read_pipeline_csv(runtime: Runtime) -> tuple[list[str], list[dict[str, str]]]:
    path = runtime.data.file_paths["recruiting_pipeline.csv"]
    with path.open(encoding="utf-8", newline="") as source:
        reader = csv.DictReader(source)
        fieldnames = list(reader.fieldnames or [])
        rows = [dict(row) for row in reader]
    return fieldnames, rows


def _pipeline_csv_bytes(
    fieldnames: list[str], rows: list[dict[str, str]]
) -> bytes:
    output = io.StringIO(newline="")
    writer = csv.DictWriter(
        output,
        fieldnames=fieldnames,
        lineterminator="\n",
    )
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue().encode("utf-8")


def create_app() -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        data_dir = default_data_dir()
        upload_dir = default_upload_dir()
        data = load_sources(data_dir, upload_dir)
        app.state.runtime = Runtime(
            data,
            ResolutionStore(default_db_path()),
            _date_from_env(),
            data_dir,
            upload_dir,
        )
        yield

    app = FastAPI(title="AcmeCorp Talent Ops", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, error: RequestValidationError):
        message = error.errors()[0].get("msg", "Invalid request.")
        return JSONResponse(status_code=422, content={"detail": message})

    @app.exception_handler(SourceValidationError)
    async def source_validation_error(_: Request, error: SourceValidationError):
        return JSONResponse(
            status_code=422,
            content={"detail": "Validation failed", "errors": error.errors},
        )

    @app.get("/api/meta")
    def get_meta(request: Request):
        runtime = _runtime(request)
        return meta(runtime.data, runtime.as_of_date)

    @app.get("/api/sources")
    def get_sources(request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "sources")
        return source_files(runtime.data, runtime.issues)

    @app.get("/api/sources/{source_name:path}")
    def download_source(source_name: str, request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "sources")
        require_resolver(viewer)
        path = runtime.data.file_paths.get(source_name)
        if path is None:
            raise HTTPException(status_code=404, detail="Source file not found.")
        return FileResponse(path, filename=Path(source_name).name)

    @app.post("/api/sources/{source_name:path}")
    async def upload_source(
        source_name: str,
        request: Request,
        file: UploadFile = File(...),
    ):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "sources")
        require_resolver(viewer)
        content = await file.read(MAX_UPLOAD_BYTES + 1)
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="File exceeds 5 MB.")
        changes = _apply_source(runtime, source_name, content)
        sha256 = hashlib.sha256(content).hexdigest()
        runtime.store.source_uploaded(source_name, sha256, viewer.role)
        return {
            "file": source_name,
            "origin": "uploaded",
            **changes,
        }

    SYNC_CONNECTORS = {
        "greenhouse": "recruiting_pipeline.csv",
        "offer_log": "offer_log.csv",
        "rippling": "people_events.csv",
        "headcount_plan": "headcount_plan.csv",
    }

    @app.get("/api/sync/connectors")
    def list_sync_connectors(request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "sources")
        return {
            "connectors": [
                {"connector": key, "target_file": target}
                for key, target in SYNC_CONNECTORS.items()
            ]
        }

    @app.post("/api/sync/{connector}")
    async def sync_connector(connector: str, request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "sources")
        require_resolver(viewer)
        source_name = SYNC_CONNECTORS.get(connector)
        if not source_name:
            raise HTTPException(status_code=404, detail=f"Unknown sync connector: {connector}")
        content_type = request.headers.get("content-type", "").lower()
        if "application/json" in content_type:
            try:
                body = await request.json()
            except Exception as exc:
                raise HTTPException(status_code=400, detail="Invalid JSON payload.") from exc
            records = body.get("records") if isinstance(body, dict) else None
            if not isinstance(records, list) or not records:
                raise HTTPException(
                    status_code=422,
                    detail="JSON sync payload must include a non-empty 'records' array.",
                )
            source_path = runtime.data.file_paths.get(source_name)
            if source_path and source_path.is_file():
                with source_path.open("r", encoding="utf-8-sig", newline="") as handle:
                    headers = next(csv.reader(handle), list(records[0].keys()))
            else:
                headers = list(records[0].keys())
            buf = io.StringIO()
            writer = csv.DictWriter(buf, fieldnames=headers, extrasaction="ignore")
            writer.writeheader()
            for row in records:
                if not isinstance(row, dict):
                    raise HTTPException(status_code=422, detail="Each sync record must be an object.")
                writer.writerow({h: "" if row.get(h) is None else row.get(h) for h in headers})
            content = buf.getvalue().encode("utf-8")
        else:
            content = await request.body()
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Payload exceeds 5 MB.")
        changes = _apply_source(runtime, source_name, content)
        sha256 = hashlib.sha256(content).hexdigest()
        runtime.store.source_uploaded(source_name, sha256, viewer.role)
        return {
            "connector": connector,
            "file": source_name,
            "origin": "synced",
            **changes,
        }

    @app.get("/api/overview")
    def get_overview(request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "overview")
        return overview(
            runtime.data,
            runtime.as_of_date,
            runtime.issues,
            runtime.resolutions(),
            viewer,
        )

    @app.get("/api/issues")
    def get_issues(
        request: Request,
        status: str | None = None,
        severity: str | None = None,
        category: str | None = None,
        rule: str | None = None,
        department: str | None = None,
        owner: str | None = None,
        q: str | None = None,
    ):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "reconciliation")
        return issue_list(
            runtime.issues,
            viewer,
            {
                "status": status,
                "severity": severity,
                "category": category,
                "rule": rule,
                "department": department,
                "owner": owner,
                "q": q,
            },
        )

    @app.get("/api/issues.csv")
    def export_issues(
        request: Request,
        status: str | None = None,
        severity: str | None = None,
        category: str | None = None,
        rule: str | None = None,
        department: str | None = None,
        owner: str | None = None,
        q: str | None = None,
    ):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "reconciliation")
        filters = {
            "status": status,
            "severity": severity,
            "category": category,
            "rule": rule,
            "department": department,
            "owner": owner,
            "q": q,
        }
        filtered = issue_list(runtime.issues, viewer, filters)["issues"]
        issues_by_id = {issue["id"]: issue for issue in runtime.issues}
        rows = []
        for summary in filtered:
            issue = issues_by_id[summary["id"]]
            resolution = issue.get("resolution") or {}
            option_label = ""
            if resolution.get("action") == "select_option":
                visible_issue = mask_issue(viewer, issue)
                option = next(
                    (
                        item
                        for item in visible_issue["options"]
                        if item["id"] == resolution.get("option_id")
                    ),
                    None,
                )
                option_label = option["label"] if option else ""
            rows.append(
                {
                    **summary,
                    "resolution_option_label": option_label,
                }
            )
        return _csv_response("issues.csv", ISSUE_CSV_FIELDS, rows)

    @app.get("/api/issues/{issue_id}")
    def get_issue(issue_id: str, request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "reconciliation")
        issue = _find_issue(runtime, issue_id)
        if not issue_allowed(viewer, issue):
            raise HTTPException(status_code=404, detail="Issue not found.")
        return issue_detail(issue, viewer)

    @app.post("/api/issues/{issue_id}/resolve")
    def resolve_issue(issue_id: str, body: ResolveBody, request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "reconciliation")
        require_resolver(viewer)
        issue = _find_issue(runtime, issue_id)
        action = body.action
        option_id = body.option_id
        value: str | int | float | None = None
        if action == "select_option":
            _select_option(runtime, issue, option_id or "", body.note, viewer.role)
            return issue_detail(_find_issue(runtime, issue_id), viewer)
        elif action == "custom_value":
            if not issue["allows_custom_value"]:
                raise HTTPException(
                    status_code=400,
                    detail="Custom values are not allowed for this issue.",
                )
            if body.value is None:
                raise HTTPException(status_code=400, detail="value is required.")
            value = body.value
        elif action == "dismiss" and not (body.note and body.note.strip()):
            raise HTTPException(status_code=400, detail="A note is required to dismiss an issue.")
        elif action in {"follow_up", "dismiss"}:
            option_id = None
            value = None
        runtime.store.resolve(
            issue_id,
            action,
            value,
            option_id,
            body.note,
            viewer.role,
        )
        runtime.refresh()
        return issue_detail(_find_issue(runtime, issue_id), viewer)

    @app.post("/api/issues/bulk-resolve")
    def bulk_resolve(body: BulkResolveBody, request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "reconciliation")
        require_resolver(viewer)
        issues = [
            issue
            for issue in runtime.issues
            if issue["status"] == "open"
            and issue["rule"] == body.rule
            and issue_allowed(viewer, issue)
            and any(option["id"] == body.option_id for option in issue["options"])
        ]
        if not issues:
            raise HTTPException(
                status_code=422,
                detail="No open issues match this rule and option.",
            )
        ids = sorted(issue["id"] for issue in issues)
        for issue_id in ids:
            _select_option(
                runtime,
                _find_issue(runtime, issue_id),
                body.option_id,
                body.note,
                viewer.role,
            )
        return {"resolved": len(ids), "ids": ids}

    @app.post("/api/issues/{issue_id}/reopen")
    def reopen_issue(issue_id: str, request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "reconciliation")
        require_resolver(viewer)
        _find_issue(runtime, issue_id)
        runtime.store.reopen(issue_id, viewer.role)
        runtime.refresh()
        return issue_detail(_find_issue(runtime, issue_id), viewer)

    @app.get("/api/audit")
    def get_audit(
        request: Request,
        limit: int = Query(default=100, ge=1, le=1000),
    ):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "reconciliation")
        if viewer.role in {"people_ops", "recruiting"}:
            return runtime.store.audit(limit)
        permitted_ids = {
            issue["id"]
            for issue in runtime.issues
            if issue_allowed(viewer, issue)
        }
        events = [
            event
            for event in runtime.store.audit(1000)
            if event["issue_id"] in permitted_ids
        ]
        return events[:limit]

    @app.post("/api/admin/reset")
    def reset(request: Request, body: ResetBody | None = None):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "sources")
        if viewer.role != "people_ops":
            raise HTTPException(status_code=403, detail="People Ops Admin access required.")
        runtime.store.reset()
        if body is None or body.restore_sources:
            for source_name in runtime.data.file_paths:
                uploaded = runtime.upload_dir / source_name
                if uploaded.is_file() or uploaded.is_symlink():
                    uploaded.unlink()
            runtime.reload_sources()
        else:
            runtime.refresh()
        return {"ok": True}

    @app.get("/api/candidates.csv")
    def export_candidates(
        request: Request,
        q: str | None = None,
        department: str | None = None,
        level: str | None = None,
        stage: str | None = None,
        disposition: str | None = None,
        trusted_status: str | None = None,
        manager: str | None = None,
        source: str | None = None,
        has_issues: bool | None = None,
    ):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "candidates")
        rows = candidate_export_rows(
            runtime.data,
            runtime.issues,
            runtime.resolutions(),
            viewer,
            {
                "q": q,
                "department": department,
                "level": level,
                "stage": stage,
                "disposition": disposition,
                "trusted_status": trusted_status,
                "manager": manager,
                "source": source,
                "has_issues": has_issues,
            },
        )
        return _csv_response("candidates.csv", CANDIDATE_CSV_FIELDS, rows)

    @app.get("/api/candidates")
    def get_candidates(
        request: Request,
        q: str | None = None,
        department: str | None = None,
        level: str | None = None,
        stage: str | None = None,
        disposition: str | None = None,
        trusted_status: str | None = None,
        manager: str | None = None,
        source: str | None = None,
        has_issues: bool | None = None,
    ):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "candidates")
        return candidates(
            runtime.data,
            runtime.issues,
            runtime.resolutions(),
            viewer,
            {
                "q": q,
                "department": department,
                "level": level,
                "stage": stage,
                "disposition": disposition,
                "trusted_status": trusted_status,
                "manager": manager,
                "source": source,
                "has_issues": has_issues,
            },
        )

    @app.post("/api/candidates")
    def add_candidate(body: CandidateCreateBody, request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "candidates")
        require_resolver(viewer)

        plan = runtime.data.tables["headcount_plan.csv"]
        departments = {row["department"] for row in plan}
        if body.department not in departments:
            raise HTTPException(status_code=422, detail="Invalid department.")
        levels = {
            row["level"] for row in plan if row["department"] == body.department
        }
        if body.level not in levels:
            raise HTTPException(
                status_code=422,
                detail="Invalid level for department.",
            )
        sources = {
            row["source"]
            for row in runtime.data.tables["recruiting_pipeline.csv"]
            if row["source"]
        }
        if body.source not in sources:
            raise HTTPException(status_code=422, detail="Invalid source.")

        applied_date = body.applied_date or runtime.as_of_date
        if applied_date > runtime.as_of_date:
            raise HTTPException(
                status_code=422,
                detail="applied_date cannot be after AS_OF_DATE.",
            )
        fieldnames, rows = _read_pipeline_csv(runtime)
        numeric_ids = [
            int(row["candidate_id"][1:])
            for row in rows
            if row["candidate_id"].startswith("C")
            and row["candidate_id"][1:].isdigit()
        ]
        candidate_id = f"C{max(numeric_ids, default=0) + 1:04d}"
        duration = str((runtime.as_of_date - applied_date).days)
        new_row = dict.fromkeys(fieldnames, "")
        new_row.update(
            {
                "candidate_id": candidate_id,
                "candidate_name": body.candidate_name,
                "role": body.role,
                "department": body.department,
                "level": body.level,
                "hiring_manager": body.hiring_manager,
                "source": body.source,
                "applied_date": applied_date.isoformat(),
                "current_stage": "Applied",
                "days_in_current_stage": duration,
                "total_days_in_process": duration,
                "disposition": "Active",
            }
        )
        rows.append(new_row)
        changes = _apply_source(
            runtime,
            "recruiting_pipeline.csv",
            _pipeline_csv_bytes(fieldnames, rows),
        )
        runtime.store.candidate_action(
            candidate_id,
            "candidate_added",
            body.candidate_name,
            viewer.role,
        )
        return {"candidate_id": candidate_id, **changes}

    @app.patch("/api/candidates/{candidate_id}")
    def update_candidate(
        candidate_id: str,
        body: CandidateUpdateBody,
        request: Request,
    ):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "candidates")
        require_resolver(viewer)
        fieldnames, rows = _read_pipeline_csv(runtime)
        candidate = next(
            (row for row in rows if row["candidate_id"] == candidate_id),
            None,
        )
        if candidate is None:
            raise HTTPException(status_code=404, detail="Candidate not found.")

        disposition = {
            "Offer Accepted": "Hired",
            "Rejected": "Rejected",
            "Withdrew": "Withdrew",
        }.get(body.stage, "Active")
        candidate["current_stage"] = body.stage
        candidate["disposition"] = disposition
        candidate["days_in_current_stage"] = "0"
        date_field = STAGE_DATE_FIELDS.get(body.stage)
        if date_field and not candidate[date_field]:
            candidate[date_field] = runtime.as_of_date.isoformat()
        if body.stage in {"Rejected", "Withdrew"} and body.rejection_reason is not None:
            candidate["rejection_reason"] = body.rejection_reason
        else:
            candidate["rejection_reason"] = ""

        changes = _apply_source(
            runtime,
            "recruiting_pipeline.csv",
            _pipeline_csv_bytes(fieldnames, rows),
        )
        runtime.store.candidate_action(
            candidate_id,
            "candidate_updated",
            body.stage,
            viewer.role,
        )
        return {"candidate_id": candidate_id, **changes}

    @app.delete("/api/candidates/{candidate_id}")
    def remove_candidate(candidate_id: str, request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "candidates")
        require_resolver(viewer)
        fieldnames, rows = _read_pipeline_csv(runtime)
        candidate = next(
            (row for row in rows if row["candidate_id"] == candidate_id),
            None,
        )
        if candidate is None:
            raise HTTPException(status_code=404, detail="Candidate not found.")
        candidate_name = candidate["candidate_name"]
        rows.remove(candidate)
        changes = _apply_source(
            runtime,
            "recruiting_pipeline.csv",
            _pipeline_csv_bytes(fieldnames, rows),
        )
        runtime.store.candidate_action(
            candidate_id,
            "candidate_removed",
            candidate_name,
            viewer.role,
        )
        return {"candidate_id": candidate_id, **changes}

    @app.get("/api/candidates/{candidate_id}")
    def get_candidate(candidate_id: str, request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "candidates")
        result = candidate_detail(
            runtime.data,
            candidate_id,
            runtime.issues,
            runtime.resolutions(),
            viewer,
            runtime.as_of_date,
        )
        if result is None:
            raise HTTPException(status_code=404, detail="Candidate not found.")
        return result

    @app.get("/api/hiring-plan")
    def get_hiring_plan(request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "hiring_plan")
        statuses = _trusted_statuses(runtime)
        return hiring_plan(runtime.data, runtime.as_of_date, statuses, viewer)

    @app.get("/api/people")
    def get_people(
        request: Request,
        q: str | None = None,
        department: str | None = None,
        level: str | None = None,
        location: str | None = None,
        manager: str | None = None,
        event_type: str | None = None,
    ):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "people")
        return people(
            runtime.data,
            viewer,
            {
                "q": q,
                "department": department,
                "level": level,
                "location": location,
                "manager": manager,
                "event_type": event_type,
            },
        )

    @app.get("/api/reports")
    def get_reports(request: Request):
        runtime = _runtime(request)
        viewer = _viewer(request, runtime)
        require_page(viewer, "reports")
        return reports(
            runtime.data,
            runtime.as_of_date,
            runtime.issues,
            runtime.resolutions(),
            viewer,
        )

    frontend_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found.")
        if not frontend_dist.is_dir():
            raise HTTPException(status_code=404, detail="Not found.")
        target = (frontend_dist / path).resolve() if path else frontend_dist / "index.html"
        if not target.is_relative_to(frontend_dist.resolve()):
            raise HTTPException(status_code=404, detail="Not found.")
        if target.is_file():
            return FileResponse(target)
        index = frontend_dist / "index.html"
        if index.is_file():
            return FileResponse(index)
        raise HTTPException(status_code=404, detail="Not found.")

    return app


def _trusted_statuses(runtime: Runtime) -> dict[str, str]:
    from talentops.trusted import trusted_statuses

    return trusted_statuses(
        runtime.data,
        runtime.resolutions(),
        {
            issue["id"]
            for issue in runtime.issues
            if issue["status"] in {"open", "follow_up", "dismissed"}
        },
    )


app = create_app()
