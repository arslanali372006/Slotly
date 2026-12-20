export type PlanId = 'basic' | 'standard' | 'premium'

export interface PlanInfo {
  id: PlanId
  pricePkr: number
  messages: number
}

/** Mirrors the backend's price list (docs/FRONTEND_API.md section 5). */
export const PLANS: readonly PlanInfo[] = [
  { id: 'basic', pricePkr: 3000, messages: 300 },
  { id: 'standard', pricePkr: 6000, messages: 600 },
  { id: 'premium', pricePkr: 12000, messages: 1500 },
]
