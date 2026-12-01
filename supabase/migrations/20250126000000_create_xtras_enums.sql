-- Create ENUM types for Xtras Module
-- Migration: Create ENUM types for on-demand housekeeping services

-- Service Categories Lookup
CREATE TYPE xtras_service_category AS ENUM (
  'housekeeping_only',
  'housekeeping_laundry', 
  'home_cook_daily',
  'meal_prep_session',
  'babysitting_session'
);

-- Home Sizes Lookup
CREATE TYPE xtras_home_size AS ENUM (
  'studio',
  '1_bedroom',
  '2_bedroom',
  '3_bedroom',
  '4_bedroom'
);

-- Package Frequencies
CREATE TYPE xtras_package_frequency AS ENUM (
  'single',
  'weekly',
  'twice_a_week'
);

-- Booking Status
CREATE TYPE xtras_booking_status AS ENUM (
  'pending',
  'confirmed',
  'completed',
  'cancelled'
);

-- Client Sources
CREATE TYPE xtras_client_source AS ENUM (
  'instagram',
  'tiktok',
  'referral',
  'word_of_mouth',
  'sms_campaign'
);
