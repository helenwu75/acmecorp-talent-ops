import type { UseQueryResult } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { sourceLabel } from '../format'
import { buttonClass, cell, cx, th, type ButtonVariant } from './styles'
import type { IssueStatus, PlanStatus, Severity, SourceRef, TrustedStatus } from '../types'

export function PageHeader({ title, meta, actions }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-2">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em]">{title}</h1>
        {meta && <div className="mt-1.5 text-[13px] text-muted tabular">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Section({ title, aside, children, className }: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('min-w-0', className)}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-medium tracking-[-0.01em]">{title}</h2>
        {aside && <div className="text-[13px] text-muted">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('border border-rule bg-panel', className)}>{children}</div>
}

export function Hint({
  hint,
  children,
  align = 'left',
  focusable = true,
}: {
  hint: ReactNode
  children: ReactNode
  align?: 'left' | 'right'
  focusable?: boolean
}) {
  const triggerRef = useRef<HTMLSpanElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; right: number } | null>(null)

  const open = () => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    setPos({ top: rect.bottom + 6, left: rect.left, right: window.innerWidth - rect.right })
  }
  const close = () => setPos(null)

  return (
    <span
      ref={triggerRef}
      onMouseEnter={open}
      onMouseLeave={close}
      onFocus={open}
      onBlur={close}
      className="relative inline-flex"
    >
      <span tabIndex={focusable ? 0 : undefined} className="cursor-help underline decoration-control/60 decoration-dotted underline-offset-[3px] outline-none focus-visible:text-accent">
        {children}
      </span>
      {pos && (
        <span
          role="tooltip"
          style={align === 'right' ? { top: pos.top, right: pos.right } : { top: pos.top, left: pos.left }}
          className="pointer-events-none fixed z-50 w-max max-w-[280px] bg-button px-2.5 py-1.5 text-left text-[12px] leading-[1.4] font-normal tracking-normal whitespace-normal text-white shadow-sm"
        >
          {hint}
        </span>
      )}
    </span>
  )
}

export function Stats({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <span className="flex flex-wrap gap-x-5 gap-y-1">
      {items.map(([value, label], i) => (
        <span key={i} className="whitespace-nowrap">
          <span className="text-ink">{value}</span> {label}
        </span>
      ))}
    </span>
  )
}

type Tone = 'crit' | 'high' | 'med' | 'ok' | 'accent' | 'muted'
const DOT: Record<Tone, string> = {
  crit: 'bg-crit',
  high: 'bg-high',
  med: 'bg-med',
  ok: 'bg-ok',
  accent: 'bg-accent',
  muted: 'bg-rule-strong',
}
export function Dot({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden className={cx('size-1.5 shrink-0', DOT[tone])} />
      {children}
    </span>
  )
}

const SEVERITY: Record<Severity, [Tone, string]> = {
  critical: ['crit', 'Critical'],
  high: ['high', 'High'],
  medium: ['med', 'Medium'],
  low: ['muted', 'Low'],
}
export function SeverityLabel({ severity }: { severity: Severity }) {
  const [tone, label] = SEVERITY[severity]
  return <Dot tone={tone}>{label}</Dot>
}

const ISSUE_STATUS: Record<IssueStatus, [Tone, string]> = {
  open: ['muted', 'Open'],
  follow_up: ['high', 'Follow-up'],
  resolved: ['ok', 'Resolved'],
  dismissed: ['muted', 'Not an issue'],
}
export function IssueStatusLabel({ status }: { status: IssueStatus }) {
  const [tone, label] = ISSUE_STATUS[status]
  return <Dot tone={tone}>{label}</Dot>
}

const PLAN_STATUS: Record<PlanStatus, [Tone, string]> = {
  critical: ['crit', 'Critical'],
  at_risk: ['high', 'At risk'],
  on_track: ['ok', 'On track'],
  filled: ['muted', 'Filled'],
}
export function PlanStatusLabel({ status }: { status: PlanStatus }) {
  const [tone, label] = PLAN_STATUS[status]
  return <Dot tone={tone}>{label}</Dot>
}

const OUTCOME: Partial<Record<TrustedStatus, Tone>> = {
  Hired: 'ok',
  Active: 'accent',
  Unverified: 'crit',
  Negotiating: 'high',
}
export function OutcomeLabel({ status }: { status: TrustedStatus }) {
  return <Dot tone={OUTCOME[status] ?? 'muted'}>{status}</Dot>
}

export function Restricted() {
  return (
    <span className="inline-flex items-center gap-1 text-[12px] text-muted">
      <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.3">
        <rect x="2.5" y="5.5" width="7" height="5" />
        <path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" />
      </svg>
      Hidden
    </span>
  )
}

export function MaskedValue({ field, masked, children }: { field: string; masked: string[]; children: ReactNode }) {
  return masked.includes(field) ? <Restricted /> : <>{children}</>
}

export function SourceChip({ source }: { source: SourceRef }) {
  return <span className="font-mono text-[12px] text-muted">{sourceLabel(source)}</span>
}

export interface Column<T> {
  key: string
  header: ReactNode
  hint?: string
  align?: 'left' | 'right'
  render: (row: T) => ReactNode
  sortValue?: (row: T) => string | number | null
  className?: string
  footer?: ReactNode
}

type Sort = { key: string; dir: 'asc' | 'desc' }

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  rowClassName,
  initialSort,
  caption,
}: {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  rowClassName?: (row: T) => string | false | undefined
  initialSort?: Sort
  caption?: ReactNode
}) {
  const [sort, setSort] = useState<Sort | null>(initialSort ?? null)
  const sorted = useMemo(() => {
    const get = sort && columns.find((c) => c.key === sort.key)?.sortValue
    if (!sort || !get) return rows
    return [...rows].sort((a, b) => {
      const x = get(a)
      const y = get(b)
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
      return sort.dir === 'asc' ? r : -r
    })
  }, [rows, columns, sort])
  const hasFooter = columns.some((c) => c.footer !== undefined)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [scrollEdge, setScrollEdge] = useState({ left: false, right: false })

  const updateScroll = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return
    const left = el.scrollLeft > 2
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setScrollEdge((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
  }, [])

  useEffect(() => {
    updateScroll()
    const el = scrollerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateScroll)
    observer.observe(el)
    return () => observer.disconnect()
  }, [updateScroll, sorted.length, columns.length])

  return (
    <div className="relative">
      {scrollEdge.left && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-5 bg-gradient-to-r from-ink/10 to-transparent"
        />
      )}
      {scrollEdge.right && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-5 bg-gradient-to-l from-ink/10 to-transparent"
        />
      )}
      <div ref={scrollerRef} onScroll={updateScroll} className="overflow-x-auto">
      <table className="w-full border-collapse">
        {caption && <caption className="border-b border-rule px-3 py-2 text-left text-[12px] text-muted">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => {
              const right = c.align === 'right'
              const active = sort?.key === c.key
              const label = c.hint ? <Hint hint={c.hint} align={right ? 'right' : 'left'}>{c.header}</Hint> : c.header
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cx(th, right && 'text-right', c.className)}
                >
                  {c.sortValue ? (
                    <button
                      type="button"
                      onClick={() => setSort({ key: c.key, dir: active ? (sort.dir === 'asc' ? 'desc' : 'asc') : right ? 'desc' : 'asc' })}
                      className={cx('inline-flex items-center gap-1 font-medium hover:text-ink', right && 'flex-row-reverse', active && 'text-ink')}
                    >
                      {label}
                      <span aria-hidden className="inline-block w-2 text-[10px]">
                        {active ? (sort.dir === 'asc' ? '↑' : '↓') : ''}
                      </span>
                    </button>
                  ) : (
                    label
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={rowKey(row)} className={cx('border-b border-rule last:border-b-0', rowClassName?.(row))}>
              {columns.map((c) => (
                <td key={c.key} className={cx(cell, c.align === 'right' && 'text-right tabular', c.className)}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {hasFooter && (
          <tfoot>
            <tr className="border-t border-rule-strong font-medium">
              {columns.map((c) => (
                <td key={c.key} className={cx(cell, c.align === 'right' && 'text-right tabular', c.className)}>
                  {c.footer}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
      </div>
    </div>
  )
}

export function Tabs<V extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: V
  onChange: (v: V) => void
  items: { value: V; label: string; count?: number }[]
  label: string
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-5 overflow-x-auto border-b border-rule [scrollbar-width:none]">
      {items.map((i) => (
        <button
          key={i.value}
          type="button"
          role="tab"
          aria-selected={value === i.value}
          onClick={() => onChange(i.value)}
          className={cx(
            '-mb-px border-b-2 pb-2 text-[13px] whitespace-nowrap',
            value === i.value ? 'border-ink font-medium text-ink' : 'border-transparent text-muted hover:text-ink',
          )}
        >
          {i.label}
          {i.count != null && <span className="ml-1.5 font-mono text-[12px] font-normal text-muted tabular">{i.count}</span>}
        </button>
      ))}
    </div>
  )
}

const control = 'h-8 border border-control bg-panel px-2 text-[13px] text-ink hover:border-ink focus-visible:border-accent'

export function TextInput({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className={cx('flex flex-col gap-1 text-[12px] text-muted', className)}>
      {label}
      <input {...rest} className={cx(control, 'min-w-40')} />
    </label>
  )
}

export function Select({ label, options, className, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; options: (string | [string, string])[] }) {
  return (
    <label className={cx('flex flex-col gap-1 text-[12px] text-muted', className)}>
      {label}
      <select {...rest} className={cx(control, 'min-w-32')}>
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
    <label className="flex flex-col gap-1 text-[12px] text-muted">
      {label}
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cx(control, 'w-56 placeholder:text-muted')} />
    </label>
  )
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex h-8 cursor-pointer items-center gap-2 text-[13px]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-accent" />
      {label}
    </label>
  )
}

export function Button({ children, variant = 'secondary', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button type="button" {...rest} className={buttonClass(variant, className)}>
      {children}
    </button>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-[52ch] text-muted">{children}</div>}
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

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="border border-crit/40 bg-crit-soft px-4 py-3 text-crit">
      {children}
    </div>
  )
}

export function QueryState<T>({ query, children, rows }: { query: UseQueryResult<T>; children: (data: T) => ReactNode; rows?: number }) {
  if (query.isPending) return <Loading rows={rows} />
  if (query.isError) return <ErrorNote>Could not load: {query.error.message}</ErrorNote>
  return <>{children(query.data)}</>
}
