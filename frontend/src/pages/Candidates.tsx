import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { download, toQuery } from '../api'
import { Button, DataTable, Empty, ErrorNote, OutcomeLabel, PageHeader, Panel, QueryState, SearchInput, Select, TextInput, Toggle, type Column } from '../components/ui'
import { date, num } from '../format'
import type { CandidateSummary } from '../types'
import { CountButton } from '../components/charts'
import { useApi, useCanResolve, useMeta, useViewer } from '../hooks'
import { useCandidateEdit, type NewCandidate } from '../mutations'

const STAGE_SHORT: Record<string, string> = {
  'Phone Screen': 'Screen',
  'Technical/Assessment': 'Assessment',
  'Hiring Manager Interview': 'HM interview',
  'Final Round': 'Final round',
  'Offer Extended': 'Offer out',
  'Offer Accepted': 'Accepted',
}
const CLOSED = new Set(['Offer Accepted', 'Rejected', 'Withdrew'])

const OUTCOMES = ['Active', 'Hired', 'Unverified', 'Declined', 'Negotiating', 'Rejected', 'Withdrew']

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
  { key: 'role', header: 'Role', render: (c) => c.role, sortValue: (c) => c.role },
  { key: 'department', header: 'Team', render: (c) => `${c.department} ${c.level}`, sortValue: (c) => `${c.department} ${c.level}`, className: 'whitespace-nowrap' },
  { key: 'manager', header: 'Hiring manager', render: (c) => c.hiring_manager, sortValue: (c) => c.hiring_manager, className: 'whitespace-nowrap' },
  { key: 'stage', header: 'Stage', render: (c) => STAGE_SHORT[c.current_stage] ?? c.current_stage, sortValue: (c) => c.current_stage, className: 'whitespace-nowrap' },
  {
    key: 'outcome',
    header: 'Outcome',
    hint: 'Uses the offer log, plus any fixes saved in Reconciliation',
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
    render: (c) => c.open_issue_count,
    sortValue: (c) => c.open_issue_count,
  },
]

function AddCandidate({ onClose }: { onClose: () => void }) {
  const meta = useMeta().data
  const { add } = useCandidateEdit()
  const navigate = useNavigate()
  const [form, setForm] = useState<NewCandidate>({ candidate_name: '', role: '', department: '', level: '', hiring_manager: '', source: '' })
  const set = (key: keyof NewCandidate) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value, ...(key === 'department' ? { level: '' } : {}) }))
  const pick = (list: string[]) => [['', 'Select'] as [string, string], ...list]
  const levels = form.department ? (meta?.plan_levels[form.department] ?? []) : []
  const ready = form.candidate_name.trim() && form.role.trim() && form.department && form.level && form.hiring_manager && form.source
  return (
    <Panel className="space-y-4 px-4 py-4">
      <h2 className="text-[15px] font-medium">New candidate</h2>
      <form
        className="grid max-w-3xl grid-cols-3 items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          add.mutate(form, { onSuccess: (r) => navigate(`/candidates/${r.candidate_id}`) })
        }}
      >
        <TextInput label="Name" value={form.candidate_name} onChange={set('candidate_name')} required />
        <TextInput label="Role" value={form.role} onChange={set('role')} required />
        <Select label="Department" value={form.department} onChange={set('department')} options={pick(meta?.departments ?? [])} required />
        <Select label="Level" value={form.level} onChange={set('level')} options={pick(levels)} required disabled={!form.department} />
        <Select label="Hiring manager" value={form.hiring_manager} onChange={set('hiring_manager')} options={pick(meta?.managers ?? [])} required />
        <Select label="Source" value={form.source} onChange={set('source')} options={pick(meta?.candidate_sources ?? [])} required />
        <div className="col-span-3 flex gap-3">
          <Button type="submit" variant="primary" disabled={!ready || add.isPending}>
            Add candidate
          </Button>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
      {add.isError && <ErrorNote>{add.error.message}</ErrorNote>}
    </Panel>
  )
}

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
  const canEdit = useCanResolve()
  const [adding, setAdding] = useState(false)
  const byStage = useApi<CandidateSummary[]>(`/candidates${toQuery({ ...filters, stage: '' })}`, { placeholderData: (prev) => prev })
  const stageCounts = (meta.data?.stages ?? []).map((st) => [st, (byStage.data ?? []).filter((c) => c.current_stage === st).length] as const)
  const groupMax = (closed: boolean) => Math.max(1, ...stageCounts.filter(([st]) => CLOSED.has(st) === closed).map(([, n]) => n))

  return (
    <div className="space-y-5">
      <PageHeader
        title="Candidates"
        meta={query.data && `${num(rows.length)} candidates`}
        actions={
          <>
            <Button onClick={() => void download(`/candidates.csv${toQuery(filters)}`, viewer, 'candidates.csv')}>Export CSV</Button>
            {canEdit && (
              <Button variant="primary" onClick={() => setAdding(true)} disabled={adding}>
                Add candidate
              </Button>
            )}
          </>
        }
      />
      {adding && <AddCandidate onClose={() => setAdding(false)} />}
      <div className="flex gap-6" aria-label="Candidates by stage">
        {[false, true].map((closed) => (
          <div key={String(closed)} className={closed ? 'flex-[3]' : 'flex-[6]'}>
            <p className="mb-1.5 text-[12px] text-muted">{closed ? 'Closed' : 'In process'}</p>
            <div className="flex gap-2">
              {stageCounts
                .filter(([st]) => CLOSED.has(st) === closed)
                .map(([st, n]) => (
                  <CountButton key={st} label={STAGE_SHORT[st] ?? st} value={n} max={groupMax(closed)} active={filters.stage === st} onClick={() => set('stage', filters.stage === st ? '' : st)} />
                ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <SearchInput label="Search" value={filters.q} onChange={(v) => set('q', v)} placeholder="Name, ID, or role" />
        <Select label="Department" value={filters.department} onChange={(e) => set('department', e.target.value)} options={all(meta.data?.departments ?? [])} />
        <Select label="Level" value={filters.level} onChange={(e) => set('level', e.target.value)} options={all(meta.data?.levels ?? [])} />
        <Select label="Pipeline stage" value={filters.stage} onChange={(e) => set('stage', e.target.value)} options={all(meta.data?.stages ?? [])} />
        <Select label="Outcome" value={filters.trusted_status} onChange={(e) => set('trusted_status', e.target.value)} options={all(OUTCOMES)} />
        <Select label="Hiring manager" value={filters.manager} onChange={(e) => set('manager', e.target.value)} options={all(meta.data?.managers ?? [])} />
        <Select label="Source" value={filters.source} onChange={(e) => set('source', e.target.value)} options={all(meta.data?.candidate_sources ?? [])} />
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
