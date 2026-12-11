import { Link, useParams } from 'react-router'
import { Empty, IssueStatusTag, MaskedValue, PageHeader, Panel, QueryState, Section, SeverityTag, SourceChip, TrustedTag } from '../components/ui'
import { cx, td, th } from '../components/styles'
import { date, money, pct } from '../format'
import type { CandidateDetail, Letter, Offer } from '../types'
import { useApi } from '../hooks'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 border-b border-rule px-4 py-2 last:border-b-0">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 tabular">{children}</dd>
    </div>
  )
}

function OfferPanel({ offer }: { offer: Offer }) {
  const m = offer.masked
  return (
    <Panel>
      <dl>
        <Row label="Offer">
          <span className="font-mono text-[12px]">{offer.offer_id}</span> · {offer.offer_status}
        </Row>
        <Row label="Offer date">{date(offer.offer_date)}</Row>
        <Row label="Closed">
          {date(offer.close_date)}
          {offer.days_to_close != null && <span className="text-muted"> · {offer.days_to_close} days</span>}
        </Row>
        <Row label="Start date">{date(offer.start_date)}</Row>
        <Row label="Base salary">
          <MaskedValue field="base_salary" masked={m}>{money(offer.base_salary)}</MaskedValue>
        </Row>
        <Row label="Bonus target">
          <MaskedValue field="bonus_target_pct" masked={m}>
            {pct(offer.bonus_target_pct)} · {money(offer.bonus_target_usd)}
          </MaskedValue>
        </Row>
        <Row label="Variable plan">
          <MaskedValue field="commission_plan" masked={m}>
            {offer.commission_plan ?? <span className="text-muted">blank</span>}
            {offer.commission_detail && <div className="text-[12px] text-ink-2">{offer.commission_detail}</div>}
          </MaskedValue>
        </Row>
        <Row label="OTE">
          <MaskedValue field="ote_usd" masked={m}>{money(offer.ote_usd)}</MaskedValue>
        </Row>
        <Row label="Equity">
          <MaskedValue field="equity_grant_usd" masked={m}>{money(offer.equity_grant_usd)}</MaskedValue>
        </Row>
        <Row label="Signing bonus">
          <MaskedValue field="signing_bonus_usd" masked={m}>{money(offer.signing_bonus_usd)}</MaskedValue>
        </Row>
        <Row label="Competing offer">{offer.competing_offer ? 'Yes' : 'No'}</Row>
        {offer.decline_reason && <Row label="Decline reason">{offer.decline_reason}</Row>}
      </dl>
      <div className="border-t border-rule px-4 py-2">
        <SourceChip source={offer.source} />
      </div>
    </Panel>
  )
}

function LetterPanel({ letter }: { letter: Letter }) {
  const m = letter.masked
  return (
    <Panel>
      <dl>
        <Row label="Letter date">{date(letter.offer_date)}</Row>
        <Row label="Start date">{date(letter.start_date)}</Row>
        <Row label="Base salary">
          <MaskedValue field="base_salary" masked={m}>{money(letter.base_salary)}</MaskedValue>
        </Row>
        <Row label="Bonus target">
          <MaskedValue field="bonus_pct" masked={m}>{pct(letter.bonus_pct)}</MaskedValue>
        </Row>
        <Row label={letter.variable_label ?? 'Variable plan'}>
          <MaskedValue field="variable_text" masked={m}>
            {letter.variable_text ?? <span className="text-muted">none</span>}
          </MaskedValue>
        </Row>
        <Row label="OTE">
          <MaskedValue field="ote_usd" masked={m}>{money(letter.ote_usd)}</MaskedValue>
        </Row>
        <Row label="Equity">
          <MaskedValue field="equity_usd" masked={m}>{money(letter.equity_usd)}</MaskedValue>
        </Row>
        <Row label="Signing bonus">
          <MaskedValue field="signing_bonus_usd" masked={m}>{money(letter.signing_bonus_usd)}</MaskedValue>
        </Row>
        <Row label="Special terms">
          <MaskedValue field="clauses" masked={m}>
            {!letter.clauses?.length ? <span className="text-muted">none</span> : <ul className="list-disc pl-4">{letter.clauses.map((c) => <li key={c}>{c}</li>)}</ul>}
          </MaskedValue>
        </Row>
      </dl>
      {letter.text && (
        <details className="border-t border-rule">
          <summary className="cursor-pointer px-4 py-2 text-[12px] text-ink-2 hover:text-ink">Full letter text</summary>
          <pre className="max-h-96 overflow-auto border-t border-rule bg-sunk px-4 py-3 font-mono text-[11px] leading-5 whitespace-pre-wrap">{letter.text}</pre>
        </details>
      )}
      <div className="border-t border-rule px-4 py-2 font-mono text-[11px] text-muted">{letter.file}</div>
    </Panel>
  )
}

export default function CandidateDetailPage() {
  const { candidateId = '' } = useParams()
  const query = useApi<CandidateDetail>(`/candidates/${encodeURIComponent(candidateId)}`)
  return (
    <div className="space-y-6">
      <Link to="/candidates" className="text-[12px] text-muted hover:text-ink">
        ← Candidates
      </Link>
      <QueryState query={query} rows={12}>
        {(d) => {
          const c = d.candidate
          return (
            <>
              <PageHeader
                title={c.candidate_name}
                lede={
                  <>
                    {c.role} · {c.department} {c.level}
                    {c.location && ` · ${c.location}`} · Hiring manager {c.hiring_manager}
                    <span className="ml-2 font-mono text-[12px] text-muted">{c.candidate_id}</span>
                  </>
                }
                actions={
                  <div className="flex items-center gap-4 text-[12px]">
                    <div>
                      <div className="text-muted">Pipeline says</div>
                      <div className="font-medium">
                        {c.disposition} · {c.current_stage}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted">Records support</div>
                      <TrustedTag status={c.trusted_status} />
                    </div>
                  </div>
                }
              />

              {d.issues.length > 0 && (
                <Section title="Issues for this candidate">
                  <Panel>
                    <ul>
                      {d.issues.map((i) => (
                        <li key={i.id} className="border-b border-rule last:border-b-0">
                          <Link to={`/reconciliation/${encodeURIComponent(i.id)}`} className="flex flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-sunk">
                            <SeverityTag severity={i.severity} />
                            <span className="font-medium">{i.title}</span>
                            <span className="text-[12px] text-muted">{i.rule_label}</span>
                            <span className="ml-auto">
                              <IssueStatusTag status={i.status} />
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                </Section>
              )}

              <div className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]">
                <Section title="Pipeline timeline">
                  <Panel>
                    <ol>
                      {d.milestones.map((ms) => (
                        <li key={ms.stage} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b border-rule px-4 py-2 last:border-b-0">
                          <span className={cx(!ms.date && 'text-muted')}>{ms.stage}</span>
                          <span className={cx('tabular', !ms.date && 'text-muted')}>{date(ms.date)}</span>
                          <span className="col-span-2">
                            <SourceChip source={ms.source} />
                          </span>
                        </li>
                      ))}
                    </ol>
                    <div className="border-t border-rule px-4 py-2 text-[12px] text-ink-2">
                      {c.days_in_current_stage} days in current stage · {c.total_days_in_process} days in process
                      {c.rejection_reason && ` · Reason: ${c.rejection_reason}`}
                    </div>
                  </Panel>
                </Section>

                <div className="grid gap-6 xl:grid-cols-2">
                  <Section title="Offer log">{d.offer ? <OfferPanel offer={d.offer} /> : <Panel><Empty title="No offer record" /></Panel>}</Section>
                  <Section title="Offer letter">
                    {d.letter ? <LetterPanel letter={d.letter} /> : <Panel><Empty title="No letter on file">Only 8 letters were provided.</Empty></Panel>}
                  </Section>
                </div>
              </div>

              <Section title="HR records">
                <Panel className="overflow-x-auto">
                  {d.hr_events.length === 0 ? (
                    <Empty title="No linked HR record">HR events have no candidate or offer ID. Records link only by exact name or a resolved reconciliation decision.</Empty>
                  ) : (
                    <table className="w-full">
                      <thead>
                        <tr>
                          <th className={th}>Employee</th>
                          <th className={th}>Event</th>
                          <th className={th}>Date</th>
                          <th className={th}>Team</th>
                          <th className={th}>Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {d.hr_events.map((e) => (
                          <tr key={`${e.employee_id}-${e.event_type}-${e.event_date}`}>
                            <td className={cx(td, 'font-mono text-[12px]')}>{e.employee_id}</td>
                            <td className={td}>{e.event_type}</td>
                            <td className={cx(td, 'tabular')}>{date(e.event_date)}</td>
                            <td className={td}>
                              {e.department} · {e.level} · {e.role}
                            </td>
                            <td className={td}>
                              <SourceChip source={e.source} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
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
