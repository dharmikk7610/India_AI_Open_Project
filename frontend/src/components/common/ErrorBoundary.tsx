import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

/** Catches bugs, and pages that fail to download after a new release. With `part`, only that part is replaced. */
export class ErrorBoundary extends Component<{ children: ReactNode; part?: string }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    if (this.props.part) {
      return (
        <div role="alert" className="grid size-full min-h-40 place-items-center p-4 text-center text-sm">
          <div>
            <p className="mb-2">The {this.props.part} stopped working. The rest of the page is fine.</p>
            <Button variant="outline" size="sm" onClick={() => this.setState({ failed: false })}>Show it again</Button>
          </div>
        </div>
      )
    }
    return (
      <div role="alert" className="grid min-h-[60vh] place-items-center p-6 text-center">
        <div>
          <h1 className="text-xl font-bold">{navigator.onLine ? 'This page stopped working' : 'You are offline'}</h1>
          <p className="mt-1 mb-4 text-muted-foreground">{navigator.onLine ? 'Reloading usually fixes it.' : 'This page could not be loaded. Reload once you are connected again.'} Your orders are safe on the server.</p>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      </div>
    )
  }
}
