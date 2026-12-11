import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { MaskedValue, PageHeader, Panel, PlanStatusTag, QueryState, Section, Select, Stat } from '../components/ui'
import { cx, td, tdNum, th, thNum } from '../components/styles'
import { date, DRIVER_LABELS, moneyCompact, num, ratio } from '../format'
import type { HiringPlan, PlanRow } from '../types'
import { useApi } from '../hooks'

const STATUS_ORDER = { critical: 0, at_risk: 1, on_track: 2, filled: 3 }

function CoverageBar({ open, committed }: { open: number; committed: number }) {
  if (open === 0) return <span className="text-muted">—</span>
  const share = Math.min(committed / open, 1)
  return (
    <div className="flex items-center gap-2" aria-hidden>
      <div className="h-1.5 w-20 bg-sunk">
        <div className={cx('h-full', share >= 1 ? 'bg-ok' : share >= 0.5 ? 'bg-high' : 'bg-crit')} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  )
}

export default function HiringPlanPage() {
  const query = useApi<HiringPlan>('/hiring-plan')
  const [department, setDepartment] = useState('')
  const [status, setStatus] = useState('')

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hiring Plan"
        lede="Approved seats against the candidates who could fill them. Committed = active candidates plus accepted offers starting after the as-of date, matched by department and level."
      />
      <QueryState query={query} rows={12}>
        {(plan) => <PlanBody plan={plan} department={department} setDepartment={setDepartment} status={status} setStatus={setStatus} />}
      </QueryState>
    </div>
  )
}

function PlanBody({
  plan,
  department,
  setDepartment,
  status,
  setStatus,
}: {
  plan: HiringPlan
  department: string
  setDepartment: (v: string) => void
  status: string
  setStatus: (v: string) => void
}) {
  const t = plan.totals
  const rows = useMemo(
    () =>
      plan.rows
        .filter((r) => (!department || r.department === department) && (!status || r.status === status))
        .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.open - b.committed - (a.open - a.committed)),
    [plan.rows, department, status],
  )
  const budgetMasked = plan.rows.some((r: PlanRow) => r.masked.includes('annual_budget_usd'))

  return (
    <>
      <Panel className="grid grid-cols-2 md:grid-cols-4 md:divide-x md:divide-rule">
        <Stat label="Approved seats" value={num(t.approved)} sub={`${num(t.filled)} filled per plan`} />
        <Stat label="Open seats" value={num(t.open)} />
        <Stat label="Open seats past target" value={num(t.overdue_open)} tone="high" sub={`${Math.round((t.overdue_open / Math.max(t.open, 1)) * 100)}% of open seats`} />
        <Stat label="Committed candidates" value={num(t.committed)} sub={`${ratio(t.open ? t.committed / t.open : null)} coverage`} />
      </Panel>

      <Section title="By department">
        <Panel className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className={th}>Department</th>
                <th className={thNum}>Approved</th>
                <th className={thNum}>Filled</th>
                <th className={thNum}>Open</th>
                <th className={thNum}>Past target</th>
                <th className={thNum}>Committed</th>
                <th className={thNum}>Coverage</th>
                <th className={th}>
                  <span className="sr-only">Coverage bar</span>
                </th>
                <th className={thNum}>Critical rows</th>
                <th className={thNum}>Budget</th>
              </tr>
            </thead>
            <tbody>
              {plan.by_department.map((d) => (
                <tr key={d.department} className={cx('cursor-pointer hover:bg-sunk', department === d.department && 'bg-accent-soft')} onClick={() => setDepartment(department === d.department ? '' : d.department)}>
                  <td className={td}>
                    <button className="font-medium hover:underline" onClick={(e) => { e.stopPropagation(); setDepartment(department === d.department ? '' : d.department) }}>
                      {d.department}
                    </button>
                  </td>
                  <td className={tdNum}>{d.approved}</td>
                  <td className={tdNum}>{d.filled}</td>
                  <td className={tdNum}>{d.open}</td>
                  <td className={cx(tdNum, d.overdue_open > 0 && 'text-high')}>{d.overdue_open}</td>
                  <td className={tdNum}>{d.committed}</td>
                  <td className={cx(tdNum, d.coverage_ratio != null && d.coverage_ratio < 1 && 'font-medium text-crit')}>{ratio(d.coverage_ratio)}</td>
                  <td className={td}>
                    <CoverageBar open={d.open} committed={d.committed} />
                  </td>
                  <td className={cx(tdNum, d.critical_rows > 0 && 'text-crit')}>{d.critical_rows}</td>
                  <td className={tdNum}>{budgetMasked ? '—' : moneyCompact(d.annual_budget_usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </Section>

      <Section title="Seats by team and level" aside={`${rows.length} of ${plan.rows.length} rows`}>
        <div className="mb-3 flex flex-wrap gap-3">
          <Select label="Department" value={department} onChange={(e) => setDepartment(e.target.value)} options={[['', 'All'], ...plan.by_department.map((d) => d.department)]} />
          <Select
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              ['', 'All'],
              ['critical', 'Critical'],
              ['at_risk', 'At risk'],
              ['on_track', 'On track'],
              ['filled', 'Filled'],
            ]}
          />
        </div>
        <Panel className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className={th}>Team</th>
                <th className={th}>Status</th>
                <th className={th}>Priority</th>
                <th className={th}>Target</th>
                <th className={thNum}>Open / approved</th>
                <th className={thNum}>Active</th>
                <th className={thNum}>Late stage</th>
                <th className={thNum}>Future starts</th>
                <th className={thNum}>Coverage</th>
                <th className={thNum}>Median days in stage</th>
                <th className={th}>Why</th>
                <th className={thNum}>Budget</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.department}-${r.level}`}>
                  <td className={cx(td, 'whitespace-nowrap')}>
                    <Link to={`/candidates?department=${encodeURIComponent(r.department)}&level=${r.level}&trusted_status=Active`} className="font-medium text-accent hover:underline">
                      {r.department} {r.level}
                    </Link>
                    {r.notes && <div className="text-[12px] text-muted">{r.notes}</div>}
                  </td>
                  <td className={td}>
                    <PlanStatusTag status={r.status} />
                  </td>
                  <td className={td}>{r.priority}</td>
                  <td className={cx(td, 'whitespace-nowrap tabular')}>
                    {date(r.target_start_date)}
                    {r.overdue && <div className="text-[12px] text-high">{r.days_overdue} days past</div>}
                  </td>
                  <td className={tdNum}>
                    {r.open} / {r.approved}
                  </td>
                  <td className={cx(tdNum, r.open > 0 && r.active_candidates === 0 && 'font-medium text-crit')}>{r.active_candidates}</td>
                  <td className={tdNum}>{r.late_stage_candidates}</td>
                  <td className={tdNum}>{r.accepted_future_starts}</td>
                  <td className={tdNum}>{ratio(r.coverage_ratio)}</td>
                  <td className={tdNum}>{r.median_days_in_stage ?? '—'}</td>
                  <td className={cx(td, 'text-ink-2')}>{r.drivers.map((d) => DRIVER_LABELS[d]).join(', ') || '—'}</td>
                  <td className={tdNum}>
                    <MaskedValue field="annual_budget_usd" masked={r.masked}>{moneyCompact(r.annual_budget_usd)}</MaskedValue>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <p className="mt-2 text-[12px] text-muted">
          Filled counts come from the plan file and cannot be checked against HR: HR events carry no seat, candidate, or offer ID.
        </p>
      </Section>
    </>
  )
}
