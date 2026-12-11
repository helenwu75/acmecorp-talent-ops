import { createContext } from 'react'
import type { ViewerHeaders } from './api'
import type { RoleId } from './types'

export interface ViewerState extends ViewerHeaders {
  setRole: (role: RoleId) => void
  setManager: (manager: string) => void
}

export const ViewerContext = createContext<ViewerState | null>(null)
