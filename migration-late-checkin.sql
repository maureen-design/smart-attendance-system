-- ============================================================================
-- SCHEMA MIGRATION — Add Late Check-In Tracking
-- Run this in phpMyAdmin SQL tab for 'swahilipot_attendance' database
-- ============================================================================

ALTER TABLE attendance_logs
  ADD COLUMN is_late BOOLEAN NOT NULL DEFAULT FALSE;
