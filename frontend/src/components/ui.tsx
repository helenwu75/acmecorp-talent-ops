import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode, SelectHTMLAttributes } from 'react'
import { sourceLabel } from '../format'
import { cx } from './styles'
import type { IssueStatus, PlanStatus, Severity, SourceRef, TrustedStatus } from '../types'


export function PageHeader({ title, lede, actions }: { title: string; lede?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
      <div className="min-w-0">
        <h1 className="font-serif text-[28px] leading-tight font-medium tracking-[-0.01em]">{title}</h1>
        {lede && <p className="mt-1.5 max-w-[68ch] text-ink-2">{lede}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('min-w-0', className)}>
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">{title}</h2>
        {aside && <div className="text-xs text-muted">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('border border-rule bg-panel', className)}>{children}</div>
}

const TONES = {
  neutral: 'text-ink',
  crit: 'text-crit',
  high: 'text-high',
  accent: 'text-accent',
  ok: 'text-ok',
} as const

export function Stat({ label, value, sub, tone = 'neutral' }: { label: string; value: ReactNode; sub?: ReactNode; tone?: keyof typeof TONES }) {
  return (
    <div className="min-w-0 px-4 py-3.5">
      <div className="text-xs text-muted">{label}</div>
      <div className={cx('mt-1 font-serif text-[30px] leading-none tabular', TONES[tone])}>{value}</div>
      {sub && <div className="mt-1.5 text-xs text-muted">{sub}</div>}
    </div>
  )
}

function Tag({ children, className }: { children: ReactNode; className: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 px-1.5 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap', className)}>
      {children}
    </span>
  )
}

const SEVERITY_STYLE: Record<Severity, string> = {
  critical: 'bg-crit-soft text-crit',
  high: 'bg-high-soft text-high',
  medium: 'bg-med-soft text-med',
  low: 'bg-sunk text-ink-2',
}
const SEVERITY_DOT: Record<Severity, string> = {
  critical: 'bg-crit',
  high: 'bg-high',
  medium: 'bg-med',
  low: 'bg-muted',
}
export function SeverityTag({ severity }: { severity: Severity }) {
  return (
    <Tag className={SEVERITY_STYLE[severity]}>
      <span aria-hidden className={cx('size-1.5', SEVERITY_DOT[severity])} />
      {severity[0].toUpperCase() + severity.slice(1)}
    </Tag>
  )
}

const STATUS_STYLE: Record<IssueStatus, [string, string]> = {
  open: ['Open', 'border border-rule-strong text-ink-2'],
  follow_up: ['Follow-up', 'bg-high-soft text-high'],
  resolved: ['Resolved', 'bg-ok-soft text-ok'],
  dismissed: ['Not an issue', 'bg-sunk text-muted'],
}
export function IssueStatusTag({ status }: { status: IssueStatus }) {
  const [label, style] = STATUS_STYLE[status]
  return <Tag className={style}>{label}</Tag>
}

const PLAN_STYLE: Record<PlanStatus, [string, string]> = {
  critical: ['Critical', 'bg-crit-soft text-crit'],
  at_risk: ['At risk', 'bg-high-soft text-high'],
  on_track: ['On track', 'bg-ok-soft text-ok'],
  filled: ['Filled', 'bg-sunk text-muted'],
}
export function PlanStatusTag({ status }: { status: PlanStatus }) {
  const [label, style] = PLAN_STYLE[status]
  return <Tag className={style}>{label}</Tag>
}

const TRUSTED_STYLE: Partial<Record<TrustedStatus, string>> = {
  Hired: 'bg-ok-soft text-ok',
  Active: 'bg-accent-soft text-accent',
  Unverified: 'bg-crit-soft text-crit',
  Declined: 'bg-sunk text-ink-2',
  Negotiating: 'bg-high-soft text-high',
}
export function TrustedTag({ status }: { status: TrustedStatus }) {
  return <Tag className={TRUSTED_STYLE[status] ?? 'bg-sunk text-muted'}>{status}</Tag>
}

export function Restricted() {
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted" title="Hidden for this role">
      <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.3">
        <rect x="2.5" y="5.5" width="7" height="5" />
        <path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" />
      </svg>
      Restricted
    </span>
  )
}

export function MaskedValue({ field, masked, children }: { field: string; masked: string[]; children: ReactNode }) {
  return masked.includes(field) ? <Restricted /> : <>{children}</>
}

export function SourceChip({ source }: { source: SourceRef }) {
  return <span className="font-mono text-[11px] text-muted">{sourceLabel(source)}</span>
}

export function Select({ label, options, className, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; options: (string | [string, string])[] }) {
  return (
    <label className={cx('flex flex-col gap-1 text-[11px] text-muted', className)}>
      {label}
      <select
        {...rest}
        className="h-8 min-w-32 border border-rule-strong bg-panel px-2 text-[13px] text-ink hover:border-ink-2 focus-visible:border-accent"
      >
        {options.map((o) => {
          const [v, l] = Array.isArray(o) ? o : [o, o]
          return (
            <option key={v} value={v}>
              {l}
            </option>
          )
        })}
      </select>
    </label>
  )
}

export function SearchInput({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <label className="flex flex-col gap-1 text-[11px] text-muted">
      {label}
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-8 w-56 border border-rule-strong bg-panel px-2 text-[13px] text-ink placeholder:text-muted hover:border-ink-2 focus-visible:border-accent"
      />
    </label>
  )
}

export function Button({
  children,
  variant = 'secondary',
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' }) {
  const styles = {
    primary: 'bg-accent text-white hover:bg-[#1a00cc] disabled:bg-rule-strong',
    secondary: 'border border-rule-strong bg-panel text-ink hover:border-ink disabled:text-muted',
    ghost: 'text-ink-2 hover:bg-sunk hover:text-ink',
  }
  return (
    <button
      type="button"
      {...rest}
      className={cx('inline-flex h-8 items-center justify-center gap-1.5 px-3 text-[13px] font-medium disabled:cursor-not-allowed', styles[variant], className)}
    >
      {children}
    </button>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-[52ch] text-ink-2">{children}</div>}
    </div>
  )
}

export function Loading({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-2 p-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-5 animate-pulse bg-sunk motion-reduce:animate-none" />
      ))}
    </div>
  )
}

export function QueryState<T>({ query, children, rows }: { query: UseQueryResult<T>; children: (data: T) => ReactNode; rows?: number }) {
  if (query.isPending) return <Loading rows={rows} />
  if (query.isError)
    return (
      <div role="alert" className="border border-crit/30 bg-crit-soft px-4 py-3 text-crit">
        Could not load data: {query.error.message}
      </div>
    )
  return <>{children(query.data)}</>
}
