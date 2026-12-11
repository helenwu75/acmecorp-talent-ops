import { useSearchParams } from 'react-router'
import { toQuery } from '../api'
import { MonthlyBars } from '../components/charts'
import { DataTable, Empty, Hint, MaskedValue, PageHeader, Panel, QueryState, SearchInput, Section, Select, Stats, type Column } from '../components/ui'
import { date, money, num } from '../format'
import type { People, PersonEvent } from '../types'
import { useApi, useMeta } from '../hooks'

const EVENT_TYPES = ['Hire', 'Termination', 'Transfer', 'Promotion', 'Leave of Absence']

type DeptRow = People['summary']['by_department'][number]

function deptColumns(rows: DeptRow[]): Column<DeptRow>[] {
  const sum = (k: keyof Omit<DeptRow, 'department'>) => rows.reduce((n, r) => n + r[k], 0)
  const numCol = (key: keyof Omit<DeptRow, 'department'>, header: string): Column<DeptRow> => ({
    key,
    header,
    align: 'right',
    render: (r) => num(r[key]),
    sortValue: (r) => r[key],
    footer: num(sum(key)),
  })
  const net = sum('net_change')
  return [
    { key: 'department', header: 'Department', render: (r) => r.department, sortValue: (r) => r.department, footer: 'Total' },
    numCol('hires', 'Hires'),
    numCol('terminations', 'Exits'),
    numCol('transfers_in', 'Transfers in'),
    numCol('transfers_out', 'Transfers out'),
    numCol('promotions', 'Promotions'),
    numCol('leaves', 'Leaves'),
    {
      key: 'net_change',
      header: 'Net change',
      align: 'right',
      render: (r) => (r.net_change > 0 ? `+${r.net_change}` : r.net_change),
      sortValue: (r) => r.net_change,
      footer: net > 0 ? `+${net}` : net,
    },
  ]
}

const EVENT_COLUMNS: Column<PersonEvent>[] = [
  { key: 'date', header: 'Date', render: (e) => date(e.event_date), sortValue: (e) => e.event_date, className: 'whitespace-nowrap tabular' },
  { key: 'name', header: 'Employee', render: (e) => e.employee_name, sortValue: (e) => e.employee_name, className: 'whitespace-nowrap' },
  { key: 'id', header: 'ID', render: (e) => <span className="font-mono text-[12px] text-muted">{e.employee_id}</span>, sortValue: (e) => e.employee_id },
  {
    key: 'event',
    header: 'Event',
    render: (e) => (e.to_department ? `${e.event_type} to ${e.to_department}` : e.event_type),
    sortValue: (e) => e.event_type,
    className: 'whitespace-nowrap',
  },
  { key: 'department', header: 'Department', render: (e) => e.department, sortValue: (e) => e.department, className: 'whitespace-nowrap' },
  { key: 'level', header: 'Level', render: (e) => e.level, sortValue: (e) => e.level },
  { key: 'role', header: 'Role', render: (e) => e.role, sortValue: (e) => e.role },
  { key: 'manager', header: 'Manager', render: (e) => e.manager, sortValue: (e) => e.manager, className: 'whitespace-nowrap' },
  { key: 'location', header: 'Location', render: (e) => e.location, sortValue: (e) => e.location, className: 'whitespace-nowrap' },
  {
    key: 'salary',
    header: 'Base salary',
    align: 'right',
    render: (e) => (
      <MaskedValue field="base_salary_usd" masked={e.masked}>
        {money(e.base_salary_usd)}
      </MaskedValue>
    ),
    sortValue: (e) => e.base_salary_usd,
  },
  {
    key: 'reason',
    header: 'Exit reason',
    render: (e) => (
      <MaskedValue field="termination_reason" masked={e.masked}>
        {e.termination_reason ?? '—'}
      </MaskedValue>
    ),
  },
  {
    key: 'tenure',
    header: 'Tenure (mo)',
    align: 'right',
    render: (e) => (
      <MaskedValue field="tenure_months" masked={e.masked}>
        {e.tenure_months ?? '—'}
      </MaskedValue>
    ),
    sortValue: (e) => e.tenure_months,
  },
]

function byMonth(events: PersonEvent[]) {
  const months = new Map<string, [number, number]>()
  for (const e of [...events].sort((a, b) => a.event_date.localeCompare(b.event_date))) {
    const key = e.event_date.slice(0, 7)
    const m = months.get(key) ?? [0, 0]
    if (e.event_type === 'Hire') m[0] += 1
    if (e.event_type === 'Termination') m[1] += 1
    months.set(key, m)
  }
  return [...months].map(([key, values]) => ({
    label: new Date(`${key}-01T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
    values,
  }))
}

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
  const s = query.data?.summary.by_department

  return (
    <div className="space-y-8">
      <PageHeader
        title="People"
        meta={
          query.data &&
          s && (
            <Stats
              items={[
                [<Hint key="events" hint={query.data.caveat}>{num(query.data.events.length)}</Hint>, 'HR events'],
                [num(s.reduce((n, r) => n + r.hires, 0)), 'hires'],
                [num(s.reduce((n, r) => n + r.terminations, 0)), 'exits'],
              ]}
            />
          )
        }
      />
      <QueryState query={query} rows={12}>
        {(data) => (
          <>
            <Section title="Hires and exits by month">
              <Panel className="px-4 py-4">
                <MonthlyBars
                  months={byMonth(data.events)}
                  series={[
                    { label: 'Hires', tone: 'bg-accent' },
                    { label: 'Exits', tone: 'bg-control' },
                  ]}
                />
              </Panel>
            </Section>

            <Section title="Net change by department">
              <Panel>
                <DataTable columns={deptColumns(data.summary.by_department)} rows={data.summary.by_department} rowKey={(r) => r.department} />
              </Panel>
            </Section>

            <Section title="Events">
              <div className="mb-3 flex flex-wrap items-end gap-3">
                <SearchInput label="Search" value={filters.q} onChange={(v) => set('q', v)} placeholder="Name, ID, or role" />
                <Select label="Event" value={filters.event_type} onChange={(e) => set('event_type', e.target.value)} options={all(EVENT_TYPES)} />
                <Select label="Department" value={filters.department} onChange={(e) => set('department', e.target.value)} options={all(meta.data?.departments ?? [])} />
                <Select label="Level" value={filters.level} onChange={(e) => set('level', e.target.value)} options={all(meta.data?.levels ?? [])} />
                <Select label="Location" value={filters.location} onChange={(e) => set('location', e.target.value)} options={all(meta.data?.locations ?? [])} />
                <Select label="Manager" value={filters.manager} onChange={(e) => set('manager', e.target.value)} options={all(meta.data?.managers ?? [])} />
              </div>
              <Panel>
                {data.events.length === 0 ? (
                  <Empty title="No events match" />
                ) : (
                  <DataTable columns={EVENT_COLUMNS} rows={data.events} rowKey={(e) => `${e.employee_id}-${e.event_type}-${e.event_date}`} initialSort={{ key: 'date', dir: 'desc' }} />
                )}
              </Panel>
            </Section>
          </>
        )}
      </QueryState>
    </div>
  )
}
