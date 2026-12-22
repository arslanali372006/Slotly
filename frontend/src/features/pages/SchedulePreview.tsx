import { CalendarDays, Check, Scissors, Sparkles, Flower2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const appointments = [
  { time: '10:00', service: 'cut', icon: Scissors, color: 'bg-blush text-accent' },
  { time: '11:30', service: 'nails', icon: Sparkles, color: 'bg-[#eee8fc] text-[#654698]' },
  { time: '13:00', service: 'facial', icon: Flower2, color: 'bg-[#dff1e7] text-[#276447]' },
] as const

export function SchedulePreview() {
  const { t } = useTranslation()
  return (
    <figure className="schedule-preview grid place-items-center overflow-hidden rounded-[2rem] px-4 py-9 sm:p-12">
      <div className="w-full max-w-sm rounded-3xl bg-white p-4 shadow-[0_22px_50px_-15px_#49133555] sm:p-6">
        <figcaption className="flex items-center gap-3 font-heading text-xl font-semibold">
          <CalendarDays aria-hidden className="size-5 text-accent" />
          {t('home.sample')}
        </figcaption>
        <div className="my-5 grid grid-cols-7 gap-1 border-y border-line py-3 text-center text-sm tabular-nums">
          {[12, 13, 14, 15, 16, 17, 18].map(day => (
            <span key={day} className={day === 14 ? 'rounded-full bg-accent py-2 text-white' : 'py-2 text-muted'}>{day}</span>
          ))}
        </div>
        <ul className="grid gap-3">
          {appointments.map(({ time, service, icon: Icon, color }) => (
            <li key={service} className="flex items-center gap-2 sm:gap-4">
              <time dir="ltr" className="text-xs font-medium tabular-nums text-muted">{time}</time>
              <span className={`flex flex-1 items-center gap-2 rounded-xl px-3 py-4 text-sm font-semibold ${color}`}>
                <Icon aria-hidden className="size-4 shrink-0" />
                {t(`home.${service}`)}
                <Check aria-hidden className="ms-auto size-4 shrink-0" />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  )
}
