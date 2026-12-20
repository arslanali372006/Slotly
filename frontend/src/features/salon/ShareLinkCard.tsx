import { Copy, Download, ExternalLink } from 'lucide-react'
import { QRCodeCanvas } from 'qrcode.react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useToast } from '../../components/ui/Toast'

const SHARED_KEY = 'slotly_link_shared'

export function hasShared(): boolean {
  try {
    return window.localStorage.getItem(SHARED_KEY) === '1'
  } catch {
    return false
  }
}

function markShared(): void {
  try {
    window.localStorage.setItem(SHARED_KEY, '1')
  } catch {
    /* convenience only */
  }
}

export function bookingUrl(slug: string): string {
  return `${window.location.origin}/s/${slug}`
}

export function ShareLinkCard({ slug }: { slug: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const qrRef = useRef<HTMLDivElement>(null)
  const url = bookingUrl(slug)

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(url)
      markShared()
      toast({ title: t('share.copied'), variant: 'success' })
    } catch {
      toast({ title: t('share.copyFailed'), variant: 'error' })
    }
  }

  function downloadQr(): void {
    const canvas = qrRef.current?.querySelector('canvas')
    if (!canvas) {
      return
    }
    const link = document.createElement('a')
    link.href = canvas.toDataURL('image/png')
    link.download = `${slug}-booking-qr.png`
    link.click()
    markShared()
  }

  return (
    <Card id="share" className="grid gap-5 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="grid gap-3">
        <h2 className="font-heading text-xl font-semibold">{t('share.title')}</h2>
        <p className="text-sm text-muted">{t('share.description')}</p>
        <p className="break-all rounded-card bg-blush px-3 py-2 text-sm font-medium" dir="ltr">
          {url}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void copy()}>
            <Copy aria-hidden="true" className="size-4" />
            {t('share.copy')}
          </Button>
          <a
            className="inline-flex min-h-11 items-center gap-2 rounded-card border border-line bg-surface px-4 py-2 text-sm font-semibold hover:bg-blush"
            href={`/s/${slug}`}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink aria-hidden="true" className="size-4" />
            {t('share.open')}
          </a>
          <Button variant="ghost" onClick={downloadQr}>
            <Download aria-hidden="true" className="size-4" />
            {t('share.downloadQr')}
          </Button>
        </div>
      </div>
      <div ref={qrRef} className="justify-self-center rounded-card border border-line bg-white p-3" role="img" aria-label={t('share.qr')}>
        <QRCodeCanvas value={url} size={144} marginSize={1} />
      </div>
    </Card>
  )
}
