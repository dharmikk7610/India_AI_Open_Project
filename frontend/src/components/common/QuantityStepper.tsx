import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function QuantityStepper({ name, quantity, onChange }: { name: string; quantity: number; onChange: (n: number) => void }) {
  return (
    <div className="inline-flex items-center rounded-lg border bg-card" role="group" aria-label={`Quantity of ${name}`}>
      <Button variant="ghost" size="icon-sm" aria-label={`One less ${name}`} onClick={() => onChange(quantity - 1)}><Minus /></Button>
      <span className="w-7 text-center text-sm font-semibold" aria-live="polite">{quantity}</span>
      <Button variant="ghost" size="icon-sm" aria-label={`One more ${name}`} onClick={() => onChange(quantity + 1)}><Plus /></Button>
    </div>
  )
}
