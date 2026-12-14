import { Link } from 'react-router'
import { Bar } from '../components/charts'
import { DataTable, Hint, PageHeader, Panel, QueryState, Section, SeverityLabel, Stats, type Column } from '../components/ui'
import { num, ratio } from '../format'
import { PLAN_HINTS, planByDepartment, shortClass, type DeptCounts } from '../plan'
import type { CheckSummary, HireBridge, HiringPlan, Overview } from '../types'
import { useApi, useCanOpen, useMeta } from '../hooks'

const link = 'text-accent hover:underline underline-offset-4'

type Step = {
  label: string
  hint: string
  value: number
  tone?: string
  rule?: string
  issues?: number
  actionLabel?: (n: number) => string
}

function hireSteps(b: HireBridge): Step[] {
  return [
    {
      label: 'Marked hired in recruiting',
      hint: 'Candidates marked as Hired in the recruiting pipeline.',
      value: b.pipeline_hired,
    },
    {
      label: 'Offer not actually accepted',
      hint: 'Marked hired in recruiting, but the offer log shows Declined, Withdrawn, or Negotiating.',
      value: b.offer_conflicts_open,
      tone: 'bg-high',
      rule: 'OFFER_STATUS_CONFLICT',
      issues: b.offer_conflicts_open,
      actionLabel: (n) => `Fix ${num(n)} conflicts →`,
    },
    {
      label: 'Confirmed accepted offers',
      hint: 'Hires backed by an accepted offer (or confirmed as Hired).',
      value: b.offer_log_accepted,
    },
    {
      label: 'Due to have started',
      hint: 'Accepted offers whose start date is on or before the report date (excludes future starts).',
      value: b.due_to_start,
    },
    {
      label: 'Recorded in HR system',
      hint: 'Accepted offers due to have started that already appear as a Hire in HR records.',
      value: b.hr_confirmed,
      tone: 'bg-ok',
      rule: 'ACCEPTED_NOT_IN_HR',
      issues: b.due_to_start - b.hr_confirmed,
      actionLabel: (n) => `Fix ${num(n)} missing →`,
    },
  ]
}

function stepColumns(canReview: boolean, max: number): Column<Step>[] {
  const cols: Column<Step>[] = [
    {
      key: 'label',
      header: 'Stage',
      render: (s) => <Hint hint={s.hint}>{s.label}</Hint>,
      className: 'whitespace-nowrap',
    },
    {
      key: 'bar',
      header: <span className="sr-only">Chart</span>,
      render: (s) => <Bar value={s.value} max={max} tone={s.tone} label={s.label} />,
      className: 'w-[45%] align-middle',
    },
    { key: 'value', header: 'Count', align: 'right', render: (s) => num(s.value), className: 'w-24' },
  ]
  if (canReview)
    cols.push({
      key: 'action',
      header: '',
      align: 'right',
      className: 'w-44 whitespace-nowrap',
      render: (s) =>
        s.rule && s.issues ? (
          <Link to={`/reconciliation?rule=${s.rule}`} className={link}>
            {s.actionLabel ? s.actionLabel(s.issues) : `Review ${num(s.issues)} →`}
          </Link>
        ) : null,
    })
  return cols
}

const checkColumns = (hints: Record<string, string>): Column<CheckSummary>[] => [
  {
    key: 'label',
    header: 'Check',
    render: (c) => (
      <Hint hint={hints[c.rule]} focusable={false}>
        <Link to={`/reconciliation?rule=${c.rule}`} className={link}>
          {c.label}
        </Link>
      </Hint>
    ),
  },
  { key: 'severity', header: 'Severity', render: (c) => <SeverityLabel severity={c.severity} /> },
  { key: 'owner', header: 'Owner', render: (c) => c.owner, className: 'whitespace-nowrap' },
  { key: 'open', header: 'Open', align: 'right', render: (c) => num(c.open), sortValue: (c) => c.open },
  { key: 'total', header: 'Found', align: 'right', render: (c) => num(c.total), sortValue: (c) => c.total },
]

function deptColumns(t: DeptCounts): Column<DeptCounts>[] {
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
    { key: 'open', header: 'Open seats', align: 'right', render: (d) => num(d.open), sortValue: (d) => d.open, footer: num(t.open) },
    { key: 'overdue', header: 'Past target', hint: PLAN_HINTS.overdue, align: 'right', render: (d) => num(d.overdue_open), sortValue: (d) => d.overdue_open, footer: num(t.overdue_open) },
    { key: 'starting', header: 'Starting soon', hint: PLAN_HINTS.starting, align: 'right', render: (d) => num(d.starting), sortValue: (d) => d.starting, footer: num(t.starting) },
    { key: 'interviewing', header: 'Interviewing', hint: PLAN_HINTS.interviewing, align: 'right', render: (d) => num(d.interviewing), sortValue: (d) => d.interviewing, footer: num(t.interviewing) },
    { key: 'per_seat', header: 'Per open seat', hint: PLAN_HINTS.perSeat, align: 'right', render: (d) => <span className={shortClass(d.per_seat)}>{ratio(d.per_seat)}</span>, sortValue: (d) => d.per_seat, footer: ratio(t.per_seat) },
  ]
}

export default function OverviewPage() {
  const ruleHints = Object.fromEntries((useMeta().data?.rules ?? []).map((r) => [r.rule, r.description]))
  const query = useApi<Overview>('/overview')
  const plan = useApi<HiringPlan>('/hiring-plan')
  const canReview = useCanOpen('reconciliation')
  const k = query.data?.kpis
  const openTotal = k ? k.open_issues.critical + k.open_issues.high + k.open_issues.medium + k.open_issues.low : null
  return (
    <div className="space-y-8">
      <PageHeader
        title="Overview"
        meta={
          k && (
            <Stats
              items={[
                [num(openTotal), 'open issues'],
                [num(k.open_issues.critical), 'critical'],
                [`${num(k.overdue_seats)} of ${num(k.open_seats)}`, <Hint key="overdue" hint={PLAN_HINTS.overdue}>open seats past target</Hint>],
              ]}
            />
          )
        }
      />
      <QueryState query={query} rows={12}>
        {(o) => (
          <>
            <Section title="Hires">
              <Panel>
                <DataTable columns={stepColumns(canReview, o.hire_bridge.pipeline_hired)} rows={hireSteps(o.hire_bridge)} rowKey={(s) => s.label} />
              </Panel>
            </Section>
            <Section title="Open seats by department" aside={<Link to="/hiring-plan" className={link}>Hiring Plan →</Link>}>
              <Panel>
                <QueryState query={plan}>
                  {(p) => {
                    const { rows, total } = planByDepartment(p)
                    return <DataTable columns={deptColumns(total)} rows={rows} rowKey={(d) => d.department} initialSort={{ key: 'overdue', dir: 'desc' }} />
                  }}
                </QueryState>
              </Panel>
            </Section>
            {canReview && (
              <Section title="Open issues by check" aside={<Link to="/reconciliation" className={link}>Reconciliation →</Link>}>
                <Panel>
                  <DataTable columns={checkColumns(ruleHints)} rows={o.checks.filter((c) => c.total > 0)} rowKey={(c) => c.rule} />
                </Panel>
              </Section>
            )}
          </>
        )}
      </QueryState>
    </div>
  )
}
