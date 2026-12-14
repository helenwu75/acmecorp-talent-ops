import { Link, useSearchParams } from 'react-router'
import { Legend, StackedBar } from '../components/charts'
import { cx } from '../components/styles'
import { DataTable, Hint, MaskedValue, PageHeader, Panel, PlanStatusLabel, QueryState, Select, Stats, type Column } from '../components/ui'
import { date, DRIVER_LABELS, moneyCompact, num, ratio } from '../format'
import type { DeptPlan, HiringPlan, PlanRow } from '../types'
import { useApi, useCanOpen } from '../hooks'
import { PLAN_HINTS, planByDepartment, shortClass, type DeptCounts } from '../plan'

type Row = { kind: 'dept'; d: DeptPlan; c: DeptCounts; budgetMasked: boolean } | { kind: 'row'; r: PlanRow }

const dash = <span className="text-muted">—</span>

interface FooterTotals {
  approved: number
  filled: number
  open: number
  overdue_open: number
  starting: number
  interviewing: number
  per_seat: number | null
}

function columns(total: FooterTotals, linkLevels: boolean): Column<Row>[] {
  return [
    {
      key: 'seat',
      header: 'Department / level',
      render: (x) =>
        x.kind === 'dept' ? (
          x.d.department
        ) : (
          <span className="pl-4">
            {linkLevels ? (
              <Link
                to={`/candidates?department=${encodeURIComponent(x.r.department)}&level=${x.r.level}&trusted_status=Active`}
                className="text-accent underline-offset-4 hover:underline"
              >
                {x.r.level}
              </Link>
            ) : (
              x.r.level
            )}
          </span>
        ),
      className: 'whitespace-nowrap',
      footer: 'Total',
    },
    {
      key: 'status',
      header: 'Status',
      render: (x) =>
        x.kind === 'row' ? (
          x.r.drivers.length ? (
            <Hint hint={x.r.drivers.map((d) => DRIVER_LABELS[d]).join(', ')}>
              <PlanStatusLabel status={x.r.status} />
            </Hint>
          ) : (
            <PlanStatusLabel status={x.r.status} />
          )
        ) : null,
    },
    { key: 'priority', header: 'Priority', render: (x) => (x.kind === 'row' ? x.r.priority : null) },
    {
      key: 'target',
      header: 'Target',
      render: (x) =>
        x.kind === 'row' ? (
          <span className="whitespace-nowrap tabular">{date(x.r.target_start_date)}</span>
        ) : null,
    },
    { key: 'approved', header: 'Approved', align: 'right', render: (x) => num(x.kind === 'dept' ? x.d.approved : x.r.approved), footer: num(total.approved) },
    {
      key: 'filled',
      header: 'Filled',
      hint: PLAN_HINTS.filled,
      align: 'right',
      render: (x) => num(x.kind === 'dept' ? x.d.filled : x.r.filled),
      footer: num(total.filled),
    },
    { key: 'open', header: 'Open', align: 'right', render: (x) => num(x.kind === 'dept' ? x.d.open : x.r.open), footer: num(total.open) },
    {
      key: 'overdue',
      header: 'Past target',
      hint: PLAN_HINTS.overdue,
      align: 'right',
      render: (x) => num(x.kind === 'dept' ? x.c.overdue_open : x.r.overdue ? x.r.open : 0),
      footer: num(total.overdue_open),
    },
    {
      key: 'starting',
      header: 'Starting soon',
      hint: PLAN_HINTS.starting,
      align: 'right',
      render: (x) => num(x.kind === 'dept' ? x.c.starting : x.r.accepted_future_starts),
      footer: num(total.starting),
    },
    {
      key: 'interviewing',
      header: 'Interviewing',
      hint: PLAN_HINTS.interviewing,
      align: 'right',
      render: (x) => num(x.kind === 'dept' ? x.c.interviewing : x.r.active_candidates),
      footer: num(total.interviewing),
    },
    {
      key: 'per_seat',
      header: 'Per open seat',
      hint: PLAN_HINTS.perSeat,
      align: 'right',
      render: (x) => {
        const v = x.kind === 'dept' ? x.c.per_seat : x.r.open ? (x.r.accepted_future_starts + x.r.active_candidates) / x.r.open : null
        return v == null ? dash : <span className={shortClass(v)}>{ratio(v)}</span>
      },
      footer: ratio(total.per_seat),
    },
    {
      key: 'budget',
      header: 'Budget',
      align: 'right',
      render: (x) =>
        x.kind === 'dept' ? (
          x.budgetMasked ? dash : moneyCompact(x.d.annual_budget_usd)
        ) : (
          <MaskedValue field="annual_budget_usd" masked={x.r.masked}>
            {moneyCompact(x.r.annual_budget_usd)}
          </MaskedValue>
        ),
    },
  ]
}

export default function HiringPlanPage() {
  const query = useApi<HiringPlan>('/hiring-plan')
  const [params, setParams] = useSearchParams()
  const department = params.get('department') ?? ''
  const status = params.get('status') ?? ''
  const set = (key: string, val: string) => {
    const next = new URLSearchParams(params)
    if (val) next.set(key, val)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const t = query.data?.totals
  const linkLevels = useCanOpen('candidates')

  return (
    <div className="space-y-5">
      <PageHeader
        title="Hiring Plan"
        meta={t && <Stats items={[[num(t.approved), 'approved'], [num(t.filled), 'filled'], [num(t.open), 'open'], [num(t.overdue_open), 'past target']]} />}
      />
      <QueryState query={query} rows={14}>
        {(plan) => {
          const budgetMasked = plan.rows.some((r) => r.masked.includes('annual_budget_usd'))
          const { rows: deptCounts } = planByDepartment(plan)
          const visibleLevels: PlanRow[] = []
          const rows: Row[] = plan.by_department
            .filter((d) => !department || d.department === department)
            .flatMap((d) => {
              const levels = plan.rows.filter((r) => r.department === d.department && (!status || r.status === status))
              if (status && levels.length === 0) return []
              visibleLevels.push(...levels)
              return [{ kind: 'dept' as const, d, c: deptCounts.find((c) => c.department === d.department)!, budgetMasked }, ...levels.map((r) => ({ kind: 'row' as const, r }))]
            })
          const openSum = visibleLevels.reduce((sum, r) => sum + r.open, 0)
          const startingSum = visibleLevels.reduce((sum, r) => sum + r.accepted_future_starts, 0)
          const interviewingSum = visibleLevels.reduce((sum, r) => sum + r.active_candidates, 0)
          const footerTotal: FooterTotals = {
            approved: visibleLevels.reduce((sum, r) => sum + r.approved, 0),
            filled: visibleLevels.reduce((sum, r) => sum + r.filled, 0),
            open: openSum,
            overdue_open: visibleLevels.reduce((sum, r) => sum + (r.overdue ? r.open : 0), 0),
            starting: startingSum,
            interviewing: interviewingSum,
            per_seat: openSum ? (startingSum + interviewingSum) / openSum : null,
          }
          return (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <Select label="Department" value={department} onChange={(e) => set('department', e.target.value)} options={[['', 'All'], ...plan.by_department.map((d) => d.department)]} />
                <Select
                  label="Status"
                  value={status}
                  onChange={(e) => set('status', e.target.value)}
                  options={[
                    ['', 'All'],
                    ['critical', 'Critical'],
                    ['at_risk', 'At risk'],
                    ['on_track', 'On track'],
                    ['filled', 'Filled'],
                  ]}
                />
              </div>
              <Panel className="space-y-3 px-4 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="text-[15px] font-medium">Seats by department</h2>
                  <Legend items={[['bg-ink', 'Filled'], ['bg-rule-strong', 'Open'], ['bg-high', 'Open, past target']]} />
                </div>
                <div className="space-y-2">
                  {plan.by_department.map((d) => {
                    const c = deptCounts.find((x) => x.department === d.department)!
                    const max = Math.max(...plan.by_department.map((x) => x.approved))
                    const active = department === d.department
                    return (
                      <button
                        key={d.department}
                        type="button"
                        onClick={() => set('department', active ? '' : d.department)}
                        aria-pressed={active}
                        className={cx('grid w-full grid-cols-[140px_minmax(0,1fr)_110px] items-center gap-3 px-1 py-0.5 text-left hover:bg-sunk', active && 'bg-accent-soft hover:bg-accent-soft')}
                      >
                        <span className="truncate">{d.department}</span>
                        <StackedBar
                          max={max}
                          parts={[
                            { value: d.filled, tone: 'bg-ink', label: 'filled' },
                            { value: c.open - c.overdue_open, tone: 'bg-rule-strong', label: 'open' },
                            { value: c.overdue_open, tone: 'bg-high', label: 'open, past target' },
                          ]}
                        />
                        <span className="text-right text-[12px] text-muted tabular">
                          <span className="text-ink">{num(d.filled)}</span> of {num(d.approved)} filled
                        </span>
                      </button>
                    )
                  })}
                </div>
              </Panel>
              <Panel>
                <DataTable
                  columns={columns(footerTotal, linkLevels)}
                  rows={rows}
                  rowKey={(x) => (x.kind === 'dept' ? x.d.department : `${x.r.department}-${x.r.level}`)}
                  rowClassName={(x) => x.kind === 'dept' && 'bg-sunk font-medium'}
                />
              </Panel>
            </>
          )
        }}
      </QueryState>
    </div>
  )
}
