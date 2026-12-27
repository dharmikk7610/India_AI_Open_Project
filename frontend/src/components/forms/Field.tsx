import { cloneElement, useId, type ReactElement } from 'react'
import { Label } from '@/components/ui/label'

interface ControlProps {
  id?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

/** Label, control, hint and error, wired together for screen readers. */
export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactElement<ControlProps> }) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {cloneElement(children, { id, 'aria-invalid': !!error, 'aria-describedby': error || hint ? `${id}-note` : undefined })}
      {(error || hint) && (
        <p id={`${id}-note`} className={error ? 'text-sm text-destructive' : 'text-xs text-muted-foreground'}>{error ?? hint}</p>
      )}
    </div>
  )
}
