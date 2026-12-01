-- Create xtras_bookings table for Xtras Module
-- Migration: Create bookings table for on-demand housekeeping services

-- Create xtras_bookings table
CREATE TABLE xtras_bookings (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID REFERENCES xtras_clients(id) ON DELETE SET NULL,
  package_id UUID REFERENCES xtras_packages(id) ON DELETE SET NULL, -- NULL for single bookings
  
  -- Service Details
  service_category xtras_service_category NOT NULL,
  home_size xtras_home_size,
  package_frequency xtras_package_frequency NOT NULL DEFAULT 'single',
  
  -- Pricing (captured at booking time, not recomputed)
  price INTEGER NOT NULL,
  
  -- Scheduling
  booking_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  
  -- Staff Assignment (array of staff IDs from existing staff table)
  staff_ids UUID[] NOT NULL DEFAULT '{}',
  
  -- Status
  status xtras_booking_status DEFAULT 'pending',
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  
  -- Metadata
  notes TEXT,
  created_by VARCHAR(255)
);

-- Indexes for common queries
CREATE INDEX idx_xtras_bookings_date ON xtras_bookings(booking_date);
CREATE INDEX idx_xtras_bookings_status ON xtras_bookings(status);
CREATE INDEX idx_xtras_bookings_client ON xtras_bookings(client_id);
CREATE INDEX idx_xtras_bookings_package ON xtras_bookings(package_id);
CREATE INDEX idx_xtras_bookings_staff ON xtras_bookings USING GIN(staff_ids);

-- Enable Row Level Security
ALTER TABLE xtras_bookings ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Authenticated users can manage xtras_bookings
CREATE POLICY "Authenticated users can manage xtras_bookings"
  ON xtras_bookings
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

