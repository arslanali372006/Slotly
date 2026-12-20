import { differenceInCalendarDays, parseISO } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { getSalonDateKey } from '../../lib/time'
import { useSessionStore } from '../../features/auth/session'

export function TenantBanner() {
  const { t } = useTranslation()
  const tenant = useSessionStore((state) => state.tenant)
  const role = useSessionStore((state) => state.user?.role)
  if (!tenant) {
    return null
  }
  if (tenant.status === 'suspended') {
    return (
      <p className="mb-4 rounded-card border border-bad/40 bg-bad/5 px-4 py-3 text-sm" role="alert">
        {t('trial.suspended')}
      </p>
    )
  }
  if (!tenant.trial_until) {
    return null
  }
  const days = differenceInCalendarDays(parseISO(getSalonDateKey(tenant.trial_until)), parseISO(getSalonDateKey(new Date())))
  if (days < 0) {
    return null
  }
  return (
    <p className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-card border border-warn/40 bg-warn/10 px-4 py-3 text-sm">
      <span>{days === 0 ? t('trial.endsToday') : t('trial.daysLeft', { count: days })}</span>
      {role === 'owner' ? (
        <Link className="font-semibold text-accent underline" to="/app/billing">
          {t('trial.viewBilling')}
        </Link>
      ) : null}
    </p>
  )
}
