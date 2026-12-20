import { Check, Circle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Card } from '../../components/ui/Card'
import { useServices, useStaffHours, useStaffList } from './api'
import { hasShared } from './ShareLinkCard'

export function Checklist() {
  const { t } = useTranslation()
  const services = useServices()
  const staff = useStaffList()
  const firstStaff = staff.data?.[0]?.id
  const hours = useStaffHours(firstStaff)
  if (services.isPending || staff.isPending) {
    return null
  }
  const items = [
    { key: 'service', done: (services.data?.length ?? 0) > 0, to: '/app/services' },
    { key: 'staff', done: (staff.data?.length ?? 0) > 0, to: '/app/team' },
    { key: 'hours', done: (hours.data?.length ?? 0) > 0, to: '/app/team' },
    { key: 'share', done: hasShared(), to: '#share' },
  ]
  if (items.every((item) => item.done)) {
    return null
  }
  return (
    <Card className="grid gap-3">
      <h2 className="font-heading text-xl font-semibold">{t('checklist.title')}</h2>
      <ul className="grid gap-1">
        {items.map((item) => (
          <li key={item.key} className="flex min-h-11 items-center justify-between gap-3">
            <span className={`flex items-center gap-2 ${item.done ? 'text-muted line-through' : 'font-medium'}`}>
              {item.done ? <Check aria-hidden="true" className="size-4 text-ok" /> : <Circle aria-hidden="true" className="size-4 text-muted" />}
              {t(`checklist.${item.key}`)}
              {item.done ? <span className="sr-only"> ✓</span> : null}
            </span>
            {item.done ? null : (
              <Link className="text-sm font-semibold text-accent underline" to={item.to}>
                {t('checklist.go')}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}
