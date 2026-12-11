import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ViewerHeaders } from './api'
import { ViewerContext, type ViewerState } from './viewer-context'
import type { RoleId } from './types'

const STORAGE_KEY = 'talent-ops-viewer'

function readStored(): ViewerHeaders {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && 'role' in parsed) {
        const p = parsed as { role: RoleId; manager?: string | null }
        return { role: p.role, manager: p.manager ?? null }
      }
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY)
  }
  return { role: 'people_ops', manager: null }
}

export function ViewerProvider({ children }: { children: ReactNode }) {
  const [viewer, setViewer] = useState<ViewerHeaders>(readStored)
  useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(viewer)), [viewer])
  const value = useMemo<ViewerState>(
    () => ({
      ...viewer,
      setRole: (role) => setViewer((v) => ({ ...v, role })),
      setManager: (manager) => setViewer((v) => ({ ...v, manager })),
    }),
    [viewer],
  )
  return <ViewerContext.Provider value={value}>{children}</ViewerContext.Provider>
}

