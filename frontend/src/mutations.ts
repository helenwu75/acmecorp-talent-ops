import { useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from './api'
import type { CandidateEditResult, Issue, ResolveAction, UploadResult } from './types'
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
    mutationFn: (restoreSources: boolean) =>
      apiFetch<{ ok: true }>('/admin/reset', { role, manager }, { method: 'POST', body: JSON.stringify({ restore_sources: restoreSources }) }),
    onSuccess: invalidate,
  })
}

export function useBulkResolve() {
  const { role, manager } = useViewer()
  const invalidate = useInvalidateAll()
  return useMutation({
    mutationFn: (body: { rule: string; option_id: string; note?: string }) =>
      apiFetch<{ resolved: number; ids: string[] }>('/issues/bulk-resolve', { role, manager }, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: invalidate,
  })
}

export function useUpload() {
  const { role, manager } = useViewer()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ file, upload }: { file: string; upload: File }) => {
      const form = new FormData()
      form.append('file', upload)
      return apiFetch<UploadResult>(`/sources/${file}`, { role, manager }, { method: 'POST', body: form })
    },
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

export interface NewCandidate {
  candidate_name: string
  role: string
  department: string
  level: string
  hiring_manager: string
  source: string
  applied_date?: string
}

export function useCandidateEdit() {
  const { role, manager } = useViewer()
  const queryClient = useQueryClient()
  const send = (path: string, method: string, body?: unknown) =>
    apiFetch<CandidateEditResult>(path, { role, manager }, { method, body: body === undefined ? undefined : JSON.stringify(body) })
  const onSuccess = () => queryClient.invalidateQueries()
  return {
    add: useMutation({ mutationFn: (c: NewCandidate) => send('/candidates', 'POST', c), onSuccess }),
    update: useMutation({
      mutationFn: ({ id, stage, rejection_reason }: { id: string; stage: string; rejection_reason?: string }) =>
        send(`/candidates/${encodeURIComponent(id)}`, 'PATCH', { stage, rejection_reason }),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: (id: string) => send(`/candidates/${encodeURIComponent(id)}`, 'DELETE'),
      onSuccess: (_, id) => {
        const key = `/candidates/${encodeURIComponent(id)}`
        void queryClient.cancelQueries({ queryKey: [key] })
        queryClient.removeQueries({ queryKey: [key] })
        void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== key })
      },
    }),
  }
}
