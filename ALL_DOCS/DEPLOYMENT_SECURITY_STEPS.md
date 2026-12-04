# Deployment Security Steps

## Before Deploying to Vercel

### Step 1: Verify .env File
```bash
# Check that sensitive keys do NOT have VITE_ prefix
cat .env

# Should see:
# CELECOM_API_KEY=...     (no VITE_ prefix) ✓
# APIWAP_API_KEY=...      (no VITE_ prefix) ✓
# VITE_SUPABASE_ANON_KEY=... (safe with prefix) ✓
```

### Step 2: Deploy Edge Functions to Supabase

```bash
# From project root
cd supabase/functions

# Deploy send-sms function
supabase functions deploy send-sms

# Deploy send-whatsapp function
supabase functions deploy send-whatsapp

# Verify deployment
supabase functions list
```

### Step 3: Add Environment Variables to Vercel

```bash
# Using Vercel CLI
vercel env add CELECOM_API_KEY
vercel env add CELECOM_PARTNER_ID
vercel env add APIWAP_API_KEY
vercel env add VITE_SUPABASE_URL
vercel env add VITE_SUPABASE_ANON_KEY
vercel env add VITE_GOOGLE_CLIENT_ID
```

**OR via Vercel Dashboard:**
1. Go to Project Settings > Environment Variables
2. Add each variable for all environments (Production, Preview, Development)

**Variables to Add (do NOT use VITE_ prefix for sensitive keys):**
```
CELECOM_API_KEY=5c2573638e6931951f62b419001c383d
CELECOM_PARTNER_ID=1054
APIWAP_API_KEY=apiwap_25fo4ofov5wclc2e73nao6dvng7chdpotaxuh4nakqrraiwsbp5q
VITE_SUPABASE_URL=https://hiuuvrguhyahfrdayfdu.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGc...
VITE_GOOGLE_CLIENT_ID=960317646392...
VITE_GOOGLE_REDIRECT_URI_PROD=https://nestara.vercel.app/auth/google/callback
```

### Step 4: Redeploy Vercel

```bash
# After updating environment variables, redeploy
vercel --prod

# OR push to main branch
git push origin main
```

Vercel will automatically rebuild with the new environment variables.

### Step 5: Test the Deployment

1. Navigate to https://nestara.vercel.app
2. Go to Messaging > Broadcast
3. Send a test SMS
4. Check Supabase logs for the message
5. Open DevTools > Network tab
6. Verify the request to `/functions/v1/send-sms` does NOT contain API keys

## Verification Checklist

- [ ] `.env` file has no `VITE_CELECOM_*`, `VITE_APIWAP_*`, `VITE_GEMINI_*` or `VITE_GOOGLE_CLIENT_SECRET`
- [ ] Edge Functions deployed to Supabase
- [ ] Vercel environment variables set (without `VITE_` for sensitive keys)
- [ ] Build succeeds: `npm run build`
- [ ] SMS/WhatsApp sending works in production
- [ ] No API keys visible in browser DevTools
- [ ] Check Network tab → `/functions/v1/send-sms` request → no credentials in payload

## Reverting (If Needed)

If something breaks:

```bash
# Revert last commit
git revert HEAD

# Or restore from backup
git checkout origin/main -- .env

# Redeploy
vercel --prod
```

## Monitoring

After deployment, check:

1. **Supabase Logs**: View real-time function execution
   - https://app.supabase.com/project/[PROJECT_ID]/functions

2. **Vercel Logs**: Check for errors
   - https://vercel.com/dashboard

3. **SMS/WhatsApp Logs**: Monitor message delivery
   - Supabase table: `sms_logs` and `whatsapp_logs`

## Questions?

- **Why no VITE_ prefix?** - Vite only exposes variables with `VITE_` prefix to the browser. Server-side only variables stay hidden.
- **Where do server-side keys go?** - Supabase Edge Functions access them via `Deno.env.get()`
- **Is it secure?** - Yes, Edge Functions run on Supabase infrastructure where only authenticated server code can access them.
