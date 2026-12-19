export const queryKeys = {
  services: ['services'] as const,
  staff: ['staff'] as const,
  bookings: ['bookings'] as const,
  availability: ['availability'] as const,
  publicSalon: (slug: string) => ['publicSalon', slug] as const,
  availabilityFor: (slug: string, serviceId: string, date: string, staffId?: string) =>
    [...queryKeys.availability, slug, serviceId, date, staffId ?? 'any'] as const,
  nextAvailability: (slug: string, serviceId: string, date: string, staffId?: string) =>
    ['nextAvailability', slug, serviceId, date, staffId ?? 'any'] as const,
  customerBookings: (slug: string, userId: string) => [...queryKeys.bookings, slug, userId] as const,
  customerServices: (slug: string) => [...queryKeys.services, slug] as const,
  customerStaff: (slug: string) => [...queryKeys.staff, slug] as const,
  dashboard: ['dashboard'] as const,
  tenant: ['tenant'] as const,
  invoices: ['invoices'] as const,
  messageUsage: ['messageUsage'] as const,
}
