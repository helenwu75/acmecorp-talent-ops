export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type IssueStatus = 'open' | 'follow_up' | 'resolved' | 'dismissed'
export type Category = 'Hiring outcome' | 'Offer terms' | 'Dates' | 'Process data'
export type RoleId = 'people_ops' | 'recruiting' | 'hiring_manager' | 'leadership'
export type Value = string | number | null

export interface SourceRef {
  file: string
  row: number | null
  column: string | null
}
export interface Evidence {
  label: string
  value: Value
  source: SourceRef
}
export interface Option {
  id: string
  label: string
  value: Value
  source: SourceRef | null
}
export interface IssueSummary {
  id: string
  rule: string
  rule_label: string
  category: Category
  severity: Severity
  owner: string
  title: string
  entity_type: 'candidate' | 'offer' | 'employee'
  entity_id: string
  candidate_id: string | null
  candidate_name: string | null
  department: string | null
  hiring_manager: string | null
  status: IssueStatus
  masked: string[]
}
export type ResolveAction = 'select_option' | 'custom_value' | 'follow_up' | 'dismiss'
export interface Resolution {
  action: ResolveAction
  option_id: string | null
  value: Value
  note: string | null
  resolved_by_role: string
  resolved_at: string
}
export interface AuditEvent {
  id: number
  issue_id: string
  action: ResolveAction | 'reopen' | 'source_uploaded' | 'candidate_added' | 'candidate_updated' | 'candidate_removed'
  value: Value
  note: string | null
  role: string
  at: string
  file?: string | null
}
export interface Issue extends IssueSummary {
  evidence: Evidence[]
  options: Option[]
  suggested_option_id: string | null
  suggestion_reason: string | null
  allows_custom_value: boolean
  resolution: Resolution | null
  history: AuditEvent[]
}
export interface Role {
  id: RoleId
  label: string
  description: string
  can_resolve: boolean
  pages: PageId[]
}
export type PageId = 'overview' | 'reconciliation' | 'candidates' | 'hiring_plan' | 'people' | 'reports' | 'sources'
export type CandidateEditResult = {
  candidate_id: string
  added: string[]
  cleared: string[]
  open_total: number
  open_by_severity: Record<Severity, number>
}
export interface RuleMeta {
  rule: string
  label: string
  severity: Severity
  category: Category
  owner: string
  description: string
}
export interface Meta {
  product: string
  as_of_date: string
  roles: Role[]
  managers: string[]
  departments: string[]
  levels: string[]
  locations: string[]
  sources: { file: string; rows: number; sha256: string; loaded_at: string }[]
  rules: RuleMeta[]
  candidate_sources: string[]
  plan_levels: Record<string, string[]>
  stages: string[]
}
export type TrustedStatus = 'Active' | 'Rejected' | 'Withdrew' | 'Hired' | 'Declined' | 'Negotiating' | 'Unverified'
export interface CandidateSummary {
  candidate_id: string
  candidate_name: string
  role: string
  department: string
  level: string
  hiring_manager: string
  source: string
  applied_date: string
  current_stage: string
  disposition: string
  trusted_status: TrustedStatus
  days_in_current_stage: number
  total_days_in_process: number
  offer_id: string | null
  open_issue_count: number
  masked: string[]
}
export type PlanStatus = 'filled' | 'critical' | 'at_risk' | 'on_track'
export type PlanDriver = 'no_pipeline' | 'low_coverage' | 'overdue' | 'stalled_pipeline'
export interface PlanRow {
  department: string
  level: string
  priority: 'High' | 'Medium' | 'Low'
  target_start_date: string
  notes: string | null
  approved: number
  filled: number
  open: number
  annual_budget_usd: number | null
  active_candidates: number
  late_stage_candidates: number
  accepted_future_starts: number
  committed: number
  coverage_ratio: number | null
  overdue: boolean
  days_overdue: number
  median_days_in_stage: number | null
  status: PlanStatus
  drivers: PlanDriver[]
  masked: string[]
}
export interface UpcomingStart {
  candidate_id: string
  candidate_name: string
  role: string
  department: string
  level: string
  start_date: string
  hiring_manager: string
}
export interface Overview {
  kpis: {
    reported_hires: number
    trusted_hires: number
    hr_confirmed_starts: number
    open_issues: Record<Severity, number>
    open_seats: number
    overdue_seats: number
    active_candidates: number
  }
  hire_bridge: HireBridge
  checks: CheckSummary[]
  top_issues: IssueSummary[]
  upcoming_starts: UpcomingStart[]
  plan_risks: PlanRow[]
  stuck_candidates: CandidateSummary[]
}
export interface IssueList {
  issues: IssueSummary[]
  counts: {
    by_status: Record<IssueStatus, number>
    by_severity: Record<Severity, number>
    open_by_severity: Record<Severity, number>
    by_rule: Record<string, number>
  }
}
export interface Offer {
  offer_id: string
  offer_date: string
  start_date: string
  location: string
  base_salary: number | null
  bonus_target_pct: number | null
  bonus_target_usd: number | null
  commission_plan: string | null
  commission_detail: string | null
  ote_usd: number | null
  equity_grant_usd: number | null
  signing_bonus_usd: number | null
  offer_status: string
  close_date: string | null
  days_to_close: number | null
  competing_offer: boolean
  decline_reason: string | null
  masked: string[]
  source: SourceRef
}
export interface Letter {
  file: string
  offer_date: string
  start_date: string
  base_salary: number | null
  bonus_pct: number | null
  variable_label: string | null
  variable_text: string | null
  ote_usd: number | null
  equity_usd: number | null
  signing_bonus_usd: number | null
  clauses: string[] | null
  text: string | null
  masked: string[]
}
export interface HrEvent {
  employee_id: string
  event_type: string
  event_date: string
  department: string
  level: string
  role: string
  source: SourceRef
}
export interface CandidateDetail {
  candidate: CandidateSummary & { rejection_reason: string | null; location: string | null }
  milestones: { stage: string; date: string | null; source: SourceRef }[]
  offer: Offer | null
  letter: Letter | null
  hr_events: HrEvent[]
  issues: IssueSummary[]
}
export interface DeptPlan {
  department: string
  approved: number
  filled: number
  open: number
  overdue_open: number
  committed: number
  coverage_ratio: number | null
  critical_rows: number
  annual_budget_usd: number | null
}
export interface HiringPlan {
  rows: PlanRow[]
  by_department: DeptPlan[]
  totals: { approved: number; filled: number; open: number; overdue_open: number; committed: number }
}
export interface PersonEvent {
  employee_id: string
  employee_name: string
  event_type: string
  event_date: string
  department: string
  to_department: string | null
  role: string
  level: string
  manager: string
  location: string
  base_salary_usd: number | null
  termination_reason: string | null
  tenure_months: number | null
  masked: string[]
  source: SourceRef
}
export interface People {
  events: PersonEvent[]
  summary: {
    by_department: {
      department: string
      hires: number
      terminations: number
      transfers_out: number
      transfers_in: number
      promotions: number
      leaves: number
      net_change: number
    }[]
    by_location: { location: string; events: number }[]
  }
  caveat: string
}
export interface Reports {
  funnel: {
    department: string
    applied: number
    phone_screen: number
    assessment: number
    hm_interview: number
    final_round: number
    offer: number
    hired_reported: number
    hired_trusted: number
  }[]
  stage_aging: { department: string; active: number; median_days_in_stage: number | null; over_21_days: number }[]
  reasons: { disposition: 'Rejected' | 'Withdrew'; total: number; missing: number; by_reason: { reason: string; count: number }[] }[]
  offers: {
    by_status: { status: string; count: number }[]
    median_days_to_close: number | null
    decline_reasons: { reason: string; count: number }[]
    median_time_to_offer_pipeline: number | null
    median_time_to_offer_offer_log: number | null
  }
  hires: { reported: number; trusted: number; hr_confirmed: number }
  data_health: { rule: string; label: string; total: number; open: number; resolved: number }[]
  source_checks: { check: string; failing: number; total: number }[]
}
export interface HireBridge {
  pipeline_hired: number
  offer_conflicts_open: number
  offer_log_accepted: number
  due_to_start: number
  hr_confirmed: number
}
export interface CheckSummary {
  rule: string
  label: string
  severity: Severity
  owner: string
  open: number
  total: number
}
export interface SourceFile {
  file: string
  kind: 'csv' | 'letter'
  rows: number
  sha256: string
  loaded_at: string
  origin: 'original' | 'uploaded'
  uploaded_at: string | null
  open_issues: number
}
export interface UploadResult {
  file: string
  origin: 'original' | 'uploaded'
  added: string[]
  cleared: string[]
  open_total: number
  open_by_severity: Record<Severity, number>
}
export interface UploadError {
  row: number | null
  column: string | null
  message: string
}
