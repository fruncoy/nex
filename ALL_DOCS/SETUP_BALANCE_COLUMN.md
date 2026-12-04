# Setup Balance Column for SMS Contacts

The balance column has been added to the codebase to track client voucher balances. You need to run the SQL migration in Supabase.

## Steps to Execute

1. **Go to Supabase Dashboard**
   - URL: https://app.supabase.com
   - Project: hiuuvrguhyahfrdayfdu

2. **Navigate to SQL Editor**
   - Click "SQL Editor" in the left sidebar
   - Create a new query

3. **Copy and Paste This SQL**

```sql
-- Add balance column to sms_contacts table for voucher/client balance tracking
ALTER TABLE sms_contacts ADD COLUMN IF NOT EXISTS balance NUMERIC(10, 2) DEFAULT 0;

-- Create index for balance queries
CREATE INDEX IF NOT EXISTS idx_sms_contacts_balance ON sms_contacts(balance);

-- Comment
COMMENT ON COLUMN sms_contacts.balance IS 'Client voucher balance in Kenyan Shillings (Ksh)';
```

4. **Click "Run"** (or press Ctrl+Enter)

5. **Verify** - You should see "1 request completed successfully"

## What This Does

- Adds a `balance` column to `sms_contacts` table (defaults to 0)
- Stores balance in Kenyan Shillings (Ksh) with 2 decimal places
- Creates an index for faster queries
- All existing contacts will have balance = 0

## UI Features

After running the SQL:
- **Contacts Table**: New "Balance" column shows "Ksh 0" or any amount you set
- **Edit Modal**: New "Balance (Ksh)" field to add/update amounts
- **Display**: Format is "Ksh 1,234" with comma separators
