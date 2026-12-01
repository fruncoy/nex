-- Create xtras_packages table for Xtras Module
-- Migration: Create packages table for multi-visit package tracking

-- Create xtras_packages table
CREATE TABLE xtras_packages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID REFERENCES xtras_clients(id) ON DELETE CASCADE,
  service_category xtras_service_category NOT NULL,
  home_size xtras_home_size,
  package_frequency xtras_package_frequency NOT NULL,
  total_visits INTEGER NOT NULL, -- 4 for weekly, 8 for twice-a-week
  visits_used INTEGER DEFAULT 0,
  price_paid INTEGER NOT NULL,
  status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- Indexes for performance
CREATE INDEX idx_xtras_packages_client ON xtras_packages(client_id);
CREATE INDEX idx_xtras_packages_status ON xtras_packages(status);

-- Enable Row Level Security
ALTER TABLE xtras_packages ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Authenticated users can manage xtras_packages
CREATE POLICY "Authenticated users can manage xtras_packages"
  ON xtras_packages
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

