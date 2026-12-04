-- Check C19 trainee statuses first
SELECT t.name, t.status
FROM niche_training t
JOIN niche_cohorts c ON c.id = t.cohort_id
WHERE c.cohort_number = 19
ORDER BY t.name;

-- If the above shows Active trainees, run this to graduate them:
-- UPDATE niche_training
-- SET status = 'Graduated', updated_at = NOW()
-- WHERE cohort_id = (SELECT id FROM niche_cohorts WHERE cohort_number = 19)
-- AND status = 'Active';
