import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { Field } from '@/components/forms/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DEMO_MODE } from '@/constants/config'
import { DemoLogin } from '@/demo/DemoLogin'
import { loginSchema, type LoginForm } from '@/schemas/forms'
import { errorMessage } from '@/services/api/errors'
import { authApi } from '@/services/auth/authApi'
import { useAuthStore } from '@/stores/authStore'
import { AuthShell } from './AuthShell'

export function LoginPage() {
  const { login, expired } = useAuthStore()
  const form = useForm<LoginForm>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } })
  const submit = useMutation({
    mutationFn: (v: LoginForm) => authApi.login(v.email, v.password),
    meta: { silent: true },
    onSuccess: login, // the route guard then opens the right dashboard
  })
  const { errors } = form.formState
  return (
    <AuthShell title="Log in" subtitle="Welcome back.">
      {expired && <p role="status" className="mb-4 rounded-lg bg-pending-soft px-3 py-2 text-sm text-pending">Your session has ended. Log in again to continue.</p>}
      <form noValidate className="space-y-4" onSubmit={form.handleSubmit((v) => submit.mutate(v))}>
        <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" {...form.register('email')} /></Field>
        <Field label="Password" error={errors.password?.message}><Input type="password" autoComplete="current-password" {...form.register('password')} /></Field>
        {submit.error && <p role="alert" className="text-sm text-destructive">{errorMessage(submit.error)}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={submit.isPending}>{submit.isPending ? 'Logging in…' : 'Log in'}</Button>
      </form>
      <p className="mt-5 text-center text-sm text-muted-foreground">New here? <Link to="/register" className="font-semibold text-primary hover:underline">Create an account</Link></p>
      {DEMO_MODE && <DemoLogin />}
    </AuthShell>
  )
}
