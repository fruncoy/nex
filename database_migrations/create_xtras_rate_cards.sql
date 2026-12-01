-- Create xtras_rate_cards table for Xtras Module
-- Migration: Create rate cards table for on-demand housekeeping services

-- Create xtras_rate_cards table
CREATE TABLE xtras_rate_cards (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  service_category xtras_service_category NOT NULL,
  home_size xtras_home_size,
  package_frequency xtras_package_frequency NOT NULL,
  price INTEGER NOT NULL, -- Price in KES
  is_active BOOLEAN DEFAULT TRUE,
  effective_from DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  updated_by VARCHAR(255),
  
  -- Note: home_size is NULL for specialized services (home cook, meal prep, babysitting)
  -- Constraint ensures either home_size is set (housekeeping) or NULL (specialized)
  CONSTRAINT valid_rate_card CHECK (
    (service_category IN ('home_cook_daily', 'meal_prep_session', 'babysitting_session') AND home_size IS NULL)
    OR
    (service_category IN ('housekeeping_only', 'housekeeping_laundry') AND home_size IS NOT NULL)
  )
);

-- Unique constraint for active rate cards
CREATE UNIQUE INDEX idx_xtras_rate_cards_unique ON xtras_rate_cards(service_category, home_size, package_frequency) 
  WHERE is_active = TRUE;

-- Indexes for performance
CREATE INDEX idx_xtras_rate_cards_service_category ON xtras_rate_cards(service_category);
CREATE INDEX idx_xtras_rate_cards_home_size ON xtras_rate_cards(home_size);
CREATE INDEX idx_xtras_rate_cards_package_frequency ON xtras_rate_cards(package_frequency);
CREATE INDEX idx_xtras_rate_cards_active ON xtras_rate_cards(is_active);

-- Enable Row Level Security
ALTER TABLE xtras_rate_cards ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Authenticated users can manage xtras_rate_cards
CREATE POLICY "Authenticated users can manage xtras_rate_cards"
  ON xtras_rate_cards
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Create trigger for updated_at timestamp (reuses existing function from xtras_clients)
CREATE TRIGGER update_xtras_rate_cards_updated_at
  BEFORE UPDATE ON xtras_rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

