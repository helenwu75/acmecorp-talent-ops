import { Link, useSearchParams } from 'react-router'
import { DataTable, Hint, MaskedValue, PageHeader, Panel, PlanStatusLabel, QueryState, Select, type Column } from '../components/ui'
import { cx } from '../components/styles'
import { date, DRIVER_LABELS, moneyCompact, num, ratio } from '../format'
import type { DeptPlan, HiringPlan, PlanRow } from '../types'
import { useApi } from '../hooks'

type Row = { kind: 'dept'; d: DeptPlan; budgetMasked: boolean } | { kind: 'row'; r: PlanRow }

const dash = <span className="text-muted">—</span>

function columns(plan: HiringPlan): Column<Row>[] {
  const t = plan.totals
  return [
    { key: 'department', header: 'Department', render: (x) => (x.kind === 'dept' ? x.d.department : ''), className: 'whitespace-nowrap', footer: 'Total' },
    {
      key: 'level',
      header: 'Level',
      render: (x) =>
        x.kind === 'dept' ? (
          <span className="text-muted">All</span>
        ) : (
          <Link
            to={`/candidates?department=${encodeURIComponent(x.r.department)}&level=${x.r.level}&trusted_status=Active`}
            className="text-accent underline-offset-4 hover:underline"
          >
            {x.r.level}
          </Link>
        ),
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
          <span className="whitespace-nowrap tabular">
            {date(x.r.target_start_date)}
            {x.r.overdue && <span className="text-high"> · {x.r.days_overdue}d late</span>}
          </span>
        ) : null,
    },
    { key: 'approved', header: 'Approved', align: 'right', render: (x) => num(x.kind === 'dept' ? x.d.approved : x.r.approved), footer: num(t.approved) },
    {
      key: 'filled',
      header: 'Filled',
      hint: 'From the plan file. HR events have no seat ID to check it against.',
      align: 'right',
      render: (x) => num(x.kind === 'dept' ? x.d.filled : x.r.filled),
      footer: num(t.filled),
    },
    { key: 'open', header: 'Open', align: 'right', render: (x) => num(x.kind === 'dept' ? x.d.open : x.r.open), footer: num(t.open) },
    {
      key: 'overdue',
      header: 'Past target',
      align: 'right',
      render: (x) => {
        const n = x.kind === 'dept' ? x.d.overdue_open : x.r.overdue ? x.r.open : 0
        return <span className={cx(n > 0 && 'text-high')}>{num(n)}</span>
      },
      footer: num(t.overdue_open),
    },
    {
      key: 'active',
      header: 'Active',
      hint: 'Candidates still in process for this department and level',
      align: 'right',
      render: (x) => (x.kind === 'row' ? <span className={cx(x.r.open > 0 && x.r.active_candidates === 0 && 'text-crit')}>{num(x.r.active_candidates)}</span> : null),
    },
    {
      key: 'committed',
      header: 'Committed',
      hint: 'Active candidates plus accepted offers that start later',
      align: 'right',
      render: (x) => num(x.kind === 'dept' ? x.d.committed : x.r.committed),
      footer: num(t.committed),
    },
    {
      key: 'coverage',
      header: 'Coverage',
      hint: 'Committed candidates per open seat',
      align: 'right',
      render: (x) => {
        const v = x.kind === 'dept' ? x.d.coverage_ratio : x.r.coverage_ratio
        return v == null ? dash : <span className={cx(v < 1 && 'text-crit')}>{ratio(v)}</span>
      },
      footer: ratio(t.open ? t.committed / t.open : null),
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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Hiring Plan"
        meta={t && `${num(t.approved)} approved · ${num(t.filled)} filled · ${num(t.open)} open · ${num(t.overdue_open)} past target`}
      />
      <QueryState query={query} rows={14}>
        {(plan) => {
          const budgetMasked = plan.rows.some((r) => r.masked.includes('annual_budget_usd'))
          const rows: Row[] = plan.by_department
            .filter((d) => !department || d.department === department)
            .flatMap((d) => {
              const levels = plan.rows.filter((r) => r.department === d.department && (!status || r.status === status))
              if (status && levels.length === 0) return []
              return [{ kind: 'dept' as const, d, budgetMasked }, ...levels.map((r) => ({ kind: 'row' as const, r }))]
            })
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
              <Panel>
                <DataTable
                  columns={columns(plan)}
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
