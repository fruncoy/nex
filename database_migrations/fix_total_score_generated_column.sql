-- Fix: total_score generated column was dividing by 5 and including question_5_score,
-- but the progress tracking form only collects Q1–Q4. Q5 has never been filled (724/724 null).
-- This drops the broken generated column and recreates it averaging Q1–Q4 only.
-- Existing rows will immediately get correct total_score values — no data backfill needed.

ALTER TABLE niche_progress_assessments
  DROP COLUMN total_score;

ALTER TABLE niche_progress_assessments
  ADD COLUMN total_score DECIMAL(3,1) GENERATED ALWAYS AS (
    (
      COALESCE(question_1_score, 0) +
      COALESCE(question_2_score, 0) +
      COALESCE(question_3_score, 0) +
      COALESCE(question_4_score, 0)
    ) / 4.0
  ) STORED;
