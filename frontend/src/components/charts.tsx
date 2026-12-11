import type { ReactNode } from 'react'
import { num } from '../format'
import { cx } from './styles'

export function Bar({ value, max, tone = 'bg-ink' }: { value: number; max: number; tone?: string }) {
  return (
    <div className="h-2 w-full bg-sunk" aria-hidden>
      <div className={cx('h-full', tone)} style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </div>
  )
}

export function Legend({ items }: { items: [tone: string, label: ReactNode][] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
      {items.map(([tone, label], i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          <span className={cx('size-2.5', tone)} aria-hidden />
          {label}
        </span>
      ))}
    </div>
  )
}

export type Part = { value: number; tone: string; label: string }

export function StackedBar({ parts, max }: { parts: Part[]; max: number }) {
  return (
    <div className="flex h-3 w-full bg-sunk" role="img" aria-label={parts.map((p) => `${p.value} ${p.label}`).join(', ')}>
      {parts.map((p) => (
        <div key={p.label} className={p.tone} style={{ width: `${max ? (p.value / max) * 100 : 0}%` }} />
      ))}
    </div>
  )
}

export function MonthlyBars({ months, series }: { months: { label: string; values: number[] }[]; series: { label: string; tone: string }[] }) {
  const max = Math.max(1, ...months.flatMap((m) => m.values))
  return (
    <div className="space-y-3">
      <Legend items={series.map((s) => [s.tone, s.label])} />
      <div className="flex items-end gap-2" role="img" aria-label={months.map((m) => `${m.label}: ${m.values.map((v, i) => `${v} ${series[i].label.toLowerCase()}`).join(', ')}`).join('; ')}>
        {months.map((m) => (
          <div key={m.label} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <div className="flex h-36 w-full items-end justify-center gap-0.5">
              {m.values.map((v, i) => (
                <div key={i} className="flex h-full w-full max-w-5 flex-col justify-end">
                  <span className="text-center text-[11px] text-muted tabular">{v || ''}</span>
                  <div className={series[i].tone} style={{ height: `${(v / max) * 100}%` }} />
                </div>
              ))}
            </div>
            <span className="text-[11px] whitespace-nowrap text-muted">{m.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function CountButton({ label, value, max, active, onClick }: { label: string; value: number; max: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx('flex min-w-0 flex-1 flex-col gap-1.5 border px-2.5 py-2 text-left hover:border-ink', active ? 'border-accent bg-accent-soft' : 'border-rule bg-panel')}
    >
      <span className="truncate text-[12px] text-muted">{label}</span>
      <span className="text-[18px] leading-none tabular">{num(value)}</span>
      <Bar value={value} max={max} tone={active ? 'bg-accent' : 'bg-ink'} />
    </button>
  )
}
