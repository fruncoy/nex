import { supabase } from './supabase'

export type MessageChannel = 'sms' | 'whatsapp'
export type RecipientType = 'candidate' | 'client' | 'training_lead' | 'staff'

interface SendMessageResponse {
  success: boolean
  logId: string
  messageId?: string
  error?: string
}

/**
 * Send WhatsApp message via Edge Function
 */
export async function sendWhatsApp(
  recipientName: string,
  phoneNumber: string,
  messageContent: string,
  options?: {
    recipientType?: RecipientType
    recipientId?: string
    messageType?: string
    source?: string
  }
): Promise<SendMessageResponse> {
  try {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL

    if (!supabaseUrl) {
      return {
        success: false,
        logId: '',
        error: 'Supabase configuration missing'
      }
    }

    // Get user's JWT token from session
    const { data: { session }, error: sessionError } = await supabase.auth.getSession()
    
    if (sessionError || !session?.access_token) {
      return {
        success: false,
        logId: '',
        error: 'User not authenticated'
      }
    }

    // Send via Edge Function
    const response = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`
      },
      body: JSON.stringify({
        recipientType: options?.recipientType || 'candidate',
        recipientId: options?.recipientId,
        recipientName: recipientName,
        phoneNumber: phoneNumber,
        messageType: options?.messageType || 'generic',
        messageContent: messageContent,
        sentBy: null,
        source: options?.source || 'messaging_service'
      })
    })

    const result = await response.json()

    return {
      success: result.success,
      logId: result.logId,
      messageId: result.messageId,
      error: result.error
    }

  } catch (error) {
    console.error('WhatsApp Error:', error)
    return {
      success: false,
      logId: '',
      error: error instanceof Error ? error.message : 'Unknown error'
    }
  }
}

// Dummy sendSMS for compatibility with components that import it
export async function sendSMS(
  recipientName: string,
  phoneNumber: string,
  messageContent: string,
  options?: {
    recipientType?: RecipientType
    recipientId?: string
    messageType?: string
  }
): Promise<SendMessageResponse> {
  return {
    success: false,
    logId: '',
    error: 'SMS sending is handled via smsService'
  }
}

/**
 * Get message logs for a recipient
 */
export async function getMessageLogs(channel: MessageChannel, recipientId: string) {
  const tableName = channel === 'sms' ? 'sms_logs' : 'whatsapp_logs'
  
  const { data, error } = await supabase
    .from(tableName)
    .select('*')
    .eq('recipient_id', recipientId)
    .order('created_at', { ascending: false })

  if (error) {
    console.error(`Failed to fetch ${channel} logs:`, error)
    throw error
  }

  return data
}

/**
 * Get all message logs of a type
 */
export async function getAllMessageLogs(channel: MessageChannel, limit = 100) {
  const tableName = channel === 'sms' ? 'sms_logs' : 'whatsapp_logs'
  
  const { data, error } = await supabase
    .from(tableName)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    console.error(`Failed to fetch ${channel} logs:`, error)
    throw error
  }

  return data
}

/**
 * Get message statistics
 */
export async function getMessageStats(channel: MessageChannel) {
  const tableName = channel === 'sms' ? 'sms_logs' : 'whatsapp_logs'
  
  const { data, error } = await supabase
    .from(tableName)
    .select('status')

  if (error) {
    console.error(`Failed to fetch ${channel} stats:`, error)
    throw error
  }

  const stats = {
    total: data?.length || 0,
    sent: data?.filter(d => d.status === 'sent').length || 0,
    failed: data?.filter(d => d.status === 'failed').length || 0,
    pending: data?.filter(d => d.status === 'pending').length || 0
  }

  return stats
}
