import type { XtrasBooking, XtrasClient, ServiceCategory } from '../types/xtras'

// Hardcoded recipient numbers as per design spec
const BOOKING_CONFIRMATION_NUMBER = '0714681776'
const WEEKLY_REPORT_NUMBER = '0118000581'

const SERVICE_LABELS: Record<ServiceCategory, string> = {
  housekeeping_only: 'Housekeeping Only',
  housekeeping_laundry: 'Housekeeping + Laundry',
  home_cook_daily: 'Home Cook (Daily)',
  meal_prep_session: 'Meal Prep Session',
  babysitting_session: 'Babysitting',
}

function buildConfirmationMessage(
  booking: XtrasBooking & { client?: XtrasClient; staffNames?: string[] }
): string {
  const clientName = booking.client?.name ?? 'Unknown Client'
  const service = SERVICE_LABELS[booking.service_category] ?? booking.service_category
  const date = new Date(booking.booking_date + 'T00:00:00').toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const staff =
    booking.staffNames && booking.staffNames.length > 0 ? booking.staffNames.join(', ') : 'TBD'
  const location = booking.client?.location ?? 'N/A'

  return [
    'Xtras Booking Confirmed',
    `Client: ${clientName}`,
    `Service: ${service}`,
    `Date: ${date}`,
    `Time: ${booking.start_time} - ${booking.end_time}`,
    `Staff: ${staff}`,
    `Location: ${location}`,
  ].join('\n')
}

function buildWeeklyReportMessage(report: {
  weekStart: string
  weekEnd: string
  totalBookings: number
  totalRevenue: number
  byService: Record<string, number>
}): string {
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

async function sendViaSuperbaseEdgeFunction(
  recipientType: string,
  recipientId: string,
  recipientName: string,
  phoneNumber: string,
  messageType: string,
  messageContent: string
): Promise<{ success: boolean; error?: string }> {
  const response = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-sms`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({
        recipientType,
        recipientId,
        recipientName,
        phoneNumber,
        messageType,
        messageContent,
        sentBy: null,
      }),
    }
  )

  const result = await response.json()
  return { success: result.success === true, error: result.error }
}

/**
 * Send a booking confirmation SMS.
 * Always sends to the hardcoded number 0714681776.
 */
export async function sendBookingConfirmationSMS(
  booking: XtrasBooking & { client?: XtrasClient; staffNames?: string[] }
): Promise<{ success: boolean; error?: string }> {
  try {
    const messageContent = buildConfirmationMessage(booking)
    const clientName = booking.client?.name ?? 'Unknown Client'

    return await sendViaSuperbaseEdgeFunction(
      'xtras',
      booking.id,
      clientName,
      BOOKING_CONFIRMATION_NUMBER,
      'xtras_booking_confirmation',
      messageContent
    )
  } catch (error) {
    console.error('sendBookingConfirmationSMS error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error sending confirmation SMS',
    }
  }
}

/**
 * Send a weekly summary report SMS.
 * Always sends to the hardcoded number 0118000581.
 */
export async function sendWeeklyReportSMS(report: {
  weekStart: string
  weekEnd: string
  totalBookings: number
  totalRevenue: number
  byService: Record<string, number>
}): Promise<{ success: boolean; error?: string }> {
  try {
    const messageContent = buildWeeklyReportMessage(report)

    return await sendViaSuperbaseEdgeFunction(
      'xtras',
      `weekly-report-${report.weekStart}`,
      'Xtras Weekly Report',
      WEEKLY_REPORT_NUMBER,
      'xtras_weekly_report',
      messageContent
    )
  } catch (error) {
    console.error('sendWeeklyReportSMS error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error sending weekly report SMS',
    }
  }
}
