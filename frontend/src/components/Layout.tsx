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

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const apply = (nextDark: boolean) => {
    setDark(nextDark)
    document.documentElement.classList.toggle('dark', nextDark)
    try {
      window.localStorage.setItem('acmecorp.theme', nextDark ? 'dark' : 'light')
    } catch {
      // ignore storage errors
    }
  }
  return (
    <div className="mt-3 flex items-center justify-between gap-2">
      <span className="text-[12px] text-muted">Theme</span>
      <div role="group" aria-label="Theme" className="inline-flex border border-rule bg-panel text-[12px]">
        <button
          type="button"
          aria-pressed={!dark}
          onClick={() => apply(false)}
          className={cx('px-2 py-0.5 transition-colors', !dark ? 'bg-ink text-paper' : 'text-muted hover:text-ink')}
        >
          Light
        </button>
        <button
          type="button"
          aria-pressed={dark}
          onClick={() => apply(true)}
          className={cx('px-2 py-0.5 transition-colors', dark ? 'bg-ink text-paper' : 'text-muted hover:text-ink')}
        >
          Dark
        </button>
      </div>
    </div>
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
  const nav = pages ? NAV.filter((n) => pages.includes(n.page)) : []
  const current = pageFor(pathname)
  const blocked = pages && current && !pages.includes(current)
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="border-b border-rule lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-b-0">
        <Link to="/" aria-label="AcmeCorp Talent Ops" className="flex items-center gap-3 px-6 pt-5 pb-4 lg:pt-10 lg:pb-8">
          <Logomark className="size-7 shrink-0 text-ink" />
          <span className="flex flex-col leading-tight">
            <span className="text-[16px] font-semibold tracking-[-0.02em]">AcmeCorp</span>
            <span className="text-[11px] font-medium tracking-[0.02em] text-muted">Talent Ops</span>
          </span>
        </Link>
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
          <ThemeToggle />
          {meta.data && <p className="mt-3 text-[12px] text-muted">As of {date(meta.data.as_of_date)}</p>}
        </div>
      </aside>
      <main className="min-w-0 px-5 py-6 lg:px-12 lg:py-10">
        <div className="mx-auto max-w-[1280px]">{blocked ? <Navigate to={nav[0]?.to ?? '/'} replace /> : pages ? children : null}</div>
      </main>
    </div>
  )
}
