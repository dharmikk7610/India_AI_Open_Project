import { useMutation } from '@tanstack/react-query'
import { FlaskConical } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ApiError, errorMessage } from '@/services/api/errors'
import { useAuthStore } from '@/stores/authStore'
import { createDemoAccounts, loadDemoAccounts } from './demoAccounts'

export function DemoLogin() {
  const [accounts, setAccounts] = useState(loadDemoAccounts)
  const login = useAuthStore((s) => s.login)
  const create = useMutation({ mutationFn: createDemoAccounts, meta: { silent: true }, onSuccess: setAccounts })
  return (
    <section className="mt-6 rounded-xl border border-dashed bg-card p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><FlaskConical className="size-4" aria-hidden /> Demo accounts</h2>
      <p className="mt-1 mb-3 text-xs text-muted-foreground">
        Simulated people on the real backend. Open each role in its own browser tab to play a whole delivery.
      </p>
      {accounts.length > 0 && (
        <div className="mb-3 grid gap-2">
          {accounts.map((a) => (
            <Button key={a.id} variant="outline" className="justify-between" onClick={() => login(a)}>
              <span className="truncate">{a.label}</span>
              <span className="text-xs font-normal text-muted-foreground capitalize">{a.role.toLowerCase()}</span>
            </Button>
          ))}
        </div>
      )}
      <Button variant={accounts.length ? 'ghost' : 'secondary'} size="sm" className="w-full" disabled={create.isPending} onClick={() => create.mutate()}>
        {create.isPending ? 'Creating…' : accounts.length ? 'Create a new set' : 'Create demo accounts'}
      </Button>
      {create.error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {create.error instanceof ApiError && create.error.status === 404
            ? 'This backend does not allow demo accounts. Start it with EVAL_ENABLED=true.' : errorMessage(create.error)}
        </p>
      )}
    </section>
  )
}
