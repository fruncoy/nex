-- Add client satisfaction rating to xtras_bookings
-- Rating is 1–5 stars, captured after a booking is completed

ALTER TABLE xtras_bookings
  ADD COLUMN IF NOT EXISTS client_rating SMALLINT CHECK (client_rating >= 1 AND client_rating <= 5),
  ADD COLUMN IF NOT EXISTS rating_notes TEXT;

-- Index for filtering/reporting by rating
CREATE INDEX IF NOT EXISTS idx_xtras_bookings_rating ON xtras_bookings(client_rating);
