import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function Pagination({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) {
  if (total <= size) return null
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>{page * size + 1}–{Math.min(total, (page + 1) * size)} of {total}</span>
      <span className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft /> Newer</Button>
        <Button variant="outline" size="sm" disabled={(page + 1) * size >= total} onClick={() => onPage(page + 1)}>Older <ChevronRight /></Button>
      </span>
    </nav>
  )
}
