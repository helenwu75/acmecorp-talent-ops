import { Link } from 'react-router'
import { PageHeader, Panel, QueryState, Section, Stat } from '../components/ui'
import { cx, td, tdNum, th, thNum } from '../components/styles'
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
  ['hired_reported', 'Hired (pipeline)'],
  ['hired_trusted', 'Hired (records)'],
] as const

function Bar({ value, max, tone = 'bg-ink' }: { value: number; max: number; tone?: string }) {
  return (
    <div className="h-2 w-full bg-sunk" aria-hidden>
      <div className={cx('h-full', tone)} style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </div>
  )
}

export default function ReportsPage() {
  const query = useApi<Reports>('/reports')
  return (
    <div className="space-y-7">
      <PageHeader title="Reports" lede="Funnel, speed, offer outcomes, and how complete the underlying records are." />
      <QueryState query={query} rows={14}>
        {(r) => {
          const all = r.funnel.find((f) => f.department === 'All')
          const depts = r.funnel.filter((f) => f.department !== 'All')
          return (
            <>
              <Panel className="grid grid-cols-2 md:grid-cols-4 md:divide-x md:divide-rule">
                <Stat label="Hires reported by pipeline" value={num(r.hires.reported)} />
                <Stat label="Hires supported by records" value={num(r.hires.trusted)} tone="accent" />
                <Stat label="Starts confirmed in HR" value={num(r.hires.hr_confirmed)} tone={r.hires.hr_confirmed === 0 ? 'crit' : 'neutral'} />
                <Stat
                  label="Median days to offer"
                  value={`${num(r.offers.median_time_to_offer_offer_log)}`}
                  sub={`Pipeline dates say ${num(r.offers.median_time_to_offer_pipeline)}; offer log dates say ${num(r.offers.median_time_to_offer_offer_log)}`}
                />
              </Panel>

              {all && (
                <Section title="Hiring funnel, all departments">
                  <Panel className="space-y-2 px-4 py-4">
                    {FUNNEL_STEPS.map(([key, label]) => (
                      <div key={key} className="grid grid-cols-[140px_minmax(0,1fr)_56px] items-center gap-3">
                        <span className={cx('text-[13px]', key === 'hired_trusted' && 'text-accent')}>{label}</span>
                        <Bar value={all[key]} max={all.applied} tone={key === 'hired_trusted' ? 'bg-accent' : key === 'hired_reported' ? 'bg-rule-strong' : 'bg-ink'} />
                        <span className="text-right tabular">{all[key]}</span>
                      </div>
                    ))}
                  </Panel>
                </Section>
              )}

              <Section title="Funnel by department">
                <Panel className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className={th}>Department</th>
                        {FUNNEL_STEPS.map(([k, l]) => (
                          <th key={k} className={thNum}>
                            {l}
                          </th>
                        ))}
                        <th className={thNum}>Offer rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {depts.map((f) => (
                        <tr key={f.department}>
                          <td className={td}>{f.department}</td>
                          {FUNNEL_STEPS.map(([k]) => (
                            <td key={k} className={cx(tdNum, k === 'hired_trusted' && 'text-accent')}>
                              {f[k]}
                            </td>
                          ))}
                          <td className={tdNum}>{f.applied ? `${((f.offer / f.applied) * 100).toFixed(1)}%` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Panel>
              </Section>

              <div className="grid gap-7 xl:grid-cols-2">
                <Section title="Time in current stage, active candidates">
                  <Panel className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr>
                          <th className={th}>Department</th>
                          <th className={thNum}>Active</th>
                          <th className={thNum}>Median days</th>
                          <th className={thNum}>21+ days</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.stage_aging.map((s) => (
                          <tr key={s.department}>
                            <td className={td}>{s.department}</td>
                            <td className={tdNum}>{s.active}</td>
                            <td className={cx(tdNum, (s.median_days_in_stage ?? 0) >= 21 && 'font-medium text-crit')}>{s.median_days_in_stage ?? '—'}</td>
                            <td className={tdNum}>{s.over_21_days}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Panel>
                </Section>

                <Section title="Offer outcomes">
                  <Panel className="px-4 py-4">
                    <div className="space-y-2">
                      {r.offers.by_status.map((s) => (
                        <div key={s.status} className="grid grid-cols-[110px_minmax(0,1fr)_40px] items-center gap-3">
                          <span>{s.status}</span>
                          <Bar value={s.count} max={Math.max(...r.offers.by_status.map((x) => x.count))} />
                          <span className="text-right tabular">{s.count}</span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 text-[12px] text-ink-2">
                      Median {num(r.offers.median_days_to_close)} days from offer to close (offer log).
                      {r.offers.decline_reasons.length > 0 && ` Decline reasons: ${r.offers.decline_reasons.map((d) => `${d.reason} (${d.count})`).join(', ')}.`}
                    </p>
                  </Panel>
                </Section>
              </div>

              <div className="grid gap-7 xl:grid-cols-2">
                <Section title="Exit reasons recorded">
                  <Panel className="divide-y divide-rule">
                    {r.reasons.map((g) => (
                      <div key={g.disposition} className="px-4 py-3">
                        <div className="flex items-baseline justify-between">
                          <span className="font-medium">{g.disposition}</span>
                          <span className={cx('text-[12px]', g.missing / Math.max(g.total, 1) > 0.5 ? 'text-crit' : 'text-muted')}>
                            {g.missing} of {g.total} missing a reason
                          </span>
                        </div>
                        <div className="mt-2 flex h-2 bg-sunk" aria-hidden>
                          <div className="h-full bg-ink" style={{ width: `${((g.total - g.missing) / Math.max(g.total, 1)) * 100}%` }} />
                        </div>
                        {g.by_reason.length > 0 && (
                          <p className="mt-2 text-[12px] text-ink-2">{g.by_reason.map((b) => `${b.reason} ${b.count}`).join(' · ')}</p>
                        )}
                      </div>
                    ))}
                  </Panel>
                </Section>

                <Section title="Source file checks">
                  <Panel className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr>
                          <th className={th}>Check</th>
                          <th className={thNum}>Failing</th>
                          <th className={thNum}>Rows</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.source_checks.map((c) => (
                          <tr key={c.check}>
                            <td className={td}>{c.check}</td>
                            <td className={cx(tdNum, c.failing > 0 && 'text-crit')}>{c.failing}</td>
                            <td className={tdNum}>{c.total}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Panel>
                </Section>
              </div>

              <Section title="Reconciliation progress">
                <Panel className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className={th}>Check</th>
                        <th className={thNum}>Found</th>
                        <th className={thNum}>Open</th>
                        <th className={thNum}>Resolved</th>
                        <th className={th}>
                          <span className="sr-only">Progress</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.data_health.map((h) => (
                        <tr key={h.rule}>
                          <td className={td}>
                            <Link to={`/reconciliation?status=&rule=${h.rule}`} className="text-accent hover:underline">
                              {h.label}
                            </Link>
                          </td>
                          <td className={tdNum}>{h.total}</td>
                          <td className={tdNum}>{h.open}</td>
                          <td className={tdNum}>{h.resolved}</td>
                          <td className={cx(td, 'w-40')}>
                            <Bar value={h.resolved} max={h.total} tone="bg-ok" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Panel>
              </Section>
            </>
          )
        }}
      </QueryState>
    </div>
  )
}
