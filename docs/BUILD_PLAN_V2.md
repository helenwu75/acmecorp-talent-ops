# Build plan v2

Inputs: `docs/DESIGN.md` (brand), `docs/AI_TELLS.md` (defects to remove), user review of v1.

## 1. Brand and shell

- Tokens from DESIGN.md into `index.css`; fonts Geist / Newsreader / Geist Mono; Cognition logomark.
- Left rail matching cognition.com (plain nav, accent bar on active, vertical rule). Remove role descriptions and the demo disclaimer; "View as" stays as a compact select at the rail bottom.
- One `Table` component (13px cells, 12px headers, fixed padding, right-aligned numerics, sortable headers, header tooltips for definitions, optional footer totals). Every table in the app uses it.
- `PageHeader` = title + count line. No ledes anywhere.

## 2. Pages

| Page | Change |
|---|---|
| Overview | Replace 4 KPI boxes + 4 tables with: (a) hire bridge `Pipeline hired 52 → offer outcome conflicts −9 → offer log accepted 43 → confirmed in HR 0 of 32 due`; (b) open issues by check (check, severity, open, total, link); (c) seats by department (open, past target, committed, coverage). Upcoming starts and long-waiting candidates move to Candidates filters. |
| Reconciliation | Compare table with sources as columns where an issue has ≥2 sources; radio list of values; "Suggested" tag with reason in tooltip; bulk "Apply to all N in this check"; CSV export. Remove lede and helper sentences. |
| Candidates | "Pipeline" and "Offer log" status columns instead of "Status (records)"; quick filters: Has open issues, Waiting 21+ days, Starting soon; sortable; CSV export. |
| Candidate detail | Side-by-side Offer log vs Letter with differing values highlighted; timeline compact. |
| Hiring Plan | Single table grouped by department (department subtotal rows, level rows), totals footer, tooltips for Filled/Committed/Coverage. No KPI strip, no footnote. |
| People | Same `Table`; caveat banner removed (moved to tooltip on page title). |
| Reports | Remove KPI strip; keep funnel, aging, outcomes, missing reasons, reconciliation progress. |
| **Sources (new)** | File list (rows, SHA-256 prefix, loaded at, origin: original / uploaded, open issues traced to file); download; upload replacement; after upload show "+N new, −M cleared" with links; "Restore originals". |

## 3. Backend

- `GET /api/sources`; `GET /api/sources/{file}` (download current file); `POST /api/sources/{file}` (multipart upload). CSV uploads validated against the original header and column types; any error → 422 `{detail, errors:[{row, column, message}]}` and nothing changes. Letters must parse. Accepted files are written to `var/uploads/` (originals in `data/` never modified), sources reload, checks re-run, response `{file, added:[ids], cleared:[ids], open_by_severity}`. People Ops Admin and Recruiting Ops only.
- `POST /api/admin/reset` gains `restore_sources: bool` (default true) to also drop uploads.
- `POST /api/issues/bulk-resolve {rule, option_id, note?}` applies to every open issue of that rule visible to the viewer whose options include `option_id`; one audit event per issue; returns `{resolved: n}`.
- `/api/overview` adds `hire_bridge {pipeline_hired, offer_conflicts_open, offer_log_accepted, due_to_start, hr_confirmed}` and `checks [{rule, label, severity, open, total}]`.
- `GET /api/issues.csv`, `GET /api/candidates.csv` with the same filters and masking as JSON.

## 4. Verification gates (all must pass before deploy)

| ID | Gate | How |
|---|---|---|
| G1 | Backend tests green | `uv run pytest -q` |
| G2 | Parser: all 8 letters match the literal table below | new pytest |
| G3 | Upload flow: offer_log.csv with C1055 → Accepted clears `OFFER_STATUS_CONFLICT:C1055`, offer-log accepted 43 → 44; letter with changed base salary adds `LETTER_TERM_MISMATCH:<offer>:base_salary`; CSV missing a column → 422, state unchanged; reset restores 253 open | pytest |
| G4 | Bulk resolve: 52 `OFFER_DATE_MISMATCH` resolved in one call, 52 audit events; Leadership → 403 | pytest |
| G5 | Masking holds on CSV exports and sources endpoints | pytest |
| G6 | `tsc -b`, `oxlint`, `npm run build` clean | CLI |
| G7 | Copy lint: no JSX text or string prop > 80 chars; banned phrases (demo, server, "Note", "=", "trusted", "supported by", "will appear here", "Suggested because") absent | `npm run check:copy` |
| G8 | Contrast: every text token ≥ 4.5:1 on background and surface | `npm run check:contrast` |
| G9 | Smoke: 7 routes × 4 roles load with zero console errors; Overview shows 52 / 43; Hiring Plan totals 203 / 117 / 86 / 58 | `npm run smoke` (Playwright) |
| G10 | Visual review: every page at 1280 and 1440 against AI_TELLS.md, zero hits | screenshots, reviewed by me |
| G11 | Live demo path works on the deployed app: upload edited offer log → issue clears → Overview updates → Restore originals | manual on deployed URL |

### G2 literal expectations (from the letter text)

| ID | Base | Bonus % ($) | Variable label | OTE | Equity | Signing | Repay | Uncapped | Accel | Start |
|---|---:|---|---|---:|---:|---:|---|---|---|---|
| C0001 | 135,000 | 15 (20,250) | Performance Bonus | 155,250 | 50,000 | 10,000 | Y | N | N | 2025-06-02 |
| C0002 | 95,000 | 20 (19,000) | Commission | 142,500 | 0 | 5,000 | Y | Y | N | 2025-06-09 |
| C0003 | 125,000 | 15 (18,750) | Performance Bonus | 143,750 | 40,000 | 0 | N | N | N | 2025-06-16 |
| C0004 | 105,000 | 10 (10,500) | Pipeline Bonus | 117,000 | 30,000 | 7,500 | Y | N | N | 2025-06-23 |
| C0005 | 90,000 | 10 (9,000) | Commission | 103,500 | 15,000 | 5,000 | Y | N | N | 2025-06-30 |
| C0006 | 85,000 | 10 (8,500) | Hiring Bonus | 93,500 | 10,000 | 0 | N | N | N | 2025-07-07 |
| C0007 | 165,000 | 20 (33,000) | Performance Bonus | 198,000 | 100,000 | 15,000 | Y | N | Y | 2025-06-16 |
| C0008 | 75,000 | 5 (3,750) | none | none | 0 | 0 | N | N | N | 2025-07-14 |

## 5. Not doing

Interviewer/calendar features (no data), real auth, write-back to source systems, ML.
