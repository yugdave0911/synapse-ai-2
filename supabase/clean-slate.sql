-- ============================================================
-- SYNAPSE — clean slate
--
-- Run this ONCE in the Supabase SQL Editor (Dashboard → SQL → New query),
-- then press RUN. Section 1 is ACTIVE and will execute. Section 2 is
-- commented out and will not run unless you uncomment it.
--
-- Kept separate from schema.sql on purpose: schema.sql is safe to re-run at
-- any time, and must never delete data.
-- ============================================================


-- ============================================================
-- SECTION 1 — remove the legacy demo seed data          [ACTIVE]
-- ============================================================
-- Older builds seeded every new account with 11 resource links, 4 demo
-- appointments and 2 provider questions, plus a fabricated demo patient
-- profile. The app no longer creates any of these, but rows already written
-- to the database stay until they are deleted here.
--
-- This does NOT touch anything you have logged: nutrition, exercise, sleep,
-- mood, symptoms, readiness, roadmap progress and streaks are all left alone,
-- and your own patient_profile row is left alone.

delete from resources;
delete from events;
delete from provider_questions;

-- The pre-auth demo patient (fabricated RRMS / Ocrelizumab chart).
delete from patient_profile
 where patient_id = '00000000-0000-0000-0000-000000000001';

-- Show what's left, so you can confirm the result.
select 'resources'          as table_name, count(*) as remaining from resources
union all select 'events',             count(*) from events
union all select 'provider_questions', count(*) from provider_questions
union all select 'demo_profile_rows',  count(*) from patient_profile
          where patient_id = '00000000-0000-0000-0000-000000000001';


-- ============================================================
-- SECTION 2 — full reset of everything you've logged  [INACTIVE]
-- ============================================================
-- ⚠️ This erases real tracked data — every meal, workout, night of sleep,
-- mood entry, symptom score, readiness assessment, badge and streak, and it
-- blanks your clinical + emergency profile fields. There is no undo.
-- Uncomment the block below only if you want a completely empty account.
--
-- delete from nutrition_logs;
-- delete from exercise_logs;
-- delete from sleep_logs;
-- delete from mood_logs;
-- delete from symptom_logs;
-- delete from readiness_logs;
-- delete from roadmap_progress;
-- delete from streak_state;
-- update patient_profile set
--   condition = null, dmt = null, diagnosis_date = null, last_infusion = null,
--   next_infusion = null, dietary_notes = null, allergies = null,
--   neurologist_name = null, neuro_phone = null, primary_care_phone = null,
--   infusion_phone = null, emergency_contact_name = null,
--   emergency_contact_phone = null, nearest_er = null;


-- Note: the browser also stores a `synapse:seeded:<table>` localStorage flag so
-- it only ever seeds once per device. The defaults are empty now, so there is
-- nothing left to seed — but clearing site data on the device resets it too.
