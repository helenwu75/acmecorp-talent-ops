import { useState } from 'react'
import { Link } from 'react-router'
import { dateTime, ROLE_LABELS, value as fmtValue } from '../format'
import { useReopen, useResolve, type ResolveBody } from '../mutations'
import type { AuditEvent, Issue } from '../types'
import { useApi, useMeta, useViewer } from '../hooks'
import { Button, IssueStatusTag, MaskedValue, QueryState, SeverityTag, SourceChip } from './ui'
import { cx, td, th } from './styles'

const CUSTOM = '__custom__'

const ACTION_LABELS: Record<AuditEvent['action'], string> = {
  select_option: 'Selected value',
  custom_value: 'Entered value',
  follow_up: 'Marked for follow-up',
  dismiss: 'Marked not an issue',
  reopen: 'Reopened',
}

function History({ events }: { events: AuditEvent[] }) {
  if (events.length === 0) return <p className="text-ink-2">No decisions yet.</p>
  return (
    <ol className="space-y-2">
      {events.map((e) => (
        <li key={e.id} className="border-l-2 border-rule-strong pl-3">
          <div className="text-[13px]">
            <span className="font-medium">{ACTION_LABELS[e.action]}</span>
            {e.value != null && <span className="font-mono text-[12px]"> · {fmtValue(e.value)}</span>}
          </div>
          {e.note && <div className="text-ink-2">“{e.note}”</div>}
          <div className="text-[11px] text-muted">
            {ROLE_LABELS[e.role] ?? e.role} · {dateTime(e.at)}
          </div>
        </li>
      ))}
    </ol>
  )
}

function ResolveForm({ issue }: { issue: Issue }) {
  const resolve = useResolve(issue.id)
  const [choice, setChoice] = useState<string>(issue.suggested_option_id ?? '')
  const [custom, setCustom] = useState('')
  const [note, setNote] = useState('')
  const [noteError, setNoteError] = useState(false)

  const submit = (body: ResolveBody) => resolve.mutate({ ...body, note: note.trim() || undefined })
  const canSave = choice === CUSTOM ? custom.trim() !== '' : choice !== ''

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!canSave) return
        if (choice === CUSTOM) submit({ action: 'custom_value', value: custom.trim() })
        else submit({ action: 'select_option', option_id: choice })
      }}
    >
      <fieldset>
        <legend className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">Correct value</legend>
        <div className="divide-y divide-rule border border-rule">
          {issue.options.map((o) => (
            <label
              key={o.id}
              className={cx('flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-sunk', choice === o.id && 'bg-accent-soft hover:bg-accent-soft')}
            >
              <input type="radio" name="choice" value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} className="mt-0.5 accent-accent" />
              <span className="min-w-0 flex-1">
                <span className="block">{o.label}</span>
                {o.source && <SourceChip source={o.source} />}
              </span>
              {o.id === issue.suggested_option_id && <span className="text-[11px] font-medium whitespace-nowrap text-accent">Suggested</span>}
            </label>
          ))}
          {issue.allows_custom_value && (
            <label className={cx('flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-sunk', choice === CUSTOM && 'bg-accent-soft hover:bg-accent-soft')}>
              <input type="radio" name="choice" value={CUSTOM} checked={choice === CUSTOM} onChange={() => setChoice(CUSTOM)} className="accent-accent" />
              <span className="shrink-0">Other value</span>
              <input
                aria-label="Other value"
                value={custom}
                onFocus={() => setChoice(CUSTOM)}
                onChange={(e) => setCustom(e.target.value)}
                className="h-7 min-w-0 flex-1 border border-rule-strong bg-panel px-2 text-[13px]"
              />
            </label>
          )}
        </div>
        {issue.suggestion_reason && <p className="mt-2 text-[12px] text-ink-2">Suggested because: {issue.suggestion_reason}</p>}
      </fieldset>

      <label className="block">
        <span className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">Note</span>
        <textarea
          value={note}
          onChange={(e) => {
            setNote(e.target.value)
            setNoteError(false)
          }}
          rows={2}
          aria-invalid={noteError}
          aria-describedby={noteError ? 'note-error' : undefined}
          className={cx('mt-1 block w-full border bg-panel px-2 py-1.5 text-[13px]', noteError ? 'border-crit' : 'border-rule-strong')}
        />
        {noteError && (
          <span id="note-error" className="text-[12px] text-crit">
            Add a note explaining why this is not an issue.
          </span>
        )}
      </label>

      {resolve.isError && (
        <p role="alert" className="text-[12px] text-crit">
          {resolve.error.message}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={!canSave || resolve.isPending}>
          Save resolution
        </Button>
        <Button disabled={resolve.isPending} onClick={() => submit({ action: 'follow_up' })}>
          Needs follow-up
        </Button>
        <Button
          variant="ghost"
          disabled={resolve.isPending}
          onClick={() => {
            if (!note.trim()) setNoteError(true)
            else submit({ action: 'dismiss' })
          }}
        >
          Not an issue
        </Button>
      </div>
    </form>
  )
}

function ResolutionSummary({ issue, canResolve }: { issue: Issue; canResolve: boolean }) {
  const reopen = useReopen(issue.id)
  const r = issue.resolution
  if (!r) return null
  const chosen = r.option_id ? issue.options.find((o) => o.id === r.option_id)?.label : null
  return (
    <div className="border border-rule bg-sunk px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[13px] font-medium">{ACTION_LABELS[r.action]}</div>
          {(chosen || r.value != null) && <div className="font-mono text-[12px]">{chosen ?? fmtValue(r.value)}</div>}
          {r.note && <div className="text-ink-2">“{r.note}”</div>}
          <div className="text-[11px] text-muted">
            {ROLE_LABELS[r.resolved_by_role] ?? r.resolved_by_role} · {dateTime(r.resolved_at)}
          </div>
        </div>
        {canResolve && (
          <Button onClick={() => reopen.mutate()} disabled={reopen.isPending}>
            Reopen
          </Button>
        )}
      </div>
      {reopen.isError && <p className="mt-2 text-[12px] text-crit">{reopen.error.message}</p>}
    </div>
  )
}

export default function IssueDetail({ issueId }: { issueId: string }) {
  const query = useApi<Issue>(`/issues/${encodeURIComponent(issueId)}`)
  const { role } = useViewer()
  const meta = useMeta()
  const canResolve = meta.data?.roles.find((r) => r.id === role)?.can_resolve ?? false

  return (
    <QueryState query={query} rows={10}>
      {(issue) => (
        <article className="space-y-5">
          <header>
            <div className="flex flex-wrap items-center gap-2">
              <SeverityTag severity={issue.severity} />
              <IssueStatusTag status={issue.status} />
              <span className="text-[12px] text-muted">
                {issue.rule_label} · {issue.owner}
              </span>
            </div>
            <h2 className="mt-2 font-serif text-[22px] leading-snug">{issue.title}</h2>
            <p className="mt-1 text-ink-2">
              {issue.candidate_id ? (
                <Link to={`/candidates/${issue.candidate_id}`} className="text-accent underline-offset-2 hover:underline">
                  {issue.candidate_name ?? issue.candidate_id}
                </Link>
              ) : (
                issue.entity_id
              )}
              <span className="font-mono text-[12px] text-muted">
                {' '}
                · {issue.entity_id}
                {issue.department && ` · ${issue.department}`}
              </span>
            </p>
          </header>

          <section>
            <h3 className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">What the sources say</h3>
            <div className="overflow-x-auto border border-rule bg-panel">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={th}>Field</th>
                    <th className={th}>Value</th>
                    <th className={th}>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {issue.evidence.map((ev, i) => (
                    <tr key={i}>
                      <td className={td}>{ev.label}</td>
                      <td className={cx(td, 'font-mono text-[12px]', ev.value == null && 'text-muted')}>
                        <MaskedValue field="evidence.value" masked={issue.masked}>{fmtValue(ev.value)}</MaskedValue>
                      </td>
                      <td className={td}>
                        <SourceChip source={ev.source} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            {issue.resolution && issue.status !== 'follow_up' ? (
              <ResolutionSummary issue={issue} canResolve={canResolve} />
            ) : canResolve ? (
              <ResolveForm key={issue.id} issue={issue} />
            ) : (
              <p className="border border-rule bg-sunk px-3 py-2.5 text-ink-2">This role can view issues but not resolve them.</p>
            )}
          </section>

          <section>
            <h3 className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">History</h3>
            <History events={issue.history} />
          </section>
        </article>
      )}
    </QueryState>
  )
}
