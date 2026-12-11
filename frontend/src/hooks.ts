import { useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { useContext } from 'react'
import { apiFetch } from './api'
import type { Meta, PageId } from './types'
import { ViewerContext, type ViewerState } from './viewer-context'

export function useViewer(): ViewerState {
  const ctx = useContext(ViewerContext)
  if (!ctx) throw new Error('useViewer must be used inside ViewerProvider')
  return ctx
}

export function useApi<T>(path: string, options?: Omit<UseQueryOptions<T>, 'queryKey' | 'queryFn'>) {
  const { role, manager } = useViewer()
  return useQuery<T>({
    queryKey: [path, role, role === 'hiring_manager' ? manager : null],
    queryFn: () => apiFetch<T>(path, { role, manager }),
    ...options,
  })
}

export function useMeta() {
  return useQuery<Meta>({
    queryKey: ['/meta'],
    queryFn: () => apiFetch<Meta>('/meta', { role: 'people_ops', manager: null }),
    staleTime: Infinity,
  })
}

export function useCanResolve(): boolean {
  const { role } = useViewer()
  const meta = useMeta()
  return meta.data?.roles.find((r) => r.id === role)?.can_resolve ?? false
}

export function usePages(): PageId[] | null {
  const { role } = useViewer()
  const meta = useMeta()
  return meta.data?.roles.find((r) => r.id === role)?.pages ?? null
}

export function useCanOpen(page: PageId): boolean {
  return usePages()?.includes(page) ?? false
}
