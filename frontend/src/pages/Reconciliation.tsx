import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { download, toQuery } from '../api'
import IssueDetail from '../components/IssueDetail'
import { Button, DataTable, Empty, IssueStatusLabel, PageHeader, Panel, QueryState, SearchInput, Select, SeverityLabel, Stats, Tabs, type Column } from '../components/ui'
import { cx } from '../components/styles'
import { ACTION_LABELS, dateTime, num, OPTION_NAMES, ROLE_LABELS, value as fmtValue } from '../format'
import { useBulkResolve, useReset } from '../mutations'
import type { AuditEvent, Issue, IssueList, IssueStatus } from '../types'
import { useApi, useCanResolve, useMeta, useViewer } from '../hooks'

const STATUS_TABS: { value: IssueStatus | 'all'; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Not an issue' },
  { value: 'all', label: 'All' },
]

const LOG_COLUMNS: Column<AuditEvent>[] = [
  { key: 'at', header: 'When', render: (e) => dateTime(e.at), className: 'whitespace-nowrap' },
  {
    key: 'issue',
    header: 'Issue',
    render: (e) => (
      <Link
        to={e.action === 'source_uploaded' ? '/sources' : e.action.startsWith('candidate_') ? `/candidates/${encodeURIComponent(e.issue_id)}` : `/reconciliation/${encodeURIComponent(e.issue_id)}`}
        className="font-mono text-[12px] text-accent underline-offset-4 hover:underline"
      >
        {e.issue_id}
      </Link>
    ),
  },
  { key: 'action', header: 'Decision', render: (e) => ACTION_LABELS[e.action], className: 'whitespace-nowrap' },
  {
    key: 'value',
    header: 'Value',
    render: (e) => <span className="font-mono text-[12px]">{e.value == null ? '—' : e.action === 'source_uploaded' ? String(e.value).slice(0, 12) : fmtValue(e.value)}</span>,
  },
  { key: 'note', header: 'Note', render: (e) => e.note ?? '—', className: 'max-w-[36ch] text-ink-2' },
  { key: 'role', header: 'Role', render: (e) => ROLE_LABELS[e.role] ?? e.role, className: 'whitespace-nowrap' },
]

function DecisionLog() {
  const audit = useApi<AuditEvent[]>('/audit?limit=200')
  const reset = useReset()
  const { role } = useViewer()
  return (
    <div className="space-y-3">
      {role === 'people_ops' && (
        <div className="flex justify-end">
          <Button
            onClick={() => {
              if (window.confirm('Clear all decisions?')) reset.mutate(false)
            }}
            disabled={reset.isPending}
          >
            Clear decisions
          </Button>
        </div>
      )}
      <Panel>
        <QueryState query={audit}>
          {(events) =>
            events.length === 0 ? <Empty title="No decisions yet" /> : <DataTable columns={LOG_COLUMNS} rows={events} rowKey={(e) => String(e.id)} />
          }
        </QueryState>
      </Panel>
    </div>
  )
}

function BulkResolve({ rule }: { rule: string }) {
  const list = useApi<IssueList>(`/issues?status=open&rule=${rule}`)
  const firstId = list.data?.issues[0]?.id ?? ''
  const first = useApi<Issue>(`/issues/${encodeURIComponent(firstId)}`, { enabled: firstId !== '' })
  const bulk = useBulkResolve()
  const [choice, setChoice] = useState('')
  const count = list.data?.issues.length ?? 0
  if (!first.data || count < 2) return bulk.isSuccess ? <p className="text-[13px] text-ok">{num(bulk.data.resolved)} resolved</p> : null
  const options = first.data.options.map((o) => [o.id, OPTION_NAMES[o.id] ?? o.label] as [string, string])
  const chosen = options.find(([id]) => id === choice)?.[1]
  return (
    <div className="flex flex-wrap items-end gap-3 border border-rule bg-panel px-3 py-2.5">
      <Select label={`All ${count} open in this check`} value={choice} onChange={(e) => setChoice(e.target.value)} options={[['', 'Choose value'], ...options]} />
      <Button
        variant="primary"
        disabled={!choice || bulk.isPending}
        onClick={() => {
          if (window.confirm(`Resolve ${count} issues with “${chosen}”?`)) bulk.mutate({ rule, option_id: choice })
        }}
      >
        Apply to all
      </Button>
      {bulk.isError && <span className="text-[13px] text-crit">{bulk.error.message}</span>}
    </div>
  )
}

export default function ReconciliationPage() {
  const { issueId } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const meta = useMeta()
  const viewer = useViewer()
  const canResolve = useCanResolve()
  const view = params.get('view') === 'log' ? 'log' : 'issues'
  const statusParam = params.get('status') ?? 'open'
  const status = statusParam === '' ? 'all' : statusParam
  const filters = {
    status: status === 'all' ? '' : status,
    severity: params.get('severity') ?? '',
    rule: params.get('rule') ?? '',
    department: params.get('department') ?? '',
    q: params.get('q') ?? '',
  }
  const list = useApi<IssueList>(`/issues${toQuery(filters)}`, { placeholderData: (prev) => prev })
  const open = useApi<IssueList>('/issues?status=open')

  const setFilter = (key: string, val: string) => {
    const next = new URLSearchParams(params)
    if (val) next.set(key, val)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const search = params.toString() ? `?${params.toString()}` : ''
  const sev = open.data?.counts.open_by_severity

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reconciliation"
        meta={sev && <Stats items={[[num(open.data?.counts.by_status.open), 'open'], [num(sev.critical), 'critical'], [num(sev.high), 'high']]} />}
        actions={<Button onClick={() => void download(`/issues.csv${toQuery(filters)}`, viewer, 'issues.csv')}>Export CSV</Button>}
      />
      <Tabs
        label="View"
        value={view}
        onChange={(v) => setFilter('view', v === 'log' ? 'log' : '')}
        items={[
          { value: 'issues', label: 'Issues' },
          { value: 'log', label: 'Decision log' },
        ]}
      />

      {view === 'log' ? (
        <DecisionLog />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <Tabs
              label="Status"
              value={status}
              onChange={(v) => setFilter('status', v === 'open' ? '' : v)}
              items={STATUS_TABS.map((t) => ({ ...t, count: t.value !== 'all' ? list.data?.counts.by_status[t.value] : undefined }))}
            />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Select
              label="Check"
              value={filters.rule}
              onChange={(e) => setFilter('rule', e.target.value)}
              options={[['', 'All checks'], ...(meta.data?.rules ?? []).map((r) => [r.rule, r.label] as [string, string])]}
            />
            <Select
              label="Severity"
              value={filters.severity}
              onChange={(e) => setFilter('severity', e.target.value)}
              options={[
                ['', 'All'],
                ['critical', 'Critical'],
                ['high', 'High'],
                ['medium', 'Medium'],
                ['low', 'Low'],
              ]}
            />
            <Select
              label="Department"
              value={filters.department}
              onChange={(e) => setFilter('department', e.target.value)}
              options={[['', 'All'], ...(meta.data?.departments ?? [])]}
            />
            <SearchInput label="Search" value={filters.q} onChange={(v) => setFilter('q', v)} placeholder="Name or ID" />
          </div>
          {filters.rule && canResolve && status === 'open' && <BulkResolve key={filters.rule} rule={filters.rule} />}

          <div className="grid gap-5 xl:grid-cols-[minmax(0,4fr)_minmax(0,6fr)]">
            <Panel className={cx('min-w-0 self-start', issueId && 'max-xl:hidden')}>
              <QueryState query={list}>
                {(data) =>
                  data.issues.length === 0 ? (
                    <Empty title="No issues match" />
                  ) : (
                    <>
                      <div className="border-b border-rule px-4 py-2 text-[12px] text-muted">{num(data.issues.length)} issues</div>
                      <ul className="max-h-[calc(100vh-300px)] min-h-[320px] overflow-y-auto">
                        {data.issues.map((i) => (
                          <li key={i.id}>
                            <Link
                              to={`/reconciliation/${encodeURIComponent(i.id)}${search}`}
                              aria-current={i.id === issueId ? 'true' : undefined}
                              className={cx(
                                'block border-b border-rule px-4 py-2.5 hover:bg-sunk',
                                i.id === issueId && 'bg-accent-soft shadow-[inset_2px_0_0_var(--color-accent)] hover:bg-accent-soft',
                              )}
                            >
                              <div className="flex items-baseline justify-between gap-3">
                                <span className="truncate font-medium">{i.title}</span>
                                <span className="shrink-0 text-[12px]">
                                  {i.status === 'open' ? <SeverityLabel severity={i.severity} /> : <IssueStatusLabel status={i.status} />}
                                </span>
                              </div>
                              <div className="mt-0.5 flex gap-3 truncate text-[12px] text-muted">
                                <span className="font-mono">{i.entity_id}</span>
                                {i.candidate_name && <span>{i.candidate_name}</span>}
                                <span className="truncate">{i.rule_label}</span>
                              </div>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </>
                  )
                }
              </QueryState>
            </Panel>
            <Panel className={cx('min-w-0 self-start p-5 xl:sticky xl:top-6', !issueId && 'max-xl:hidden')}>
              {issueId ? (
                <>
                  <button onClick={() => navigate(`/reconciliation${search}`)} className="mb-3 text-[13px] text-muted hover:text-ink xl:hidden">
                    ← Issues
                  </button>
                  <IssueDetail issueId={issueId} />
                </>
              ) : (
                <Empty title="Select an issue" />
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  )
}
