import { Switch } from '@/components/ui/switch'
import { useNow } from '@/hooks/useNow'
import { useRiderDuty } from '@/hooks/riderDuty'
import { formatAgo } from '@/utils/format'

export function DutyCard() {
  const { onDuty, switching, setOnDuty, lastSentAt, problem, position, simulated } = useRiderDuty()
  const now = useNow(1_000)
  return (
    <section className="panel p-5">
      <label className="flex cursor-pointer items-center justify-between gap-4">
        <span><b className="block text-lg">{onDuty ? 'You are on duty' : 'You are off duty'}</b>
          <span className="text-sm text-muted-foreground">{onDuty ? 'Your location is shared every 5 seconds.' : 'Go on duty to share your location and receive offers.'}</span></span>
        <Switch checked={onDuty} disabled={switching} onCheckedChange={setOnDuty} aria-label="On duty" />
      </label>
      {onDuty && (
        <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-sm ${problem ? 'bg-destructive/10 text-destructive' : 'bg-muted'}`}>
          {problem ?? (lastSentAt && position
            ? `${simulated ? 'Simulated GPS: ' : ''}${position.lat.toFixed(5)}, ${position.lng.toFixed(5)} · sent ${formatAgo(new Date(lastSentAt).toISOString(), now)}`
            : 'Waiting for your first position…')}
        </p>
      )}
    </section>
  )
}
