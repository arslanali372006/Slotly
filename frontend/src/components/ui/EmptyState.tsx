import type { ReactNode } from 'react'
import { Card } from './Card'

interface EmptyStateProps {
  title: string
  description: string
  action?: ReactNode
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <Card className="grid justify-items-center gap-3 py-10 text-center">
      <h2 className="font-heading text-xl font-semibold">{title}</h2>
      <p className="max-w-prose text-sm text-muted">{description}</p>
      {action}
    </Card>
  )
}
