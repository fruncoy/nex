-- Seed initial rate card data for Xtras Module
-- Migration: Populate rate cards with pricing for housekeeping and specialized services

-- Housekeeping Only Rates
INSERT INTO xtras_rate_cards (service_category, home_size, package_frequency, price) VALUES
  ('housekeeping_only', 'studio', 'single', 1000),
  ('housekeeping_only', 'studio', 'weekly', 4000),
  ('housekeeping_only', 'studio', 'twice_a_week', 8000),
  ('housekeeping_only', '1_bedroom', 'single', 1200),
  ('housekeeping_only', '1_bedroom', 'weekly', 4800),
  ('housekeeping_only', '1_bedroom', 'twice_a_week', 9600),
  ('housekeeping_only', '2_bedroom', 'single', 1500),
  ('housekeeping_only', '2_bedroom', 'weekly', 6000),
  ('housekeeping_only', '2_bedroom', 'twice_a_week', 12000),
  ('housekeeping_only', '3_bedroom', 'single', 1700),
  ('housekeeping_only', '3_bedroom', 'weekly', 6800),
  ('housekeeping_only', '3_bedroom', 'twice_a_week', 13600),
  ('housekeeping_only', '4_bedroom', 'single', 2000),
  ('housekeeping_only', '4_bedroom', 'weekly', 8000),
  ('housekeeping_only', '4_bedroom', 'twice_a_week', 16000);

-- Housekeeping + Laundry Rates
INSERT INTO xtras_rate_cards (service_category, home_size, package_frequency, price) VALUES
  ('housekeeping_laundry', 'studio', 'single', 1200),
  ('housekeeping_laundry', 'studio', 'weekly', 4800),
  ('housekeeping_laundry', 'studio', 'twice_a_week', 9600),
  ('housekeeping_laundry', '1_bedroom', 'single', 1500),
  ('housekeeping_laundry', '1_bedroom', 'weekly', 6000),
  ('housekeeping_laundry', '1_bedroom', 'twice_a_week', 12000),
  ('housekeeping_laundry', '2_bedroom', 'single', 2000),
  ('housekeeping_laundry', '2_bedroom', 'weekly', 8000),
  ('housekeeping_laundry', '2_bedroom', 'twice_a_week', 16000),
  ('housekeeping_laundry', '3_bedroom', 'single', 2500),
  ('housekeeping_laundry', '3_bedroom', 'weekly', 10000),
  ('housekeeping_laundry', '3_bedroom', 'twice_a_week', 20000),
  ('housekeeping_laundry', '4_bedroom', 'single', 3000),
  ('housekeeping_laundry', '4_bedroom', 'weekly', 12000),
  ('housekeeping_laundry', '4_bedroom', 'twice_a_week', 24000);

-- Specialized Services (no home_size)
INSERT INTO xtras_rate_cards (service_category, home_size, package_frequency, price) VALUES
  ('home_cook_daily', NULL, 'single', 2000),
  ('meal_prep_session', NULL, 'single', 1500),
  ('babysitting_session', NULL, 'single', 2000);
