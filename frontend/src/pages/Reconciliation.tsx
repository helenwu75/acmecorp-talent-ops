import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { toQuery } from '../api'
import IssueDetail from '../components/IssueDetail'
import { Button, Empty, IssueStatusTag, PageHeader, Panel, QueryState, SearchInput, Select, SeverityTag } from '../components/ui'
import { cx, td, th } from '../components/styles'
import { dateTime, ROLE_LABELS, value as fmtValue } from '../format'
import { useReset } from '../mutations'
import type { AuditEvent, IssueList, IssueStatus } from '../types'
import { useApi, useMeta, useViewer } from '../hooks'

const STATUS_TABS: [IssueStatus | '', string][] = [
  ['open', 'Open'],
  ['follow_up', 'Follow-up'],
  ['resolved', 'Resolved'],
  ['dismissed', 'Not an issue'],
  ['', 'All'],
]

function DecisionLog() {
  const audit = useApi<AuditEvent[]>('/audit?limit=200')
  const reset = useReset()
  const { role } = useViewer()
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-3">
        <p className="text-ink-2">Every decision is logged with the role and time. Source files are never edited.</p>
        {role === 'people_ops' && (
          <Button
            onClick={() => {
              if (window.confirm('Clear all decisions and restore the original issue queue?')) reset.mutate()
            }}
            disabled={reset.isPending}
          >
            Reset demo decisions
          </Button>
        )}
      </div>
      <QueryState query={audit}>
        {(events) =>
          events.length === 0 ? (
            <Empty title="No decisions yet">Resolve an issue and it will appear here.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={th}>When</th>
                    <th className={th}>Issue</th>
                    <th className={th}>Decision</th>
                    <th className={th}>Value</th>
                    <th className={th}>Note</th>
                    <th className={th}>Role</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((e) => (
                    <tr key={e.id}>
                      <td className={cx(td, 'whitespace-nowrap')}>{dateTime(e.at)}</td>
                      <td className={td}>
                        <Link to={`/reconciliation/${encodeURIComponent(e.issue_id)}`} className="font-mono text-[12px] text-accent hover:underline">
                          {e.issue_id}
                        </Link>
                      </td>
                      <td className={td}>{e.action.replace('_', ' ')}</td>
                      <td className={cx(td, 'font-mono text-[12px]')}>{e.value == null ? '—' : fmtValue(e.value)}</td>
                      <td className={cx(td, 'max-w-[32ch] text-ink-2')}>{e.note ?? '—'}</td>
                      <td className={cx(td, 'whitespace-nowrap')}>{ROLE_LABELS[e.role] ?? e.role}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </QueryState>
    </Panel>
  )
}

export default function ReconciliationPage() {
  const { issueId } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const meta = useMeta()
  const view = params.get('view') === 'log' ? 'log' : 'issues'
  const status = params.has('status') ? (params.get('status') ?? '') : 'open'
  const filters = {
    status,
    severity: params.get('severity') ?? '',
    category: params.get('category') ?? '',
    rule: params.get('rule') ?? '',
    department: params.get('department') ?? '',
    q: params.get('q') ?? '',
  }
  const list = useApi<IssueList>(`/issues${toQuery(filters)}`, { placeholderData: (prev) => prev })

  const setFilter = (key: string, val: string) => {
    const next = new URLSearchParams(params)
    next.set(key, val)
    if (!val && key !== 'status') next.delete(key)
    setParams(next, { replace: true })
  }
  const search = params.toString() ? `?${params.toString()}` : ''

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reconciliation"
        lede="Records that disagree across the recruiting pipeline, offer log, offer letters, and HR events. Choose the correct value; the decision updates trusted numbers everywhere."
        actions={
          <div role="tablist" aria-label="View" className="flex border border-rule-strong">
            {(['issues', 'log'] as const).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => setFilter('view', v === 'log' ? 'log' : '')}
                className={cx('h-8 px-3 text-[13px]', view === v ? 'bg-ink text-paper' : 'bg-panel text-ink-2 hover:text-ink')}
              >
                {v === 'issues' ? 'Issues' : 'Decision log'}
              </button>
            ))}
          </div>
        }
      />

      {view === 'log' ? (
        <DecisionLog />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <div role="tablist" aria-label="Status" className="flex border border-rule-strong">
              {STATUS_TABS.map(([v, label]) => {
                const count = v && list.data ? list.data.counts.by_status[v] : undefined
                return (
                  <button
                    key={label}
                    role="tab"
                    aria-selected={status === v}
                    onClick={() => setFilter('status', v)}
                    className={cx('h-8 px-3 text-[13px] whitespace-nowrap', status === v ? 'bg-ink text-paper' : 'bg-panel text-ink-2 hover:text-ink')}
                  >
                    {label}
                    {count != null && <span className="ml-1.5 font-mono text-[11px] opacity-70">{count}</span>}
                  </button>
                )
              })}
            </div>
            <Select
              label="Severity"
              value={filters.severity}
              onChange={(e) => setFilter('severity', e.target.value)}
              options={[['', 'All'], 'critical', 'high', 'medium', 'low'].map((o) => (typeof o === 'string' ? [o, o[0].toUpperCase() + o.slice(1)] : o) as [string, string])}
            />
            <Select
              label="Check"
              value={filters.rule}
              onChange={(e) => setFilter('rule', e.target.value)}
              options={[['', 'All checks'], ...(meta.data?.rules ?? []).map((r) => [r.rule, r.label] as [string, string])]}
            />
            <Select
              label="Department"
              value={filters.department}
              onChange={(e) => setFilter('department', e.target.value)}
              options={[['', 'All'], ...(meta.data?.departments ?? [])]}
            />
            <SearchInput label="Search" value={filters.q} onChange={(v) => setFilter('q', v)} placeholder="Name or ID" />
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <Panel className={cx('min-w-0 self-start', issueId && 'max-xl:hidden')}>
              <QueryState query={list}>
                {(data) =>
                  data.issues.length === 0 ? (
                    <Empty title={status === 'open' ? 'No open issues match' : 'No issues match'}>Change the filters to see more.</Empty>
                  ) : (
                    <>
                      <div className="border-b border-rule px-3 py-2 text-[12px] text-muted">{data.issues.length} issues</div>
                      <ul className="max-h-[calc(100vh-260px)] min-h-[320px] overflow-y-auto">
                        {data.issues.map((i) => (
                          <li key={i.id}>
                            <Link
                              to={`/reconciliation/${encodeURIComponent(i.id)}${search}`}
                              aria-current={i.id === issueId ? 'true' : undefined}
                              className={cx(
                                'block border-b border-rule px-3 py-2.5 hover:bg-sunk',
                                i.id === issueId && 'bg-accent-soft shadow-[inset_2px_0_0_var(--color-accent)] hover:bg-accent-soft',
                              )}
                            >
                              <div className="flex items-center gap-2">
                                <SeverityTag severity={i.severity} />
                                <span className="truncate text-[12px] text-muted">{i.rule_label}</span>
                                {i.status !== 'open' && (
                                  <span className="ml-auto">
                                    <IssueStatusTag status={i.status} />
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 truncate font-medium">{i.title}</div>
                              <div className="truncate font-mono text-[11px] text-muted">
                                {i.candidate_name ?? i.entity_id} · {i.entity_id}
                                {i.department && ` · ${i.department}`}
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
                  <button onClick={() => navigate(`/reconciliation${search}`)} className="mb-3 text-[12px] text-muted hover:text-ink xl:hidden">
                    ← Back to list
                  </button>
                  <IssueDetail issueId={issueId} />
                </>
              ) : (
                <Empty title="Select an issue">Each issue shows the conflicting values, where each one came from, and the choices for the correct value.</Empty>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  )
}
