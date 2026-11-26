-- ============================================================
-- CHECK: Staff Management vs NICHE Training data integrity
-- Run each block separately in the Supabase SQL editor
-- ============================================================

-- 1. Full count breakdown of niche_training
SELECT status, COUNT(*) AS count
FROM niche_training
GROUP BY status
ORDER BY count DESC;

-- 2. Full count breakdown of newstaff_members by employment status
SELECT employment_status, COUNT(*) AS count
FROM newstaff_members
GROUP BY employment_status
ORDER BY count DESC;

-- 3. Every staff member with their cohort info, training status, and link status
-- This is the full picture of all 207 staff
SELECT
  s.name,
  s.employment_status,
  s.cohort_label,
  t.status          AS training_status,
  c.cohort_number,
  CASE
    WHEN s.niche_training_id IS NULL THEN 'NO LINK'
    WHEN t.id IS NULL               THEN 'BROKEN LINK'
    ELSE 'OK'
  END               AS link_status
FROM newstaff_members s
LEFT JOIN niche_training t  ON t.id = s.niche_training_id
LEFT JOIN niche_cohorts  c  ON c.id = t.cohort_id
ORDER BY c.cohort_number NULLS LAST, s.name;

-- 4. Staff by cohort — how many per cohort, employed vs blacklisted
SELECT
  COALESCE(c.cohort_number::text, s.cohort_label, 'No Cohort') AS cohort,
  COUNT(*)                                                       AS total,
  COUNT(*) FILTER (WHERE s.employment_status = 'Employed')      AS employed,
  COUNT(*) FILTER (WHERE s.employment_status = 'Blacklisted')   AS blacklisted,
  COUNT(*) FILTER (WHERE s.niche_training_id IS NULL)           AS no_niche_link
FROM newstaff_members s
LEFT JOIN niche_training t ON t.id = s.niche_training_id
LEFT JOIN niche_cohorts  c ON c.id = t.cohort_id
GROUP BY COALESCE(c.cohort_number::text, s.cohort_label, 'No Cohort')
ORDER BY MIN(c.cohort_number) NULLS LAST;

-- 5. Staff with NO niche_training_id (Karen cohort / pre-system entrants)
SELECT id, name, employment_status, cohort_label
FROM newstaff_members
WHERE niche_training_id IS NULL
ORDER BY name;

-- 6. Staff whose niche_training_id points to a deleted or missing row
SELECT s.id, s.name, s.employment_status, s.niche_training_id
FROM newstaff_members s
LEFT JOIN niche_training t ON t.id = s.niche_training_id
WHERE s.niche_training_id IS NOT NULL AND t.id IS NULL
ORDER BY s.name;

-- 7. Staff linked to a trainee who was Expelled or still Active (should not exist)
SELECT s.name, s.employment_status, t.status AS training_status
FROM newstaff_members s
JOIN niche_training t ON t.id = s.niche_training_id
WHERE t.status NOT IN ('Graduated', 'Completed')
ORDER BY t.status, s.name;

-- 8. Reconciliation summary
SELECT
  (SELECT COUNT(*) FROM newstaff_members)                                           AS total_staff,
  (SELECT COUNT(*) FROM niche_training WHERE status IN ('Graduated', 'Completed'))  AS niche_grad_plus_completed,
  (SELECT COUNT(*) FROM newstaff_members WHERE niche_training_id IS NULL)           AS staff_no_niche_link,
  (SELECT COUNT(*) FROM newstaff_members WHERE niche_training_id IS NOT NULL)       AS staff_with_niche_link,
  (
    SELECT COUNT(*) FROM newstaff_members s
    LEFT JOIN niche_training t ON t.id = s.niche_training_id
    WHERE s.niche_training_id IS NOT NULL AND t.id IS NULL
  )                                                                                  AS broken_links;
