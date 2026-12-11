import { Link, useSearchParams } from 'react-router'
import { download, toQuery } from '../api'
import { Button, DataTable, Empty, OutcomeLabel, PageHeader, Panel, QueryState, SearchInput, Select, Toggle, type Column } from '../components/ui'
import { cx } from '../components/styles'
import { date, num } from '../format'
import type { CandidateSummary } from '../types'
import { useApi, useMeta, useViewer } from '../hooks'

const STAGES = ['Applied', 'Phone Screen', 'Technical/Assessment', 'Hiring Manager Interview', 'Final Round', 'Offer Extended', 'Offer Accepted', 'Rejected', 'Withdrew']
const OUTCOMES = ['Active', 'Hired', 'Unverified', 'Declined', 'Negotiating', 'Rejected', 'Withdrew']
const SOURCES = ['Referral', 'Agency', 'Job Board', 'Careers Page', 'LinkedIn', 'University']

const COLUMNS: Column<CandidateSummary>[] = [
  {
    key: 'name',
    header: 'Candidate',
    render: (c) => (
      <Link to={`/candidates/${c.candidate_id}`} className="text-accent underline-offset-4 hover:underline">
        {c.candidate_name}
      </Link>
    ),
    sortValue: (c) => c.candidate_name,
    className: 'whitespace-nowrap',
  },
  { key: 'id', header: 'ID', render: (c) => <span className="font-mono text-[12px] text-muted">{c.candidate_id}</span>, sortValue: (c) => c.candidate_id },
  { key: 'role', header: 'Role', render: (c) => c.role, sortValue: (c) => c.role },
  { key: 'department', header: 'Department', render: (c) => c.department, sortValue: (c) => c.department, className: 'whitespace-nowrap' },
  { key: 'level', header: 'Level', render: (c) => c.level, sortValue: (c) => c.level },
  { key: 'manager', header: 'Hiring manager', render: (c) => c.hiring_manager, sortValue: (c) => c.hiring_manager, className: 'whitespace-nowrap' },
  { key: 'stage', header: 'Pipeline stage', render: (c) => c.current_stage, sortValue: (c) => c.current_stage, className: 'whitespace-nowrap' },
  {
    key: 'outcome',
    header: 'Outcome',
    hint: 'From the offer log and saved decisions',
    render: (c) => <OutcomeLabel status={c.trusted_status} />,
    sortValue: (c) => c.trusted_status,
  },
  {
    key: 'days',
    header: 'Days in stage',
    align: 'right',
    render: (c) => (c.disposition === 'Active' ? c.days_in_current_stage : '—'),
    sortValue: (c) => (c.disposition === 'Active' ? c.days_in_current_stage : null),
  },
  { key: 'applied', header: 'Applied', render: (c) => date(c.applied_date), sortValue: (c) => c.applied_date, className: 'whitespace-nowrap tabular' },
  {
    key: 'issues',
    header: 'Issues',
    align: 'right',
    render: (c) => <span className={cx(c.open_issue_count > 0 ? 'text-crit' : 'text-muted')}>{c.open_issue_count}</span>,
    sortValue: (c) => c.open_issue_count,
  },
]

export default function CandidatesPage() {
  const [params, setParams] = useSearchParams()
  const meta = useMeta()
  const viewer = useViewer()
  const filters = {
    q: params.get('q') ?? '',
    department: params.get('department') ?? '',
    level: params.get('level') ?? '',
    stage: params.get('stage') ?? '',
    trusted_status: params.get('trusted_status') ?? '',
    manager: params.get('manager') ?? '',
    source: params.get('source') ?? '',
    has_issues: params.get('has_issues') ?? '',
  }
  const waiting = params.get('waiting') === '21'
  const query = useApi<CandidateSummary[]>(`/candidates${toQuery(filters)}`, { placeholderData: (prev) => prev })
  const set = (key: string, val: string) => {
    const next = new URLSearchParams(params)
    if (val) next.set(key, val)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const all = (list: string[]) => [['', 'All'] as [string, string], ...list]
  const rows = (query.data ?? []).filter((c) => !waiting || (c.disposition === 'Active' && c.days_in_current_stage >= 21))

  return (
    <div className="space-y-5">
      <PageHeader
        title="Candidates"
        meta={query.data && `${num(rows.length)} candidates`}
        actions={<Button onClick={() => void download(`/candidates.csv${toQuery(filters)}`, viewer, 'candidates.csv')}>Export CSV</Button>}
      />
      <div className="flex flex-wrap items-end gap-3">
        <SearchInput label="Search" value={filters.q} onChange={(v) => set('q', v)} placeholder="Name, ID, or role" />
        <Select label="Department" value={filters.department} onChange={(e) => set('department', e.target.value)} options={all(meta.data?.departments ?? [])} />
        <Select label="Level" value={filters.level} onChange={(e) => set('level', e.target.value)} options={all(meta.data?.levels ?? [])} />
        <Select label="Pipeline stage" value={filters.stage} onChange={(e) => set('stage', e.target.value)} options={all(STAGES)} />
        <Select label="Outcome" value={filters.trusted_status} onChange={(e) => set('trusted_status', e.target.value)} options={all(OUTCOMES)} />
        <Select label="Hiring manager" value={filters.manager} onChange={(e) => set('manager', e.target.value)} options={all(meta.data?.managers ?? [])} />
        <Select label="Source" value={filters.source} onChange={(e) => set('source', e.target.value)} options={all(SOURCES)} />
        <Toggle label="Has open issues" checked={filters.has_issues === 'true'} onChange={(v) => set('has_issues', v ? 'true' : '')} />
        <Toggle label="21+ days in stage" checked={waiting} onChange={(v) => set('waiting', v ? '21' : '')} />
      </div>
      <Panel>
        <QueryState query={query} rows={12}>
          {() => (rows.length === 0 ? <Empty title="No candidates match" /> : <DataTable columns={COLUMNS} rows={rows} rowKey={(c) => c.candidate_id} />)}
        </QueryState>
      </Panel>
    </div>
  )
}
