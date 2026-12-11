import { useSearchParams } from 'react-router'
import { toQuery } from '../api'
import { Empty, MaskedValue, PageHeader, Panel, QueryState, SearchInput, Section, Select } from '../components/ui'
import { cx, td, tdNum, th, thNum } from '../components/styles'
import { date, money } from '../format'
import type { People } from '../types'
import { useApi, useMeta } from '../hooks'

const EVENT_TYPES = ['Hire', 'Termination', 'Transfer', 'Promotion', 'Leave of Absence']

export default function PeoplePage() {
  const [params, setParams] = useSearchParams()
  const meta = useMeta()
  const filters = {
    q: params.get('q') ?? '',
    department: params.get('department') ?? '',
    level: params.get('level') ?? '',
    location: params.get('location') ?? '',
    manager: params.get('manager') ?? '',
    event_type: params.get('event_type') ?? '',
  }
  const query = useApi<People>(`/people${toQuery(filters)}`, { placeholderData: (prev) => prev })
  const set = (key: string, val: string) => {
    const next = new URLSearchParams(params)
    if (val) next.set(key, val)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const all = (list: string[]) => [['', 'All'] as [string, string], ...list]

  return (
    <div className="space-y-6">
      <PageHeader title="People" lede="Employee events from HR: hires, exits, transfers, promotions, and leave." />
      <QueryState query={query} rows={12}>
        {(data) => (
          <>
            <p className="border-l-2 border-high bg-high-soft px-3 py-2 text-[13px] text-ink">{data.caveat}</p>
            <Section title="Net change by department">
              <Panel className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={th}>Department</th>
                      <th className={thNum}>Hires</th>
                      <th className={thNum}>Exits</th>
                      <th className={thNum}>Transfers in</th>
                      <th className={thNum}>Transfers out</th>
                      <th className={thNum}>Promotions</th>
                      <th className={thNum}>Leaves</th>
                      <th className={thNum}>Net change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.summary.by_department.map((d) => (
                      <tr key={d.department}>
                        <td className={td}>{d.department}</td>
                        <td className={tdNum}>{d.hires}</td>
                        <td className={tdNum}>{d.terminations}</td>
                        <td className={tdNum}>{d.transfers_in}</td>
                        <td className={tdNum}>{d.transfers_out}</td>
                        <td className={tdNum}>{d.promotions}</td>
                        <td className={tdNum}>{d.leaves}</td>
                        <td className={cx(tdNum, 'font-medium', d.net_change < 0 ? 'text-crit' : d.net_change > 0 ? 'text-ok' : '')}>
                          {d.net_change > 0 ? `+${d.net_change}` : d.net_change}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            </Section>

            <Section title="Events" aside={`${data.events.length} events`}>
              <div className="mb-3 flex flex-wrap items-end gap-3">
                <SearchInput label="Search" value={filters.q} onChange={(v) => set('q', v)} placeholder="Name, ID, or role" />
                <Select label="Event" value={filters.event_type} onChange={(e) => set('event_type', e.target.value)} options={all(EVENT_TYPES)} />
                <Select label="Department" value={filters.department} onChange={(e) => set('department', e.target.value)} options={all(meta.data?.departments ?? [])} />
                <Select label="Level" value={filters.level} onChange={(e) => set('level', e.target.value)} options={all(meta.data?.levels ?? [])} />
                <Select label="Location" value={filters.location} onChange={(e) => set('location', e.target.value)} options={all(meta.data?.locations ?? [])} />
                <Select label="Manager" value={filters.manager} onChange={(e) => set('manager', e.target.value)} options={all(meta.data?.managers ?? [])} />
              </div>
              <Panel className="overflow-x-auto">
                {data.events.length === 0 ? (
                  <Empty title="No events match" />
                ) : (
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className={th}>Date</th>
                        <th className={th}>Employee</th>
                        <th className={th}>Event</th>
                        <th className={th}>Team</th>
                        <th className={th}>Manager · location</th>
                        <th className={thNum}>Base salary</th>
                        <th className={th}>Exit reason</th>
                        <th className={thNum}>Tenure (mo)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.events.map((e) => (
                        <tr key={`${e.employee_id}-${e.event_type}-${e.event_date}`}>
                          <td className={cx(td, 'whitespace-nowrap tabular')}>{date(e.event_date)}</td>
                          <td className={td}>
                            {e.employee_name}
                            <div className="font-mono text-[11px] text-muted">{e.employee_id}</div>
                          </td>
                          <td className={td}>
                            {e.event_type}
                            {e.to_department && <div className="text-[12px] text-muted">to {e.to_department}</div>}
                          </td>
                          <td className={td}>
                            {e.department} · {e.level}
                            <div className="text-[12px] text-muted">{e.role}</div>
                          </td>
                          <td className={cx(td, 'whitespace-nowrap')}>
                            {e.manager}
                            <div className="text-[12px] text-muted">{e.location}</div>
                          </td>
                          <td className={tdNum}>
                            <MaskedValue field="base_salary_usd" masked={e.masked}>{money(e.base_salary_usd)}</MaskedValue>
                          </td>
                          <td className={td}>
                            <MaskedValue field="termination_reason" masked={e.masked}>{e.termination_reason ?? '—'}</MaskedValue>
                          </td>
                          <td className={tdNum}>
                            <MaskedValue field="tenure_months" masked={e.masked}>{e.tenure_months ?? '—'}</MaskedValue>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Panel>
            </Section>
          </>
        )}
      </QueryState>
    </div>
  )
}
