# Cognition Talent Ops — Overnight QA & Hardening Report

**Branch:** `devin/overnight-qa-hardening` (based on `main` @ `a619e0f`)
**Scope:** Data & reconciliation audit, cross-page invariant verification, 5-persona browser QA (`1280×720` and `1440×900`), adversarial security/RBAC testing, Docker verification, regression test expansion, and demo video recording.

---

## 1. Executive Summary & Verification Scorecard

| Check | Baseline (`main`) | Hardened (`devin/overnight-qa-hardening`) |
|---|---|---|
| Backend `pytest` | 74 passed | **81 passed** (+7 regression/invariant/security suites) |
| Frontend `tsc -b` + `oxlint` | Pass | **Pass** |
| Copy check (`check:copy`) | Pass (186 strings) | **Pass (186 strings)** |
| Contrast check (`check:contrast`) | Pass (21 token pairs) | **Pass (21 token pairs)** |
| Playwright smoke (32 role × route views) | Pass | **Pass (32/32)** |
| Interactive browser QA (`1440×900` & `1280×720`) | 404 on candidate delete; cross-page mismatches | **0 console errors, 0 unexpected 4xx/5xx** |
| Docker build & container smoke (`docker build` + `run`) | Unverified | **Pass** (`12 sources`, `/api/overview` `52 -> 43 -> 0`) |

### Audited Baseline KPIs (`as_of_date = 2025-05-31`)
- **Sources:** `recruiting_pipeline.csv` (335 rows), `offer_log.csv` (52 rows), `people_events.csv` (301 rows), `headcount_plan.csv` (40 rows), 8 signed offer letters (`C0001`–`C0008`).
- **Hires Bridge:** `52` reported in ATS → `43` supported by Offer Log (`9` status conflicts) → `32` past start date → `0` confirmed in HR (`32` accepted offers missing from HR).
- **Reconciliation Issues (253 total):** `OFFER_STATUS_CONFLICT` (9), `HR_HIRE_ATS_CONFLICT` (7), `LETTER_TERM_MISMATCH` (14), `BONUS_TERMS_CONFLICT` (14), `OFFER_DATE_MISMATCH` (52), `CLOSE_BEFORE_OFFER` (2), `STAGE_AGE_INVALID` (41), `MISSING_EXIT_REASON` (79), `STALE_NEGOTIATION` (3), `ACCEPTED_NOT_IN_HR` (32).
- **Headcount Plan:** `203` approved, `117` filled, `86` open (`58` past target start date), `109` interviewing, `11` starting soon (`1.40×` per open seat).

---

## 2. Bugs Found & Fixed

### Data & Logic
1. **Cross-page severity mismatch after resolving an issue** (`backend/talentops/views.py`, `frontend/src/pages/Reconciliation.tsx`, `frontend/src/types.ts`):
   - *Bug:* Reconciliation's header displayed `counts.by_severity` (all issues regardless of status) while Overview displayed open issues by severity — so resolving a critical issue showed `15 critical` on Overview and `16 critical` on Reconciliation.
   - *Fix:* Added `open_by_severity` to `/api/issues` counts and wired Reconciliation's header to it.
2. **Overview Hires Bridge ignored resolved offer conflicts** (`backend/talentops/views.py`):
   - *Bug:* `hire_bridge.offer_log_accepted` counted raw `offer["offer_status"] == "Accepted"`, staying at `43` even after resolving `OFFER_STATUS_CONFLICT:C1055` to `Accepted` (while `trusted_hires` updated to `44`).
   - *Fix:* Computed `offer_log_accepted` and `due_to_start` from `trusted_statuses(...) == "Hired"`.
3. **`HR_HIRE_ATS_CONFLICT` resolutions did not update `trusted_statuses`** (`backend/talentops/trusted.py`):
   - *Bug:* Resolving an HR/ATS hire conflict to `people_events` (`Hired`) saved the decision but left the candidate's trusted status unchanged.
   - *Fix:* Applied `HR_HIRE_ATS_CONFLICT` resolutions inside `trusted_statuses()`.
4. **Reports `21+ days` off-by-one & source check scope mismatch** (`backend/talentops/views.py`):
   - *Bug:* `stage_aging.over_21_days` used `> 21` instead of `>= 21` (disagreeing with Overview and Candidates), and `source_checks` counted stage-age failures across all 335 rows (`130 / 335`) right beside the `STAGE_AGE_INVALID` rule count (`41` active candidates).
   - *Fix:* Standardized `over_21_days` to `>= 21` and scoped the stage-age source check to active candidates (`41 / 109`) with an explicit label.
5. **Offer-letter parser hardcoded year `2025` and two-word ASCII names** (`backend/talentops/letters.py`):
   - *Bug:* Uploading a `2026`-dated offer letter returned `422`, and hyphenated/apostrophe names failed regex extraction.
   - *Fix:* Generalized year matching to `\d{4}` and signature name extraction to `^(.+?)\s+—\s+Signature`.
6. **Audit history silently dropped cleared issues** (`backend/talentops/api.py`):
   - *Bug:* After resolving an issue and uploading a corrected CSV that cleared it, `/api/audit` filtered events against *currently existing* issue IDs, hiding the prior resolution from the Decision Log.
   - *Fix:* Return full audit history for `people_ops` and `recruiting` roles so historical decisions are never lost when source data is corrected.

### UI / UX
7. **Candidate & People search ignored `role`** (`backend/talentops/views.py`):
   - *Bug:* The search input promised `"Name, ID, or role"`, but typing `"Engineer"` returned 0 results because backend filtering only checked name and ID.
   - *Fix:* Included `role` in `q` matching for both `/api/candidates` and `/api/people` (`"Engineer"` now returns 49 candidates).
8. **Filtered Hiring Plan footer displayed unfiltered grand totals** (`frontend/src/pages/HiringPlan.tsx`):
   - *Bug:* Filtering Hiring Plan to `Engineering` (`29` approved / `18` open) still displayed `Total: 203 | 117 | 86` in the table footer.
   - *Fix:* Computed footer totals dynamically from the visible filtered level rows (`29 | 11 | 18 | 18 | 2 | 17 | 1.06×`).
9. **Candidate detail `Variable pay` missed `Differs` badge when commission detail differed** (`frontend/src/pages/CandidateDetail.tsx`):
   - *Bug:* `C0002` (Priya Sharma) and `C0005` (Riley Nguyen) had non-null `commission_plan` in Offer Log but extra terms (`uncapped`) in the letter, yet `differs` only checked `commission_plan === null`.
   - *Fix:* Compared both `commission_plan` vs `variable_label` and `commission_detail` vs `variable_text`.
10. **404 on candidate removal & broken links on cleared issues** (`frontend/src/mutations.ts`, `frontend/src/pages/Sources.tsx`):
    - *Bug:* Deleting a candidate invalidated all queries while `CandidateDetail` was still mounted, triggering a `404` refetch; `Sources` rendered cleared (deleted) issue IDs as `<Link>`s to 404 routes.
    - *Fix:* Cancelled/removed the deleted candidate's query key and excluded it from invalidation; rendered **Cleared** issue IDs on Sources as plain monospace text.

### Security & Stability
11. **Malformed CSV date crashed upload with HTTP 500 & corrupted on-disk state** (`backend/talentops/sources.py`, `backend/talentops/api.py`):
    - *Bug:* `validate_source_upload` validated numbers but not ISO dates; uploading a bad date wrote the broken file to `UPLOAD_DIR`, crashed `reload_sources()` with `500`, and left subsequent requests broken.
    - *Fix:* Added ISO `DATE_FIELDS` validation, `math.isfinite` numeric checks, non-empty `UNIQUE_FIELDS` checks, duplicate `(department, level)` checks on `headcount_plan.csv`, and automatic rollback in `_apply_source()` if `reload_sources()` ever raises.
12. **CSV formula injection on export** (`backend/talentops/api.py`):
    - *Bug:* A candidate named `=CMD|' /C calc'!A0` was exported unescaped in `/api/candidates.csv` and `/api/issues.csv`.
    - *Fix:* Prefixed string cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'` in `_csv_response()`.
13. **Consistent masking on resolve/reopen responses** (`backend/talentops/api.py`):
    - *Fix:* Routed `resolve_issue` and `reopen_issue` responses through `issue_detail(issue, viewer)`.

### Repo & Docker
14. **Docker build & runtime verification**:
    - Built `Dockerfile` cleanly (`node:24-slim` + `python:3.12-slim` + `uv sync --frozen --no-dev`), started container on port `8001`, verified `/api/meta` (`12 sources`) and `/api/overview` (`52 -> 43 -> 0`), and confirmed zero runtime issues.

---

## 3. Persona Walkthrough Scorecard

| Persona | Pages Verified | Result | Key Observations |
|---|---|---|---|
| **People Ops / HR Admin** | All 7 pages + Candidate Detail + Issue Detail | **Pass** | Full visibility into compensation, HR events, resolution workflow, candidate CRUD, source uploads, and reset. Zero console/network errors. |
| **Recruiting Ops / Recruiter** | Overview, Reconciliation, Candidates, Hiring Plan, Reports, Sources | **Pass** | Can resolve issues, add/edit/remove candidates, and replace sources; blocked from `/api/people` (`403`) and `/api/admin/reset` (`403`). |
| **Hiring Manager** | Candidates, Hiring Plan (scoped to selected manager) | **Pass** | Sidebar hides restricted pages; `/api/overview`, `/api/issues`, `/api/people`, `/api/reports`, `/api/sources` all return `403`; budgets and compensation masked server-side (`null`). |
| **Executive / Leadership** | Overview, Hiring Plan, People, Reports | **Pass** | Read-only executive lens; `/api/issues`, `/api/candidates`, `/api/sources` return `403`; People explorer strips salaries, tenure, and termination reasons server-side. |
| **Skeptical BizOps Interviewer** | Cross-page invariants, raw API JSON, adversarial uploads, CSV exports | **Pass** | Every metric reconciles across pages before/after decisions; raw API payloads leak zero masked fields; malformed uploads return deterministic `422` without corrupting state; formula injection neutralized. |

---

## 4. Ten Tough Interviewer Q&A Responses

1. **Why does ATS say 52 hires while HR shows 0 confirmed starts?**
   `recruiting_pipeline.csv` marks 52 candidates as `Hired`, but 9 conflict with `offer_log.csv` (declined/negotiating/withdrawn), leaving 43 accepted offers. Of those 43, 32 have start dates on or before `2025-05-31`, and 0 match `people_events.csv` Hire rows by name or linked employee ID — proving a broken ATS→HRIS handoff rather than silently papering over it.
2. **Why not auto-join `people_events.csv` to recruiting by name automatically?**
   `people_events.csv` has no `candidate_id` or `offer_id`. Blind name-joining creates false positives (7 HR Hire events actually match *non-hired* ATS candidates — flagged by `HR_HIRE_ATS_CONFLICT`). Instead, the system surfaces the conflict and requires an audited human decision.
3. **Are the offer-letter extractions LLM-generated or deterministic?**
   100% deterministic Python regex parsing (`backend/talentops/letters.py`) with exact line-number provenance. Zero hallucination risk, instant recomputation on upload, and covered by unit tests across all 8 letters.
4. **How do you prevent a bad CSV upload from taking down the app?**
   `validate_source_upload()` checks required columns, ISO dates, finite numerics, blank/duplicate primary keys, and unique `(department, level)` plan rows before writing, returning `422` with exact row/column errors. `_apply_source()` also writes atomically and rolls back if `reload_sources()` raises.
5. **Is role masking just hidden in the UI, or enforced on the server?**
   Enforced server-side in `access.py`. Unauthorized pages return HTTP `403`, Hiring Manager candidate lists are filtered before serialization, and masked compensation/HR fields are replaced with `None` in the raw JSON payload.
6. **What happens to audit history if a later CSV upload fixes an issue?**
   Decisions persist in SQLite (`resolutions` + `audit_log`), and `/api/audit` preserves historical resolution events even after a source upload clears the issue.
7. **How is `Per open seat` (coverage) calculated, and why avoid jargon?**
   `(Starting soon + Active interviewing) / Open seats`. Every non-obvious column uses plain recruiting terms (`Approved`, `Filled`, `Open`, `Past target`, `Starting soon`, `Interviewing`, `Per open seat`) with accessible hover/focus `Hint` definitions.
8. **Why do all 52 offers trigger `OFFER_DATE_MISMATCH`?**
   Every row in `offer_log.csv` has an `offer_date` that differs from `recruiting_pipeline.csv`'s `offer_extended_date` — a classic systemic timestamp drift (e.g., draft creation date vs DocuSign send date). Bulk-resolve lets Ops standardize the source of truth in one audited click.
9. **How would this scale beyond CSVs and SQLite in production?**
   The core reconciliation engine (`rules.py`, `trusted.py`, `views.py`) is pure functions over normalized source tables. Swapping `sources.py` for Greenhouse/Workday/Rippling connectors and `store.py` for Postgres requires zero changes to the rule or view layers.
10. **What was the trickiest bug you caught during QA?**
    Uploading a malformed ISO date in `offer_log.csv` bypassed numeric validation, overwrote the uploaded overlay file on disk, crashed `reload_sources()` with HTTP `500`, and left the server broken until manual recovery. Adding strict `DATE_FIELDS` validation plus atomic rollback in `_apply_source()` eliminated the entire failure class.

---

## 5. Top 5 Optional High-Impact Improvements (Not Built — Future Roadmap)

| Rank | Improvement | Effort | Live-Demo Impact |
|---|---|---|---|
| 1 | **Bulk-resolve preview diff modal** (show exact KPI delta before committing a 52-row bulk resolution) | Low (0.5d) | Very High — makes bulk reconciliation feel safe for executives |
| 2 | **Real SSO / JWT auth middleware** replacing `X-View-As` demo headers behind an env flag | Medium (1–2d) | High — removes the #1 production-readiness question from security reviewers |
| 3 | **Webhook / scheduled sync adapters** for Greenhouse & Rippling into `sources.py` | Medium (2–3d) | High — turns manual CSV replacement into automated daily reconciliation |
| 4 | **Saved custom views & Slack digest alerts** for newly opened critical issues on re-ingestion | Low–Med (1d) | Medium–High — closes the operational loop for People Ops & Recruiting Leads |
| 5 | **Horizontal scroll affordance shadows** on wide tables at `1280px` | Low (0.25d) | Medium — subtle visual polish on laptop screens |
