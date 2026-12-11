import { Link } from 'react-router'
import { DataTable, PageHeader, Panel, QueryState, Section, SeverityLabel, type Column } from '../components/ui'
import { cx } from '../components/styles'
import { num, ratio } from '../format'
import type { CheckSummary, DeptPlan, HireBridge, HiringPlan, Overview } from '../types'
import { useApi } from '../hooks'

const link = 'text-accent hover:underline underline-offset-4'

function Bridge({ b }: { b: HireBridge }) {
  const steps: { label: string; value: number; tone?: string; to?: string }[] = [
    { label: 'Pipeline marked hired', value: b.pipeline_hired },
    { label: 'Offer log disagrees', value: b.offer_conflicts_open, tone: b.offer_conflicts_open > 0 ? 'text-crit' : undefined, to: '/reconciliation?rule=OFFER_STATUS_CONFLICT' },
    { label: 'Offer log accepted', value: b.offer_log_accepted, tone: 'text-accent' },
    { label: 'Start date passed', value: b.due_to_start },
    { label: 'Found in HR', value: b.hr_confirmed, tone: b.hr_confirmed < b.due_to_start ? 'text-crit' : undefined, to: '/reconciliation?rule=ACCEPTED_NOT_IN_HR' },
  ]
  return (
    <Panel className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
      {steps.map((s, i) => {
        const body = (
          <>
            <div className="text-[13px] text-muted">{s.label}</div>
            <div className={cx('mt-2 text-[32px] leading-none font-medium tracking-[-0.02em] tabular', s.tone)}>{num(s.value)}</div>
          </>
        )
        return (
          <div key={s.label} className={cx('relative px-5 py-4', i > 0 && 'lg:border-l lg:border-rule')}>
            {s.to ? (
              <Link to={s.to} className="block hover:[&>div:first-child]:text-accent">
                {body}
              </Link>
            ) : (
              body
            )}
            {i < steps.length - 1 && (
              <span aria-hidden className="absolute top-1/2 -right-[7px] z-10 hidden -translate-y-1/2 bg-panel text-[13px] leading-none text-muted lg:block">
                →
              </span>
            )}
          </div>
        )
      })}
    </Panel>
  )
}

const CHECK_COLUMNS: Column<CheckSummary>[] = [
  {
    key: 'label',
    header: 'Check',
    render: (c) => (
      <Link to={`/reconciliation?rule=${c.rule}`} className={link}>
        {c.label}
      </Link>
    ),
  },
  { key: 'severity', header: 'Severity', render: (c) => <SeverityLabel severity={c.severity} /> },
  { key: 'owner', header: 'Owner', render: (c) => c.owner, className: 'whitespace-nowrap' },
  { key: 'open', header: 'Open', align: 'right', render: (c) => num(c.open), sortValue: (c) => c.open },
  { key: 'total', header: 'Found', align: 'right', render: (c) => num(c.total), sortValue: (c) => c.total },
]

function deptColumns(plan: HiringPlan): Column<DeptPlan>[] {
  const t = plan.totals
  return [
    {
      key: 'department',
      header: 'Department',
      render: (d) => (
        <Link to={`/hiring-plan?department=${encodeURIComponent(d.department)}`} className={link}>
          {d.department}
        </Link>
      ),
      footer: 'Total',
    },
    { key: 'open', header: 'Open', align: 'right', render: (d) => num(d.open), sortValue: (d) => d.open, footer: num(t.open) },
    {
      key: 'overdue',
      header: 'Past target',
      align: 'right',
      render: (d) => <span className={cx(d.overdue_open > 0 && 'text-high')}>{num(d.overdue_open)}</span>,
      sortValue: (d) => d.overdue_open,
      footer: num(t.overdue_open),
    },
    {
      key: 'committed',
      header: 'Committed',
      hint: 'Active candidates plus accepted offers that start later',
      align: 'right',
      render: (d) => num(d.committed),
      sortValue: (d) => d.committed,
      footer: num(t.committed),
    },
    {
      key: 'coverage',
      header: 'Coverage',
      hint: 'Committed candidates per open seat',
      align: 'right',
      render: (d) => <span className={cx(d.coverage_ratio != null && d.coverage_ratio < 1 && 'text-crit')}>{ratio(d.coverage_ratio)}</span>,
      sortValue: (d) => d.coverage_ratio,
      footer: ratio(t.open ? t.committed / t.open : null),
    },
  ]
}

export default function OverviewPage() {
  const query = useApi<Overview>('/overview')
  const plan = useApi<HiringPlan>('/hiring-plan')
  const k = query.data?.kpis
  const openTotal = k ? k.open_issues.critical + k.open_issues.high + k.open_issues.medium + k.open_issues.low : null
  return (
    <div className="space-y-8">
      <PageHeader
        title="Overview"
        meta={k && `${num(openTotal)} open issues · ${num(k.open_issues.critical)} critical · ${num(k.overdue_seats)} of ${num(k.open_seats)} open seats past target`}
      />
      <QueryState query={query} rows={12}>
        {(o) => (
          <>
            <Section title="Hires">
              <Bridge b={o.hire_bridge} />
            </Section>
            <div className="grid gap-8 min-[1400px]:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
              <Section title="Open issues by check" aside={<Link to="/reconciliation" className={link}>Reconciliation →</Link>}>
                <Panel>
                  <DataTable
                    columns={CHECK_COLUMNS}
                    rows={o.checks.filter((c) => c.total > 0)}
                    rowKey={(c) => c.rule}
                  />
                </Panel>
              </Section>
              <Section title="Open seats by department" aside={<Link to="/hiring-plan" className={link}>Hiring Plan →</Link>}>
                <Panel>
                  <QueryState query={plan}>
                    {(p) => <DataTable columns={deptColumns(p)} rows={p.by_department} rowKey={(d) => d.department} initialSort={{ key: 'overdue', dir: 'desc' }} />}
                  </QueryState>
                </Panel>
              </Section>
            </div>
          </>
        )}
      </QueryState>
    </div>
  )
}
