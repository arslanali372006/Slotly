import { Download } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { authClient, downloadFile } from '../../api/client'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/Dialog'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { useToast } from '../../components/ui/Toast'
import { getErrorMessage } from '../../lib/errors'
import { useSessionStore } from '../auth/session'
import { ShareLinkCard } from '../salon/ShareLinkCard'

const TABLES = ['customers', 'services', 'staff', 'bookings', 'invoices'] as const

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function SettingsPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const navigate = useNavigate()
  const tenant = useSessionStore((state) => state.tenant)
  const logout = useSessionStore((state) => state.logout)
  const [busy, setBusy] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  if (!tenant) {
    return null
  }

  async function download(key: string, path: string, fallback: string): Promise<void> {
    setBusy(key)
    try {
      const file = await downloadFile('auth', path, fallback)
      saveBlob(file.blob, file.filename)
    } catch (error) {
      toast({ title: t('settingsPage.exportFailed'), description: getErrorMessage(error), variant: 'error' })
    } finally {
      setBusy(null)
    }
  }

  async function deleteSalon(): Promise<void> {
    if (!tenant) {
      return
    }
    setDeleting(true)
    setDeleteError(null)
    try {
      await authClient.request('/v1/tenant', { method: 'DELETE', body: { confirm_slug: typed } })
      logout()
      toast({ title: t('settingsPage.deleted'), variant: 'success' })
      void navigate('/', { replace: true })
    } catch (error) {
      setDeleteError(getErrorMessage(error))
    } finally {
      setDeleting(false)
    }
  }

  const matches = typed === tenant.slug

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <h1 className="font-heading text-3xl font-semibold">{t('settingsPage.title')}</h1>

      <Card className="grid gap-3">
        <h2 className="font-heading text-xl font-semibold">{t('settingsPage.salon')}</h2>
        <dl className="grid gap-2 text-sm">
          {[
            [t('settingsPage.salonName'), tenant.name],
            [t('settingsPage.address'), `/s/${tenant.slug}`],
            [t('settingsPage.plan'), t(`plans.${tenant.plan}`)],
            [t('settingsPage.status'), tenant.status === 'active' ? t('settingsPage.active') : t('settingsPage.suspended')],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-muted">{label}</dt>
              <dd className="font-medium" dir="auto">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted">{t('settingsPage.readOnlyNote')}</p>
      </Card>

      <ShareLinkCard slug={tenant.slug} />

      <Card className="grid gap-3">
        <h2 className="font-heading text-xl font-semibold">{t('settingsPage.dataTitle')}</h2>
        <p className="text-sm text-muted">{t('settingsPage.dataDescription')}</p>
        <div className="flex flex-wrap gap-2">
          <Button loading={busy === 'all'} onClick={() => void download('all', '/v1/tenant/export', `${tenant.slug}-export.json`)}>
            <Download aria-hidden="true" className="size-4" />
            {t('settingsPage.exportAll')}
          </Button>
          {TABLES.map((table) => (
            <Button
              key={table}
              variant="secondary"
              loading={busy === table}
              onClick={() => void download(table, `/v1/tenant/export/${table}.csv`, `${tenant.slug}-${table}.csv`)}
            >
              {t(`settingsPage.export${table[0]?.toUpperCase()}${table.slice(1)}`)}
            </Button>
          ))}
        </div>
      </Card>

      <Card className="grid gap-3 border-bad/40">
        <h2 className="font-heading text-xl font-semibold text-bad">{t('settingsPage.dangerTitle')}</h2>
        <p className="text-sm text-muted">{t('settingsPage.dangerDescription')}</p>
        <div>
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            {t('settingsPage.deleteButton')}
          </Button>
        </div>
      </Card>

      <Dialog
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open)
          if (!open) {
            setTyped('')
            setDeleteError(null)
          }
        }}
      >
        <DialogContent>
          <DialogTitle>{t('settingsPage.deleteTitle', { name: tenant.name })}</DialogTitle>
          <DialogDescription>{t('settingsPage.dangerDescription')}</DialogDescription>
          <div className="mt-5 grid gap-4">
            {deleteError ? (
              <p className="rounded-card border border-bad/40 bg-bad/5 p-3 text-sm" role="alert">
                {deleteError}
              </p>
            ) : null}
            <FormField
              id="confirm-slug"
              label={t('settingsPage.deleteConfirmLabel', { slug: tenant.slug })}
              error={typed && !matches ? t('settingsPage.deleteConfirmMismatch') : undefined}
            >
              <Input id="confirm-slug" autoComplete="off" autoCapitalize="none" dir="ltr" value={typed} onChange={(event) => setTyped(event.target.value)} />
            </FormField>
            <Button variant="destructive" disabled={!matches} loading={deleting} onClick={() => void deleteSalon()}>
              {t('settingsPage.deleteForever')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
