import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// ─── Types ────────────────────────────────────────────────────────────────────

type ServiceCategory =
  | 'housekeeping_only'
  | 'housekeeping_laundry'
  | 'home_cook_daily'
  | 'meal_prep_session'
  | 'babysitting_session'

interface WeeklyReport {
  weekStart: string
  weekEnd: string
  totalBookings: number
  totalRevenue: number
  byService: Record<ServiceCategory, number>
}

// ─── CORS headers ─────────────────────────────────────────────────────────────

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Return the ISO date strings (YYYY-MM-DD) for the Monday and Sunday
 * of the week that contains `referenceDate`.
 */
function getCurrentWeekRange(referenceDate: Date): { weekStart: string; weekEnd: string } {
  const day = referenceDate.getDay() // 0=Sun … 6=Sat
  const diffToMonday = (day === 0 ? -6 : 1 - day)
  const monday = new Date(referenceDate)
  monday.setDate(referenceDate.getDate() + diffToMonday)
  monday.setHours(0, 0, 0, 0)

  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)

  const toISO = (d: Date) => d.toISOString().slice(0, 10)
  return { weekStart: toISO(monday), weekEnd: toISO(sunday) }
}

/**
 * Query xtras_bookings for the given week and aggregate the report.
 */
async function generateWeeklyReport(
  supabaseClient: ReturnType<typeof createClient>,
  weekStart: string,
  weekEnd: string
): Promise<WeeklyReport> {
  const { data, error } = await supabaseClient
    .from('xtras_bookings')
    .select('service_category, price, status')
    .gte('booking_date', weekStart)
    .lte('booking_date', weekEnd)

  if (error) {
    throw new Error(`Failed to fetch xtras_bookings: ${error.message}`)
  }

  const rows = (data ?? []) as { service_category: ServiceCategory; price: number; status: string }[]

  // Exclude cancelled bookings from revenue and service breakdown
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

/**
 * Build the SMS message body from the report.
 */
function buildReportMessage(report: WeeklyReport): string {
  const housekeepingOnly = report.byService['housekeeping_only'] ?? 0
  const housekeepingLaundry = report.byService['housekeeping_laundry'] ?? 0
  const specialized =
    (report.byService['home_cook_daily'] ?? 0) +
    (report.byService['meal_prep_session'] ?? 0) +
    (report.byService['babysitting_session'] ?? 0)

  return [
    'Xtras Weekly Report',
    `Week: ${report.weekStart} - ${report.weekEnd}`,
    `Total Bookings: ${report.totalBookings}`,
    `Revenue: KES ${report.totalRevenue.toLocaleString()}`,
    'By Service:',
    `- Housekeeping Only: ${housekeepingOnly}`,
    `- Housekeeping + Laundry: ${housekeepingLaundry}`,
    `- Specialized: ${specialized}`,
  ].join('\n')
}

/**
 * Send the report SMS via the shared send-sms edge function (Celecom).
 */
async function sendReportSMS(
  supabaseUrl: string,
  anonKey: string,
  report: WeeklyReport
): Promise<{ success: boolean; error?: string }> {
  const WEEKLY_REPORT_NUMBER = '0118000581'
  const messageContent = buildReportMessage(report)

  const response = await fetch(`${supabaseUrl}/functions/v1/send-sms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${anonKey}`,
    },
    body: JSON.stringify({
      recipientType: 'xtras',
      recipientId: `weekly-report-${report.weekStart}`,
      recipientName: 'Xtras Weekly Report',
      phoneNumber: WEEKLY_REPORT_NUMBER,
      messageType: 'xtras_weekly_report',
      messageContent,
      sentBy: null,
    }),
  })

  if (!response.ok) {
    return { success: false, error: `SMS function returned HTTP ${response.status}` }
  }

  const result = await response.json()
  return { success: result.success === true, error: result.error }
}

// ─── Main handler ─────────────────────────────────────────────────────────────

serve(async (req) => {
  // Handle CORS pre-flight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables')
    }

    const supabaseClient = createClient(supabaseUrl, serviceRoleKey)

    // Allow caller to override the reference date (useful for manual testing)
    let referenceDate = new Date()
    try {
      const body = await req.json().catch(() => ({}))
      if (body?.referenceDate) {
        const parsed = new Date(body.referenceDate)
        if (!isNaN(parsed.getTime())) referenceDate = parsed
      }
    } catch {
      // No body or invalid JSON — use today
    }

    // 1. Calculate current week (Mon–Sun)
    const { weekStart, weekEnd } = getCurrentWeekRange(referenceDate)

    // 2. Generate the report
    const report = await generateWeeklyReport(supabaseClient, weekStart, weekEnd)

    // 3. Send the SMS
    const smsResult = await sendReportSMS(supabaseUrl, anonKey, report)

    if (!smsResult.success) {
      console.error('SMS send failed:', smsResult.error)
    }

    return new Response(
      JSON.stringify({
        success: true,
        smsSent: smsResult.success,
        smsError: smsResult.error ?? null,
        report,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('xtras-weekly-report error:', message)

    return new Response(
      JSON.stringify({ success: false, error: message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    )
  }
})
