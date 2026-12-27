import { useMutation } from '@tanstack/react-query'
import { Bot, Send } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { OrderBadge, Pill } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DELAY_LABEL, isFinished } from '@/constants/orders'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api/errors'
import { supportApi } from '@/services/support/supportApi'
import type { SupportAnswer } from '@/types/api'

interface Message {
  from: 'user' | 'support' | 'error'
  text: string
  note?: string
  facts?: SupportAnswer['facts']
}

const SUGGESTIONS = ['Where is my order?', 'Why is my order late?', 'Where is my rider?', 'What is my latest ETA?']

/** Shows only what the backend answers; nothing about the order is worked out here. */
export function SupportChat({ orderId, context, className }: { orderId: string; context: string; className?: string }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const add = (m: Message) => setMessages((all) => [...all, m])
  const ask = useMutation({
    mutationFn: (question: string) => supportApi.ask(orderId, question),
    meta: { silent: true },
    onSuccess: (a) => add({ from: 'support', text: a.answer, facts: a.facts, note: a.source === 'AI' ? 'AI answer, based on live order data' : 'Automatic answer from live order data' }),
    onError: (e) => add({ from: 'error', text: errorMessage(e) }),
  })
  useEffect(() => {
    if (messages.length) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [messages, ask.isPending])

  function send(question: string) {
    const text = question.trim()
    if (!text || ask.isPending) return
    add({ from: 'user', text })
    setDraft('')
    ask.mutate(text)
  }

  const suggestions = SUGGESTIONS.map((q) => (
    <button key={q} type="button" disabled={ask.isPending} onClick={() => send(q)} className={cn('shrink-0 bg-muted/70 font-medium transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50',
      messages.length ? 'rounded-full px-3 py-2 text-xs' : 'rounded-xl px-4 py-3 text-left text-sm')}>{q}</button>
  ))

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <p className="text-center text-xs text-muted-foreground">Asking about {context}</p>
        {messages.length === 0 && (
          <div className="mx-auto max-w-md py-6 text-center">
            <span className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-brand-soft text-primary"><Bot className="size-6" aria-hidden /></span>
            <p className="font-semibold">What would you like to know?</p>
            <p className="mt-1 mb-5 text-sm text-muted-foreground">Answers are based on what the system knows about this order right now.</p>
            <div className="grid gap-2 sm:grid-cols-2">{suggestions}</div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={cn('flex gap-2', m.from === 'user' && 'justify-end')}>
            {m.from !== 'user' && <span className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-primary"><Bot className="size-4" aria-hidden /></span>}
            <div className="max-w-[80%]">
              <p className={cn('rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap', m.from === 'user' ? 'rounded-br-sm bg-primary text-primary-foreground'
                : m.from === 'error' ? 'rounded-bl-sm bg-destructive/10 text-destructive' : 'rounded-bl-sm bg-muted')}>{m.text}</p>
              {m.facts && (
                <p className="mt-1.5 flex flex-wrap items-center gap-1.5 px-1"><OrderBadge status={m.facts.status} />
                  {m.facts.eta_minutes !== null && !isFinished(m.facts.status) && <Pill tone="info">ETA {m.facts.eta_minutes} min</Pill>}
                  {m.facts.delay.delayed && <Pill tone="pending">{DELAY_LABEL[m.facts.delay.reason]}</Pill>}</p>
              )}
              {m.note && <p className="mt-1 px-1 text-[11px] text-muted-foreground">{m.note}</p>}
            </div>
          </div>
        ))}
        {ask.isPending && (
          <div role="status" className="flex items-center gap-1 pl-10">
            <span className="sr-only">Looking up your order</span>
            {[0, 150, 300].map((d) => <span key={d} aria-hidden className="size-2 animate-bounce rounded-full bg-muted-foreground/50" style={{ animationDelay: `${d}ms` }} />)}
          </div>
        )}
        <div ref={end} />
      </div>
      <div className="border-t p-3">
        {messages.length > 0 && <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">{suggestions}</div>}
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); send(draft) }} className="flex gap-2">
          <Input aria-label="Your question" placeholder="Ask about this order" maxLength={1000} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <Button type="submit" size="icon" aria-label="Send" disabled={!draft.trim() || ask.isPending}><Send /></Button>
        </form>
      </div>
    </div>
  )
}
