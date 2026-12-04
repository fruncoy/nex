-- Create WhatsApp logs table if not exists
CREATE TABLE IF NOT EXISTS whatsapp_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_type text NOT NULL,
  recipient_id uuid,
  recipient_name text NOT NULL,
  phone_number text NOT NULL,
  message_type text NOT NULL,
  message_content text NOT NULL,
  sent_by uuid REFERENCES auth.users(id),
  status text NOT NULL DEFAULT 'pending',
  api_response jsonb,
  message_id text,
  sent_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- Create SMS logs table if not exists
CREATE TABLE IF NOT EXISTS sms_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_type text NOT NULL,
  recipient_id uuid,
  recipient_name text NOT NULL,
  phone_number text NOT NULL,
  message_type text NOT NULL,
  message_content text NOT NULL,
  sent_by uuid REFERENCES auth.users(id),
  status text NOT NULL DEFAULT 'pending',
  api_response jsonb,
  message_id text,
  network_id text,
  response_code integer,
  sent_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE sms_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_logs ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view all sms logs" ON sms_logs;
DROP POLICY IF EXISTS "Users can insert sms logs" ON sms_logs;
DROP POLICY IF EXISTS "Users can update sms logs" ON sms_logs;
DROP POLICY IF EXISTS "Users can view all whatsapp logs" ON whatsapp_logs;
DROP POLICY IF EXISTS "Users can insert whatsapp logs" ON whatsapp_logs;
DROP POLICY IF EXISTS "Users can update whatsapp logs" ON whatsapp_logs;

-- Create policies for sms_logs
CREATE POLICY "Users can view all sms logs"
  ON sms_logs FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can insert sms logs"
  ON sms_logs FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Users can update sms logs"
  ON sms_logs FOR UPDATE
  TO authenticated
  USING (true);

-- Create policies for whatsapp_logs
CREATE POLICY "Users can view all whatsapp logs"
  ON whatsapp_logs FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can insert whatsapp logs"
  ON whatsapp_logs FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Users can update whatsapp logs"
  ON whatsapp_logs FOR UPDATE
  TO authenticated
  USING (true);

-- Create indexes if not exist
CREATE INDEX IF NOT EXISTS sms_logs_status_idx ON sms_logs(status);
CREATE INDEX IF NOT EXISTS sms_logs_sent_at_idx ON sms_logs(sent_at);
CREATE INDEX IF NOT EXISTS sms_logs_created_at_idx ON sms_logs(created_at);
CREATE INDEX IF NOT EXISTS whatsapp_logs_status_idx ON whatsapp_logs(status);
CREATE INDEX IF NOT EXISTS whatsapp_logs_sent_at_idx ON whatsapp_logs(sent_at);
CREATE INDEX IF NOT EXISTS whatsapp_logs_created_at_idx ON whatsapp_logs(created_at);
