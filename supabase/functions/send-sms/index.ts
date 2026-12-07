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
      messageContent, 
      messageType,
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

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const apiKey = Deno.env.get('CELECOM_API_KEY')
    const partnerID = Deno.env.get('CELECOM_PARTNER_ID')
    const endpoint = 'https://isms.celcomafrica.com/api/services/sendsms/'

    if (!apiKey || !partnerID) {
      return new Response(
        JSON.stringify({ success: false, logId: '', error: 'SMS credentials not configured' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    // Create SMS log entry first
    const { data: logData, error: logError } = await supabaseClient
      .from('sms_logs')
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
      console.error('Failed to create SMS log:', logError)
      return new Response(
        JSON.stringify({ success: false, logId: '', error: 'Failed to log SMS' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
      )
    }

    // Send SMS via Celecom
    const smsResponse = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apikey: apiKey,
        partnerID: partnerID,
        message: messageContent,
        shortcode: 'NESTARA',
        mobile: phoneNumber.replace('+', ''),
        pass_type: 'plain'
      })
    })

    const result = await smsResponse.json()
    const smsResult = result.responses?.[0]

    if (!smsResult) {
      // Update log with error
      await supabaseClient
        .from('sms_logs')
        .update({
          status: 'failed',
          api_response: JSON.stringify(result)
        })
        .eq('id', logData.id)

      return new Response(
        JSON.stringify({ success: false, logId: logData.id, error: 'Invalid response from SMS provider' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }

    const isSuccess = smsResult['response-code'] === 200

    // Update SMS log with response
    await supabaseClient
      .from('sms_logs')
      .update({
        status: isSuccess ? 'sent' : 'failed',
        api_response: JSON.stringify(result),
        message_id: smsResult.messageid?.toString(),
        network_id: smsResult.networkid,
        response_code: smsResult['response-code'],
        sent_at: new Date().toISOString()
      })
      .eq('id', logData.id)

    return new Response(
      JSON.stringify({
        success: isSuccess,
        logId: logData.id,
        error: !isSuccess ? smsResult['response-description'] : undefined
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    )

  } catch (error) {
    console.error('SMS send error:', error)
    return new Response(
      JSON.stringify({ success: false, logId: '', error: error.message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    )
  }
})
