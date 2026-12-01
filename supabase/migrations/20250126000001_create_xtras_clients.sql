-- Create xtras_clients table for Xtras Module
-- Migration: Create clients table for on-demand housekeeping services

-- Create xtras_clients table
CREATE TABLE xtras_clients (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  phone VARCHAR(20) NOT NULL UNIQUE,
  location TEXT,
  notes TEXT,
  source xtras_client_source NOT NULL,
  is_repeat BOOLEAN DEFAULT FALSE,
  first_booking_date DATE,
  total_bookings INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_xtras_clients_phone ON xtras_clients(phone);
CREATE INDEX idx_xtras_clients_source ON xtras_clients(source);

-- Enable Row Level Security
ALTER TABLE xtras_clients ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Authenticated users can manage xtras_clients
CREATE POLICY "Authenticated users can manage xtras_clients"
  ON xtras_clients
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Create trigger for updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_xtras_clients_updated_at
  BEFORE UPDATE ON xtras_clients
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

