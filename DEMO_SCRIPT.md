# Cognition Talent Ops — Live Demo Script

**Runtime:** ~4 minutes 30 seconds (`1440×900`, clean baseline state, as-of `2025-05-31`).
**Setup before demo:** Ensure clean baseline via **Sources → Restore originals** (or `POST /api/admin/reset` with `{"restore_sources": true}`).

---

## 0:00 – 0:45 | Act 1: Overview — Exposing the Data Trust Gap

- **Screen:** `/` (`People Ops Admin`)
- **Click path:** Load Overview; scroll through the Hires Bridge, Open Issues table, and Open Seats risk table; hover a `Hint` tooltip.
- **Talking points:**
  - *"Leadership thinks we closed 52 hires because that's what the ATS reports. Cross-checking across all four systems shows only 43 are supported by the Offer Log, 32 have start dates on or before May 31, and 0 appear in HR's event log."*
  - *"Instead of hiding contradictions behind a single number, Cognition Talent Ops runs 10 deterministic reconciliation checks across 335 pipeline candidates, 52 offers, 301 HR events, 40 headcount plan rows, and 8 signed offer letters — surfacing 253 open issues (16 critical) and 58 of 86 open seats past target."*
  - *"Every number is clickable and traced to exact source file, row, and column provenance."*

---

## 0:45 – 1:40 | Act 2: Reconciliation — Live Resolution & Audit Trail

- **Screen:** `/reconciliation` → `/reconciliation/OFFER_STATUS_CONFLICT%3AC1055` → `/` → **Decision log** tab
- **Click path:**
  1. Click **Reconciliation** in the sidebar.
  2. Open `OFFER_STATUS_CONFLICT:C1055`.
  3. Inspect side-by-side evidence (`recruiting_pipeline.csv` vs `offer_log.csv` with exact row numbers).
  4. Add an audit note (`"Verified signed offer with Recruiting Lead"`) and click **Save**.
  5. Navigate back to **Overview**, then return to **Reconciliation → Decision log**.
- **Talking points:**
  - *"Resolving one conflict updates the entire application in lockstep: open issues drop 253 → 252, critical issues drop 16 → 15, and trusted hires update 43 → 44 on both Overview and Reports."*
  - *"Every resolution persists in SQLite with role, timestamp, chosen source, and note — and survives even if a later CSV upload clears the underlying issue."*

---

## 1:40 – 2:25 | Act 3: Candidates & Offer-Letter Verification

- **Screen:** `/candidates` → `/candidates/C0002` (Priya Sharma)
- **Click path:**
  1. Click **Candidates** and type `Engineer` in the search box (`49` engineering candidates match name, ID, or role).
  2. Open **Priya Sharma (`C0002`)**.
  3. Scroll to the **Offer log vs Letter** comparison table and inline letter text.
- **Talking points:**
  - *"7 of 8 signed offer letters contain compensation terms missing from or contradicting the Offer Log."*
  - *"For Priya Sharma, our deterministic parser flags an uncapped commission clause, a $5,000 signing bonus, and a repayment obligation — highlighted with `Differs` right beside the full signed letter text."*

---

## 2:25 – 3:10 | Act 4: Hiring Plan & Candidate Management

- **Screen:** `/hiring-plan` → `/candidates` (Add & Remove)
- **Click path:**
  1. Click **Hiring Plan**, then click **Engineering** in the stacked bar chart to filter (`29` approved, `11` filled, `18` open, `1.06×` per open seat; table footer dynamically updates to match the filtered slice).
  2. Return to **Candidates**, click **Add candidate**, create `Maya Lin` (`Staff Systems Engineer`), verify immediate creation and rule recalculation, then click **Remove candidate** and confirm clean redirect with zero 404s.
- **Talking points:**
  - *"Hiring Plan connects open headcount targets directly to active interviewing supply and upcoming starts — using plain recruiting terms instead of opaque metrics."*
  - *"Recruiting can add, advance, or remove candidates directly without leaving the workspace, with every change audited and re-checked."*

---

## 3:10 – 3:55 | Act 5: Sources — Validation & Live Re-Ingestion

- **Screen:** `/sources`
- **Click path:**
  1. Show SHA-256 hashes, row counts, and open-issue counts for all 12 source files.
  2. Click **Replace** on `offer_log.csv` and upload a CSV with a malformed date (`not-a-date`) → app rejects with `422` row/column errors and leaves state untouched.
  3. Click **Replace** on `offer_log.csv` and upload a corrected `offer_log.csv` (`C1055` set to `Accepted`) → app recomputes all 10 checks and displays the exact **Cleared** vs **New** issue delta.
  4. Click **Restore originals** to reset back to baseline.
- **Talking points:**
  - *"Operational tools fail when someone uploads a broken export. Our ingestion layer validates schema, dates, finite numerics, and unique keys before writing — and rolls back automatically if reload fails."*

---

## 3:55 – 4:30 | Act 6: Role-Based Access Control & Privacy Masking

- **Screen:** Switch `View as` in the sidebar (`Hiring Manager` → `Leadership` → `People Ops Admin`)
- **Click path:**
  1. Switch to **Hiring Manager**: sidebar narrows to **Candidates** and **Hiring Plan** only; candidates are scoped to the selected manager; budgets and compensation fields are masked server-side (`null` in raw JSON).
  2. Switch to **Leadership**: sidebar shows **Overview**, **Hiring Plan**, **People**, and **Reports**; on **People**, salaries, tenure, and termination reasons are stripped server-side.
  3. Open **Reports** to show funnel conversion, stage aging (`21+ days`), offer outcomes, and reconciliation health.
  4. Switch back to **People Ops Admin**.
- **Talking points:**
  - *"Privacy isn't CSS hiding — restricted endpoints return `403` and sensitive fields are nulled on the server before JSON serialization."*
