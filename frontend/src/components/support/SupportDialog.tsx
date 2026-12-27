import { Headset } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { shortId } from '@/utils/format'
import { SupportChat } from './SupportChat'

export function SupportDialog({ orderId, restaurant }: { orderId: string; restaurant: string }) {
  return (
    <Sheet>
      <SheetTrigger asChild><Button variant="outline"><Headset /> Get help</Button></SheetTrigger>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b"><SheetTitle>Support</SheetTitle><SheetDescription>Answers come from your live order data.</SheetDescription></SheetHeader>
        <SupportChat orderId={orderId} context={`order ${shortId(orderId)} from ${restaurant}`} className="flex-1" />
      </SheetContent>
    </Sheet>
  )
}
