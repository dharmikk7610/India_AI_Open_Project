import { Link } from 'react-router-dom'
import { Logo } from '@/components/common/Logo'
import { Button } from '@/components/ui/button'

export function NotFoundPage() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <Logo className="mb-6" />
        <h1 className="text-2xl font-bold">There is nothing at this address</h1>
        <Button asChild className="mt-5"><Link to="/">Go to the start page</Link></Button>
      </div>
    </main>
  )
}
