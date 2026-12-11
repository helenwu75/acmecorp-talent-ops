import { useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import { date } from '../format'
import type { IssueList, RoleId } from '../types'
import { useApi, useMeta, useViewer } from '../hooks'
import { cx } from './styles'

const NAV = [
  { to: '/', label: 'Overview', end: true },
  { to: '/reconciliation', label: 'Reconciliation' },
  { to: '/candidates', label: 'Candidates' },
  { to: '/hiring-plan', label: 'Hiring Plan' },
  { to: '/people', label: 'People' },
  { to: '/reports', label: 'Reports' },
]

function ViewAs() {
  const meta = useMeta()
  const { role, manager, setRole, setManager } = useViewer()
  const queryClient = useQueryClient()
  const roles = meta.data?.roles ?? []
  const managers = meta.data?.managers ?? []
  const current = roles.find((r) => r.id === role)

  return (
    <div className="space-y-2">
      <label className="flex flex-col gap-1 text-[11px] text-muted">
        View as
        <select
          value={role}
          onChange={(e) => {
            setRole(e.target.value as RoleId)
            queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== '/meta' })
          }}
          className="h-8 border border-rule-strong bg-panel px-2 text-[13px] text-ink"
        >
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      {role === 'hiring_manager' && (
        <label className="flex flex-col gap-1 text-[11px] text-muted">
          Manager
          <select
            value={manager ?? managers[0] ?? ''}
            onChange={(e) => setManager(e.target.value)}
            className="h-8 border border-rule-strong bg-panel px-2 text-[13px] text-ink"
          >
            {managers.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      )}
      {current && <p className="text-[11px] leading-4 text-muted">{current.description}</p>}
      <p className="border-t border-rule pt-2 text-[11px] leading-4 text-muted">
        Role preview for the demo. Fields are masked by the server; there is no sign-in.
      </p>
    </div>
  )
}

function OpenCount() {
  const q = useApi<IssueList>('/issues?status=open')
  const n = q.data?.counts.by_status.open
  if (n == null) return null
  return <span className="ml-auto font-mono text-[11px] text-muted tabular">{n}</span>
}

export default function Layout({ children }: { children: ReactNode }) {
  const meta = useMeta()
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[224px_minmax(0,1fr)]">
      <aside className="border-b border-rule bg-paper lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center gap-2.5 px-5 py-4 lg:py-5">
          <span aria-hidden className="grid size-6 place-items-center bg-ink">
            <span className="size-2.5 border-[1.5px] border-paper" />
          </span>
          <div className="leading-tight">
            <div className="text-[13px] font-semibold tracking-[-0.01em]">Cognition</div>
            <div className="text-[11px] text-muted">Talent Ops</div>
          </div>
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cx(
                  'flex shrink-0 items-center px-2.5 py-1.5 text-[13px] whitespace-nowrap',
                  isActive ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-sunk hover:text-ink',
                )
              }
            >
              {item.label}
              {item.to === '/reconciliation' && <OpenCount />}
            </NavLink>
          ))}
        </nav>
        <div className="hidden px-5 pt-4 pb-5 lg:mt-auto lg:block">
          <ViewAs />
          {meta.data && (
            <p className="mt-3 font-mono text-[11px] text-muted">Data as of {date(meta.data.as_of_date)}</p>
          )}
        </div>
        <div className="border-t border-rule px-5 py-3 lg:hidden">
          <ViewAs />
        </div>
      </aside>
      <main className="min-w-0 px-5 py-6 lg:px-10 lg:py-8">
        <div className="mx-auto max-w-[1280px]">{children}</div>
      </main>
    </div>
  )
}
