-- ============================================================================
-- DATABASE UPDATE — Run this in phpMyAdmin SQL tab
-- Adds the 2 missing departments + updates role ENUM to include staff/member/visitor
-- ============================================================================

-- 1. Add missing departments
INSERT IGNORE INTO departments (department_name) VALUES
  ('Heritage'),
  ('Entrepreneurship');

-- 2. Update users table role ENUM to include all 6 roles
-- (MySQL requires recreating the column to change ENUM values)
ALTER TABLE users
  MODIFY COLUMN role ENUM('admin', 'supervisor', 'staff', 'attachee', 'member', 'visitor') NOT NULL DEFAULT 'visitor';
