-- Create WhatsApp logs table for tracking all WhatsApp communications
CREATE TABLE IF NOT EXISTS whatsapp_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  recipient_type VARCHAR NOT NULL, -- 'candidate', 'staff', 'client'
  recipient_id UUID,
  recipient_name VARCHAR NOT NULL,
  phone_number VARCHAR NOT NULL,
  message_type VARCHAR NOT NULL, -- 'interview_reminder', 'welcome', 'notification', 'bulk'
  message_content TEXT NOT NULL,
  status VARCHAR NOT NULL DEFAULT 'pending', -- 'pending', 'sent', 'failed', 'delivered'
  api_response TEXT,
  message_id VARCHAR, -- WhatsApp message ID for delivery tracking
  retry_count INTEGER DEFAULT 0,
  sent_by UUID REFERENCES staff(id),
  sent_at TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE whatsapp_logs ENABLE ROW LEVEL SECURITY;

-- Create policy for staff to manage WhatsApp logs
CREATE POLICY "Staff can manage WhatsApp logs" ON whatsapp_logs
  FOR ALL USING (true);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_recipient ON whatsapp_logs(recipient_type, recipient_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_status ON whatsapp_logs(status);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_created_at ON whatsapp_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_message_type ON whatsapp_logs(message_type);
