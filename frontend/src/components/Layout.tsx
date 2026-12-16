import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link, Navigate, NavLink, useLocation } from 'react-router'
import { date } from '../format'
import type { IssueList, PageId, RoleId } from '../types'
import { useApi, useMeta, usePages, useViewer } from '../hooks'
import Logomark from './Logomark'
import { cx } from './styles'
import { Select } from './ui'

const NAV: { to: string; label: string; page: PageId; end?: boolean }[] = [
  { to: '/', label: 'Overview', page: 'overview', end: true },
  { to: '/reconciliation', label: 'Reconciliation', page: 'reconciliation' },
  { to: '/candidates', label: 'Candidates', page: 'candidates' },
  { to: '/hiring-plan', label: 'Hiring Plan', page: 'hiring_plan' },
  { to: '/people', label: 'People', page: 'people' },
  { to: '/reports', label: 'Reports', page: 'reports' },
  { to: '/sources', label: 'Sources', page: 'sources' },
]

function pageFor(pathname: string): PageId | null {
  if (pathname === '/') return 'overview'
  return NAV.find((n) => n.to !== '/' && (pathname === n.to || pathname.startsWith(`${n.to}/`)))?.page ?? null
}

function ViewAs() {
  const meta = useMeta()
  const { role, manager, setRole, setManager } = useViewer()
  const queryClient = useQueryClient()
  const roles = meta.data?.roles ?? []
  const managers = meta.data?.managers ?? []
  return (
    <div className="flex flex-wrap gap-3 lg:flex-col">
      <Select
        label="View as"
        value={role}
        onChange={(e) => {
          setRole(e.target.value as RoleId)
          queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== '/meta' })
        }}
        options={roles.map((r) => [r.id, r.label] as [string, string])}
      />
      {role === 'hiring_manager' && (
        <Select label="Manager" value={manager ?? managers[0] ?? ''} onChange={(e) => setManager(e.target.value)} options={managers} />
      )}
    </div>
  )
}

function ThemeToggle({ dark, onToggle }: { dark: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      onClick={onToggle}
      className="group inline-flex items-center gap-2 text-[12px] text-muted transition-colors hover:text-ink"
    >
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden className={cx('size-3.5 transition-colors', !dark && 'text-ink')}>
        <circle cx="8" cy="8" r="3" />
        <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" strokeLinecap="round" />
      </svg>
      <span className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-rule-strong bg-sunk transition-colors forced-colors:border-[CanvasText]">
        <span
          className={cx(
            'inline-block size-3.5 rounded-full bg-ink transition-transform duration-150 forced-colors:border forced-colors:border-[CanvasText] forced-colors:bg-[CanvasText]',
            dark ? 'translate-x-[17px]' : 'translate-x-[2px]',
          )}
        />
      </span>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden className={cx('size-3.5 transition-colors', dark && 'text-ink')}>
        <path d="M13.2 10.2A5.5 5.5 0 0 1 5.8 2.8a5.5 5.5 0 1 0 7.4 7.4Z" strokeLinejoin="round" />
      </svg>
    </button>
  )
}

function OpenCount() {
  const q = useApi<IssueList>('/issues?status=open')
  const n = q.data?.counts.by_status.open
  if (n == null) return null
  return <span className="ml-2 font-mono text-[12px] text-muted tabular">{n}</span>
}

export default function Layout({ children }: { children: ReactNode }) {
  const meta = useMeta()
  const pages = usePages()
  const { pathname } = useLocation()
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const toggleTheme = () => {
    const nextDark = !dark
    setDark(nextDark)
    document.documentElement.classList.toggle('dark', nextDark)
    try {
      window.localStorage.setItem('acmecorp.theme', nextDark ? 'dark' : 'light')
    } catch {
      // ignore storage errors
    }
  }
  const nav = pages ? NAV.filter((n) => pages.includes(n.page)) : []
  const current = pageFor(pathname)
  const blocked = pages && current && !pages.includes(current)
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="border-b border-rule lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-2 px-6 pt-5 pb-4 lg:pt-10 lg:pb-8">
          <Link to="/" aria-label="AcmeCorp Talent Ops" className="flex items-center gap-3">
            <Logomark className="size-7 shrink-0 text-ink" />
            <span className="flex flex-col leading-tight">
              <span className="text-[16px] font-semibold tracking-[-0.02em]">AcmeCorp</span>
              <span className="text-[11px] font-medium tracking-[0.02em] text-muted">Talent Ops</span>
            </span>
          </Link>
          <div className="lg:hidden">
            <ThemeToggle dark={dark} onToggle={toggleTheme} />
          </div>
        </div>
        <nav aria-label="Main" className="flex gap-5 overflow-x-auto px-6 pb-3 lg:flex-col lg:gap-0 lg:overflow-visible lg:pb-0">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cx(
                  'relative flex shrink-0 items-baseline py-1 text-[15px] whitespace-nowrap',
                  isActive
                    ? 'text-accent lg:before:absolute lg:before:top-[7px] lg:before:bottom-[7px] lg:before:-left-3 lg:before:w-0.5 lg:before:bg-accent'
                    : 'text-ink hover:text-accent',
                )
              }
            >
              {item.label}
              {item.page === 'reconciliation' && <OpenCount />}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-rule px-6 py-3 lg:mt-auto lg:border-t-0 lg:pt-4 lg:pb-8">
          <ViewAs />
          {meta.data && <p className="mt-3 text-[12px] text-muted">As of {date(meta.data.as_of_date)}</p>}
        </div>
      </aside>
      <main className="min-w-0 px-5 py-6 lg:px-12 lg:pt-6 lg:pb-10">
        <div className="mx-auto max-w-[1280px]">
          <div className="mb-3 hidden justify-end lg:flex">
            <ThemeToggle dark={dark} onToggle={toggleTheme} />
          </div>
          {blocked ? <Navigate to={nav[0]?.to ?? '/'} replace /> : pages ? children : null}
        </div>
      </main>
    </div>
  )
}
