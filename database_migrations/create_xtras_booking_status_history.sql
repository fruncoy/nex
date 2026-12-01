-- Create xtras_booking_status_history table for Xtras Module
-- Migration: Create status history tracking for booking status changes

-- Create xtras_booking_status_history table
CREATE TABLE xtras_booking_status_history (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  booking_id UUID REFERENCES xtras_bookings(id) ON DELETE CASCADE,
  old_status xtras_booking_status,
  new_status xtras_booking_status NOT NULL,
  changed_at TIMESTAMPTZ DEFAULT NOW(),
  changed_by VARCHAR(255),
  notes TEXT
);

-- Index for efficient queries by booking
CREATE INDEX idx_xtras_booking_status_history_booking ON xtras_booking_status_history(booking_id);

-- Enable Row Level Security
ALTER TABLE xtras_booking_status_history ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Authenticated users can manage xtras_booking_status_history
CREATE POLICY "Authenticated users can manage xtras_booking_status_history"
  ON xtras_booking_status_history
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

