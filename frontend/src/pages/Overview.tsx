import { Link } from 'react-router'
import { Empty, PageHeader, Panel, PlanStatusTag, QueryState, Section, SeverityTag, Stat } from '../components/ui'
import { cx, td, tdNum, th, thNum } from '../components/styles'
import { date, DRIVER_LABELS, num, ratio } from '../format'
import type { Overview } from '../types'
import { useApi } from '../hooks'

export default function OverviewPage() {
  const query = useApi<Overview>('/overview')
  return (
    <div className="space-y-7">
      <PageHeader title="Overview" lede="What needs a decision today, and how far reported hiring numbers are from what the records support." />
      <QueryState query={query} rows={12}>
        {(o) => {
          const k = o.kpis
          const openTotal = k.open_issues.critical + k.open_issues.high + k.open_issues.medium + k.open_issues.low
          return (
            <>
              <Panel className="grid grid-cols-2 divide-rule max-md:[&>*:nth-child(n+3)]:border-t max-md:[&>*:nth-child(n+3)]:border-rule md:grid-cols-4 md:divide-x">
                <Stat label="Hires reported by pipeline" value={num(k.reported_hires)} sub="Recruiting pipeline status" />
                <Stat
                  label="Hires supported by records"
                  value={num(k.trusted_hires)}
                  tone="accent"
                  sub={`${num(k.reported_hires - k.trusted_hires)} unverified until resolved`}
                />
                <Stat label="Starts confirmed in HR" value={num(k.hr_confirmed_starts)} tone={k.hr_confirmed_starts === 0 ? 'crit' : 'neutral'} sub="Accepted offers linked to an HR hire" />
                <Stat label="Open seats past target" value={`${num(k.overdue_seats)} / ${num(k.open_seats)}`} tone="high" sub={`${num(k.active_candidates)} active candidates`} />
              </Panel>

              <div className="grid gap-7 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
                <Section
                  title="Needs a decision"
                  aside={
                    <Link to="/reconciliation" className="text-accent hover:underline">
                      {num(openTotal)} open · {num(k.open_issues.critical)} critical →
                    </Link>
                  }
                >
                  <Panel>
                    {o.top_issues.length === 0 ? (
                      <Empty title="No open issues" />
                    ) : (
                      <ul>
                        {o.top_issues.map((i) => (
                          <li key={i.id} className="border-b border-rule last:border-b-0">
                            <Link to={`/reconciliation/${encodeURIComponent(i.id)}`} className="flex items-start gap-3 px-4 py-3 hover:bg-sunk">
                              <SeverityTag severity={i.severity} />
                              <div className="min-w-0">
                                <div className="font-medium">{i.title}</div>
                                <div className="truncate font-mono text-[11px] text-muted">
                                  {i.candidate_name ?? i.entity_id} · {i.rule_label}
                                </div>
                              </div>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                </Section>

                <Section title="Upcoming starts" aside={`${o.upcoming_starts.length} accepted`}>
                  <Panel className="overflow-x-auto">
                    {o.upcoming_starts.length === 0 ? (
                      <Empty title="No upcoming starts" />
                    ) : (
                      <table className="w-full">
                        <thead>
                          <tr>
                            <th className={th}>Start</th>
                            <th className={th}>Candidate</th>
                            <th className={th}>Role</th>
                          </tr>
                        </thead>
                        <tbody>
                          {o.upcoming_starts.slice(0, 8).map((s) => (
                            <tr key={s.candidate_id}>
                              <td className={cx(td, 'whitespace-nowrap tabular')}>{date(s.start_date)}</td>
                              <td className={td}>
                                <Link to={`/candidates/${s.candidate_id}`} className="text-accent hover:underline">
                                  {s.candidate_name}
                                </Link>
                              </td>
                              <td className={cx(td, 'text-ink-2')}>
                                {s.department} · {s.level}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </Panel>
                </Section>
              </div>

              <div className="grid gap-7 xl:grid-cols-2">
                <Section
                  title="Hiring plan risks"
                  aside={
                    <Link to="/hiring-plan" className="text-accent hover:underline">
                      Hiring plan →
                    </Link>
                  }
                >
                  <Panel className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr>
                          <th className={th}>Team</th>
                          <th className={thNum}>Open</th>
                          <th className={thNum}>Coverage</th>
                          <th className={th}>Why</th>
                        </tr>
                      </thead>
                      <tbody>
                        {o.plan_risks.map((r) => (
                          <tr key={`${r.department}-${r.level}`}>
                            <td className={td}>
                              <div className="flex items-center gap-2 whitespace-nowrap">
                                {r.department} {r.level} <PlanStatusTag status={r.status} />
                              </div>
                            </td>
                            <td className={tdNum}>{r.open}</td>
                            <td className={tdNum}>{ratio(r.coverage_ratio)}</td>
                            <td className={cx(td, 'text-ink-2')}>{r.drivers.map((d) => DRIVER_LABELS[d]).join(', ')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Panel>
                </Section>

                <Section title="Candidates waiting 21+ days in stage">
                  <Panel className="overflow-x-auto">
                    {o.stuck_candidates.length === 0 ? (
                      <Empty title="No candidates waiting 21+ days" />
                    ) : (
                      <table className="w-full">
                        <thead>
                          <tr>
                            <th className={th}>Candidate</th>
                            <th className={th}>Stage</th>
                            <th className={thNum}>Days</th>
                          </tr>
                        </thead>
                        <tbody>
                          {o.stuck_candidates.map((c) => (
                            <tr key={c.candidate_id}>
                              <td className={td}>
                                <Link to={`/candidates/${c.candidate_id}`} className="text-accent hover:underline">
                                  {c.candidate_name}
                                </Link>
                                <div className="text-[12px] text-muted">
                                  {c.department} {c.level} · {c.hiring_manager}
                                </div>
                              </td>
                              <td className={td}>{c.current_stage}</td>
                              <td className={tdNum}>{c.days_in_current_stage}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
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
