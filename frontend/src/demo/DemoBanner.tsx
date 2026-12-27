import { FlaskConical } from 'lucide-react'
import { DEMO_MODE } from '@/constants/config'

export function DemoBanner() {
  if (!DEMO_MODE) return null
  return (
    <p className="flex items-center justify-center gap-2 bg-foreground px-4 py-1.5 text-center text-xs font-medium text-background">
      <FlaskConical className="size-3.5 shrink-0" aria-hidden />
      Demo mode: accounts, payments and rider movement are simulated. Orders run on the real backend.
    </p>
  )
}
