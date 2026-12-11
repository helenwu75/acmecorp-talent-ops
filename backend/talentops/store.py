from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any


class ResolutionStore:
    def __init__(self, path: str | Path):
        self.path = Path(path).expanduser()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS resolutions (
                    issue_id TEXT PRIMARY KEY,
                    payload TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS audit_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    issue_id TEXT NOT NULL,
                    action TEXT NOT NULL,
                    value TEXT,
                    note TEXT,
                    role TEXT NOT NULL,
                    at TEXT NOT NULL,
                    file TEXT,
                    sha256 TEXT
                );
                """
            )
            columns = {
                row["name"]
                for row in connection.execute("PRAGMA table_info(audit_events)")
            }
            if "file" not in columns:
                connection.execute("ALTER TABLE audit_events ADD COLUMN file TEXT")
            if "sha256" not in columns:
                connection.execute("ALTER TABLE audit_events ADD COLUMN sha256 TEXT")

    @contextmanager
    def _connect(self):
        connection = sqlite3.connect(self.path)
        connection.row_factory = sqlite3.Row
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def resolutions(self) -> dict[str, dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute("SELECT issue_id, payload FROM resolutions").fetchall()
        return {row["issue_id"]: json.loads(row["payload"]) for row in rows}

    def history(self, issue_id: str) -> list[dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM audit_events WHERE issue_id = ? ORDER BY id",
                (issue_id,),
            ).fetchall()
        return [self._event(row) for row in rows]

    def audit(self, limit: int) -> list[dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM audit_events ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [self._event(row) for row in rows]

    def resolve(
        self,
        issue_id: str,
        action: str,
        value: str | int | float | None,
        option_id: str | None,
        note: str | None,
        role: str,
    ) -> dict[str, Any]:
        at = datetime.now(UTC).isoformat()
        payload = {
            "action": action,
            "option_id": option_id,
            "value": value,
            "note": note,
            "resolved_by_role": role,
            "resolved_at": at,
        }
        with self._connect() as connection:
            connection.execute(
                "INSERT INTO resolutions(issue_id, payload) VALUES(?, ?) "
                "ON CONFLICT(issue_id) DO UPDATE SET payload = excluded.payload",
                (issue_id, json.dumps(payload)),
            )
            cursor = connection.execute(
                "INSERT INTO audit_events(issue_id, action, value, note, role, at) "
                "VALUES(?, ?, ?, ?, ?, ?)",
                (issue_id, action, json.dumps(value), note, role, at),
            )
            event_id = cursor.lastrowid
        return {**payload, "event_id": event_id}

    def reopen(self, issue_id: str, role: str) -> None:
        at = datetime.now(UTC).isoformat()
        with self._connect() as connection:
            connection.execute("DELETE FROM resolutions WHERE issue_id = ?", (issue_id,))
            connection.execute(
                "INSERT INTO audit_events(issue_id, action, value, note, role, at) "
                "VALUES(?, 'reopen', NULL, NULL, ?, ?)",
                (issue_id, role, at),
            )

    def source_uploaded(self, file: str, sha256: str, role: str) -> None:
        at = datetime.now(UTC).isoformat()
        with self._connect() as connection:
            connection.execute(
                "INSERT INTO audit_events(issue_id, action, value, note, role, at, file, sha256) "
                "VALUES(?, 'source_uploaded', ?, NULL, ?, ?, ?, ?)",
                (file, json.dumps(sha256), role, at, file, sha256),
            )

    def candidate_action(
        self,
        candidate_id: str,
        action: str,
        value: str,
        role: str,
    ) -> None:
        at = datetime.now(UTC).isoformat()
        with self._connect() as connection:
            connection.execute(
                "INSERT INTO audit_events(issue_id, action, value, note, role, at, file) "
                "VALUES(?, ?, ?, NULL, ?, ?, 'recruiting_pipeline.csv')",
                (candidate_id, action, json.dumps(value), role, at),
            )

    def reset(self) -> None:
        with self._connect() as connection:
            connection.execute("DELETE FROM resolutions")
            connection.execute("DELETE FROM audit_events")

    @staticmethod
    def _event(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"],
            "issue_id": row["issue_id"],
            "action": row["action"],
            "value": json.loads(row["value"]) if row["value"] is not None else None,
            "note": row["note"],
            "role": row["role"],
            "at": row["at"],
            "file": row["file"],
            "sha256": row["sha256"],
        }


def default_db_path() -> Path:
    configured = os.getenv("DB_PATH")
    if configured:
        return Path(configured).expanduser().resolve()
    return Path(__file__).resolve().parents[1] / "var" / "talentops.db"


def default_upload_dir() -> Path:
    configured = os.getenv("UPLOAD_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    return default_db_path().parent / "uploads"
