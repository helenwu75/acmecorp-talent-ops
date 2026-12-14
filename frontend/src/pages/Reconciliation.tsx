import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { download, toQuery } from '../api'
import IssueDetail from '../components/IssueDetail'
import { Button, DataTable, Empty, IssueStatusLabel, PageHeader, Panel, QueryState, SearchInput, Select, SeverityLabel, Stats, Tabs, type Column } from '../components/ui'
import { cx } from '../components/styles'
import { ACTION_LABELS, dateTime, num, OPTION_NAMES, ROLE_LABELS, value as fmtValue } from '../format'
import { useBulkResolve, useReset } from '../mutations'
import type { AuditEvent, Issue, IssueList, IssueStatus, IssueSummary } from '../types'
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

type SavedView = {
  id: string
  name: string
  params: Record<string, string>
  builtin?: boolean
}

const BUILTIN_VIEWS: SavedView[] = [
  { id: 'builtin-critical', name: 'Critical only', params: { severity: 'critical' }, builtin: true },
  { id: 'builtin-offers', name: 'Offer conflicts', params: { rule: 'OFFER_STATUS_CONFLICT' }, builtin: true },
  { id: 'builtin-hr', name: 'HR handoff gaps', params: { rule: 'ACCEPTED_NOT_IN_HR' }, builtin: true },
]

const SAVED_VIEWS_KEY = 'acmecorp.reconciliation.savedViews'

function loadCustomViews(): SavedView[] {
  try {
    const raw = window.localStorage.getItem(SAVED_VIEWS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function buildCriticalDigest(issues: IssueSummary[], asOfDate?: string): string {
  const urgent = issues.filter((i) => i.status === 'open' && (i.severity === 'critical' || i.severity === 'high'))
  const critCount = urgent.filter((i) => i.severity === 'critical').length
  const highCount = urgent.filter((i) => i.severity === 'high').length
  const byRule = new Map<string, { label: string; count: number; samples: string[] }>()
  for (const item of urgent) {
    const entry = byRule.get(item.rule) ?? { label: item.rule_label, count: 0, samples: [] }
    entry.count += 1
    if (entry.samples.length < 3) {
      entry.samples.push(item.candidate_name ? `${item.candidate_name} (${item.entity_id})` : item.entity_id)
    }
    byRule.set(item.rule, entry)
  }
  const lines = [
    `*AcmeCorp Talent Ops — Reconciliation Digest*${asOfDate ? ` (as of ${asOfDate})` : ''}`,
    `Open urgent issues: *${critCount} critical*, *${highCount} high* (${urgent.length} total)`,
    '',
    ...[...byRule.values()].map(
      (g) => `• ${g.label}: ${g.count} (${g.samples.join(', ')}${g.count > g.samples.length ? `, +${g.count - g.samples.length} more` : ''})`,
    ),
  ]
  return lines.join('\n')
}

function BulkResolve({ rule }: { rule: string }) {
  const list = useApi<IssueList>(`/issues?status=open&rule=${rule}`)
  const firstId = list.data?.issues[0]?.id ?? ''
  const first = useApi<Issue>(`/issues/${encodeURIComponent(firstId)}`, { enabled: firstId !== '' })
  const bulk = useBulkResolve()
  const [choice, setChoice] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const issues = list.data?.issues ?? []
  const count = issues.length
  if (!first.data || count < 2) return bulk.isSuccess ? <p className="text-[13px] text-ok">{num(bulk.data.resolved)} resolved</p> : null
  const options = first.data.options.map((o) => [o.id, OPTION_NAMES[o.id] ?? o.label] as [string, string])
  const chosen = options.find(([id]) => id === choice)?.[1]
  return (
    <div className="space-y-3 border border-rule bg-panel px-3.5 py-3">
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label={`All ${count} open in this check`}
          value={choice}
          onChange={(e) => {
            setChoice(e.target.value)
            setPreviewOpen(false)
          }}
          options={[['', 'Choose value'], ...options]}
        />
        <Button variant="primary" disabled={!choice || bulk.isPending} onClick={() => setPreviewOpen(true)}>
          Preview changes
        </Button>
        {bulk.isError && <span className="text-[13px] text-crit">{bulk.error.message}</span>}
      </div>
      {previewOpen && choice && (
        <div className="space-y-2.5 border-t border-rule pt-3 text-[13px]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-medium">
              Resolve {num(count)} open issues with “{chosen}”
            </span>
            <span className="text-[12px] text-muted">Each change is logged individually in the decision log</span>
          </div>
          <ul className="grid gap-1 text-[12px] text-ink-2 sm:grid-cols-2">
            {issues.slice(0, 6).map((item) => (
              <li key={item.id} className="truncate">
                <span className="font-mono text-muted">{item.entity_id}</span>{' '}
                <span>{item.candidate_name ?? item.title}</span>
              </li>
            ))}
          </ul>
          {count > 6 && <p className="text-[12px] text-muted">and {num(count - 6)} more open issues in this check</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="primary"
              disabled={bulk.isPending}
              onClick={() => {
                bulk.mutate({ rule, option_id: choice }, { onSuccess: () => setPreviewOpen(false) })
              }}
            >
              Confirm and apply to {num(count)}
            </Button>
            <Button onClick={() => setPreviewOpen(false)}>Cancel</Button>
          </div>
        </div>
      )}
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

  const [customViews, setCustomViews] = useState<SavedView[]>(() => loadCustomViews())
  const [digestCopied, setDigestCopied] = useState(false)

  const setFilter = (key: string, val: string) => {
    const next = new URLSearchParams(params)
    if (val) next.set(key, val)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const applySavedView = (v: SavedView) => {
    const next = new URLSearchParams()
    for (const [k, val] of Object.entries(v.params)) {
      if (val) next.set(k, val)
    }
    setParams(next, { replace: true })
  }
  const hasActiveFilters = Boolean(filters.severity || filters.rule || filters.department || filters.q || status !== 'open')
  const saveCurrentView = () => {
    const suggested = [
      filters.severity,
      meta.data?.rules.find((r) => r.rule === filters.rule)?.label,
      filters.department,
      filters.q,
    ]
      .filter(Boolean)
      .join(' ') || 'Custom view'
    const name = window.prompt('Name this saved view', suggested)?.trim()
    if (!name) return
    const saved: SavedView = {
      id: `custom-${Date.now()}`,
      name,
      params: Object.fromEntries(
        Object.entries({
          status: status === 'open' ? '' : status,
          severity: filters.severity,
          rule: filters.rule,
          department: filters.department,
          q: filters.q,
        }).filter(([, val]) => val !== ''),
      ),
    }
    const next = [...customViews, saved]
    setCustomViews(next)
    try {
      window.localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(next))
    } catch {
      // ignore storage quota errors
    }
  }
  const removeSavedView = (id: string) => {
    const next = customViews.filter((v) => v.id !== id)
    setCustomViews(next)
    try {
      window.localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(next))
    } catch {
      // ignore storage quota errors
    }
  }
  const copyDigest = async () => {
    const text = buildCriticalDigest(open.data?.issues ?? [], meta.data?.as_of_date)
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // fallback if clipboard API unavailable
    }
    setDigestCopied(true)
    window.setTimeout(() => setDigestCopied(false), 2500)
  }
  const allViews = [...BUILTIN_VIEWS, ...customViews]
  const search = params.toString() ? `?${params.toString()}` : ''
  const sev = open.data?.counts.open_by_severity

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reconciliation"
        meta={sev && <Stats items={[[num(open.data?.counts.by_status.open), 'open'], [num(sev.critical), 'critical'], [num(sev.high), 'high']]} />}
        actions={
          <>
            <Button onClick={() => void copyDigest()} disabled={!open.data}>
              {digestCopied ? 'Digest copied' : 'Copy digest'}
            </Button>
            <Button onClick={() => void download(`/issues.csv${toQuery(filters)}`, viewer, 'issues.csv')}>Export CSV</Button>
          </>
        }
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
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="text-muted">Views</span>
            {allViews.map((v) => {
              const active =
                (v.params.status ?? '') === (status === 'open' ? '' : status) &&
                (v.params.severity ?? '') === filters.severity &&
                (v.params.rule ?? '') === filters.rule &&
                (v.params.department ?? '') === filters.department &&
                (v.params.q ?? '') === filters.q
              return (
                <span key={v.id} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => applySavedView(v)}
                    aria-pressed={active}
                    className={cx(
                      'border px-2 py-0.5 transition-colors hover:border-ink',
                      active ? 'border-accent bg-accent-soft text-ink' : 'border-rule bg-panel text-ink-2',
                    )}
                  >
                    {v.name}
                  </button>
                  {!v.builtin && (
                    <button
                      type="button"
                      onClick={() => removeSavedView(v.id)}
                      aria-label={`Delete ${v.name}`}
                      className="border border-l-0 border-rule bg-panel px-1.5 py-0.5 text-muted hover:text-ink"
                    >
                      ×
                    </button>
                  )}
                </span>
              )
            })}
            {hasActiveFilters && (
              <>
                <button
                  type="button"
                  onClick={saveCurrentView}
                  className="border border-dashed border-rule-strong px-2 py-0.5 text-ink-2 hover:border-ink hover:text-ink"
                >
                  Save view
                </button>
                <button
                  type="button"
                  onClick={() => setParams(new URLSearchParams(), { replace: true })}
                  className="px-1.5 py-0.5 text-muted hover:text-ink"
                >
                  Clear
                </button>
              </>
            )}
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
