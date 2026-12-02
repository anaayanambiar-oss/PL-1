-- ============================================================
-- PoliticaLearn — Admin lesson edits
-- Run in Neon Dashboard → SQL Editor. Safe to re-run.
--
-- The admin editor saves a whole lesson (title, XP reward and every slide)
-- as one row here. When a row exists for a lesson, students, quiz checking,
-- completion and badges all use it instead of the built-in content in
-- lib/lesson-content.ts. Deleting the row restores the built-in version.
-- ============================================================

CREATE TABLE IF NOT EXISTS lesson_overrides (
  lesson_id   TEXT        PRIMARY KEY,           -- e.g. 'l1-1'
  title       TEXT        NOT NULL,
  xp_reward   INTEGER     NOT NULL DEFAULT 0,
  slides      JSONB       NOT NULL,              -- Slide[] as in lib/lesson-types.ts
  updated_by  TEXT,                              -- clerk_id of the admin
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The old lesson_slides table (ADMIN_SCHEMA.sql) was written by the editor but
-- never read by the app. It is no longer used and can be dropped later:
-- DROP TABLE IF EXISTS lesson_slides;
