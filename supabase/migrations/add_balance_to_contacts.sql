-- Add balance column to sms_contacts table for voucher/client balance tracking
ALTER TABLE sms_contacts ADD COLUMN IF NOT EXISTS balance NUMERIC(10, 2) DEFAULT 0;

-- Create index for balance queries
CREATE INDEX IF NOT EXISTS idx_sms_contacts_balance ON sms_contacts(balance);

-- Comment
COMMENT ON COLUMN sms_contacts.balance IS 'Client voucher balance in Kenyan Shillings (Ksh)';
