-- Fix cohort dates from C21 onwards
-- C19 is active, C20 may have trainees — both left untouched
-- C21 onwards: sequential 14-day cohorts starting 11 Jan 2027, no overlaps
-- Also fix C20 which has end_date before start_date

-- Fix C19 status to completed (ended Nov 21 2026)
UPDATE niche_cohorts SET status = 'completed' WHERE cohort_number = 19;

-- Fix C20: correct dates and set as active (Dec 2 2026 is within Nov 30 – Dec 13)
UPDATE niche_cohorts SET start_date = '2026-11-30', end_date = '2026-12-13', status = 'active' WHERE cohort_number = 20;

UPDATE niche_cohorts SET start_date = '2027-01-11', end_date = '2027-01-24' WHERE cohort_number = 21;
UPDATE niche_cohorts SET start_date = '2027-01-25', end_date = '2027-02-07' WHERE cohort_number = 22;
UPDATE niche_cohorts SET start_date = '2027-02-08', end_date = '2027-02-21' WHERE cohort_number = 23;
UPDATE niche_cohorts SET start_date = '2027-02-22', end_date = '2027-03-07' WHERE cohort_number = 24;
UPDATE niche_cohorts SET start_date = '2027-03-08', end_date = '2027-03-21' WHERE cohort_number = 25;
UPDATE niche_cohorts SET start_date = '2027-03-22', end_date = '2027-04-04' WHERE cohort_number = 26;
UPDATE niche_cohorts SET start_date = '2027-04-05', end_date = '2027-04-18' WHERE cohort_number = 27;
UPDATE niche_cohorts SET start_date = '2027-04-19', end_date = '2027-05-02' WHERE cohort_number = 28;
UPDATE niche_cohorts SET start_date = '2027-05-03', end_date = '2027-05-16' WHERE cohort_number = 29;
UPDATE niche_cohorts SET start_date = '2027-05-17', end_date = '2027-05-30' WHERE cohort_number = 30;
UPDATE niche_cohorts SET start_date = '2027-05-31', end_date = '2027-06-13' WHERE cohort_number = 31;
UPDATE niche_cohorts SET start_date = '2027-06-14', end_date = '2027-06-27' WHERE cohort_number = 32;
UPDATE niche_cohorts SET start_date = '2027-06-28', end_date = '2027-07-11' WHERE cohort_number = 33;
UPDATE niche_cohorts SET start_date = '2027-07-12', end_date = '2027-07-25' WHERE cohort_number = 34;
UPDATE niche_cohorts SET start_date = '2027-07-26', end_date = '2027-08-08' WHERE cohort_number = 35;
UPDATE niche_cohorts SET start_date = '2027-08-09', end_date = '2027-08-22' WHERE cohort_number = 36;
UPDATE niche_cohorts SET start_date = '2027-08-23', end_date = '2027-09-05' WHERE cohort_number = 37;
UPDATE niche_cohorts SET start_date = '2027-09-06', end_date = '2027-09-19' WHERE cohort_number = 38;
UPDATE niche_cohorts SET start_date = '2027-09-20', end_date = '2027-10-03' WHERE cohort_number = 39;
UPDATE niche_cohorts SET start_date = '2027-10-04', end_date = '2027-10-17' WHERE cohort_number = 40;
UPDATE niche_cohorts SET start_date = '2027-10-18', end_date = '2027-10-31' WHERE cohort_number = 41;
UPDATE niche_cohorts SET start_date = '2027-11-01', end_date = '2027-11-14' WHERE cohort_number = 42;
UPDATE niche_cohorts SET start_date = '2027-11-15', end_date = '2027-11-28' WHERE cohort_number = 43;
UPDATE niche_cohorts SET start_date = '2027-11-29', end_date = '2027-12-12' WHERE cohort_number = 44;
UPDATE niche_cohorts SET start_date = '2027-12-13', end_date = '2027-12-26' WHERE cohort_number = 45;
UPDATE niche_cohorts SET start_date = '2027-12-27', end_date = '2028-01-09' WHERE cohort_number = 46;
UPDATE niche_cohorts SET start_date = '2028-01-10', end_date = '2028-01-23' WHERE cohort_number = 47;
UPDATE niche_cohorts SET start_date = '2028-01-24', end_date = '2028-02-06' WHERE cohort_number = 48;
UPDATE niche_cohorts SET start_date = '2028-02-07', end_date = '2028-02-20' WHERE cohort_number = 49;
UPDATE niche_cohorts SET start_date = '2028-02-21', end_date = '2028-03-05' WHERE cohort_number = 50;
UPDATE niche_cohorts SET start_date = '2028-03-06', end_date = '2028-03-19' WHERE cohort_number = 51;
UPDATE niche_cohorts SET start_date = '2028-03-20', end_date = '2028-04-02' WHERE cohort_number = 52;
UPDATE niche_cohorts SET start_date = '2028-04-03', end_date = '2028-04-16' WHERE cohort_number = 53;
UPDATE niche_cohorts SET start_date = '2028-04-17', end_date = '2028-04-30' WHERE cohort_number = 54;
UPDATE niche_cohorts SET start_date = '2028-05-01', end_date = '2028-05-14' WHERE cohort_number = 55;
UPDATE niche_cohorts SET start_date = '2028-05-15', end_date = '2028-05-28' WHERE cohort_number = 56;
UPDATE niche_cohorts SET start_date = '2028-05-29', end_date = '2028-06-11' WHERE cohort_number = 57;
UPDATE niche_cohorts SET start_date = '2028-06-12', end_date = '2028-06-25' WHERE cohort_number = 58;
UPDATE niche_cohorts SET start_date = '2028-06-26', end_date = '2028-07-09' WHERE cohort_number = 59;
UPDATE niche_cohorts SET start_date = '2028-07-10', end_date = '2028-07-23' WHERE cohort_number = 60;
UPDATE niche_cohorts SET start_date = '2028-07-24', end_date = '2028-08-06' WHERE cohort_number = 61;
UPDATE niche_cohorts SET start_date = '2028-08-07', end_date = '2028-08-20' WHERE cohort_number = 62;
UPDATE niche_cohorts SET start_date = '2028-08-21', end_date = '2028-09-03' WHERE cohort_number = 63;
UPDATE niche_cohorts SET start_date = '2028-09-04', end_date = '2028-09-17' WHERE cohort_number = 64;
UPDATE niche_cohorts SET start_date = '2028-09-18', end_date = '2028-10-01' WHERE cohort_number = 65;

-- Verify — should show no overlapping dates
SELECT cohort_number, start_date, end_date, status
FROM niche_cohorts
WHERE cohort_number >= 19
ORDER BY cohort_number;
