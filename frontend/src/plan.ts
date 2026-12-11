import type { HiringPlan, PlanRow } from './types'

export const shortClass = (v: number | null) => (v != null && v < 1 ? 'text-crit' : undefined)

export const PLAN_HINTS = {
  filled: "Seats the headcount plan lists as filled. HR records can't confirm this.",
  overdue: 'Open seats whose target start date has passed',
  starting: 'Offer accepted, start date still ahead',
  interviewing: 'Candidates still interviewing for these seats',
  perSeat: "Starting soon plus interviewing, divided by open seats. Below 1.00× there aren't enough candidates to fill every seat.",
}

export type DeptCounts = {
  department: string
  open: number
  overdue_open: number
  starting: number
  interviewing: number
  per_seat: number | null
}

function counts(department: string, rows: PlanRow[]): DeptCounts {
  const open = rows.reduce((n, r) => n + r.open, 0)
  const starting = rows.reduce((n, r) => n + r.accepted_future_starts, 0)
  const interviewing = rows.reduce((n, r) => n + r.active_candidates, 0)
  return {
    department,
    open,
    overdue_open: rows.reduce((n, r) => n + (r.overdue ? r.open : 0), 0),
    starting,
    interviewing,
    per_seat: open ? (starting + interviewing) / open : null,
  }
}

export function planByDepartment(plan: HiringPlan): { rows: DeptCounts[]; total: DeptCounts } {
  const rows = plan.by_department.map((d) => counts(d.department, plan.rows.filter((r) => r.department === d.department)))
  return { rows, total: counts('Total', plan.rows) }
}
