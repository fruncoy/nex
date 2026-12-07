import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Allowed origins - restrict CORS to only your domains
const ALLOWED_ORIGINS = [
  'https://nestara.vercel.app',
  'https://app.nestara.co.ke',
  'https://member.nestara.co.ke',
  'http://localhost:5173', // dev only - remove in production
]

const getCorsHeaders = (origin: string) => {
  // Allow if origin is in whitelist, otherwise still return header with origin to validate properly
  const isAllowed = ALLOWED_ORIGINS.includes(origin)
  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : '',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  }
}

serve(async (req) => {
  const origin = req.headers.get('origin') || ''
  const corsHeaders = getCorsHeaders(origin)

  // Always handle OPTIONS with proper CORS headers
  if (req.method === 'OPTIONS') {
    return new Response('ok', { 
      headers: {
        'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : 'https://nestara.vercel.app',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      } 
    })
  }

  try {
    // Check authorization header
    const authHeader = req.headers.get('authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    const token = authHeader.slice(7)
    
    // Verify user token via Supabase
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    )
    
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    
    if (authError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid or expired token' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    const supabaseAdminClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const { 
      recipientType, 
      recipientId, 
      recipientName, 
      phoneNumber, 
      messageType, 
      messageContent, 
      sentBy,
      source
    } = await req.json()

    // Validate required fields
    if (!recipientType || !recipientName || !phoneNumber || !messageContent) {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing required fields' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }

    const apiWapKey = Deno.env.get('APIWAP_API_KEY')
    if (!apiWapKey) {
      return new Response(
        JSON.stringify({ success: false, logId: '', error: 'WhatsApp API key not configured' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    // Create WhatsApp log entry
    const { data: logData, error: logError } = await supabaseClient
      .from('whatsapp_logs')
      .insert({
        recipient_type: recipientType,
        recipient_id: recipientId,
        recipient_name: recipientName,
        phone_number: phoneNumber,
        message_type: messageType,
        message_content: messageContent,
        sent_by: sentBy,
        source: source || 'api',
        status: 'pending'
      })
      .select()
      .single()

    if (logError) {
      console.error('Failed to create WhatsApp log:', logError)
      return new Response(
        JSON.stringify({ success: false, logId: '', error: 'Failed to log WhatsApp message' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    // Normalize phone number to international format
    const normalizedPhone = normalizePhoneNumber(phoneNumber)

    // Send WhatsApp message via ApiWap
    const whatsappResponse = await fetch('https://api.apiwap.com/api/v1/whatsapp/send-message', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiWapKey}`
      },
      body: JSON.stringify({
        phoneNumber: normalizedPhone,
        message: messageContent,
        type: 'text'
      })
    })

    const result = await whatsappResponse.json()

    // Update WhatsApp log with response
    const isSuccess = whatsappResponse.ok && (result.success !== false)
    await supabaseClient
      .from('whatsapp_logs')
      .update({
        status: isSuccess ? 'sent' : 'failed',
        api_response: JSON.stringify(result),
        message_id: result.message_id || result.id || result.messageId,
        sent_at: new Date().toISOString()
      })
      .eq('id', logData.id)

    return new Response(
      JSON.stringify({
        success: isSuccess,
        logId: logData.id,
        messageId: result.message_id || result.id || result.messageId,
        error: !isSuccess ? result.error?.message || result.message || result.error || 'Failed to send message' : undefined
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: isSuccess ? 200 : 400,
      },
    )

  } catch (error) {
    console.error('WhatsApp send error:', error)
    return new Response(
      JSON.stringify({ 
        success: false, 
        logId: '', 
        error: error.message 
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      },
    )
  }
})

function normalizePhoneNumber(phone: string): string {
  // Remove all non-digit characters
  const digits = phone.replace(/\D/g, '')
  
  // Handle various formats
  if (digits.startsWith('2540') && digits.length === 13) {
    // 254 followed by 0 format
    return '+254' + digits.slice(4)
  }
  if (digits.startsWith('254') && digits.length === 12) {
    // Already in +254 format without +
    return '+' + digits
  }
  if (digits.startsWith('0') && digits.length === 10) {
    // 0 format (Kenyan)
    return '+254' + digits.slice(1)
  }
  if (digits.length === 9) {
    // Just 9 digits (Kenyan)
    return '+254' + digits
  }
  
  // For international numbers, add + if not present
  if (!phone.startsWith('+')) {
    return '+' + digits
  }
  
  return phone
}
