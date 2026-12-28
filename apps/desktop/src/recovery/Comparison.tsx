import { Component, lazy, Suspense, type ComponentProps, type ReactNode } from 'react'

const Diff = lazy(async () => ({ default: (await import('../editor/DiskComparison')).DiskComparison }))

class ComparisonBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) return <p role="alert">Couldn’t display the differences. Your edits are still available.</p>
    return this.props.children
  }
}

export function Comparison(props: ComponentProps<typeof Diff>) {
  return <ComparisonBoundary>
    <Suspense fallback={<p role="status">Preparing comparison…</p>}>
      <Diff {...props} />
    </Suspense>
  </ComparisonBoundary>
}
