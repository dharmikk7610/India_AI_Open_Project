import { useEffect, type ReactNode } from 'react'
import { Logo } from '@/components/common/Logo'
import { DemoBanner } from '@/demo/DemoBanner'

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · Tomato` }, [title])
  return (
    <div className="flex min-h-dvh flex-col">
      <DemoBanner />
      <div className="grid flex-1 lg:grid-cols-2">
        <aside className="hidden flex-col justify-between bg-brand p-12 text-white lg:flex">
          <span className="flex items-center gap-3 text-2xl font-extrabold tracking-tight">
            <span className="grid size-12 place-items-center rounded-full bg-white"><img src="/tomato.svg" alt="" className="size-8" /></span> tomato
          </span>
          <div className="max-w-md">
            <p className="text-5xl leading-[1.05] font-extrabold tracking-tight">Hot food, and a rider you can follow all the way.</p>
            <p className="mt-5 text-lg font-medium">One platform for customers, restaurants and riders.</p>
          </div>
          <span />
        </aside>
        <main className="flex items-center justify-center px-5 py-10">
          <div className="w-full max-w-md">
            <Logo className="mb-8 lg:hidden" />
            <h1 className="text-3xl font-bold">{title}</h1>
            <p className="mt-1.5 mb-6 text-muted-foreground">{subtitle}</p>
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
