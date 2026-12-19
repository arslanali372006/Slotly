import {
  CheckCircle2,
  CircleHelp,
  Clock3,
  CreditCard,
  LogIn,
  XCircle,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '../../lib/cn'

export type BadgeStatus =
  | 'confirmed'
  | 'checked_in'
  | 'completed'
  | 'cancelled'
  | 'no_show'
  | 'open'
  | 'paid'
  | 'pending'

const statusStyles: Record<BadgeStatus, string> = {
  confirmed: 'bg-ok/10 text-ink',
  checked_in: 'bg-accent/10 text-ink',
  completed: 'bg-ok/10 text-ink',
  cancelled: 'bg-bad/10 text-ink',
  no_show: 'bg-bad/10 text-ink',
  open: 'bg-warn/10 text-ink',
  paid: 'bg-ok/10 text-ink',
  pending: 'bg-warn/10 text-ink',
}

const statusIcons = {
  confirmed: CheckCircle2,
  checked_in: LogIn,
  completed: CheckCircle2,
  cancelled: XCircle,
  no_show: XCircle,
  open: CreditCard,
  paid: CheckCircle2,
  pending: Clock3,
} satisfies Record<BadgeStatus, typeof CheckCircle2>

const iconStyles: Record<BadgeStatus, string> = {
  confirmed: 'text-ok',
  checked_in: 'text-accent',
  completed: 'text-ok',
  cancelled: 'text-bad',
  no_show: 'text-bad',
  open: 'text-warn',
  paid: 'text-ok',
  pending: 'text-warn',
}

interface BadgeProps {
  status: BadgeStatus
  className?: string
}

export function Badge({ status, className }: BadgeProps) {
  const { t } = useTranslation()
  const Icon = statusIcons[status] ?? CircleHelp

  return (
    <span
      className={cn(
        'inline-flex min-h-7 items-center gap-1.5 rounded-chip px-2.5 py-1 text-xs font-semibold',
        statusStyles[status],
        className,
      )}
    >
      <Icon aria-hidden="true" className={`size-3.5 ${iconStyles[status]}`} />
      {t(`status.${status}`)}
    </span>
  )
}
