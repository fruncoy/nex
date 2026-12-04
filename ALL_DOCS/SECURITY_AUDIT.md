# Security Audit Report

## 🔴 CRITICAL ISSUES FOUND

### 1. Open CORS on All Edge Functions
**Severity:** HIGH  
**Files Affected:**
- `supabase/functions/send-sms/index.ts`
- `supabase/functions/send-whatsapp/index.ts`
- `supabase/functions/xtras-weekly-report/index.ts`

**Current Code:**
```typescript
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
```

**Risk:**
- Anyone from ANY domain can call your SMS and WhatsApp functions
- Attackers can spam messages using your Celecom/ApiWap credits
- Could result in massive billing abuse
- Xtras report function exposed to external callers

**Fix:**
Restrict CORS to only your legitimate domains:
```typescript
const ALLOWED_ORIGINS = [
  'https://nestara.vercel.app',
  'https://app.nestara.co.ke',
  'http://localhost:5173', // dev only
]

const corsHeaders = (origin: string) => ({
  'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : '',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
})

// In serve handler:
serve(async (req) => {
  const origin = req.headers.get('origin') || ''
  const headers = corsHeaders(origin)
  
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers })
  }
  
  // ... rest of function
  // Always return responses with same headers
  return new Response(..., { headers: { ...headers, 'Content-Type': 'application/json' } })
})
```

---

### 2. No Request Validation/Authentication
**Severity:** HIGH  
**Issue:**
Edge Functions accept requests with NO authentication checks. Anyone can pass any data.

**Risk:**
- Send messages to arbitrary phone numbers
- Log fake campaign data
- Flood your database with requests

**Fix - Add Authentication Check:**
```typescript
serve(async (req) => {
  const origin = req.headers.get('origin') || ''
  const headers = corsHeaders(origin)
  
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers })
  }

  try {
    // Check authorization header
    const authHeader = req.headers.get('authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { headers: { ...headers, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    const token = authHeader.slice(7)
    
    // Verify user is authenticated via Supabase
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '' // Use anon key for user verification
    )
    
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    
    if (authError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid token' }),
        { headers: { ...headers, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    // User is authenticated - proceed with logic
    // ... rest of function
  } catch (error) {
    // ...
  }
})
```

---

## ✅ PUBLIC ROUTES (SECURE)

### 1. Certificate Verification - `/verify/:token`
**Status:** ✅ SECURE  
**Details:**
- Uses token-based lookup (not guessable)
- Only returns public certificate info
- Logs scan attempts for fraud detection
- Located in `src/pages/VerifyCertificate.tsx`

### 2. Create Profile - `/createprofile`
**Status:** ⚠️ PARTIALLY SECURE  
**Details:**
- Public endpoint for new candidates
- Phone number lookup to check if candidate exists
- Good: doesn't expose sensitive candidate data
- Could improve: add rate limiting to prevent brute force phone lookup

---

## 📋 ROUTE STRUCTURE

### Protected Routes (Require Login)
```
/niche                    - Main dashboard
/niche-candidates        - Candidate management
/niche-interviews        - Interview scheduling
/niche-courses           - Course management
/niche-training          - Training module
/niche-fees              - Fee management
/bad-debt                - Bad debt tracking
/sms                     - SMS/WhatsApp messaging
/staff-management        - Staff management
/member-admin            - Member portal admin
/xtras                   - Xtras service management
```

### Public Routes
```
/verify/:token           - Certificate verification (token protected)
/createprofile           - New candidate profile creation
/member                  - Member portal (member.nestara.co.ke)
/digest                  - Digest (protected by auth)
```

### Edge Functions (API)
```
/functions/v1/send-sms           - Send SMS
/functions/v1/send-whatsapp      - Send WhatsApp
/functions/v1/xtras-weekly-report - Generate Xtras weekly report
```

---

## 🔧 RECOMMENDED ACTIONS

### IMMEDIATE (Do This Now)
1. ✅ Add CORS restriction to all Edge Functions
2. ✅ Add authentication checks to all Edge Functions
3. ✅ Add rate limiting to phone lookup in CreateProfile

### SHORT-TERM (This Week)
4. Add request validation to prevent injection attacks
5. Add logging for all API calls (for audit trail)
6. Test with malicious requests from external domains

### MEDIUM-TERM (This Month)
7. Implement API key-based rate limiting
8. Add IP whitelist for critical operations
9. Regular security audit of database RLS policies

---

## 📊 Database Security Checklist

### SMS/WhatsApp Tables
- ✅ sms_logs: Tracks all SMS sent
- ✅ whatsapp_logs: Tracks all WhatsApp sent
- ⚠️ No RLS (Row Level Security) policies visible - check in Supabase

### Create Profile (Public)
- ⚠️ Check RLS on candidate creation table
- Ensure users can only create profiles, not read/update others

### Xtras Bookings
- ⚠️ Check RLS policies for service provider isolation

---

## 🧪 Testing Recommendations

Test these attack scenarios:

1. **CORS Bypass:** Call send-sms from attacker domain
   ```bash
   curl -X POST https://your-function-url/send-sms \
     -H "Origin: https://attacker.com" \
     -H "Content-Type: application/json" \
     -d '{"phoneNumber":"...", "message":"..."}'
   ```

2. **Brute Force Phone Lookup:** Rapid requests to CreateProfile
   ```bash
   for i in {1..1000}; do 
     curl -X POST /createprofile -d "phone=07123456$i"
   done
   ```

3. **Injection Attack:** Pass malicious data to functions
   ```json
   {"phoneNumber": "'; DROP TABLE sms_logs; --", ...}
   ```

---

## 📞 Support
For questions about implementing these fixes, refer to:
- Supabase Edge Functions docs: https://supabase.com/docs/guides/functions
- Supabase Auth docs: https://supabase.com/docs/guides/auth
- OWASP API Security: https://owasp.org/www-project-api-security/
