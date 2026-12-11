import { useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from './api'
import type { Issue, ResolveAction } from './types'
import { useViewer } from './hooks'

export interface ResolveBody {
  action: ResolveAction
  option_id?: string
  value?: string | number
  note?: string
}

function useInvalidateAll() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== '/meta' })
}

export function useResolve(issueId: string) {
  const { role, manager } = useViewer()
  const invalidate = useInvalidateAll()
  return useMutation({
    mutationFn: (body: ResolveBody) =>
      apiFetch<Issue>(`/issues/${encodeURIComponent(issueId)}/resolve`, { role, manager }, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: invalidate,
  })
}

export function useReopen(issueId: string) {
  const { role, manager } = useViewer()
  const invalidate = useInvalidateAll()
  return useMutation({
    mutationFn: () => apiFetch<Issue>(`/issues/${encodeURIComponent(issueId)}/reopen`, { role, manager }, { method: 'POST' }),
    onSuccess: invalidate,
  })
}

export function useReset() {
  const { role, manager } = useViewer()
  const invalidate = useInvalidateAll()
  return useMutation({
    mutationFn: () => apiFetch<{ ok: true }>('/admin/reset', { role, manager }, { method: 'POST' }),
    onSuccess: invalidate,
  })
}
