import type { ReactNode } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

export interface Column<T> {
  header: string
  cell: (row: T) => ReactNode
  align?: 'right'
  /** Long text gets a limited width and wraps. */
  wide?: boolean
}

/** The table used for every list. Give `card` for lists that people use on a phone: it replaces the table there. */
export function DataTable<T>({ label, columns, rows, rowKey, card, selected }: {
  label: string
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  card?: (row: T) => ReactNode
  selected?: string | null
}) {
  return (
    <>
      <div className={cn('panel overflow-hidden', card && 'hidden lg:block')}>
        <Table aria-label={label}>
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              {columns.map((c) => (
                <TableHead key={c.header} className={cn('px-4 text-xs font-semibold text-muted-foreground', c.align === 'right' && 'text-right')}>{c.header}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={rowKey(row)} data-state={selected === rowKey(row) ? 'selected' : undefined}>
                {columns.map((c) => (
                  <TableCell key={c.header} className={cn('px-4 py-3', c.align === 'right' && 'text-right tabular-nums', c.wide && 'max-w-64 min-w-44 whitespace-normal')}>{c.cell(row)}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {card && <ul aria-label={label} className="grid gap-3 sm:grid-cols-2 lg:hidden">{rows.map((row) => <li key={rowKey(row)} className="min-w-0">{card(row)}</li>)}</ul>}
    </>
  )
}
