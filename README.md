# Cognition Talent Ops

A talent operations portal that turns four disagreeing People Ops sources into one set of hiring numbers you can trust.

The recruiting pipeline reports **52 hires**, but the offer log supports only **43**. None of the 32 accepted offers that should have started by 2025-05-31 can be traced to an HR hire record. Every offer date disagrees between systems, and 7 of 8 signed offer letters contain compensation terms that the offer log is missing. Talent Ops runs deterministic checks across the sources, puts each disagreement in front of the right owner with the exact conflicting values and source rows, and records the human decision. Headline numbers then update to reflect what the records actually support.

## Pages

| Page | What it answers |
|---|---|
| Overview | Hire chain (pipeline hired → offer log accepted → found in HR), open issues per check, open seats by department |
| Reconciliation | Each cross-source disagreement with source values side by side; pick the correct value, resolve a whole check at once, export CSV; decision log |
| Candidates | Every candidate, pipeline stage next to offer-log outcome, CSV export; full candidate record with offer log, signed letter, and HR events side by side |
| Hiring Plan | Approved seats vs committed candidates by department and level, with critical/at-risk drivers |
| People | HR event explorer (hires, exits, transfers, promotions, leave) and net change by department |
| Reports | Funnel, time in stage, offer outcomes, missing-reason rates, reconciliation progress |
| Sources | Each source file with rows, SHA-256, and open issues; replace a CSV or letter and see which issues were added or cleared; restore originals |

A **View as** switcher demonstrates server-side field masking for People Ops Admin, Recruiting Ops, Hiring Manager (scoped to one manager's candidates), and Leadership. It is a demo control, not authentication.

## Reconciliation checks

| Check | Severity | Count |
|---|---|---:|
| Offer outcome conflict (pipeline Hired, offer log Declined/Negotiating) | Critical | 9 |
| Hired in HR, still open in recruiting | Critical | 7 |
| Accepted offer missing from HR after start date | High | 32 |
| Offer letter term missing from offer record | High | 14 |
| Offer closed before it was sent | High | 2 |
| Bonus terms disagree | Medium | 14 |
| Offer date mismatch | Medium | 52 |
| Offer negotiation overdue (>14 days) | Medium | 3 |
| Stage age exceeds process age | Low | 41 |
| Missing exit reason | Low | 79 |

Every issue has a stable ID, exact values with file/row/column (or letter line) provenance, and fixed resolution options. Source files are never modified; decisions are stored separately in SQLite with an audit trail and applied when metrics are computed. The as-of date is 2025-05-31, the latest HR event, because the files carry no extract date.

## Architecture

```text
data/*.csv + offer_letters/*.txt
  → sources.py   load + provenance (file, row, hash)
  → letters.py   deterministic offer-letter parser
  → rules.py     10 reconciliation checks → issues
  → store.py     SQLite resolutions + audit log
  → trusted.py   status the records support, after decisions
  → views.py     overview, candidates, hiring plan, people, reports
  → api.py       FastAPI, role masking (access.py), serves the built frontend
frontend/        React + TypeScript + Vite + Tailwind + TanStack Query
```

API contract: [docs/CONTRACT.md](docs/CONTRACT.md).

## Run locally

```bash
# backend (Python 3.12, uv)
cd backend && uv sync && uv run uvicorn talentops.api:app --port 8000 --reload

# frontend (Node 24), proxies /api to :8000
cd frontend && npm ci && npm run dev
```

Or as a single container:

```bash
docker build -t talentops . && docker run -p 8000:8000 talentops
```

## Tests

```bash
cd backend && uv run pytest -q          # rule counts, all 8 letters, uploads, bulk resolve, export masking
cd frontend && npx tsc -b && npx oxlint && npm run check:copy && npm run check:contrast && npm run build
cd frontend && npm run smoke            # every page x every role; needs backend :8000 and npm run dev
```

## Live re-ingestion demo

On **Sources**, replace `offer_log.csv` with `docs/demo/offer_log_C1055_accepted.csv` (C1055 changed from Declined to Accepted). The C1055 outcome conflict clears, one new accepted-not-in-HR issue appears, and Overview moves from 43 to 44 accepted. **Restore originals** resets files and decisions.

## Design

See `docs/DESIGN.md` (Cognition tokens and type), `docs/AI_TELLS.md` (copy and layout rules), and `docs/BUILD_PLAN_V2.md` (gates).

## Out of scope

Interviewer schedules, scorecards, and calendar links are not in the source data, so the app does not invent them. Real authentication, write-back to source systems, and predictive models are also out of scope.
