import { supabase } from '../lib/supabase'
import type { XtrasBooking, ServiceCategory } from '../types/xtras'

interface SMSRequest {
  recipientType: 'candidate' | 'staff' | 'client' | 'xtras'
  recipientId?: string
  recipientName: string
  phoneNumber: string
  messageType: 'interview_reminder' | 'welcome' | 'notification' | 'bulk' | 'xtras_booking_confirmation'
  messageContent: string
  sentBy: string
}

interface CelecomResponse {
  responses: Array<{
    'respose-code': number
    'response-description': string
    mobile: string
    messageid?: number
    networkid?: string
  }>
}

class SMSService {
  private apiKey = import.meta.env.VITE_CELECOM_API_KEY
  private partnerID = import.meta.env.VITE_CELECOM_PARTNER_ID
  private endpoint = 'https://isms.celcomafrica.com/api/services/sendsms/'
  private balanceEndpoint = 'https://isms.celcomafrica.com/api/services/getbalance/'

  private formatPhoneNumber(phone: string): string {
    return phone.replace('+', '')
  }

  async sendSMS(request: SMSRequest): Promise<{ success: boolean; logId: string; error?: string }> {
    try {
      // Call our Supabase Edge Function instead of TextSMS directly
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-sms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify(request)
      })

      const result = await response.json()
      return result

    } catch (error) {
      console.error('SMS Service Error:', error)
      return {
        success: false,
        logId: '',
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  async getAccountBalance(): Promise<{ balance?: number; error?: string }> {
    try {
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-sms/balance`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        }
      })

      const result = await response.json()
      return result
    } catch (error) {
      return { error: 'Failed to fetch balance' }
    }
  }

  async retryFailedSMS(logId: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Get SMS log
      const { data: log, error } = await supabase
        .from('sms_logs')
        .select('*')
        .eq('id', logId)
        .single()

      if (error || !log) return { success: false, error: 'SMS log not found' }

      // Check if should retry (not credits/credentials error)
      const noRetryErrors = [1004, 1006]
      if (noRetryErrors.includes(log.response_code)) {
        return { success: false, error: 'Cannot retry: Credits or credentials issue' }
      }

      // Retry SMS
      const result = await this.sendSMS({
        recipientType: log.recipient_type,
        recipientId: log.recipient_id,
        recipientName: log.recipient_name,
        phoneNumber: log.phone_number,
        messageType: log.message_type,
        messageContent: log.message_content,
        sentBy: log.sent_by
      })

      // Update retry count
      await supabase
        .from('sms_logs')
        .update({ retry_count: (log.retry_count || 0) + 1 })
        .eq('id', logId)

      return result
    } catch (error) {
      return { success: false, error: 'Retry failed' }
    }
  }

  generateInterviewReminderMessage(candidateName: string, interviewDay: string): string {
    const firstName = candidateName.split(' ')[0]
    return `${firstName}, this is a reminder from Nestara. Your interview is scheduled for ${interviewDay} at 9:00 AM. Venue: Nestara Institute of Care and Hospitality Excellence.\n\nDirections: Alight Stage ya Corner, Ngong Road, Next to Ngong Childrens Home. Call 0714681893 for further direction.\nSee you!`
  }

  // ============================================
  // XTRAS SMS METHODS
  // ============================================

  /**
   * Generate a human-readable service category label
   */
  private formatServiceCategory(category: ServiceCategory): string {
    const labels: Record<ServiceCategory, string> = {
      'housekeeping_only': 'Housekeeping',
      'housekeeping_laundry': 'Housekeeping + Laundry',
      'home_cook_daily': 'Home Cook (Daily)',
      'meal_prep_session': 'Meal Prep Session',
      'babysitting_session': 'Babysitting'
    }
    return labels[category] || category
  }

  /**
   * Generate booking confirmation SMS message for Xtras
   * Format matches design.md specification
   */
  generateXtrasBookingConfirmationMessage(
    clientName: string,
    serviceCategory: ServiceCategory,
    bookingDate: string,
    startTime: string,
    endTime: string,
    staffNames: string[],
    clientLocation: string
  ): string {
    const formattedDate = new Date(bookingDate).toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    })
    
    const serviceLabel = this.formatServiceCategory(serviceCategory)
    const staffList = staffNames.length > 0 ? staffNames.join(', ') : 'TBD'
    const location = clientLocation || 'N/A'

    return `Xtras Booking Confirmed
Client: ${clientName}
Service: ${serviceLabel}
Date: ${formattedDate}
Time: ${startTime} - ${endTime}
Staff: ${staffList}
Location: ${location}`
  }

  /**
   * Send booking confirmation SMS for Xtras
   * Sends to the hardcoded number 0714681776 as per design.md
   * 
   * @param booking - The Xtras booking object with client relation
   * @param staffNames - Array of staff member names assigned to the booking
   * @param sentBy - ID of the user who triggered the SMS
   * @returns Promise with success status and log ID
   */
  async sendBookingConfirmationSMS(
    booking: XtrasBooking,
    staffNames: string[],
    sentBy?: string
  ): Promise<{ success: boolean; logId: string; error?: string }> {
    try {
      // Hardcoded phone number as per design.md
      const confirmationPhoneNumber = '0714681776'
      
      // Extract client info from booking relation
      const clientName = booking.client?.name || 'Unknown Client'
      const clientLocation = booking.client?.location || ''
      
      // Generate the message content
      const messageContent = this.generateXtrasBookingConfirmationMessage(
        clientName,
        booking.service_category,
        booking.booking_date,
        booking.start_time,
        booking.end_time,
        staffNames,
        clientLocation
      )

      // Create SMS log entry directly in database first
      const { data: logData, error: logError } = await supabase
        .from('sms_logs')
        .insert({
          recipient_type: 'xtras',
          recipient_id: booking.id,
          recipient_name: clientName,
          phone_number: confirmationPhoneNumber,
          message_type: 'xtras_booking_confirmation',
          message_content: messageContent,
          sent_by: sentBy || null,
          status: 'pending'
        })
        .select()
        .single()

      if (logError) {
        console.error('Failed to create SMS log for Xtras booking:', logError.message)
        // Don't fail the booking confirmation if logging fails
        return {
          success: false,
          logId: '',
          error: 'Failed to log SMS attempt'
        }
      }

      // Send SMS via Supabase Edge Function
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-sms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({
          recipientType: 'xtras',
          recipientId: booking.id,
          recipientName: clientName,
          phoneNumber: confirmationPhoneNumber,
          messageType: 'xtras_booking_confirmation',
          messageContent: messageContent,
          sentBy: sentBy || null
        })
      })

      const result = await response.json()

      return {
        success: result.success,
        logId: result.logId || logData.id,
        error: result.error
      }
    } catch (error) {
      console.error('Xtras SMS Service Error:', error)
      return {
        success: false,
        logId: '',
        error: error instanceof Error ? error.message : 'Unknown error sending booking confirmation SMS'
      }
    }
  }
}

export const smsService = new SMSService()