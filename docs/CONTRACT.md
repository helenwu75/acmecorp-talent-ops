# Cognition Talent Ops — API and data contract (v1, frozen)

Backend and frontend both build against this file. Change it only by agreement.

## Conventions

- Base path `/api`. JSON only. Dates are ISO `YYYY-MM-DD` strings; money is integer USD; percentages are numbers (15 = 15%).
- As-of date: `2025-05-31` (env `AS_OF_DATE`). Latest event date in the data; no extract date is supplied.
- Viewer role is sent on every request as header `X-View-As`: `people_ops` (default) | `recruiting` | `hiring_manager` | `leadership`. For `hiring_manager`, header `X-Manager` holds the manager name (e.g. `Jordan Kim`); default is the first manager alphabetically.
- Masking is server-side. A masked field is returned as `null` and its key is listed in the object's `masked: string[]` (always present, possibly empty).
- Errors: `{"detail": string}` with 4xx status. Resolving without permission → 403.

## Data classes and roles

| Class | Fields |
|---|---|
| `directory` | names, role, department, level, location, manager |
| `recruiting` | stage, source, dates, disposition, rejection/withdrawal reason, competing_offer, decline_reason |
| `compensation` | base_salary, bonus_*, commission_*, ote, equity, signing_bonus, annual_budget, letter compensation terms |
| `hr` | people-event termination_reason, tenure_months, people-event base_salary |

| Role (`id`, label) | Sees | Row scope | Can resolve issues |
|---|---|---|---|
| `people_ops`, People Ops Admin | all | all | yes |
| `recruiting`, Recruiting Ops | directory, recruiting, compensation | all | yes |
| `hiring_manager`, Hiring Manager | directory, recruiting | candidates/offers/issues where hiring_manager = X-Manager; issues in category `Offer terms` hidden | no |
| `leadership`, Leadership | directory, recruiting; aggregates (sums/medians) of compensation | all | no |

People explorer: `hr` and `compensation` fields masked for every role except `people_ops`.

## Issue model (reconciliation)

Issues are recomputed deterministically from source files on startup. `id` is stable: `{rule}:{entity_id}` (append `:{term}` for per-term rules). Resolutions persist in SQLite keyed by issue id, so they survive restarts and recomputation.

```ts
type Severity = 'critical' | 'high' | 'medium' | 'low'
type IssueStatus = 'open' | 'follow_up' | 'resolved' | 'dismissed'
type Category = 'Hiring outcome' | 'Offer terms' | 'Dates' | 'Process data'
type Owner = 'Recruiting Ops' | 'People Ops' | 'Compensation'

interface SourceRef { file: string; row: number | null; column: string | null }  // row = 1-based data row (header excluded); letters: file = 'offer_letters/<name>.txt', row = line number
interface Evidence { label: string; value: string | number | null; source: SourceRef }
interface Option { id: string; label: string; value: string | number | null; source: SourceRef | null }

interface IssueSummary {
  id: string; rule: RuleCode; rule_label: string; category: Category; severity: Severity; owner: Owner
  title: string                // factual, e.g. "Declined offer recorded as Hired"
  entity_type: 'candidate' | 'offer' | 'employee'
  entity_id: string            // candidate_id, offer_id, or employee_id
  candidate_id: string | null; candidate_name: string | null
  department: string | null; hiring_manager: string | null
  status: IssueStatus; masked: string[]
}
interface Issue extends IssueSummary {
  evidence: Evidence[]         // the conflicting/missing values, side by side
  options: Option[]            // selectable "correct value" choices
  suggested_option_id: string | null
  suggestion_reason: string | null   // one sentence, deterministic template
  allows_custom_value: boolean       // true when operator may type a value (e.g. exit reason, date)
  resolution: Resolution | null
  history: AuditEvent[]
}
interface Resolution {
  action: 'select_option' | 'custom_value' | 'follow_up' | 'dismiss'
  option_id: string | null; value: string | number | null; note: string | null
  resolved_by_role: string; resolved_at: string  // ISO datetime
}
interface AuditEvent { id: number; issue_id: string; action: Resolution['action'] | 'reopen'; value: string | number | null; note: string | null; role: string; at: string }
```

### Rules

| `rule` | Label | Sev | Cat | Owner | Detection (exact) | Options / suggestion |
|---|---|---|---|---|---|---|
| `OFFER_STATUS_CONFLICT` | Offer outcome conflict | critical | Hiring outcome | Recruiting Ops | pipeline `disposition`='Hired' (or stage 'Offer Accepted') and offer_log `offer_status`≠'Accepted', joined on candidate_id. Expect 9. | `Accepted` (pipeline), offer_log status (offer log). Suggest offer log: "Offer log has an explicit status and close date." |
| `HR_HIRE_ATS_CONFLICT` | Hired in HR, still open in recruiting | critical | Hiring outcome | People Ops | people_events Hire whose `employee_name` exactly equals a pipeline `candidate_name` whose disposition≠'Hired'. Expect 7 (Candidate_CGHOST*). | `Hired` (people_events), pipeline disposition (pipeline). Suggest people_events: "HR has a dated hire event." |
| `ACCEPTED_NOT_IN_HR` | Accepted offer missing from HR | high | Hiring outcome | People Ops | trusted offer status 'Accepted', `start_date` ≤ as-of, no people_events Hire linked (exact name match or a resolution linking an employee). Expect 32. | Up to 5 HR Hire events with same department and level, `event_date` within ±30 days of start_date, nearest first; option value = employee_id, label "Link E2xxx (hired YYYY-MM-DD)". Plus `Not started yet` (value 'not_started'). No suggestion. |
| `LETTER_TERM_MISMATCH` | Offer letter term missing from offer record | high | Offer terms | Compensation | For each of 8 letters, compare to offer_log row: base, bonus %, equity, signing bonus, start date, variable plan (type, % and OTE), and special clauses (signing-bonus repayment, uncapped commission, accelerated vesting). One issue per differing/missing term; id suffix = term key. | `Use letter: <value>` (letter), `Use offer log: <value or "blank">` (offer_log). Suggest letter: "Signed letter is the contractual source." |
| `BONUS_TERMS_CONFLICT` | Bonus terms disagree | medium | Offer terms | Compensation | commission_plan='Performance Bonus' and "Up to X%" in commission_detail ≠ bonus_target_pct. Expect 14. | `X%` (commission_detail), `bonus_target_pct%` (bonus_target_pct). No suggestion. |
| `OFFER_DATE_MISMATCH` | Offer date mismatch | medium | Dates | Recruiting Ops | pipeline `offer_extended_date` ≠ offer_log `offer_date`. Expect 52. | both dates. Suggest offer log only when a letter exists and its date equals offer_log date: "Matches the offer letter date." |
| `CLOSE_BEFORE_OFFER` | Offer closed before it was sent | high | Dates | Recruiting Ops | pipeline `offer_close_date` < `offer_extended_date`. Expect 2. | pipeline close date, offer_log close_date. custom value allowed. No suggestion. |
| `STALE_NEGOTIATION` | Offer negotiation overdue | medium | Dates | Recruiting Ops | offer_status='Negotiating' and as-of − offer_date > 14 days. | `Accepted`, `Declined`, `Still negotiating`. No suggestion. |
| `STAGE_AGE_INVALID` | Stage age exceeds process age | low | Dates | Recruiting Ops | disposition='Active' and days_in_current_stage > total_days_in_process. Expect 41. | both day counts; custom value allowed. No suggestion. |
| `MISSING_EXIT_REASON` | Missing exit reason | low | Process data | Recruiting Ops | disposition in (Rejected, Withdrew) and rejection_reason blank. Expect 79 (9 + 70). | Rejected: existing rejection reasons in data; Withdrew: `Accepted another offer`, `Compensation`, `Role fit`, `Personal reasons`, `Unresponsive`. Custom allowed. |

"Trusted offer status" = resolved value of that candidate's `OFFER_STATUS_CONFLICT` / `STALE_NEGOTIATION` issue if resolved via option/custom, else offer_log status. Unresolved `OFFER_STATUS_CONFLICT` rows count as unverified (excluded from trusted hires).

## Endpoints

```ts
GET  /api/meta -> {
  product: 'Cognition Talent Ops'; as_of_date: string
  roles: {id: string; label: string; description: string; can_resolve: boolean}[]
  managers: string[]; departments: string[]; levels: string[]; locations: string[]
  sources: {file: string; rows: number; sha256: string; loaded_at: string}[]
  rules: {rule: RuleCode; label: string; severity: Severity; category: Category; owner: Owner; description: string}[]
}

GET  /api/overview -> {
  kpis: {
    reported_hires: number            // pipeline disposition Hired (52)
    trusted_hires: number             // trusted status Accepted, excluding unresolved conflicts (43 before any resolution)
    hr_confirmed_starts: number       // accepted offers linked to an HR hire (exact name or resolution)
    open_issues: Record<Severity, number>
    open_seats: number; overdue_seats: number; active_candidates: number
  }
  top_issues: IssueSummary[]          // 6 open, severity then id
  upcoming_starts: {candidate_id: string; candidate_name: string; role: string; department: string; level: string; start_date: string; hiring_manager: string}[]  // trusted Accepted, start_date > as-of, ascending
  plan_risks: PlanRow[]               // 5 worst: critical first, then largest open − committed
  stuck_candidates: CandidateSummary[] // active, days_in_current_stage ≥ 21, desc, top 8
}

GET  /api/issues?status=&severity=&category=&rule=&department=&owner=&q= -> {
  issues: IssueSummary[]              // sorted severity (critical first), then rule, then entity_id
  counts: {by_status: Record<IssueStatus, number>; by_severity: Record<Severity, number>; by_rule: Record<string, number>}  // counts over the role-scoped set, ignoring filters
}
GET  /api/issues/{id} -> Issue
POST /api/issues/{id}/resolve  body {action: 'select_option'|'custom_value'|'follow_up'|'dismiss'; option_id?: string; value?: string|number; note?: string} -> Issue
     // select_option requires a valid option_id; custom_value requires value and allows_custom_value; dismiss requires note.
     // select_option/custom_value -> status 'resolved'; follow_up -> 'follow_up'; dismiss -> 'dismissed'.
POST /api/issues/{id}/reopen -> Issue   // status back to 'open'; audit event 'reopen'
GET  /api/audit?limit=100 -> AuditEvent[]   // newest first
POST /api/admin/reset -> {ok: true}         // clears resolutions + audit; people_ops only

interface CandidateSummary {
  candidate_id: string; candidate_name: string; role: string; department: string; level: string
  hiring_manager: string; source: string; applied_date: string
  current_stage: string; disposition: string          // reported (pipeline)
  trusted_status: 'Active' | 'Rejected' | 'Withdrew' | 'Hired' | 'Declined' | 'Negotiating' | 'Unverified'
  days_in_current_stage: number; total_days_in_process: number
  offer_id: string | null; open_issue_count: number; masked: string[]
}
GET  /api/candidates?q=&department=&level=&stage=&disposition=&trusted_status=&manager=&source=&has_issues=true -> CandidateSummary[]
GET  /api/candidates/{id} -> {
  candidate: CandidateSummary & { rejection_reason: string | null; location: string | null }
  milestones: {stage: string; date: string | null; source: SourceRef}[]  // Applied, Phone Screen, Assessment, HM Interview, Final Round, Offer Extended, Offer Closed
  offer: null | { offer_id; offer_date; start_date; location; base_salary; bonus_target_pct; bonus_target_usd; commission_plan; commission_detail; ote_usd; equity_grant_usd; signing_bonus_usd; offer_status; close_date; days_to_close; competing_offer: boolean; decline_reason; masked: string[]; source: SourceRef }
  letter: null | { file: string; offer_date; start_date; base_salary; bonus_pct; variable_label; variable_text; ote_usd; equity_usd; signing_bonus_usd; clauses: string[]; text: string; masked: string[] }   // text null when compensation masked
  hr_events: {employee_id; event_type; event_date; department; level; role; source: SourceRef}[]  // exact-name or resolution-linked
  issues: IssueSummary[]
}

interface PlanRow {
  department: string; level: string; priority: 'High' | 'Medium' | 'Low'; target_start_date: string; notes: string | null
  approved: number; filled: number; open: number; annual_budget_usd: number | null
  active_candidates: number; late_stage_candidates: number   // late stage = current_stage in (Final Round, Offer Extended), disposition Active
  accepted_future_starts: number                             // trusted Accepted, start_date > as-of, same department+level
  committed: number                                          // active_candidates + accepted_future_starts
  coverage_ratio: number | null                              // committed / open; null when open = 0
  overdue: boolean                                           // open > 0 and target_start_date < as-of
  days_overdue: number                                       // 0 when not overdue
  median_days_in_stage: number | null                        // active candidates
  status: 'filled' | 'critical' | 'at_risk' | 'on_track'
  drivers: ('no_pipeline' | 'low_coverage' | 'overdue' | 'stalled_pipeline')[]
  masked: string[]
}
// status: open = 0 -> filled; (overdue and coverage < 1) or (priority High and active = 0) -> critical; overdue or coverage < 1 -> at_risk; else on_track
// drivers: no_pipeline: active = 0; low_coverage: coverage < 1; overdue; stalled_pipeline: median_days_in_stage >= 21
GET  /api/hiring-plan -> {
  rows: PlanRow[]
  by_department: {department: string; approved; filled; open; overdue_open: number; committed; coverage_ratio: number | null; critical_rows: number; annual_budget_usd: number | null}[]
  totals: {approved; filled; open; overdue_open; committed}
}

interface PersonEvent {
  employee_id; employee_name; event_type: 'Hire'|'Termination'|'Transfer'|'Promotion'|'Leave of Absence'; event_date
  department; to_department: string | null; role; level; manager; location
  base_salary_usd: number | null; termination_reason: string | null; tenure_months: number | null
  masked: string[]; source: SourceRef
}
GET  /api/people?q=&department=&level=&location=&manager=&event_type= -> {
  events: PersonEvent[]               // date desc
  summary: {by_department: {department; hires; terminations; transfers_out; transfers_in; promotions; leaves; net_change: number}[]; by_location: {location; events: number}[]}
  caveat: string                      // "Event extract, not a current roster. No candidate or offer key links these records to recruiting."
}

GET  /api/reports -> {
  funnel: {department: string; applied; phone_screen; assessment; hm_interview; final_round; offer; hired_reported; hired_trusted: number}[]  // plus a row department='All'
  stage_aging: {department: string; active: number; median_days_in_stage: number | null; over_21_days: number}[]
  reasons: {disposition: 'Rejected'|'Withdrew'; total: number; missing: number; by_reason: {reason: string; count: number}[]}[]
  offers: {by_status: {status: string; count: number}[]; median_days_to_close: number | null; decline_reasons: {reason: string; count: number}[]; median_time_to_offer_pipeline: number | null; median_time_to_offer_offer_log: number | null}
  hires: {reported: number; trusted: number; hr_confirmed: number}
  data_health: {rule: RuleCode; label: string; total: number; open: number; resolved: number}[]
  source_checks: {check: string; failing: number; total: number}[]   // e.g. stage age > process age (all rows, 130/335), offer-date mismatch (52/52), withdrawals missing reason (70/73)
}
```

All list endpoints apply role row-scope and masking. Static frontend is served from `/` by the same FastAPI app in production.
