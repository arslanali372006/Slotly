import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authClient, bookingClient, billingClient } from '../../api/client'
import type { Booking, Service, Staff } from '../customer/api'

export type { Booking, Service, Staff }

export interface Branch {
  id: string
  name: string
  address: string | null
}

export interface HourBlock {
  weekday: number
  start_time: string
  end_time: string
}

export interface DashboardData {
  from: string
  to: string
  bookings: number
  cancelled: number
  completed: number
  no_shows: number
  revenue_pkr: number
  booked_minutes: number
  no_show_rate: number
  utilisation: number
  per_day: Array<{
    day: string
    bookings: number
    cancelled: number
    completed: number
    no_shows: number
    revenue_pkr: number
  }>
}

export interface Invoice {
  id: string
  period: string
  plan: string
  amount_pkr: number
  status: 'open' | 'paid'
  paid_at: string | null
}

export interface MessageUsage {
  month: string
  plan: string
  allowance: number
  by_channel: { whatsapp?: number; sms?: number; email?: number }
  total: number
  over_allowance: number
  billable_sms: number
}

export const salonKeys = {
  services: ['services', 'owner'] as const,
  staff: ['staff', 'owner'] as const,
  branches: ['branches'] as const,
  hours: (staffId: string) => ['staff-hours', staffId] as const,
  dayBookings: (date: string) => ['bookings', 'day', date] as const,
  dashboard: (from: string, to: string) => ['dashboard', from, to] as const,
  invoices: ['invoices'] as const,
  usage: (month: string) => ['messageUsage', month] as const,
}

export function useServices() {
  return useQuery({
    queryKey: salonKeys.services,
    queryFn: ({ signal }) => bookingClient.request<Service[]>('/v1/services', { signal }),
  })
}

export function useStaffList() {
  return useQuery({
    queryKey: salonKeys.staff,
    queryFn: ({ signal }) => bookingClient.request<Staff[]>('/v1/staff', { signal }),
  })
}

export function useBranches() {
  return useQuery({
    queryKey: salonKeys.branches,
    queryFn: ({ signal }) => bookingClient.request<Branch[]>('/v1/branches', { signal }),
  })
}

export function useStaffHours(staffId: string | undefined) {
  return useQuery({
    queryKey: salonKeys.hours(staffId ?? ''),
    queryFn: ({ signal }) =>
      bookingClient.request<HourBlock[]>(`/v1/staff/${staffId ?? ''}/hours`, { signal }),
    enabled: Boolean(staffId),
  })
}

export function useDayBookings(date: string) {
  return useQuery({
    queryKey: salonKeys.dayBookings(date),
    queryFn: ({ signal }) =>
      bookingClient.request<Booking[]>('/v1/bookings', { query: { date, limit: 500 }, signal }),
    refetchInterval: 60_000,
  })
}

export function useDashboard(from: string, to: string) {
  return useQuery({
    queryKey: salonKeys.dashboard(from, to),
    queryFn: ({ signal }) =>
      billingClient.request<DashboardData>('/v1/dashboard', { query: { from, to }, signal }),
    // Figures are eventually consistent (a few seconds behind), so never trust a cached copy.
    staleTime: 0,
    refetchInterval: 15_000,
  })
}

export function useInvoices() {
  return useQuery({
    queryKey: salonKeys.invoices,
    queryFn: ({ signal }) => billingClient.request<Invoice[]>('/v1/invoices', { signal }),
  })
}

export function useMessageUsage(month: string) {
  return useQuery({
    queryKey: salonKeys.usage(month),
    queryFn: ({ signal }) =>
      billingClient.request<MessageUsage>('/v1/usage/messages', { query: { month }, signal }),
  })
}

export function useCreateService() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { name: string; duration_min: number; price_pkr: number }) =>
      bookingClient.request<Service>('/v1/services', { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['services'] }),
  })
}

export function useUpdateService() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string
      name?: string
      duration_min?: number
      price_pkr?: number
      active?: boolean
    }) => bookingClient.request<Service>(`/v1/services/${id}`, { method: 'PATCH', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['services'] }),
  })
}

export function useCreateStaff() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { name: string; branch_id?: string }) =>
      bookingClient.request<Staff>('/v1/staff', { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['staff'] }),
  })
}

export function useSaveHours(staffId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (blocks: HourBlock[]) =>
      bookingClient.request<{ staff_id: string; blocks: number }>(`/v1/staff/${staffId}/hours`, {
        method: 'PUT',
        body: blocks as unknown as Array<Record<string, string | number>>,
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: salonKeys.hours(staffId) }),
  })
}

export function useCreateBranch() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { name: string; address?: string }) =>
      bookingClient.request<Branch>('/v1/branches', { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: salonKeys.branches }),
  })
}

export function useCreateTeamLogin() {
  return useMutation({
    mutationFn: (body: { name: string; email: string; password: string; phone?: string }) =>
      authClient.request<{ id: string; email: string; role: string; name: string }>('/v1/users', {
        method: 'POST',
        body,
      }),
  })
}

export type BookingAction = 'check-in' | 'complete' | 'no-show' | 'cancel'

export function useBookingAction() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: BookingAction }) =>
      bookingClient.request<Booking>(`/v1/bookings/${id}/${action}`, { method: 'POST' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['bookings'] })
      void client.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export function useRescheduleBooking() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, start_at, staff_id }: { id: string; start_at: string; staff_id?: string }) =>
      bookingClient.request<Booking>(`/v1/bookings/${id}/reschedule`, {
        method: 'POST',
        body: { start_at, ...(staff_id ? { staff_id } : {}) },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['bookings'] }),
  })
}

export function useCreateWalkIn() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: {
      service_id: string
      staff_id: string
      start_at: string
      customer_name: string
      customer_phone: string
    }) => bookingClient.request<Booking>('/v1/bookings', { method: 'POST', body }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['bookings'] })
      void client.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}
