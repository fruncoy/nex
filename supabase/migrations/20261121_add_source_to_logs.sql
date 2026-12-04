-- Add source column to track which page/campaign sent the message
ALTER TABLE sms_logs ADD COLUMN IF NOT EXISTS source text DEFAULT 'unknown';
ALTER TABLE whatsapp_logs ADD COLUMN IF NOT EXISTS source text DEFAULT 'unknown';

-- Create indexes for source
CREATE INDEX IF NOT EXISTS sms_logs_source_idx ON sms_logs(source);
CREATE INDEX IF NOT EXISTS whatsapp_logs_source_idx ON whatsapp_logs(source);
