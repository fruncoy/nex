# Security Fixes - Deployment Guide

## 🔐 What Changed

### Edge Functions Security Updates
- ✅ CORS now restricted to whitelisted domains only
- ✅ Authentication required (Bearer token) for all requests
- ✅ Input validation added
- ✅ Request origin checking enabled

### Files Updated
1. `supabase/functions/send-sms/index.ts` - Added CORS restrictions & auth
2. `supabase/functions/send-whatsapp/index.ts` - Added CORS restrictions & auth

## 🚀 Deployment Steps

### Step 1: Deploy Updated Functions
```bash
cd c:\Nex\nex

# Deploy send-sms with new security
supabase functions deploy send-sms

# Deploy send-whatsapp with new security
supabase functions deploy send-whatsapp
```

### Step 2: Verify Deployment
Check in Supabase Dashboard:
- Project > Edge Functions > send-sms
- Project > Edge Functions > send-whatsapp
- Status should show "✓ Deployed"

### Step 3: Update Domain Whitelist (if needed)

If your production domains change, update `ALLOWED_ORIGINS` in both functions:

```typescript
const ALLOWED_ORIGINS = [
  'https://nestara.vercel.app',      // Your Vercel production
  'https://your-custom-domain.com',  // Add any custom domains here
  'https://app.nestara.co.ke',       // Keep existing domains
  'http://localhost:5173',            // Dev only - remove before production
]
```

### Step 4: Test Deployment

**Test 1: Valid Request from Whitelisted Domain**
```bash
# This SHOULD work
curl -X POST https://your-supabase-url/functions/v1/send-sms \
  -H "Origin: https://nestara.vercel.app" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "recipientType": "client",
    "recipientId": "123",
    "recipientName": "John Doe",
    "phoneNumber": "+254712345678",
    "messageContent": "Test message",
    "messageType": "test",
    "sentBy": "user-id",
    "source": "test"
  }'
```

**Expected Response:**
```json
{
  "success": true,
  "logId": "some-uuid",
  "error": null
}
```

**Test 2: Request from Attacker Domain (Should Fail)**
```bash
# This SHOULD fail - blocked by CORS
curl -X POST https://your-supabase-url/functions/v1/send-sms \
  -H "Origin: https://attacker.com" \
  -H "Authorization: Bearer SOME_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{...}'
```

**Expected Response:**
```
No 'Access-Control-Allow-Origin' header
```

**Test 3: Request Without Authentication (Should Fail)**
```bash
# This SHOULD fail - no Bearer token
curl -X POST https://your-supabase-url/functions/v1/send-sms \
  -H "Origin: https://nestara.vercel.app" \
  -H "Content-Type: application/json" \
  -d '{...}'
```

**Expected Response:**
```json
{
  "success": false,
  "error": "Unauthorized"
}
```

## ⚠️ Breaking Changes

### For Client Code
Your client code (smsService, messagingService) must now include the authorization header:

**Old Code (No Auth):**
```typescript
await fetch('/functions/v1/send-sms', {
  method: 'POST',
  body: JSON.stringify(payload)
})
```

**New Code (With Auth):**
```typescript
const { data: { session } } = await supabase.auth.getSession()
const token = session?.access_token

await fetch('/functions/v1/send-sms', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(payload)
})
```

### Client Service Updates Needed

**File: `src/services/smsService.ts`**
- Verify it's already adding the Authorization header
- If not, add before making the fetch call

**File: `src/lib/messagingService.ts`**
- Verify it's adding Authorization header to WhatsApp call
- If not, update the fetch request

## 🧪 Testing After Deployment

1. **Send Test SMS**
   - Go to SMSManagement page
   - Try sending SMS
   - Check that it still works
   - Verify message appears in SMS logs

2. **Send Test WhatsApp**
   - Go to SMSManagement page
   - Try sending WhatsApp message
   - Check that it still works
   - Verify message appears in WhatsApp logs

3. **Bad Debt Messaging**
   - Go to BadDebt page
   - Send test message
   - Verify it's logged correctly

4. **Monitor Errors**
   - Check browser console for any auth errors
   - Check Supabase logs for function errors
   - Expected: NO 401 Unauthorized errors (unless token expired)

## 🔧 Troubleshooting

### "Unauthorized" Errors After Deployment

**Cause:** Client is not sending Bearer token

**Fix:**
1. Check if `AuthContext` is providing valid JWT token
2. Verify token is passed in Authorization header
3. Check token hasn't expired (default: 1 hour)

### CORS Errors

**Cause:** Request is coming from non-whitelisted domain

**Fix:**
1. Add domain to `ALLOWED_ORIGINS` in functions
2. Redeploy functions
3. Test again

### "Invalid or expired token" Error

**Cause:** JWT token is invalid or expired

**Fix:**
1. User needs to login again to get new token
2. Check if session is properly maintained in AuthContext
3. Verify Supabase auth is configured correctly

## 📋 Rollback Plan

If something breaks after deployment:

```bash
# Restore from backup (use previous commit)
git checkout HEAD~1 -- supabase/functions/

# Redeploy old version
supabase functions deploy send-sms
supabase functions deploy send-whatsapp
```

## 📊 Monitoring

After deployment, monitor:

1. **Error Logs** (Supabase > Edge Functions > Logs)
   - Look for 401 Unauthorized errors
   - Look for CORS rejection errors
   - Track any failed sends

2. **SMS/WhatsApp Logs**
   - Verify sends are still working
   - Status should be "sent" or "failed" (not "error")

3. **Performance**
   - Function execution time should be ~1-2 seconds
   - Should not increase noticeably after security changes

## 🛡️ Next Steps

**Short-term (This week):**
1. ✅ Deploy these security fixes
2. ✅ Test all messaging features
3. ✅ Monitor error logs

**Medium-term (This month):**
4. Add rate limiting to prevent brute force
5. Add IP whitelisting for critical operations
6. Enable Supabase audit logging

**Long-term (This quarter):**
7. Implement API key system for 3rd-party access
8. Add request signing (HMAC-SHA256)
9. Full security audit of RLS policies

---

## 📞 Support

If issues occur during deployment:
1. Check error logs in Supabase console
2. Verify Bearer token is being sent
3. Ensure domains match `ALLOWED_ORIGINS`
4. Test with curl command before fixing client code
