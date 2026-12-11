import { Component, type ReactNode } from 'react'
import { Empty } from './ui'

export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (this.state.error) return <Empty title="This page failed to render">{this.state.error.message}</Empty>
    return this.props.children
  }
}
