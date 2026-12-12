from __future__ import annotations

import csv
import hashlib
import io
import math
import os
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import pandas as pd

from talentops.letters import parse_letter

CSV_FILES = (
    "recruiting_pipeline.csv",
    "offer_log.csv",
    "people_events.csv",
    "headcount_plan.csv",
)

INTEGER_FIELDS = {
    "base_salary_usd",
    "bonus_target_pct",
    "bonus_target_usd",
    "equity_grant_usd",
    "signing_bonus_usd",
    "days_in_current_stage",
    "total_days_in_process",
    "tenure_months",
    "approved_headcount",
    "filled_seats",
    "open_seats",
    "annual_budget_usd",
}
NUMBER_FIELDS = {
    "ote_usd",
    "days_to_close",
    "time_to_offer_days",
    "time_to_close_days",
    "time_to_start_days",
}
BOOLEAN_FIELDS = {"competing_offer"}
DATE_FIELDS = {
    "applied_date",
    "phone_screen_date",
    "assessment_date",
    "hm_interview_date",
    "final_round_date",
    "offer_extended_date",
    "offer_close_date",
    "offer_date",
    "start_date",
    "close_date",
    "event_date",
    "target_start_date",
}
UNIQUE_FIELDS = {
    "recruiting_pipeline.csv": ("candidate_id",),
    "offer_log.csv": ("offer_id", "candidate_id"),
    "people_events.csv": ("employee_id",),
}


@dataclass
class SourceData:
    root: Path
    upload_root: Path | None
    tables: dict[str, list[dict[str, Any]]]
    letters: dict[str, dict[str, Any]]
    letter_files: dict[str, str]
    file_paths: dict[str, Path]
    metadata: list[dict[str, Any]]

    def source(self, table: str, record: dict[str, Any], column: str | None) -> dict[str, Any]:
        return {
            "file": table,
            "row": record["_source_row"],
            "column": column,
        }

    def letter_source(self, letter: dict[str, Any], line: int | None) -> dict[str, Any]:
        return {
            "file": letter["file"],
            "row": line,
            "column": None,
        }


def _convert(column: str, value: str) -> Any:
    if value == "":
        return None
    if column in INTEGER_FIELDS:
        number = float(value)
        if not math.isfinite(number):
            raise ValueError("Non-finite integer value.")
        return int(number)
    if column in NUMBER_FIELDS:
        number = float(value)
        if not math.isfinite(number):
            raise ValueError("Non-finite numeric value.")
        return int(number) if number.is_integer() else number
    if column in BOOLEAN_FIELDS:
        return value.lower() == "true"
    if column in DATE_FIELDS:
        return date.fromisoformat(value).isoformat()
    return value


def _file_metadata(
    path: Path,
    file: str,
    rows: int,
    loaded_at: str,
    origin: str,
) -> dict[str, Any]:
    return {
        "file": file,
        "rows": rows,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "loaded_at": loaded_at,
        "origin": origin,
        "uploaded_at": (
            datetime.fromtimestamp(path.stat().st_mtime, UTC).isoformat()
            if origin == "uploaded"
            else None
        ),
    }


def _source_path(root: Path, upload_root: Path | None, file: str) -> tuple[Path, str]:
    if upload_root:
        uploaded = upload_root / file
        if uploaded.is_file():
            return uploaded, "uploaded"
    return root / file, "original"


def load_sources(
    data_dir: str | Path,
    upload_dir: str | Path | None = None,
) -> SourceData:
    root = Path(data_dir).resolve()
    upload_root = Path(upload_dir).expanduser().resolve() if upload_dir else None
    if upload_root == root:
        raise RuntimeError("UPLOAD_DIR must not be the DATA_DIR.")
    loaded_at = datetime.now(UTC).isoformat()
    tables: dict[str, list[dict[str, Any]]] = {}
    file_paths: dict[str, Path] = {}
    metadata: list[dict[str, Any]] = []

    for file in CSV_FILES:
        path, origin = _source_path(root, upload_root, file)
        file_paths[file] = path
        frame = pd.read_csv(path, dtype=str, keep_default_na=False)
        records = []
        for row_number, raw in enumerate(frame.to_dict("records"), start=1):
            record = {column: _convert(column, value) for column, value in raw.items()}
            record["_source_row"] = row_number
            records.append(record)
        tables[file] = records
        metadata.append(_file_metadata(path, file, len(records), loaded_at, origin))

    letters: dict[str, dict[str, Any]] = {}
    letter_files: dict[str, str] = {}
    letter_dir = root / "offer_letters"
    for original in sorted(letter_dir.glob("*.txt")):
        file = f"offer_letters/{original.name}"
        path, origin = _source_path(root, upload_root, file)
        file_paths[file] = path
        text = path.read_text(encoding="utf-8")
        parsed = parse_letter(text, file)
        parsed["text"] = text
        letters[parsed["candidate_id"]] = parsed
        letter_files[parsed["candidate_id"]] = file
        metadata.append(
            _file_metadata(path, file, len(parsed["text"].splitlines()), loaded_at, origin)
        )

    return SourceData(root, upload_root, tables, letters, letter_files, file_paths, metadata)


def validate_source_upload(
    file: str,
    content: bytes,
    data_dir: str | Path,
) -> list[dict[str, Any]]:
    root = Path(data_dir).resolve()
    if file in CSV_FILES:
        return _validate_csv(file, content, root)
    original = root / file
    if not file.startswith("offer_letters/") or not original.is_file():
        return [{"row": None, "column": None, "message": "Unknown source file."}]
    try:
        original_letter = parse_letter(original.read_text(encoding="utf-8"), file)
        parsed = parse_letter(content.decode("utf-8"), file)
    except (UnicodeDecodeError, ValueError, TypeError, AttributeError, IndexError) as error:
        return [
            {
                "row": None,
                "column": None,
                "message": f"Letter could not be parsed: {error}",
            }
        ]
    if parsed["candidate_id"] != original_letter["candidate_id"]:
        return [
            {
                "row": None,
                "column": "candidate_id",
                "message": "Candidate ID must match the original letter.",
            }
        ]
    return []


def _validate_csv(
    file: str,
    content: bytes,
    root: Path,
) -> list[dict[str, Any]]:
    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError:
        return [{"row": None, "column": None, "message": "CSV must be UTF-8."}]
    try:
        with (root / file).open(encoding="utf-8", newline="") as original:
            original_header = next(csv.reader(original, strict=True))
        reader = csv.reader(io.StringIO(text, newline=""), strict=True)
        header = next(reader)
    except StopIteration:
        return [{"row": None, "column": None, "message": "CSV must include a header."}]
    except csv.Error as error:
        return [{"row": None, "column": None, "message": str(error)}]

    errors: list[dict[str, Any]] = []
    duplicates = sorted({column for column in header if header.count(column) > 1})
    for column in duplicates:
        errors.append(
            {"row": 1, "column": column, "message": "Duplicate header column."}
        )
    missing = sorted(set(original_header) - set(header))
    extra = sorted(set(header) - set(original_header))
    errors.extend(
        {"row": None, "column": column, "message": "Required column is missing."}
        for column in missing
    )
    errors.extend(
        {"row": None, "column": column, "message": "Unexpected column."}
        for column in extra
    )
    if errors:
        return errors[:50]

    unique_fields = UNIQUE_FIELDS.get(file, ())
    seen: dict[str, dict[str, int]] = {column: {} for column in unique_fields}
    seen_plan_keys: dict[tuple[str, str], int] = {}
    row_count = 0
    try:
        for row_number, values in enumerate(reader, start=2):
            if not values or not any(values):
                continue
            row_count += 1
            if len(values) != len(header):
                errors.append(
                    {
                        "row": row_number,
                        "column": None,
                        "message": f"Expected {len(header)} values; found {len(values)}.",
                    }
                )
                if len(errors) >= 50:
                    break
                continue
            row = dict(zip(header, values, strict=True))
            for column, value in row.items():
                try:
                    _convert(column, value)
                except (ValueError, TypeError, OverflowError):
                    errors.append(
                        {
                            "row": row_number,
                            "column": column,
                            "message": "Value cannot be converted to the expected type.",
                        }
                    )
            for column in unique_fields:
                value = row[column].strip()
                if not value:
                    errors.append(
                        {
                            "row": row_number,
                            "column": column,
                            "message": "Required identifier cannot be blank.",
                        }
                    )
                elif value in seen[column]:
                    errors.append(
                        {
                            "row": row_number,
                            "column": column,
                            "message": (
                                f"Duplicate value; first seen on row {seen[column][value]}."
                            ),
                        }
                    )
                else:
                    seen[column][value] = row_number
            if file == "headcount_plan.csv":
                plan_key = (row["department"].strip(), row["level"].strip())
                if not plan_key[0] or not plan_key[1]:
                    errors.append(
                        {
                            "row": row_number,
                            "column": "department",
                            "message": "Department and level are required.",
                        }
                    )
                elif plan_key in seen_plan_keys:
                    errors.append(
                        {
                            "row": row_number,
                            "column": "level",
                            "message": (
                                f"Duplicate department/level; first seen on row {seen_plan_keys[plan_key]}."
                            ),
                        }
                    )
                else:
                    seen_plan_keys[plan_key] = row_number
            if len(errors) >= 50:
                break
    except csv.Error as error:
        errors.append(
            {
                "row": reader.line_num or None,
                "column": None,
                "message": str(error),
            }
        )
    if row_count == 0:
        errors.append(
            {"row": None, "column": None, "message": "CSV must contain at least one row."}
        )
    return errors[:50]


def default_data_dir() -> Path:
    configured = os.getenv("DATA_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    return Path(__file__).resolve().parents[2] / "data"
