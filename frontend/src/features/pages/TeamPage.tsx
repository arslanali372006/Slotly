import { Plus, UserRound } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/Dialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/Select'
import { Skeleton } from '../../components/ui/Skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/Tabs'
import { useToast } from '../../components/ui/Toast'
import { getErrorMessage } from '../../lib/errors'
import {
  useBranches,
  useCreateBranch,
  useCreateStaff,
  useCreateTeamLogin,
  useStaffList,
} from '../salon/api'
import { WeeklyHoursEditor } from '../salon/WeeklyHoursEditor'

const NO_BRANCH = 'none'

function StylistsTab() {
  const { t } = useTranslation()
  const toast = useToast()
  const staff = useStaffList()
  const branches = useBranches()
  const create = useCreateStaff()
  const [open, setOpen] = useState(false)
  const [branchId, setBranchId] = useState(NO_BRANCH)
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<{ name: string }>({ defaultValues: { name: '' } })

  const submit = handleSubmit(async ({ name }) => {
    setFormError(null)
    try {
      await create.mutateAsync({ name: name.trim(), ...(branchId !== NO_BRANCH ? { branch_id: branchId } : {}) })
      toast({ title: t('teamPage.stylistAdded'), variant: 'success' })
      reset()
      setBranchId(NO_BRANCH)
      setOpen(false)
    } catch (error) {
      setFormError(getErrorMessage(error))
    }
  })

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-prose text-sm text-muted">{t('teamPage.stylistsDescription')}</p>
        <Button onClick={() => setOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          {t('teamPage.addStylist')}
        </Button>
      </div>
      {staff.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : staff.isError ? (
        <ApiErrorState error={staff.error} onRetry={() => void staff.refetch()} title={t('common.loadError')} />
      ) : staff.data.length === 0 ? (
        <EmptyState title={t('teamPage.noStylists')} description={t('teamPage.noStylistsDescription')} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {staff.data.map((member) => (
            <li key={member.id}>
              <Card className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-chip bg-blush text-accent">
                  <UserRound aria-hidden="true" className="size-5" />
                </span>
                <div className="grid">
                  <span className="font-semibold">{member.name}</span>
                  <span className="text-sm text-muted">
                    {branches.data?.find((branch) => branch.id === member.branch_id)?.name ?? ''}
                  </span>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>{t('teamPage.addStylist')}</DialogTitle>
          <DialogDescription className="sr-only">{t('teamPage.stylistsDescription')}</DialogDescription>
          <form className="mt-5 grid gap-4" noValidate onSubmit={(event) => void submit(event)}>
            {formError ? (
              <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm" role="alert">
                {formError}
              </p>
            ) : null}
            <FormField id="stylist-name" label={t('teamPage.stylistName')} error={errors.name?.message}>
              <Input
                id="stylist-name"
                aria-invalid={Boolean(errors.name)}
                {...register('name', {
                  validate: (value) => (value.trim().length >= 1 && value.trim().length <= 80) || t('teamPage.stylistNameError'),
                })}
              />
            </FormField>
            {branches.data && branches.data.length > 0 ? (
              <FormField id="stylist-branch" label={`${t('teamPage.branch')} (${t('common.optional')})`}>
                <Select value={branchId} onValueChange={setBranchId}>
                  <SelectTrigger id="stylist-branch">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_BRANCH}>{t('teamPage.noBranch')}</SelectItem>
                    {branches.data.map((branch) => (
                      <SelectItem key={branch.id} value={branch.id}>
                        {branch.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            ) : null}
            <Button type="submit" loading={create.isPending}>
              {t('common.add')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function HoursTab() {
  const { t } = useTranslation()
  const staff = useStaffList()
  const [chosen, setChosen] = useState<string | undefined>()
  const staffId = chosen ?? staff.data?.[0]?.id

  if (staff.isPending) {
    return <Skeleton className="h-40 w-full" />
  }
  if (staff.isError) {
    return <ApiErrorState error={staff.error} onRetry={() => void staff.refetch()} title={t('common.loadError')} />
  }
  if (staff.data.length === 0) {
    return <EmptyState title={t('teamPage.noStylists')} description={t('teamPage.noStylistsDescription')} />
  }
  return (
    <div className="grid gap-4">
      <p className="max-w-prose text-sm text-muted">{t('teamPage.hoursDescription')}</p>
      <FormField id="hours-staff" label={t('teamPage.chooseStylist')}>
        <Select value={staffId ?? ''} onValueChange={setChosen}>
          <SelectTrigger id="hours-staff" className="max-w-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {staff.data.map((member) => (
              <SelectItem key={member.id} value={member.id}>
                {member.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      {staffId ? <WeeklyHoursEditor key={staffId} staffId={staffId} /> : null}
    </div>
  )
}

function BranchesTab() {
  const { t } = useTranslation()
  const toast = useToast()
  const branches = useBranches()
  const create = useCreateBranch()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<{ name: string; address: string }>({ defaultValues: { name: '', address: '' } })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      await create.mutateAsync({
        name: values.name.trim(),
        ...(values.address.trim() ? { address: values.address.trim() } : {}),
      })
      toast({ title: t('teamPage.branchAdded'), variant: 'success' })
      reset()
    } catch (error) {
      setFormError(getErrorMessage(error))
    }
  })

  return (
    <div className="grid gap-4">
      <p className="max-w-prose text-sm text-muted">{t('teamPage.branchesDescription')}</p>
      {branches.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : branches.isError ? (
        <ApiErrorState error={branches.error} onRetry={() => void branches.refetch()} title={t('common.loadError')} />
      ) : branches.data.length === 0 ? (
        <p className="text-sm text-muted">{t('teamPage.noBranches')}</p>
      ) : (
        <ul className="grid gap-2">
          {branches.data.map((branch) => (
            <li key={branch.id}>
              <Card className="grid gap-1 py-3">
                <span className="font-semibold">{branch.name}</span>
                {branch.address ? <span className="text-sm text-muted">{branch.address}</span> : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <Card>
        <form className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={(event) => void submit(event)}>
          <h2 className="font-heading text-lg font-semibold sm:col-span-2">{t('teamPage.addBranch')}</h2>
          {formError ? (
            <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm sm:col-span-2" role="alert">
              {formError}
            </p>
          ) : null}
          <FormField id="branch-name" label={t('teamPage.branchName')} error={errors.name?.message}>
            <Input
              id="branch-name"
              aria-invalid={Boolean(errors.name)}
              {...register('name', { validate: (value) => value.trim().length > 0 || t('servicesPage.nameError') })}
            />
          </FormField>
          <FormField id="branch-address" label={`${t('teamPage.branchAddress')} (${t('common.optional')})`}>
            <Input id="branch-address" {...register('address')} />
          </FormField>
          <div className="sm:col-span-2">
            <Button type="submit" loading={create.isPending}>
              {t('teamPage.addBranch')}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  )
}

interface LoginFields {
  name: string
  email: string
  phone: string
  password: string
}

function FrontDeskTab() {
  const { t } = useTranslation()
  const create = useCreateTeamLogin()
  const [created, setCreated] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<LoginFields>({ defaultValues: { name: '', email: '', phone: '', password: '' } })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    setCreated(null)
    try {
      await create.mutateAsync({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
        ...(values.phone.trim() ? { phone: values.phone.trim() } : {}),
      })
      setCreated(values.email.trim())
      reset()
    } catch (error) {
      setFormError(error instanceof ApiError && error.status === 409 ? t('teamPage.emailTaken') : getErrorMessage(error))
    }
  })

  return (
    <div className="grid max-w-xl gap-4">
      <p className="text-sm text-muted">{t('teamPage.frontDeskDescription')}</p>
      <p className="rounded-card bg-blush px-3 py-2 text-sm">{t('teamPage.frontDeskNote')}</p>
      {created ? (
        <div className="rounded-card border border-ok/50 bg-ok/10 p-3 text-sm" role="status">
          <p className="font-semibold">{t('teamPage.loginCreated', { email: created })}</p>
          <p className="mt-1 text-muted">{t('teamPage.loginCreatedHint')}</p>
        </div>
      ) : null}
      <Card>
        <form className="grid gap-4" noValidate onSubmit={(event) => void submit(event)}>
          {formError ? (
            <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm" role="alert">
              {formError}
            </p>
          ) : null}
          <FormField id="login-name" label={t('teamPage.loginName')} error={errors.name?.message}>
            <Input
              id="login-name"
              autoComplete="off"
              aria-invalid={Boolean(errors.name)}
              {...register('name', { validate: (value) => (value.trim().length >= 1 && value.trim().length <= 80) || t('servicesPage.nameError') })}
            />
          </FormField>
          <FormField id="login-email" label={t('teamPage.loginEmail')} error={errors.email?.message}>
            <Input
              id="login-email"
              type="email"
              autoComplete="off"
              aria-invalid={Boolean(errors.email)}
              {...register('email', { validate: (value) => /^\S+@\S+\.\S+$/.test(value.trim()) || t('auth.validation.email') })}
            />
          </FormField>
          <FormField id="login-phone" label={`${t('teamPage.loginPhone')} (${t('common.optional')})`}>
            <Input id="login-phone" type="tel" autoComplete="off" {...register('phone')} />
          </FormField>
          <FormField id="login-password" label={t('teamPage.loginPassword')} hint={t('signup.passwordHint')} error={errors.password?.message}>
            <Input
              id="login-password"
              type="text"
              autoComplete="off"
              aria-invalid={Boolean(errors.password)}
              {...register('password', { validate: (value) => (value.length >= 8 && value.length <= 128) || t('signup.passwordError') })}
            />
          </FormField>
          <Button type="submit" loading={create.isPending}>
            {t('teamPage.createLogin')}
          </Button>
        </form>
      </Card>
    </div>
  )
}

export default function TeamPage() {
  const { t } = useTranslation()
  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <h1 className="font-heading text-3xl font-semibold">{t('teamPage.title')}</h1>
      <Tabs defaultValue="stylists">
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="stylists">{t('teamPage.stylists')}</TabsTrigger>
          <TabsTrigger value="hours">{t('teamPage.hours')}</TabsTrigger>
          <TabsTrigger value="branches">{t('teamPage.branches')}</TabsTrigger>
          <TabsTrigger value="frontdesk">{t('teamPage.frontDesk')}</TabsTrigger>
        </TabsList>
        <TabsContent value="stylists">
          <StylistsTab />
        </TabsContent>
        <TabsContent value="hours">
          <HoursTab />
        </TabsContent>
        <TabsContent value="branches">
          <BranchesTab />
        </TabsContent>
        <TabsContent value="frontdesk">
          <FrontDeskTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}
