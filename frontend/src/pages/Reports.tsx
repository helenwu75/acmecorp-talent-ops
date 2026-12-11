import { Link } from 'react-router'
import { DataTable, PageHeader, Panel, QueryState, Section, type Column } from '../components/ui'
import { cx } from '../components/styles'
import { num } from '../format'
import type { Reports } from '../types'
import { useApi } from '../hooks'

const FUNNEL_STEPS = [
  ['applied', 'Applied'],
  ['phone_screen', 'Phone screen'],
  ['assessment', 'Assessment'],
  ['hm_interview', 'HM interview'],
  ['final_round', 'Final round'],
  ['offer', 'Offer'],
  ['hired_reported', 'Hired, pipeline'],
  ['hired_trusted', 'Hired, offer log'],
] as const

type Funnel = Reports['funnel'][number]
type Aging = Reports['stage_aging'][number]
type Health = Reports['data_health'][number]
type SourceCheck = Reports['source_checks'][number]

function Bar({ value, max, tone = 'bg-ink' }: { value: number; max: number; tone?: string }) {
  return (
    <div className="h-2 w-full bg-sunk" aria-hidden>
      <div className={cx('h-full', tone)} style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </div>
  )
}

const FUNNEL_COLUMNS: Column<Funnel>[] = [
  { key: 'department', header: 'Department', render: (f) => f.department, sortValue: (f) => f.department },
  ...FUNNEL_STEPS.map(
    ([k, l]): Column<Funnel> => ({
      key: k,
      header: k.startsWith('hired_') ? (
        <span className="inline-block text-right whitespace-normal">
          Hired,
          <br />
          {k === 'hired_reported' ? 'pipeline' : 'offer log'}
        </span>
      ) : (
        l
      ),
      align: 'right',
      render: (f) => <span className={cx(k === 'hired_trusted' && 'text-accent')}>{f[k]}</span>,
      sortValue: (f) => f[k],
    }),
  ),
  {
    key: 'rate',
    header: 'Offer rate',
    align: 'right',
    render: (f) => (f.applied ? `${((f.offer / f.applied) * 100).toFixed(1)}%` : '—'),
    sortValue: (f) => (f.applied ? f.offer / f.applied : null),
  },
]

const AGING_COLUMNS: Column<Aging>[] = [
  { key: 'department', header: 'Department', render: (s) => s.department, sortValue: (s) => s.department },
  { key: 'active', header: 'Active', align: 'right', render: (s) => s.active, sortValue: (s) => s.active },
  {
    key: 'median',
    header: 'Median days',
    align: 'right',
    render: (s) => <span className={cx((s.median_days_in_stage ?? 0) >= 21 && 'text-crit')}>{s.median_days_in_stage ?? '—'}</span>,
    sortValue: (s) => s.median_days_in_stage,
  },
  { key: 'over', header: '21+ days', align: 'right', render: (s) => s.over_21_days, sortValue: (s) => s.over_21_days },
]

const SOURCE_COLUMNS: Column<SourceCheck>[] = [
  { key: 'check', header: 'Check', render: (c) => c.check },
  { key: 'failing', header: 'Failing', align: 'right', render: (c) => <span className={cx(c.failing > 0 && 'text-crit')}>{c.failing}</span> },
  { key: 'total', header: 'Rows', align: 'right', render: (c) => c.total },
]

const HEALTH_COLUMNS: Column<Health>[] = [
  {
    key: 'label',
    header: 'Check',
    render: (h) => (
      <Link to={`/reconciliation?status=all&rule=${h.rule}`} className="text-accent underline-offset-4 hover:underline">
        {h.label}
      </Link>
    ),
  },
  { key: 'total', header: 'Found', align: 'right', render: (h) => h.total, sortValue: (h) => h.total },
  { key: 'open', header: 'Open', align: 'right', render: (h) => h.open, sortValue: (h) => h.open },
  { key: 'resolved', header: 'Resolved', align: 'right', render: (h) => h.resolved, sortValue: (h) => h.resolved },
  { key: 'bar', header: <span className="sr-only">Progress</span>, render: (h) => <Bar value={h.resolved} max={h.total} tone="bg-ok" />, className: 'w-40 align-middle' },
]

export default function ReportsPage() {
  const query = useApi<Reports>('/reports')
  const r = query.data
  return (
    <div className="space-y-8">
      <PageHeader
        title="Reports"
        meta={
          r &&
          `Median days to offer: ${num(r.offers.median_time_to_offer_offer_log)} by offer log dates, ${num(r.offers.median_time_to_offer_pipeline)} by pipeline dates`
        }
      />
      <QueryState query={query} rows={14}>
        {(r) => {
          const all = r.funnel.find((f) => f.department === 'All')
          const depts = r.funnel.filter((f) => f.department !== 'All')
          const maxStatus = Math.max(...r.offers.by_status.map((x) => x.count))
          return (
            <>
              <div className="grid gap-8 xl:grid-cols-2">
                {all && (
                  <Section title="Hiring funnel">
                    <Panel className="space-y-2.5 px-4 py-4">
                      {FUNNEL_STEPS.map(([key, label]) => (
                        <div key={key} className="grid grid-cols-[120px_minmax(0,1fr)_48px] items-center gap-3">
                          <span className={cx(key === 'hired_trusted' && 'text-accent')}>{label}</span>
                          <Bar value={all[key]} max={all.applied} tone={key === 'hired_trusted' ? 'bg-accent' : key === 'hired_reported' ? 'bg-rule-strong' : 'bg-ink'} />
                          <span className="text-right tabular">{all[key]}</span>
                        </div>
                      ))}
                    </Panel>
                  </Section>
                )}
                <Section title="Offer outcomes" aside={`Median ${num(r.offers.median_days_to_close)} days to close`}>
                  <Panel className="space-y-2.5 px-4 py-4">
                    {r.offers.by_status.map((s) => (
                      <div key={s.status} className="grid grid-cols-[120px_minmax(0,1fr)_48px] items-center gap-3">
                        <span>{s.status}</span>
                        <Bar value={s.count} max={maxStatus} />
                        <span className="text-right tabular">{s.count}</span>
                      </div>
                    ))}
                    {r.offers.decline_reasons.length > 0 && (
                      <div className="border-t border-rule pt-2.5 text-ink-2">
                        <span className="text-muted">Decline reasons</span> {r.offers.decline_reasons.map((d) => `${d.reason} ${d.count}`).join(' · ')}
                      </div>
                    )}
                  </Panel>
                </Section>
              </div>

              <Section title="Funnel by department">
                <Panel>
                  <DataTable columns={FUNNEL_COLUMNS} rows={depts} rowKey={(f) => f.department} />
                </Panel>
              </Section>

              <div className="grid gap-8 xl:grid-cols-2">
                <Section title="Time in current stage">
                  <Panel>
                    <DataTable columns={AGING_COLUMNS} rows={r.stage_aging} rowKey={(s) => s.department} initialSort={{ key: 'median', dir: 'desc' }} />
                  </Panel>
                </Section>
                <Section title="Exit reasons recorded">
                  <Panel className="divide-y divide-rule">
                    {r.reasons.map((g) => (
                      <div key={g.disposition} className="px-4 py-3">
                        <div className="flex items-baseline justify-between">
                          <span className="font-medium">{g.disposition}</span>
                          <span className={cx('tabular', g.missing / Math.max(g.total, 1) > 0.5 ? 'text-crit' : 'text-muted')}>
                            {g.missing} of {g.total} missing
                          </span>
                        </div>
                        <div className="mt-2">
                          <Bar value={g.total - g.missing} max={g.total} />
                        </div>
                        {g.by_reason.length > 0 && <p className="mt-2 text-ink-2">{g.by_reason.map((b) => `${b.reason} ${b.count}`).join(' · ')}</p>}
                      </div>
                    ))}
                  </Panel>
                </Section>
              </div>

              <div className="grid gap-8 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
                <Section title="Reconciliation progress">
                  <Panel>
                    <DataTable columns={HEALTH_COLUMNS} rows={r.data_health} rowKey={(h) => h.rule} />
                  </Panel>
                </Section>
                <Section title="Source file checks">
                  <Panel>
                    <DataTable columns={SOURCE_COLUMNS} rows={r.source_checks} rowKey={(c) => c.check} />
                  </Panel>
                </Section>
              </div>
            </>
          )
        }}
      </QueryState>
    </div>
  )
}
