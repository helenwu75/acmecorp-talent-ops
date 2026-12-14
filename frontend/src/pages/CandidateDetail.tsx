import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button, DataTable, Empty, ErrorNote, IssueStatusLabel, OutcomeLabel, PageHeader, Panel, QueryState, Restricted, Section, Select, SeverityLabel, SourceChip, type Column } from '../components/ui'
import { cx } from '../components/styles'
import { date, money, num, pct } from '../format'
import type { CandidateDetail, HrEvent, IssueSummary, Letter, Offer } from '../types'
import { useApi, useCanOpen, useCanResolve, useMeta } from '../hooks'
import { useCandidateEdit } from '../mutations'

interface Term {
  term: string
  offer: ReactNode
  letter: ReactNode
  differs: boolean
}

const norm = (v: unknown) => (v === '' || v === undefined ? null : v)

function term(label: string, o: unknown, l: unknown, fmt: (v: never) => ReactNode, oMasked: boolean, lMasked: boolean, letter: Letter | null, zeroIsNull = false): Term {
  const a = zeroIsNull && o === 0 ? null : norm(o)
  const b = zeroIsNull && l === 0 ? null : norm(l)
  return {
    term: label,
    offer: oMasked ? <Restricted /> : fmt(o as never),
    letter: !letter ? '—' : lMasked ? <Restricted /> : fmt(l as never),
    differs: !!letter && !oMasked && !lMasked && a !== b,
  }
}

function terms(offer: Offer, letter: Letter | null): Term[] {
  const om = (f: string) => offer.masked.includes(f)
  const lm = (f: string) => !!letter?.masked.includes(f)
  const variable = (label: string | null, text: string | null) =>
    label ? (
      <>
        <div>{label}</div>
        {text && <div className="text-[12px] text-ink-2">{text}</div>}
      </>
    ) : (
      <span className="text-muted">none</span>
    )
  const clauses = letter?.clauses ?? []
  return [
    term('Offer date', offer.offer_date, letter?.offer_date, date, false, false, letter),
    term('Start date', offer.start_date, letter?.start_date, date, false, false, letter),
    term('Base salary', offer.base_salary, letter?.base_salary, money, om('base_salary'), lm('base_salary'), letter),
    term('Bonus target', offer.bonus_target_pct, letter?.bonus_pct, pct, om('bonus_target_pct'), lm('bonus_pct'), letter),
    {
      term: 'Variable pay',
      offer: om('commission_plan') ? <Restricted /> : variable(offer.commission_plan, offer.commission_detail),
      letter: !letter ? '—' : lm('variable_text') ? <Restricted /> : variable(letter.variable_label, letter.variable_text),
      differs:
        !!letter &&
        !om('commission_plan') &&
        !lm('variable_text') &&
        (norm(offer.commission_plan) !== norm(letter.variable_label) || norm(offer.commission_detail) !== norm(letter.variable_text)),
    },
    term('OTE', offer.ote_usd, letter?.ote_usd, money, om('ote_usd'), lm('ote_usd'), letter, true),
    term('Equity', offer.equity_grant_usd, letter?.equity_usd, money, om('equity_grant_usd'), lm('equity_usd'), letter, true),
    term('Signing bonus', offer.signing_bonus_usd, letter?.signing_bonus_usd, money, om('signing_bonus_usd'), lm('signing_bonus_usd'), letter, true),
    {
      term: 'Special terms',
      offer: <span className="text-muted">none</span>,
      letter: !letter ? '—' : lm('clauses') ? <Restricted /> : clauses.length ? <ul className="space-y-1">{clauses.map((c) => <li key={c}>{c}</li>)}</ul> : <span className="text-muted">none</span>,
      differs: !!letter && !lm('clauses') && clauses.length > 0,
    },
  ]
}

const TERM_COLUMNS: Column<Term>[] = [
  {
    key: 'term',
    header: 'Term',
    render: (t) => (
      <>
        <span className="text-muted">{t.term}</span>
        {t.differs && <span className="ml-2 text-[12px] text-crit">Differs</span>}
      </>
    ),
    className: 'whitespace-nowrap',
  },
  { key: 'offer', header: 'Offer log', render: (t) => t.offer, className: 'tabular' },
  { key: 'letter', header: 'Letter', render: (t) => t.letter, className: 'tabular' },
]

const issueColumns = (linked: boolean): Column<IssueSummary>[] => [
  {
    key: 'title',
    header: 'Issue',
    render: (i) =>
      !linked ? (
        i.title
      ) : (
      <Link to={`/reconciliation/${encodeURIComponent(i.id)}`} className="text-accent underline-offset-4 hover:underline">
        {i.title}
      </Link>
    ),
  },
  { key: 'check', header: 'Check', render: (i) => i.rule_label },
  { key: 'severity', header: 'Severity', render: (i) => <SeverityLabel severity={i.severity} /> },
  { key: 'status', header: 'Status', render: (i) => <IssueStatusLabel status={i.status} /> },
]

const HR_COLUMNS: Column<HrEvent>[] = [
  { key: 'id', header: 'Employee ID', render: (e) => <span className="font-mono text-[12px]">{e.employee_id}</span> },
  { key: 'event', header: 'Event', render: (e) => e.event_type },
  { key: 'date', header: 'Date', render: (e) => date(e.event_date), className: 'whitespace-nowrap tabular' },
  { key: 'department', header: 'Department', render: (e) => e.department },
  { key: 'level', header: 'Level', render: (e) => e.level },
  { key: 'role', header: 'Role', render: (e) => e.role },
  { key: 'source', header: 'Location', render: (e) => <SourceChip source={e.source} /> },
]

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 px-3 py-3">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="tabular">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function CandidateActions({ id, name, stage }: { id: string; name: string; stage: string }) {
  const stages = useMeta().data?.stages ?? []
  const { update, remove } = useCandidateEdit()
  const navigate = useNavigate()
  const [next, setNext] = useState(stage)
  const result = update.data
  const error = update.error ?? remove.error
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Stage" value={next} onChange={(e) => setNext(e.target.value)} options={stages} />
        <Button variant="primary" disabled={next === stage || update.isPending} onClick={() => update.mutate({ id, stage: next })}>
          Change stage
        </Button>
        <Button
          className="ml-auto"
          disabled={remove.isPending}
          onClick={() => {
            if (window.confirm(`Remove ${name} from the pipeline?`)) remove.mutate(id, { onSuccess: () => navigate('/candidates') })
          }}
        >
          Remove candidate
        </Button>
      </div>
      {result && (
        <p className="text-[13px] text-muted">
          Saved. {num(result.added.length)} issues added, {num(result.cleared.length)} cleared.
        </p>
      )}
      {error && <ErrorNote>{error.message}</ErrorNote>}
    </div>
  )
}

export default function CandidateDetailPage() {
  const { candidateId = '' } = useParams()
  const query = useApi<CandidateDetail>(`/candidates/${encodeURIComponent(candidateId)}`)
  const canReview = useCanOpen('reconciliation')
  const canEdit = useCanResolve()
  return (
    <div className="space-y-8">
      <Link to="/candidates" className="text-[13px] text-muted hover:text-ink">
        ← Candidates
      </Link>
      <QueryState query={query} rows={12}>
        {(d) => {
          const c = d.candidate
          return (
            <>
              <PageHeader
                title={c.candidate_name}
                meta={
                  <span className="flex flex-wrap gap-x-5 gap-y-1">
                    <span className="text-ink">
                      {c.role}, {c.department} {c.level}
                      {c.location && `, ${c.location}`}
                    </span>
                    <span>
                      Hiring manager <span className="text-ink">{c.hiring_manager}</span>
                    </span>
                    <span className="font-mono text-[12px]">{c.candidate_id}</span>
                  </span>
                }
                actions={
                  <dl className="flex gap-8 text-[13px]">
                    <div>
                      <dt className="text-muted">Pipeline</dt>
                      <dd>{c.current_stage}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Outcome</dt>
                      <dd>
                        <OutcomeLabel status={c.trusted_status} />
                      </dd>
                    </div>
                  </dl>
                }
              />

              {canEdit && <CandidateActions id={c.candidate_id} name={c.candidate_name} stage={c.current_stage} />}

              {d.issues.length > 0 && (
                <Section title="Issues">
                  <Panel>
                    <DataTable columns={issueColumns(canReview)} rows={d.issues} rowKey={(i) => i.id} />
                  </Panel>
                </Section>
              )}

              <div className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
                <Section title="Pipeline">
                  <Panel>
                    <ol>
                      {d.milestones.map((ms) => (
                        <li key={ms.stage} className="flex justify-between gap-3 border-b border-rule px-3 py-2">
                          <span className={cx(!ms.date && 'text-muted')}>{ms.stage}</span>
                          <span className={cx('tabular', !ms.date && 'text-muted')}>{date(ms.date)}</span>
                        </li>
                      ))}
                    </ol>
                    <Facts
                      items={[
                        ['Days in stage', c.days_in_current_stage],
                        ['Days in process', c.total_days_in_process],
                        ...(c.rejection_reason ? [['Reason', c.rejection_reason] as [string, ReactNode]] : []),
                      ]}
                    />
                  </Panel>
                </Section>

                <Section title="Offer" aside={d.letter && <span className="font-mono text-[12px]">{d.letter.file}</span>}>
                  {d.offer ? (
                    <Panel>
                      <DataTable columns={TERM_COLUMNS} rows={terms(d.offer, d.letter)} rowKey={(t) => t.term} rowClassName={(t) => t.differs && 'bg-crit-soft'} />
                      <div className="border-t border-rule">
                        <Facts
                          items={[
                            ['Offer ID', <span key="id" className="font-mono text-[12px]">{d.offer.offer_id}</span>],
                            ['Status', d.offer.offer_status],
                            ['Closed', date(d.offer.close_date)],
                            ['Competing offer', d.offer.competing_offer ? 'Yes' : 'No'],
                            ...(d.offer.decline_reason ? [['Decline reason', d.offer.decline_reason] as [string, ReactNode]] : []),
                          ]}
                        />
                      </div>
                      {d.letter?.text && (
                        <details className="border-t border-rule">
                          <summary className="cursor-pointer px-3 py-2 text-[13px] text-ink-2 hover:text-ink">Letter text</summary>
                          <pre className="max-h-96 overflow-auto border-t border-rule bg-sunk px-4 py-3 font-serif text-[14px] leading-6 whitespace-pre-wrap">{d.letter.text}</pre>
                        </details>
                      )}
                    </Panel>
                  ) : (
                    <Panel>
                      <Empty title="No offer" />
                    </Panel>
                  )}
                </Section>
              </div>

              <Section title="HR records">
                <Panel>
                  {d.hr_events.length === 0 ? (
                    <Empty title="No matching HR record" />
                  ) : (
                    <DataTable columns={HR_COLUMNS} rows={d.hr_events} rowKey={(e) => `${e.employee_id}-${e.event_type}-${e.event_date}`} />
                  )}
                </Panel>
              </Section>
            </>
          )
        }}
      </QueryState>
    </div>
  )
}
