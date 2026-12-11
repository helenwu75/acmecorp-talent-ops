import { Link, useSearchParams } from 'react-router'
import { toQuery } from '../api'
import { Empty, PageHeader, Panel, QueryState, SearchInput, Select, TrustedTag } from '../components/ui'
import { cx, td, tdNum, th, thNum } from '../components/styles'
import { date } from '../format'
import type { CandidateSummary } from '../types'
import { useApi, useMeta } from '../hooks'

const STAGES = ['Applied', 'Phone Screen', 'Technical/Assessment', 'Hiring Manager Interview', 'Final Round', 'Offer Extended', 'Offer Accepted', 'Rejected', 'Withdrew']
const TRUSTED = ['Active', 'Hired', 'Unverified', 'Declined', 'Negotiating', 'Rejected', 'Withdrew']
const SOURCES = ['Referral', 'Agency', 'Job Board', 'Careers Page', 'LinkedIn', 'University']

export default function CandidatesPage() {
  const [params, setParams] = useSearchParams()
  const meta = useMeta()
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
  const query = useApi<CandidateSummary[]>(`/candidates${toQuery(filters)}`, { placeholderData: (prev) => prev })
  const set = (key: string, val: string) => {
    const next = new URLSearchParams(params)
    if (val) next.set(key, val)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const all = (label: string, list: string[]) => [['', label] as [string, string], ...list]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Candidates"
        lede="Every candidate in the recruiting pipeline. “Status (records)” uses the offer log and resolved decisions; it differs from the pipeline where the sources disagree."
      />
      <div className="flex flex-wrap items-end gap-3">
        <SearchInput label="Search" value={filters.q} onChange={(v) => set('q', v)} placeholder="Name, ID, or role" />
        <Select label="Department" value={filters.department} onChange={(e) => set('department', e.target.value)} options={all('All', meta.data?.departments ?? [])} />
        <Select label="Level" value={filters.level} onChange={(e) => set('level', e.target.value)} options={all('All', meta.data?.levels ?? [])} />
        <Select label="Pipeline stage" value={filters.stage} onChange={(e) => set('stage', e.target.value)} options={all('All', STAGES)} />
        <Select label="Status (records)" value={filters.trusted_status} onChange={(e) => set('trusted_status', e.target.value)} options={all('All', TRUSTED)} />
        <Select label="Hiring manager" value={filters.manager} onChange={(e) => set('manager', e.target.value)} options={all('All', meta.data?.managers ?? [])} />
        <Select label="Source" value={filters.source} onChange={(e) => set('source', e.target.value)} options={all('All', SOURCES)} />
        <label className="flex h-8 items-center gap-2 text-[13px]">
          <input type="checkbox" checked={filters.has_issues === 'true'} onChange={(e) => set('has_issues', e.target.checked ? 'true' : '')} className="accent-accent" />
          Has open issues
        </label>
      </div>
      <Panel className="overflow-x-auto">
        <QueryState query={query} rows={12}>
          {(rows) =>
            rows.length === 0 ? (
              <Empty title="No candidates match">Clear a filter to widen the search.</Empty>
            ) : (
              <table className="w-full">
                <caption className="border-b border-rule px-3 py-2 text-left text-[12px] text-muted">{rows.length} candidates</caption>
                <thead>
                  <tr>
                    <th className={th}>Candidate</th>
                    <th className={th}>Team</th>
                    <th className={th}>Hiring manager</th>
                    <th className={th}>Pipeline stage</th>
                    <th className={th}>Status (records)</th>
                    <th className={thNum}>Days in stage</th>
                    <th className={th}>Applied</th>
                    <th className={thNum}>Open issues</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.candidate_id} className="hover:bg-sunk">
                      <td className={td}>
                        <Link to={`/candidates/${c.candidate_id}`} className="font-medium text-accent hover:underline">
                          {c.candidate_name}
                        </Link>
                        <div className="text-[12px] text-muted">
                          <span className="font-mono">{c.candidate_id}</span> · {c.role}
                        </div>
                      </td>
                      <td className={cx(td, 'whitespace-nowrap')}>
                        {c.department} · {c.level}
                      </td>
                      <td className={cx(td, 'whitespace-nowrap')}>{c.hiring_manager}</td>
                      <td className={td}>{c.current_stage}</td>
                      <td className={td}>
                        <TrustedTag status={c.trusted_status} />
                      </td>
                      <td className={tdNum}>{c.disposition === 'Active' ? c.days_in_current_stage : '—'}</td>
                      <td className={cx(td, 'whitespace-nowrap tabular')}>{date(c.applied_date)}</td>
                      <td className={cx(tdNum, c.open_issue_count > 0 ? 'font-medium text-crit' : 'text-muted')}>{c.open_issue_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          }
        </QueryState>
      </Panel>
    </div>
  )
}
