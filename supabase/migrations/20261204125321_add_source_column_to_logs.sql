-- Add source column to sms_logs table
ALTER TABLE sms_logs
ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'api',
ADD COLUMN IF NOT EXISTS channel TEXT DEFAULT 'sms';

-- Add source column to whatsapp_logs table
ALTER TABLE whatsapp_logs
ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'api',
ADD COLUMN IF NOT EXISTS channel TEXT DEFAULT 'whatsapp';

-- Create indexes for faster filtering
CREATE INDEX IF NOT EXISTS idx_sms_logs_source ON sms_logs(source);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_source ON whatsapp_logs(source);
CREATE INDEX IF NOT EXISTS idx_sms_logs_channel ON sms_logs(channel);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_channel ON whatsapp_logs(channel);
