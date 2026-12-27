import { CalendarDays } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PERIODS, type Period } from '@/constants/dates'

export function PeriodSelect({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Period)}>
      <SelectTrigger aria-label="Order date" className="w-40"><CalendarDays className="text-muted-foreground" aria-hidden /><SelectValue /></SelectTrigger>
      <SelectContent>{Object.entries(PERIODS).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
    </Select>
  )
}
