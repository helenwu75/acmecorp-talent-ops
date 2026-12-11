import type { RoleId } from './types'

export class ApiError extends Error {
  status: number
  body: unknown
  constructor(status: number, message: string, body: unknown) {
    super(message)
    this.status = status
    this.body = body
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
  if (init?.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const res = await fetch(`/api${path}`, { ...init, headers })
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null)
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string'
        ? body.detail
        : res.statusText
    throw new ApiError(res.status, detail, body)
  }
  return res.json() as Promise<T>
}

export function toQuery(params: Record<string, string | undefined>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v)
  const s = q.toString()
  return s ? `?${s}` : ''
}

export async function download(path: string, viewer: ViewerHeaders, filename: string): Promise<void> {
  const headers = new Headers({ 'X-View-As': viewer.role })
  if (viewer.role === 'hiring_manager' && viewer.manager) headers.set('X-Manager', viewer.manager)
  const res = await fetch(`/api${path}`, { headers })
  if (!res.ok) throw new ApiError(res.status, res.statusText, null)
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
