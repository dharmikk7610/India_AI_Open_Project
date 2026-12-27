import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { Bike, ShoppingBag, Store } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { Field } from '@/components/forms/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { registerSchema, type RegisterForm } from '@/schemas/forms'
import { errorMessage } from '@/services/api/errors'
import { authApi } from '@/services/auth/authApi'
import { useAuthStore } from '@/stores/authStore'
import type { LatLng } from '@/types/geo'
import { AuthShell } from './AuthShell'

const LocationPicker = lazy(() => import('@/components/maps/LocationPicker').then((m) => ({ default: m.LocationPicker })))

const ROLES = [
  { value: 'CUSTOMER', label: 'Customer', icon: ShoppingBag },
  { value: 'RESTAURANT', label: 'Restaurant', icon: Store },
  { value: 'RIDER', label: 'Rider', icon: Bike },
] as const

export function RegisterPage() {
  const login = useAuthStore((s) => s.login)
  const [position, setPosition] = useState<LatLng | null>(null)
  const [pinMissing, setPinMissing] = useState(false)
  const form = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'CUSTOMER', name: '', email: '', password: '', confirm: '' },
  })
  const role = useWatch({ control: form.control, name: 'role' })
  const submit = useMutation({
    mutationFn: ({ confirm: _confirm, ...v }: RegisterForm) =>
      authApi.register({ ...v, ...(v.role === 'RESTAURANT' && position) }),
    meta: { silent: true },
    onSuccess: login,
  })
  const { errors } = form.formState
  return (
    <AuthShell title="Create an account" subtitle="It takes less than a minute.">
      <form noValidate className="space-y-4" onSubmit={form.handleSubmit((v) => {
        if (v.role === 'RESTAURANT' && !position) return setPinMissing(true)
        submit.mutate(v)
      })}>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">I am a</legend>
          <div className="grid grid-cols-3 gap-2">
            {ROLES.map(({ value, label, icon: Icon }) => (
              <label key={value} className="flex cursor-pointer flex-col items-center gap-1.5 panel py-3 text-sm font-medium has-checked:border-brand has-checked:bg-brand-soft has-checked:text-accent-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
                <input type="radio" value={value} className="sr-only" {...form.register('role')} />
                <Icon className="size-5" aria-hidden /> {label}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label={role === 'RESTAURANT' ? 'Restaurant name' : 'Name'} error={errors.name?.message}><Input autoComplete="name" {...form.register('name')} /></Field>
        <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" {...form.register('email')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" error={errors.password?.message}><Input type="password" autoComplete="new-password" {...form.register('password')} /></Field>
          <Field label="Repeat password" error={errors.confirm?.message}><Input type="password" autoComplete="new-password" {...form.register('confirm')} /></Field>
        </div>
        {role === 'RESTAURANT' && (
          <div>
            <p className="mb-1.5 text-sm font-medium">Where riders collect orders</p>
            <Suspense fallback={<Skeleton className="h-52 rounded-xl" />}><LocationPicker className="h-52" value={position} onChange={(p) => { setPosition(p); setPinMissing(false) }} /></Suspense>
            {pinMissing && <p role="alert" className="mt-1 text-sm text-destructive">Place the pin on the map first.</p>}
          </div>
        )}
        {submit.error && <p role="alert" className="text-sm text-destructive">{errorMessage(submit.error)}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={submit.isPending}>{submit.isPending ? 'Creating…' : 'Create account'}</Button>
      </form>
      <p className="mt-5 text-center text-sm text-muted-foreground">Already registered? <Link to="/login" className="font-semibold text-primary hover:underline">Log in</Link></p>
    </AuthShell>
  )
}
