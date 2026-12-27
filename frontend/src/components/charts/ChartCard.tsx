import { Table2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export interface ChartTable {
  head: string[]
  rows: (string | number)[][]
}

/** Every chart also exists as a table, for screen readers and for exact values. */
export function ChartCard({ title, description, table, empty, legend, children }: {
  title: string
  description?: string
  table: ChartTable
  /** Shown instead of the chart when there is nothing to plot. */
  empty: string
  legend?: { label: string; color: string }[]
  children: ReactNode
}) {
  const [asTable, setAsTable] = useState(false)
  return (
    <section className="flex min-w-0 flex-col panel p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {table.rows.length > 0 && (
          <Button variant="ghost" size="sm" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}><Table2 /> {asTable ? 'Chart' : 'Table'}</Button>
        )}
      </div>
      {table.rows.length === 0 ? <p className="grid h-60 place-items-center text-sm text-muted-foreground">{empty}</p>
        : asTable ? (
          <div className="h-60 overflow-auto">
            <Table>
              <TableHeader><TableRow>{table.head.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
              <TableBody>{table.rows.map((r) => <TableRow key={String(r[0])}>{r.map((c, i) => <TableCell key={i}>{c}</TableCell>)}</TableRow>)}</TableBody>
            </Table>
          </div>
        ) : (
          <>
            {legend && (
              <ul className="mb-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
                {legend.map((l) => (
                  <li key={l.label} className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm" style={{ background: l.color }} aria-hidden /> {l.label}
                  </li>
                ))}
              </ul>
            )}
            <div className="h-60"><ErrorBoundary part="chart">{children}</ErrorBoundary></div>
          </>
        )}
    </section>
  )
}
