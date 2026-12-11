from __future__ import annotations

import re
from datetime import datetime
from typing import Any


def parse_letter(text: str, file: str) -> dict[str, Any]:
    lines = text.splitlines()

    def match(pattern: str, flags: int = 0) -> str | None:
        found = re.search(pattern, text, flags)
        return found.group(1).strip() if found else None

    def line_number(pattern: str) -> int | None:
        for number, line in enumerate(lines, start=1):
            if re.search(pattern, line):
                return number
        return None

    def money(pattern: str, default: int = 0) -> int:
        value = match(pattern)
        return int(value.replace(",", "")) if value else default

    date_text = match(r"^([A-Z][a-z]+ \d{1,2}, 2025)$", re.M)
    start_text = match(r"^Start Date:\s*(.+)$", re.M)
    variable_line = next(
        (
            line.strip()
            for line in lines
            if re.match(r"(Commission|Performance Bonus|Hiring Bonus|Pipeline Bonus):", line)
        ),
        None,
    )
    variable_label, variable_text = (
        variable_line.split(":", 1) if variable_line else (None, None)
    )
    if variable_text is not None:
        variable_text = variable_text.strip()
    ote_match = re.search(r"OTE \$([\d,]+)", variable_line or "")
    clauses = [
        line.strip()
        for line in lines
        if re.search(r"repayment obligation|uncapped|accelerated vesting", line, re.I)
    ]

    return {
        "file": file,
        "offer_date": datetime.strptime(date_text, "%B %d, %Y").date().isoformat(),
        "candidate_name": match(r"^([A-Z][a-z]+ [A-Z][a-z]+)  —  Signature", re.M),
        "candidate_id": match(r"Candidate ID:\s*(\S+)"),
        "role": match(r"Role:\s*(.+)"),
        "department": match(r"Department:\s*(.+)"),
        "level": match(r"Level:\s*(.+)"),
        "location": match(r"Location:\s*(.+)"),
        "start_date": datetime.strptime(start_text, "%B %d, %Y").date().isoformat(),
        "base_salary_usd": money(r"Base Salary:\s*\$([\d,]+)"),
        "bonus_pct": int(match(r"Annual Bonus Target:\s*(\d+)%") or "0"),
        "bonus_target_usd": money(r"Annual Bonus Target:.*?\(\$([\d,]+)\)"),
        "variable_label": variable_label.strip() if variable_label else None,
        "variable_text": variable_text,
        "variable_pct": int(match(r"Up to (\d+)%") or "0") if variable_text else None,
        "ote_usd": int(ote_match.group(1).replace(",", "")) if ote_match else None,
        "equity_usd": money(r"Equity Grant:\s*\$([\d,]+)"),
        "signing_bonus_usd": money(r"\$([\d,]+) one-time signing bonus"),
        "clauses": clauses,
        "has_signing_repayment": any(
            "repayment obligation" in clause.lower() for clause in clauses
        ),
        "has_uncapped_commission": any("uncapped" in clause.lower() for clause in clauses),
        "has_accelerated_vesting": any(
            "accelerated vesting" in clause.lower() for clause in clauses
        ),
        "lines": {
            "offer_date": line_number(r"^[A-Z][a-z]+ \d{1,2}, 2025$"),
            "start_date": line_number(r"^Start Date:"),
            "base_salary_usd": line_number(r"^Base Salary:"),
            "bonus_pct": line_number(r"^Annual Bonus Target:"),
            "equity_usd": line_number(r"^(Equity Grant:|No equity grant)"),
            "signing_bonus_usd": line_number(r"(^\$[\d,]+ one-time signing bonus|^No signing bonus)"),
            "variable": line_number(
                r"^(Commission|Performance Bonus|Hiring Bonus|Pipeline Bonus):"
            ),
            "clauses": [line_number(re.escape(clause)) for clause in clauses],
        },
    }
