import type { RoleId } from './types'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface ViewerHeaders {
  role: RoleId
  manager: string | null
}

export async function apiFetch<T>(path: string, viewer: ViewerHeaders, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  headers.set('X-View-As', viewer.role)
  if (viewer.role === 'hiring_manager' && viewer.manager) headers.set('X-Manager', viewer.manager)
  if (init?.body) headers.set('Content-Type', 'application/json')
  const res = await fetch(`/api${path}`, { ...init, headers })
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null)
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string'
        ? body.detail
        : res.statusText
    throw new ApiError(res.status, detail)
  }
  return res.json() as Promise<T>
}

export function toQuery(params: Record<string, string | undefined>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v)
  const s = q.toString()
  return s ? `?${s}` : ''
}
