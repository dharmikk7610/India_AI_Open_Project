import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { LoadingCards, QueryView } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { profileSchema, type ProfileForm as Values } from '@/schemas/forms'
import { authApi } from '@/services/auth/authApi'
import { useAuthStore } from '@/stores/authStore'
import type { Profile } from '@/types/api'
import { Field } from './Field'

/** Name and email of whoever is logged in. */
export function ProfileForm() {
  const profile = useQuery({ queryKey: ['me'], queryFn: authApi.me })
  const logout = useAuthStore((s) => s.logout)
  return (
    <section className="space-y-4 panel p-5">
      <h2 className="font-semibold">Your account</h2>
      <QueryView query={profile} loading={<LoadingCards count={2} className="h-14" />}>
        {(data) => <NameForm profile={data} />}
      </QueryView>
      <Button variant="outline" onClick={logout}><LogOut /> Log out</Button>
    </section>
  )
}

function NameForm({ profile }: { profile: Profile }) {
  const client = useQueryClient()
  const form = useForm<Values>({ resolver: zodResolver(profileSchema), values: { name: profile.name } })
  const save = useMutation({
    mutationFn: (v: Values) => authApi.rename(v.name),
    onSuccess: (p) => {
      client.setQueryData(['me'], p)
      toast.success('Name saved')
    },
  })
  return (
    <form className="space-y-4" onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate>
      <Field label="Name" error={form.formState.errors.name?.message}><Input autoComplete="name" {...form.register('name')} /></Field>
      <Field label="Email" hint="Used to log in. It cannot be changed here."><Input value={profile.email} readOnly className="bg-muted" /></Field>
      <Button type="submit" disabled={!form.formState.isDirty || save.isPending}>{save.isPending ? 'Saving…' : 'Save name'}</Button>
    </form>
  )
}
