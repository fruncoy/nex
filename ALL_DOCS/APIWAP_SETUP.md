# ApiWap WhatsApp Integration Setup

## Overview
This setup enables sending WhatsApp messages via the ApiWap API, with message logging and tracking.

## Files Created

### 1. Database Migration
- **File**: `supabase/migrations/20261120_create_messaging_tables.sql`
- **Tables**:
  - `sms_logs` - SMS message history
  - `whatsapp_logs` - WhatsApp message history
- **Features**: RLS policies, indexes for performance

### 2. Edge Function
- **File**: `supabase/functions/send-whatsapp/index.ts`
- **Purpose**: Server-side WhatsApp message sending via ApiWap
- **Features**:
  - Phone number normalization (supports +254, 0, and 9-digit formats)
  - Message logging to `whatsapp_logs` table
  - Error handling and response tracking
  - CORS support

### 3. Frontend Library
- **File**: `src/lib/messagingService.ts`
- **Exports**:
  - `sendMessage()` - Generic send function
  - `sendSMS()` - Convenience SMS sender
  - `sendWhatsApp()` - Convenience WhatsApp sender
  - `getMessageLogs()` - Retrieve message history
  - `getAllMessageLogs()` - Get all messages with limit
  - `getMessageStats()` - Get message statistics

### 4. UI Components
- **File**: `src/components/ui/MessageComposer.tsx`
  - Composable message input form
  - Switch between SMS and WhatsApp
  - Real-time character count
  - Keyboard shortcut (Ctrl+Enter to send)
  - Toast notifications

- **File**: `src/components/ui/MessageHistory.tsx`
  - Display message history by recipient
  - Status icons and badges
  - Formatted timestamps
  - Per-channel filtering

## Setup Steps

### 1. Configure ApiWap
1. Sign up at https://apiwap.com
2. Create an instance by scanning WhatsApp QR code
3. Generate API key from instance console
4. Add to Supabase secrets:
   ```bash
   supabase secrets set APIWAP_API_KEY your_api_key_here
   ```

### 2. Apply Database Migration
```bash
supabase db push
```

### 3. Test from Playground
1. Go to https://apiwap.com/docs
2. Use Playground to send test message
3. Verify message arrives on WhatsApp

## Usage Examples

### Send WhatsApp Message from Component
```tsx
import { MessageComposer } from '@/components/ui/MessageComposer'

export function MyComponent() {
  return (
    <MessageComposer
      recipientName="Alice Johnson"
      phoneNumber="+254712345678"
      recipientId="candidate-123"
      recipientType="candidate"
      onMessageSent={() => console.log('Message sent!')}
    />
  )
}
```

### Send WhatsApp Programmatically
```tsx
import { sendWhatsApp } from '@/lib/messagingService'

const response = await sendWhatsApp(
  'Alice Johnson',
  '+254712345678',
  'Your interview is scheduled for tomorrow at 10 AM',
  {
    recipientId: 'candidate-123',
    recipientType: 'candidate',
    messageType: 'interview-reminder'
  }
)

if (response.success) {
  console.log('Message sent!', response.messageId)
} else {
  console.error('Failed:', response.error)
}
```

### Get Message History
```tsx
import { getMessageLogs } from '@/lib/messagingService'

const logs = await getMessageLogs('whatsapp', 'candidate-123')
```

### Display Message History
```tsx
import { MessageHistory } from '@/components/ui/MessageHistory'

export function CandidateDetail() {
  return (
    <>
      <MessageHistory recipientId="candidate-123" channel="whatsapp" />
    </>
  )
}
```

## Phone Number Formats Supported

The system automatically normalizes these formats to international format:
- `+254712345678` - Already formatted (keeps as is)
- `254712345678` - Without plus (adds +)
- `0712345678` - Kenyan format (converts to +254712345678)
- `712345678` - Just 9 digits (converts to +254712345678)

## Message Statuses

- **pending** - Message submitted, awaiting ApiWap response
- **sent** - Message successfully sent via ApiWap
- **failed** - Failed to send (check error in api_response)

## Future Enhancements

Phase 2 (Coming later):
- Delivery status webhooks (once ApiWap documents them)
- Read receipts tracking
- Message statistics dashboard
- Bulk messaging support

## Troubleshooting

### "APIWAP_API_KEY not configured"
- Check that the secret is set: `supabase secrets list`
- Verify the key is correct from your ApiWap console

### "Failed to create WhatsApp log"
- Check database migrations have been applied: `supabase db status`
- Verify RLS policies on `whatsapp_logs` table

### Phone number issues
- Ensure number is in international format
- For Kenyan numbers, the system handles +254, 0, and 9-digit formats
- Check ApiWap playground to verify number validity

### Messages not appearing
- Check ApiWap console for API key validity
- Verify WhatsApp instance is active (green status in ApiWap)
- Check message log status in Supabase
- Look at `api_response` field for detailed error info

## API Response Examples

### Success
```json
{
  "success": true,
  "logId": "abc123",
  "messageId": "msg_xyz789"
}
```

### Failure
```json
{
  "success": false,
  "logId": "abc123",
  "error": "Invalid phone number"
}
```

## Security Notes

- API key stored in Supabase secrets (never in code)
- Edge Function uses Service Role Key (server-side only)
- RLS policies ensure users can only view/send their own messages
- Phone numbers normalized before sending
- All requests use HTTPS
