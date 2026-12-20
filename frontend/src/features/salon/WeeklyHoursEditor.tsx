import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiErrorState } from '../../components/feedback/ApiErrorState'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Skeleton } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/Toast'
import { getErrorMessage } from '../../lib/errors'
import { useSaveHours, useStaffHours } from './api'
import { DEFAULT_RANGE, blocksToDays, daysToBlocks, validateDays } from './hours'
import type { WeekDays } from './hours'

export function WeeklyHoursEditor({ staffId }: { staffId: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const query = useStaffHours(staffId)
  const save = useSaveHours(staffId)
  const [days, setDays] = useState<WeekDays | null>(null)
  const [showProblems, setShowProblems] = useState(false)

  useEffect(() => {
    if (query.data) {
      setDays(blocksToDays(query.data))
      setShowProblems(false)
    }
  }, [query.data])

  if (query.isPending || !days) {
    return query.isError ? (
      <ApiErrorState error={query.error} onRetry={() => void query.refetch()} title={t('common.loadError')} />
    ) : (
      <Skeleton className="h-64 w-full" />
    )
  }

  const problems = validateDays(days)

  function update(day: number, next: WeekDays[number]): void {
    setDays((current) => (current ? current.map((ranges, index) => (index === day ? next : ranges)) : current))
  }

  async function submit(): Promise<void> {
    if (problems.length > 0 || !days) {
      setShowProblems(true)
      return
    }
    try {
      await save.mutateAsync(daysToBlocks(days))
      toast({ title: t('teamPage.hoursSaved'), variant: 'success' })
    } catch (error) {
      toast({ title: getErrorMessage(error), variant: 'error' })
    }
  }

  return (
    <div className="grid gap-4">
      {query.data?.length === 0 ? <p className="rounded-card bg-blush px-3 py-2 text-sm">{t('teamPage.noHoursYet')}</p> : null}
      <ul className="grid gap-3">
        {days.map((ranges, day) => {
          const dayProblems = showProblems ? problems.filter((problem) => problem.day === day) : []
          return (
            <li key={day} className="grid gap-2 rounded-card border border-line bg-surface p-3 sm:grid-cols-[8rem_1fr] sm:items-start">
              <h3 className="min-h-11 content-center font-semibold">{t(`days.${day}`)}</h3>
              <div className="grid gap-2">
                {ranges.length === 0 ? <p className="min-h-11 content-center text-sm text-muted">{t('teamPage.dayOff')}</p> : null}
                {ranges.map((range, index) => (
                  <div key={index} className="flex flex-wrap items-end gap-2">
                    <label className="grid gap-1 text-xs text-muted">
                      {t('teamPage.start')}
                      <Input
                        type="time"
                        step={900}
                        className="w-32"
                        value={range.start}
                        onChange={(event) =>
                          update(day, ranges.map((item, i) => (i === index ? { ...item, start: event.target.value } : item)))
                        }
                      />
                    </label>
                    <label className="grid gap-1 text-xs text-muted">
                      {t('teamPage.end')}
                      <Input
                        type="time"
                        step={900}
                        className="w-32"
                        value={range.end}
                        onChange={(event) =>
                          update(day, ranges.map((item, i) => (i === index ? { ...item, end: event.target.value } : item)))
                        }
                      />
                    </label>
                    <Button
                      variant="ghost"
                      aria-label={`${t('teamPage.removeBlock')}: ${t(`days.${day}`)}`}
                      onClick={() => update(day, ranges.filter((_, i) => i !== index))}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                ))}
                {dayProblems.map((problem) => (
                  <p key={problem.kind} className="text-sm font-medium text-bad" role="alert">
                    {t(`teamPage.problem${problem.kind[0]?.toUpperCase()}${problem.kind.slice(1)}`)}
                  </p>
                ))}
                <div>
                  <Button
                    variant="ghost"
                    className="px-2"
                    onClick={() => update(day, [...ranges, ranges.length === 0 ? { ...DEFAULT_RANGE } : { start: ranges[ranges.length - 1]?.end ?? '14:00', end: '18:00' }])}
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    {t('teamPage.addBlock')}
                    <span className="sr-only"> {t(`days.${day}`)}</span>
                  </Button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          onClick={() => setDays((current) => (current ? current.map(() => (current[0] ?? []).map((range) => ({ ...range }))) : current))}
        >
          {t('teamPage.copyMonday')}
        </Button>
        <Button loading={save.isPending} onClick={() => void submit()}>
          {t('teamPage.saveHours')}
        </Button>
      </div>
    </div>
  )
}
