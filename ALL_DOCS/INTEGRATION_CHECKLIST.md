# WhatsApp Integration Checklist

## Setup Phase

### ApiWap Account
- [ ] Sign up at https://apiwap.com
- [ ] Create account and verify email
- [ ] Add new instance
- [ ] Scan QR code from WhatsApp phone (Settings → Linked Devices → Link a Device)
- [ ] Wait for "Connected" status in ApiWap console
- [ ] Generate API key
- [ ] Copy API key

### Supabase Configuration
- [ ] Set Supabase secrets:
  ```bash
  supabase secrets set APIWAP_API_KEY your_api_key_here
  ```
- [ ] Verify secret is set:
  ```bash
  supabase secrets list
  ```
- [ ] Apply database migration:
  ```bash
  supabase db push
  ```
- [ ] Verify tables created:
  ```bash
  supabase db status
  ```

### Local Testing
- [ ] Copy `.env.apiwap.example` to `.env.local` (if not already there)
- [ ] Update with your API key (or just use Supabase secrets)
- [ ] Run `npm run dev` (dev server)
- [ ] Run `npm run build` (verify build passes)

## Component Integration

### Add to Existing Pages

#### Option 1: Candidate Detail Page
```tsx
// In src/pages/CandidateDetail.tsx or similar
import { MessageComposer } from '@/components/ui/MessageComposer'
import { MessageHistory } from '@/components/ui/MessageHistory'

// Inside your candidate detail component:
<section className="mt-6">
  <h3>Send Message</h3>
  <MessageComposer
    recipientName={candidate.name}
    phoneNumber={candidate.phone}
    recipientId={candidate.id}
    recipientType="candidate"
    onMessageSent={refetchData}
  />
  <MessageHistory recipientId={candidate.id} channel="whatsapp" />
</section>
```

#### Option 2: Client Detail Page
```tsx
// Similar to above, adjust recipientType to 'client'
<MessageComposer
  recipientName={client.name_company}
  phoneNumber={client.contact_info}
  recipientId={client.id}
  recipientType="client"
/>
```

#### Option 3: Standalone Messages Page
```tsx
// New page for campaign messaging
import { MessageComposer } from '@/components/ui/MessageComposer'

export function SendBulkMessages() {
  const [recipients, setRecipients] = useState([])
  
  return (
    <div className="space-y-4">
      {recipients.map(recipient => (
        <MessageComposer
          key={recipient.id}
          recipientName={recipient.name}
          phoneNumber={recipient.phone}
          recipientId={recipient.id}
          recipientType={recipient.type}
        />
      ))}
    </div>
  )
}
```

## Testing

### Unit Test: Send WhatsApp
```tsx
import { sendWhatsApp } from '@/lib/messagingService'

test('sends whatsapp message', async () => {
  const response = await sendWhatsApp(
    'Test User',
    '+254712345678',
    'Test message'
  )
  
  expect(response.success).toBe(true)
  expect(response.logId).toBeDefined()
})
```

### Manual Test Flow
1. Navigate to candidate/client detail page
2. Enter test message in MessageComposer
3. Click "Send via WhatsApp"
4. Verify toast notification appears
5. Check phone - message should arrive within 2 seconds
6. Check Supabase: `whatsapp_logs` table should have new entry
7. Verify status is "sent"

## Verification Checklist

After deployment:
- [ ] Can send message from UI without errors
- [ ] Message appears on WhatsApp phone
- [ ] Log entry created in `whatsapp_logs` with status "sent"
- [ ] Toast notification shows success message
- [ ] Can view message history in MessageHistory component
- [ ] Different phone numbers work (Kenyan formats)
- [ ] Special characters in messages work
- [ ] Long messages work (up to 4096 characters)

## Troubleshooting Guide

### "APIWAP_API_KEY not configured"
```bash
# Check if secret exists
supabase secrets list

# Set it again
supabase secrets set APIWAP_API_KEY your_key
```

### Messages fail silently
1. Check browser console for errors
2. Check Supabase logs (Edge Function logs)
3. Check `whatsapp_logs.api_response` field for details
4. Verify phone number format with ApiWap Playground

### Phone number issues
Test these formats in ApiWap Playground first:
- `+254712345678` ✓
- `254712345678` ✓ (will add +)
- `0712345678` ✓ (will convert)
- `712345678` ✓ (will convert to +254)

### Database migration issues
```bash
# Check status
supabase db status

# View logs
supabase functions logs send-whatsapp

# Reapply migration
supabase db push
```

## Performance Monitoring

### Monitor message logs
```sql
-- Check message volume
SELECT status, COUNT(*) FROM whatsapp_logs GROUP BY status;

-- Check failed messages
SELECT * FROM whatsapp_logs WHERE status = 'failed' ORDER BY created_at DESC;

-- Check response times
SELECT AVG(EXTRACT(EPOCH FROM (sent_at - created_at))) as avg_seconds
FROM whatsapp_logs WHERE sent_at IS NOT NULL;
```

## Deployment

### Before deploying to production:
- [ ] All tests pass
- [ ] Manual testing on staging completed
- [ ] API key properly secured in Supabase
- [ ] Database migrations applied to prod
- [ ] Edge Function deployed
- [ ] Components integrated into pages
- [ ] Error handling tested

### Post-deployment:
- [ ] Monitor message logs for failures
- [ ] Check ApiWap console for rate limiting
- [ ] Set up alerts for failed messages
- [ ] Document for team

## Future Enhancements

- [ ] Delivery status tracking (Phase 2)
- [ ] Read receipts (Phase 2)
- [ ] Message templates
- [ ] Scheduled messages
- [ ] Bulk messaging with CSV import
- [ ] Message statistics dashboard
- [ ] Two-way conversations (receive replies)

## Support Resources

- **ApiWap Docs**: https://apiwap.com/docs
- **ApiWap Playground**: https://apiwap.com/console
- **Supabase Docs**: https://supabase.com/docs
- **This Integration**: See `APIWAP_SETUP.md` and `WHATSAPP_INTEGRATION_SUMMARY.md`
