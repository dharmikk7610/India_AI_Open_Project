import { Suspense } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { LoadingCards } from '@/components/common/States'

export function PageOutlet() {
  return (
    <ErrorBoundary key={useLocation().pathname}>
      <Suspense fallback={<div className="grid gap-4"><LoadingCards /></div>}><Outlet /></Suspense>
    </ErrorBoundary>
  )
}
