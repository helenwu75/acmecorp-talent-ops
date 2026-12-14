# AcmeCorp Talent Ops

Internal talent operations portal that reconciles four disagreeing People Ops data sources (recruiting pipeline, offer log, signed offer letters, and HR events) into one trusted set of hiring and headcount numbers.

## What it solves

The recruiting pipeline reports **52 hires**, while the offer log supports **43**. None of the 32 accepted offers due to start by `2025-05-31` appear in HR hire records, offer dates disagree across systems, and 7 of 8 signed offer letters include terms missing from the offer log.

Talent Ops runs 10 deterministic checks across the source files, routes each disagreement to the right owner with row/line provenance, and records human resolutions in SQLite without mutating raw source files. KPIs and reports update immediately from the reconciled state.

## Pages

| Page | Purpose |
|---|---|
| **Overview** | Hire reconciliation funnel, open seats by department, and open issues by check |
| **Reconciliation** | Side-by-side source evidence, single and bulk resolution with preview, saved filter views, Slack-ready digest, CSV export, and decision audit log |
| **Candidates** | Candidate roster with recruiting stage vs. verified offer outcome, role search, add/update/remove flows, and full detail view |
| **Hiring Plan** | Approved vs. filled and open seats by department and level, past-target counts, and pipeline coverage ratios |
| **People** | HR event log (hires, exits, transfers, promotions, leave) and monthly net headcount changes |
| **Reports** | Recruiting funnel, time in stage, offer outcomes, exit reasons, and reconciliation progress |
| **Sources** | File inventory with SHA-256 hashes, live CSV/letter re-upload with issue delta, and reset to baseline |

## Role-based access

Server-side field masking and page gating are enforced in `backend/talentops/access.py` for four roles: **People Ops Admin**, **Recruiting Ops**, **Hiring Manager** (scoped to one manager's candidates), and **Leadership** (masked compensation and HR fields).

- **Demo mode (default):** `AUTH_MODE=demo` enables the sidebar **View as** role switcher.
- **Token mode:** Set `AUTH_MODE=token` and `AUTH_SECRET=<secret>` to require signed HS256 bearer tokens (`Authorization: Bearer <token>`) with `role` and optional `manager` claims.

## Architecture

```text
data/*.csv + offer_letters/*.txt
  -> sources.py   schema/date validation, SHA-256 hashes, row provenance
  -> letters.py   deterministic offer-letter parser
  -> rules.py     10 cross-source reconciliation checks
  -> store.py     SQLite resolutions and audit log
  -> trusted.py   reconciled candidate statuses after saved decisions
  -> views.py     page aggregations and role-scoped projections
  -> api.py       FastAPI app, /api/sync/{connector}, serves built SPA
frontend/         React + TypeScript + Vite + Tailwind + TanStack Query
```

API contract: [docs/CONTRACT.md](docs/CONTRACT.md).

## Run locally

```bash
# Backend (Python 3.12+)
cd backend && uv sync && uv run uvicorn talentops.api:app --port 8000 --reload

# Frontend (Node 20+), proxies /api to :8000
cd frontend && npm ci && npm run dev
```

Or run the full stack in a single container:

```bash
docker build -t acmecorp-talent-ops .
docker run -p 8000:8000 acmecorp-talent-ops
```

## Deploy

The included `Dockerfile` builds the frontend and serves both the API and UI on port `8000` (or `$PORT`). To host a public link directly from GitHub:

1. Connect this repository on [Render](https://render.com) or [Railway](https://railway.app) as a new Web Service.
2. Select **Docker** (auto-detected from `Dockerfile`).
3. Deploy — demo mode runs on synthetic sample data with no external database required. For any deployment using real employee data, set `AUTH_MODE=token` and a strong `AUTH_SECRET` so unauthenticated requests are rejected.

## Tests

```bash
cd backend && uv run pytest -q
cd frontend && npx tsc -b && npm run lint && npm run check:copy && npm run check:contrast && npm run build
```

## Live re-ingestion

On **Sources**, upload `docs/demo/offer_log_C1055_accepted.csv` in place of `offer_log.csv` (or `POST /api/sync/offer_log` with JSON/CSV) to watch the C1055 conflict clear and Overview update immediately. Use **Restore originals** to reset.
