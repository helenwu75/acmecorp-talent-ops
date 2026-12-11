import type { AuditEvent, SourceRef, Value } from './types'

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const usdCompact = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})
const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const dateTimeFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export const money = (n: number | null | undefined) => (n == null ? '—' : usd.format(n))
export const moneyCompact = (n: number | null | undefined) => (n == null ? '—' : usdCompact.format(n))
export const num = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US'))
export const pct = (n: number | null | undefined, digits = 0) => (n == null ? '—' : `${n.toFixed(digits)}%`)
export const ratio = (n: number | null | undefined) => (n == null ? '—' : `${n.toFixed(2)}×`)

export function date(s: string | null | undefined): string {
  if (!s) return '—'
  const d = new Date(`${s.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? s : dateFmt.format(d)
}

export function dateTime(s: string | null | undefined): string {
  if (!s) return '—'
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? s : dateTimeFmt.format(d)
}

export function value(v: Value): string {
  if (v == null || v === '') return 'blank'
  return typeof v === 'number' ? v.toLocaleString('en-US') : v
}

export function sourceLabel(ref: SourceRef): string {
  const parts = [ref.file]
  if (ref.row != null) parts.push(ref.file.startsWith('offer_letters/') ? `line ${ref.row}` : `row ${ref.row}`)
  if (ref.column) parts.push(ref.column)
  return parts.join(', ')
}

export const ROLE_LABELS: Record<string, string> = {
  people_ops: 'People Ops Admin',
  recruiting: 'Recruiting Ops',
  hiring_manager: 'Hiring Manager',
  leadership: 'Leadership',
}

export const DRIVER_LABELS: Record<string, string> = {
  no_pipeline: 'No candidates',
  low_coverage: 'Too few candidates',
  overdue: 'Past target date',
  stalled_pipeline: 'Candidates waiting 21+ days',
}

export function sourceName(file: string): string {
  if (file.startsWith('offer_letters/')) return 'Letter'
  return (
    {
      'recruiting_pipeline.csv': 'Pipeline',
      'offer_log.csv': 'Offer log',
      'people_events.csv': 'HR',
      'headcount_plan.csv': 'Plan',
    }[file] ?? file
  )
}

export const OPTION_NAMES: Record<string, string> = {
  pipeline: 'Pipeline',
  offer_log: 'Offer log',
  letter: 'Letter',
  hr: 'HR',
  plan: 'Plan',
}

export const ACTION_LABELS: Record<AuditEvent['action'], string> = {
  select_option: 'Selected value',
  custom_value: 'Entered value',
  follow_up: 'Marked for follow-up',
  dismiss: 'Marked not an issue',
  reopen: 'Reopened',
  source_uploaded: 'Replaced file',
  candidate_added: 'Added candidate',
  candidate_updated: 'Changed stage',
  candidate_removed: 'Removed candidate',
}
