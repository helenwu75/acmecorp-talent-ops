import { useState, type ReactNode } from 'react'
import { num } from '../format'
import { cx } from './styles'

function ChartTip({ children }: { children: ReactNode }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap bg-ink px-2.5 py-1.5 text-[12px] leading-snug font-normal text-paper shadow-sm tabular"
    >
      {children}
    </span>
  )
}

export function Bar({
  value,
  max,
  tone = 'bg-ink',
  label,
}: {
  value: number
  max: number
  tone?: string
  label?: string
}) {
  const [hovered, setHovered] = useState(false)
  const share = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div
      tabIndex={0}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      className="relative py-1.5 outline-none focus-visible:ring-1 focus-visible:ring-accent"
      role="img"
      aria-label={`${label ? `${label}: ` : ''}${num(value)} of ${num(max)} (${share}%)`}
    >
      {hovered && (
        <ChartTip>
          {label ? `${label}: ` : ''}
          {num(value)} ({share}% of {num(max)})
        </ChartTip>
      )}
      <div className="h-2 w-full bg-sunk">
        <div
          className={cx('h-full transition-opacity duration-150', tone, hovered && 'opacity-85')}
          style={{ width: `${max ? (value / max) * 100 : 0}%` }}
        />
      </div>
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
  const [active, setActive] = useState<string | null>(null)
  const total = parts.reduce((sum, p) => sum + p.value, 0)
  const hoveredPart = parts.find((p) => p.label === active)
  const share = hoveredPart && total > 0 ? Math.round((hoveredPart.value / total) * 100) : 0
  return (
    <div
      className="relative py-1"
      onMouseLeave={() => setActive(null)}
      role="img"
      aria-label={parts.map((p) => `${p.value} ${p.label}`).join(', ')}
    >
      {hoveredPart && (
        <ChartTip>
          <span className="font-medium capitalize">{hoveredPart.label}</span>: {num(hoveredPart.value)} ({share}% of {num(total)})
        </ChartTip>
      )}
      <div className="flex h-3 w-full bg-sunk">
        {parts.map((p) =>
          p.value > 0 ? (
            <div
              key={p.label}
              tabIndex={0}
              onMouseEnter={() => setActive(p.label)}
              onFocus={() => setActive(p.label)}
              onBlur={() => setActive(null)}
              className={cx(
                p.tone,
                'h-full transition-opacity duration-150 outline-none',
                active && active !== p.label && 'opacity-45',
              )}
              style={{ width: `${max ? (p.value / max) * 100 : 0}%` }}
            />
          ) : null,
        )}
      </div>
    </div>
  )
}

export function MonthlyBars({
  months,
  series,
}: {
  months: { label: string; values: number[] }[]
  series: { label: string; tone: string }[]
}) {
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null)
  const max = Math.max(1, ...months.flatMap((m) => m.values))
  return (
    <div className="space-y-3">
      <Legend items={series.map((s) => [s.tone, s.label])} />
      <div
        className="flex items-end gap-2"
        role="img"
        aria-label={months.map((m) => `${m.label}: ${m.values.map((v, i) => `${v} ${series[i].label.toLowerCase()}`).join(', ')}`).join('; ')}
      >
        {months.map((m) => {
          const isHovered = hoveredMonth === m.label
          return (
            <div
              key={m.label}
              tabIndex={0}
              onMouseEnter={() => setHoveredMonth(m.label)}
              onMouseLeave={() => setHoveredMonth(null)}
              onFocus={() => setHoveredMonth(m.label)}
              onBlur={() => setHoveredMonth(null)}
              className={cx(
                'relative flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-sm px-0.5 py-1 transition-colors outline-none focus-visible:ring-1 focus-visible:ring-accent',
                isHovered && 'bg-sunk',
              )}
            >
              {isHovered && (
                <ChartTip>
                  <span className="font-medium">{m.label}</span>
                  {' — '}
                  {m.values.map((v, i) => `${series[i].label}: ${num(v)}`).join(', ')}
                </ChartTip>
              )}
              <div className="flex h-36 w-full items-end justify-center gap-0.5">
                {m.values.map((v, i) => (
                  <div key={i} className="flex h-full w-full max-w-5 flex-col justify-end">
                    <span className="text-center text-[11px] text-muted tabular">{v || ''}</span>
                    <div
                      className={cx(series[i].tone, 'transition-opacity duration-150', hoveredMonth && !isHovered && 'opacity-55')}
                      style={{ height: `${(v / max) * 100}%` }}
                    />
                  </div>
                ))}
              </div>
              <span className="text-[11px] whitespace-nowrap text-muted">{m.label}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function CountButton({
  label,
  value,
  max,
  active,
  onClick,
}: {
  label: string
  value: number
  max: number
  active: boolean
  onClick: () => void
}) {
  const [hovered, setHovered] = useState(false)
  const share = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      aria-pressed={active}
      className={cx(
        'relative flex min-w-0 flex-1 flex-col gap-1.5 border px-2.5 py-2 text-left transition-colors hover:border-ink',
        active ? 'border-accent bg-accent-soft' : 'border-rule bg-panel',
      )}
    >
      {hovered && (
        <ChartTip>
          {label}: {num(value)} ({share}% of largest stage)
        </ChartTip>
      )}
      <span className="truncate text-[12px] text-muted">{label}</span>
      <span className="text-[18px] leading-none tabular">{num(value)}</span>
      <div className="h-2 w-full bg-sunk" aria-hidden>
        <div className={cx('h-full transition-all duration-150', active ? 'bg-accent' : 'bg-ink')} style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
      </div>
    </button>
  )
}
