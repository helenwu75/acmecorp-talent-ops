import { useState } from 'react'
import { Link } from 'react-router'
import { ACTION_LABELS, dateTime, ROLE_LABELS, sourceLabel, sourceName, value as fmtValue } from '../format'
import { useReopen, useResolve, type ResolveBody } from '../mutations'
import type { AuditEvent, Issue } from '../types'
import { useApi, useCanResolve, useMeta } from '../hooks'
import { Button, Hint, IssueStatusLabel, MaskedValue, QueryState, SeverityLabel } from './ui'
import { cx, td } from './styles'

const CUSTOM = '__custom__'

const label = 'mb-2 text-[13px] font-medium'

function History({ events }: { events: AuditEvent[] }) {
  return (
    <ol className="space-y-2">
      {events.map((e) => (
        <li key={e.id} className="border-l-2 border-rule-strong pl-3">
          <div>
            <span className="font-medium">{ACTION_LABELS[e.action]}</span>
            {e.value != null && <span className="ml-2 font-mono text-[12px]">{fmtValue(e.value)}</span>}
          </div>
          {e.note && <div className="text-ink-2">“{e.note}”</div>}
          <div className="text-[12px] text-muted">
            {ROLE_LABELS[e.role] ?? e.role}, {dateTime(e.at)}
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
        <legend className={label}>Which is correct?</legend>
        <div className="divide-y divide-rule border border-rule">
          {issue.options.map((o) => (
            <label key={o.id} className={cx('flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-sunk', choice === o.id && 'bg-accent-soft hover:bg-accent-soft')}>
              <input type="radio" name="choice" value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} className="mt-0.5 accent-accent" />
              <span className="min-w-0 flex-1">{o.label.replace(/^(Use [^:]+):[\s\S]*$/, '$1')}</span>
              {o.id === issue.suggested_option_id && (
                <span className="text-[12px] whitespace-nowrap text-accent">
                  {issue.suggestion_reason ? <Hint hint={issue.suggestion_reason}>Suggested</Hint> : 'Suggested'}
                </span>
              )}
            </label>
          ))}
          {issue.allows_custom_value && (
            <label className={cx('flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-sunk', choice === CUSTOM && 'bg-accent-soft hover:bg-accent-soft')}>
              <input type="radio" name="choice" value={CUSTOM} checked={choice === CUSTOM} onChange={() => setChoice(CUSTOM)} className="accent-accent" />
              <span className="shrink-0">Other</span>
              <input
                aria-label="Other value"
                value={custom}
                onFocus={() => setChoice(CUSTOM)}
                onChange={(e) => setCustom(e.target.value)}
                className="h-7 min-w-0 flex-1 border border-control bg-panel px-2 text-[13px]"
              />
            </label>
          )}
        </div>
      </fieldset>

      <label className="block">
        <span className={label}>Note (optional)</span>
        <textarea
          value={note}
          onChange={(e) => {
            setNote(e.target.value)
            setNoteError(false)
          }}
          rows={2}
          aria-invalid={noteError}
          aria-describedby={noteError ? 'note-error' : undefined}
          className={cx('mt-2 block w-full border bg-panel px-2 py-1.5 text-[13px]', noteError ? 'border-crit' : 'border-control')}
        />
        {noteError && (
          <span id="note-error" className="text-[12px] text-crit">
            Add a note to mark this as not an issue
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
          Save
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
    <div className="flex flex-wrap items-start justify-between gap-3 border border-rule bg-sunk px-3 py-3">
      <div>
        <div className="font-medium">{ACTION_LABELS[r.action]}</div>
        {(chosen || r.value != null) && <div className="font-mono text-[12px]">{chosen ?? fmtValue(r.value)}</div>}
        {r.note && <div className="text-ink-2">“{r.note}”</div>}
        <div className="text-[12px] text-muted">
          {ROLE_LABELS[r.resolved_by_role] ?? r.resolved_by_role}, {dateTime(r.resolved_at)}
        </div>
        {reopen.isError && <p className="mt-2 text-[12px] text-crit">{reopen.error.message}</p>}
      </div>
      {canResolve && (
        <Button onClick={() => reopen.mutate()} disabled={reopen.isPending}>
          Reopen
        </Button>
      )}
    </div>
  )
}

function fieldName(label: string, source: string) {
  const rest = label.replace(new RegExp(`^(${source}|offer letter|pipeline|offer log|HR)\\s+`, 'i'), '')
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}

function RuleName({ rule, label }: { rule: string; label: string }) {
  const hint = useMeta().data?.rules.find((r) => r.rule === rule)?.description
  return hint ? <Hint hint={hint}>{label}</Hint> : label
}

export default function IssueDetail({ issueId }: { issueId: string }) {
  const query = useApi<Issue>(`/issues/${encodeURIComponent(issueId)}`)
  const canResolve = useCanResolve()

  return (
    <QueryState query={query} rows={10}>
      {(issue) => (
        <article className="space-y-6">
          <header>
            <p className="mb-1 text-[13px] text-muted">
              <RuleName rule={issue.rule} label={issue.rule_label} />
            </p>
            <h2 className="text-[18px] leading-snug font-medium tracking-[-0.01em]">{issue.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted">
              {issue.candidate_id && (
                <Link to={`/candidates/${issue.candidate_id}`} className="text-accent underline-offset-4 hover:underline">
                  {issue.candidate_name ?? issue.candidate_id}
                </Link>
              )}
              <SeverityLabel severity={issue.severity} />
              {issue.status !== 'open' && <IssueStatusLabel status={issue.status} />}
              <span>
                Owner <span className="text-ink">{issue.owner}</span>
              </span>
            </div>
          </header>

          <section>
            <h3 className={label}>What each record says</h3>
            <table className="w-full border border-rule bg-panel">
              <tbody>
                {issue.evidence.map((ev, i) => (
                  <tr key={i} className="last:[&>td]:border-b-0">
                    <th scope="row" className={cx(td, 'w-[38%] text-left align-top font-normal')}>
                      <Hint hint={sourceLabel(ev.source)}>{sourceName(ev.source.file)}</Hint>
                      <div className="text-[12px] text-muted">{fieldName(ev.label, sourceName(ev.source.file))}</div>
                    </th>
                    <td className={cx(td, 'align-top', ev.value == null && 'text-muted')}>
                      <MaskedValue field="evidence.value" masked={issue.masked}>
                        {fmtValue(ev.value)}
                      </MaskedValue>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            {issue.resolution && issue.status !== 'follow_up' ? (
              <ResolutionSummary issue={issue} canResolve={canResolve} />
            ) : canResolve ? (
              <ResolveForm key={issue.id} issue={issue} />
            ) : (
              <p className="text-muted">View only</p>
            )}
          </section>

          {issue.history.length > 0 && (
            <section>
              <h3 className={label}>History</h3>
              <History events={issue.history} />
            </section>
          )}
        </article>
      )}
    </QueryState>
  )
}
