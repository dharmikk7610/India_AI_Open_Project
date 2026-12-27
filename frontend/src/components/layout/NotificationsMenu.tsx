import { useQuery } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { authApi } from '@/services/auth/authApi'
import { useProfileId } from '@/stores/authStore'
import { formatAgo } from '@/utils/format'
import { LoadingCards, QueryView } from '../common/States'

export function NotificationsMenu() {
  const id = useProfileId()
  const storageKey = `tomato-notifications-seen-${id}`
  const [seen, setSeen] = useState(() => localStorage.getItem(storageKey) ?? '')
  const notifications = useQuery({ queryKey: ['notifications', id], queryFn: authApi.notifications, refetchInterval: 15_000 })
  const unread = notifications.data?.filter((n) => n.created_at > seen).length ?? 0

  function opened(open: boolean) {
    const newest = notifications.data?.[0]?.created_at
    if (!open || !newest) return
    localStorage.setItem(storageKey, newest)
    setSeen(newest)
  }

  return (
    <Sheet onOpenChange={opened}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}>
          <Bell />{unread > 0 && <span className="absolute top-1 right-1 grid min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4.5 font-bold text-primary-foreground">{unread}</span>}
        </Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader><SheetTitle>Notifications</SheetTitle><SheetDescription>The latest 50</SheetDescription></SheetHeader>
        <div className="space-y-2 overflow-y-auto px-4 pb-4">
          <QueryView query={notifications} loading={<LoadingCards className="h-14" />}>
            {(list) => list.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : list.map((n) => (
              <div key={n.id} className="rounded-lg border p-3">
                <p className="text-sm break-words">{n.message}</p>
                <p className="mt-1 text-xs text-muted-foreground">{formatAgo(n.created_at)}</p>
              </div>
            ))}
          </QueryView>
        </div>
      </SheetContent>
    </Sheet>
  )
}
