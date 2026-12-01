import { supabase } from '../lib/supabase'
import type { ServiceCategory } from '../types/xtras'

export interface WeeklyReport {
  weekStart: string
  weekEnd: string
  totalBookings: number
  totalRevenue: number
  byService: Record<ServiceCategory, number>
}

/**
 * Aggregate booking counts and revenue for the given week range (inclusive).
 * @param weekStart - ISO date string (YYYY-MM-DD), start of week
 * @param weekEnd   - ISO date string (YYYY-MM-DD), end of week
 */
export async function generateWeeklyReport(
  weekStart: string,
  weekEnd: string
): Promise<WeeklyReport> {
  const { data, error } = await supabase
    .from('xtras_bookings')
    .select('service_category, price, status')
    .gte('booking_date', weekStart)
    .lte('booking_date', weekEnd)

  if (error) {
    throw new Error(`Failed to fetch xtras bookings: ${error.message}`)
  }

  const rows = (data ?? []) as { service_category: ServiceCategory; price: number; status: string }[]

  // Only count non-cancelled bookings toward revenue and service breakdown
  const active = rows.filter((r) => r.status !== 'cancelled')

  const byService: Record<ServiceCategory, number> = {
    housekeeping_only: 0,
    housekeeping_laundry: 0,
    home_cook_daily: 0,
    meal_prep_session: 0,
    babysitting_session: 0,
  }

  let totalRevenue = 0

  for (const row of active) {
    byService[row.service_category] = (byService[row.service_category] ?? 0) + 1
    totalRevenue += row.price ?? 0
  }

  return {
    weekStart,
    weekEnd,
    totalBookings: active.length,
    totalRevenue,
    byService,
  }
}
