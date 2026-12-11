from __future__ import annotations

import hashlib
import os
from dataclasses import dataclass
from datetime import UTC, datetime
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


@dataclass
class SourceData:
    root: Path
    tables: dict[str, list[dict[str, Any]]]
    letters: dict[str, dict[str, Any]]
    letter_files: dict[str, str]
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
        return int(float(value))
    if column in NUMBER_FIELDS:
        number = float(value)
        return int(number) if number.is_integer() else number
    if column in BOOLEAN_FIELDS:
        return value.lower() == "true"
    return value


def _file_metadata(path: Path, file: str, rows: int, loaded_at: str) -> dict[str, Any]:
    return {
        "file": file,
        "rows": rows,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "loaded_at": loaded_at,
    }


def load_sources(data_dir: str | Path) -> SourceData:
    root = Path(data_dir).resolve()
    loaded_at = datetime.now(UTC).isoformat()
    tables: dict[str, list[dict[str, Any]]] = {}
    metadata: list[dict[str, Any]] = []

    for file in CSV_FILES:
        path = root / file
        frame = pd.read_csv(path, dtype=str, keep_default_na=False)
        records = []
        for row_number, raw in enumerate(frame.to_dict("records"), start=1):
            record = {column: _convert(column, value) for column, value in raw.items()}
            record["_source_row"] = row_number
            records.append(record)
        tables[file] = records
        metadata.append(_file_metadata(path, file, len(records), loaded_at))

    letters: dict[str, dict[str, Any]] = {}
    letter_files: dict[str, str] = {}
    letter_dir = root / "offer_letters"
    for path in sorted(letter_dir.glob("*.txt")):
        file = f"offer_letters/{path.name}"
        text = path.read_text(encoding="utf-8")
        parsed = parse_letter(text, file)
        parsed["text"] = text
        letters[parsed["candidate_id"]] = parsed
        letter_files[parsed["candidate_id"]] = file
        metadata.append(_file_metadata(path, file, len(parsed["text"].splitlines()), loaded_at))

    return SourceData(root, tables, letters, letter_files, metadata)


def default_data_dir() -> Path:
    configured = os.getenv("DATA_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    return Path(__file__).resolve().parents[2] / "data"
