import { Progress } from '@/components/ui/progress'

/** A share of a whole, stated in words as well as drawn. */
export function Meter({ title, description, part, whole, unit, empty }: {
  title: string
  description: string
  part: number
  whole: number
  unit: string
  empty: string
}) {
  const percent = whole ? Math.round((part / whole) * 100) : 0
  return (
    <section className="panel p-5">
      <h2 className="font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
      {whole ? (
        <>
          <p className="mt-3 text-3xl font-bold">{percent}%</p>
          <Progress value={percent} aria-label={title} className="mt-2 h-2" />
          <p className="mt-2 text-sm text-muted-foreground">{part} of {whole} {unit}</p>
        </>
      ) : <p className="mt-4 text-sm text-muted-foreground">{empty}</p>}
    </section>
  )
}
