-- ============================================================================
-- SCHEMA MIGRATION — Add Absence Approval Workflow
-- Run this in phpMyAdmin SQL tab for 'swahilipot_attendance' database
-- ============================================================================

ALTER TABLE absence_logs 
  ADD COLUMN status ENUM('Pending', 'Approved', 'Rejected') NOT NULL DEFAULT 'Pending',
  ADD COLUMN reviewed_by INT DEFAULT NULL,
  ADD CONSTRAINT fk_absence_supervisor FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL;
