-- ============================================================================
-- Swahilipot Hub — Smart Attendance & Resource Management System
-- Database Schema v1.0 | Engine: InnoDB (phpMyAdmin / MySQL 8+)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS swahilipot_attendance
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE swahilipot_attendance;

-- ----------------------------------------------------------------------------
-- 1. DEPARTMENTS — Institutional department catalog
-- ----------------------------------------------------------------------------
CREATE TABLE departments (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  department_name VARCHAR(100) NOT NULL UNIQUE,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 2. USERS — Core user profiles (staff, attachees, members, visitors)
-- ----------------------------------------------------------------------------
CREATE TABLE users (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  name              VARCHAR(100) NOT NULL,
  email             VARCHAR(150) NOT NULL UNIQUE,
  phone             VARCHAR(20),
  password_hash     VARCHAR(255) NOT NULL,
  role              ENUM('admin', 'supervisor', 'staff', 'attachee', 'member', 'visitor') NOT NULL DEFAULT 'visitor',
  department_id     INT,
  institution_school VARCHAR(200),
  qr_token          VARCHAR(64) NOT NULL UNIQUE,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (department_id)
    REFERENCES departments(id)
    ON DELETE SET NULL,

  INDEX idx_users_role (role),
  INDEX idx_users_department (department_id),
  INDEX idx_users_qr_token (qr_token)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 3. ATTENDANCE_LOGS — One row per user per day (check-in / check-out)
-- ----------------------------------------------------------------------------
CREATE TABLE attendance_logs (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL,
  check_in_time   DATETIME NOT NULL,
  check_out_time  DATETIME DEFAULT NULL,
  date            DATE NOT NULL,
  status          ENUM('checked_in', 'checked_out', 'auto_checkout') NOT NULL DEFAULT 'checked_in',

  FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE CASCADE,

  UNIQUE KEY unique_daily_log (user_id, date),
  INDEX idx_attendance_date (date),
  INDEX idx_attendance_status (status)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 4. DAILY_REPORTS — Post-checkout progress reports with quick-tag challenges
-- ----------------------------------------------------------------------------
CREATE TABLE daily_reports (
  id                   INT AUTO_INCREMENT PRIMARY KEY,
  user_id              INT NOT NULL,
  attendance_log_id    INT DEFAULT NULL,
  tasks_completed      TEXT,
  quick_challenges_json JSON DEFAULT NULL,          -- e.g. ["Network Outage","Power Blackout"]
  custom_challenges    TEXT,
  progress_status      ENUM('completed', 'in_progress', 'blocked') DEFAULT NULL,
  submitted_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE CASCADE,

  FOREIGN KEY (attendance_log_id)
    REFERENCES attendance_logs(id)
    ON DELETE SET NULL,

  INDEX idx_reports_user (user_id),
  INDEX idx_reports_date (submitted_at)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 5. ANNOUNCEMENTS — Department-targeted notice board (lightweight)
-- ----------------------------------------------------------------------------
CREATE TABLE announcements (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  title             VARCHAR(200) NOT NULL,
  message           TEXT NOT NULL,
  target_department VARCHAR(100) NOT NULL DEFAULT 'All',  -- 'All' or specific dept name
  created_by        INT DEFAULT NULL,
  expiry_date       DATE DEFAULT NULL,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (created_by)
    REFERENCES users(id)
    ON DELETE SET NULL,

  INDEX idx_announcements_active (is_active),
  INDEX idx_announcements_department (target_department),
  INDEX idx_announcements_expiry (expiry_date)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 6. ABSENCE_LOGS — Lightweight sick/exam/emergency notes (no approval workflow)
-- ----------------------------------------------------------------------------
CREATE TABLE absence_logs (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL,
  absence_type  ENUM('sick', 'exam', 'emergency', 'other') NOT NULL,
  date          DATE NOT NULL,
  reason        TEXT,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE CASCADE,

  INDEX idx_absence_user (user_id),
  INDEX idx_absence_date (date)
) ENGINE=InnoDB;

-- ============================================================================
-- SEED DATA — Baseline departments for Swahilipot Hub
-- ============================================================================
INSERT INTO departments (department_name) VALUES
  ('Communication'),
  ('Technology'),
  ('Creatives'),
  ('Youth & Engagement'),
  ('Heritage'),
  ('Entrepreneurship'),
  ('Community Experience');

-- ============================================================================
-- SEED DATA — Default admin account (password: admin123 — CHANGE IMMEDIATELY)
-- bcrypt hash for "admin123": $2a$10$... (generate your own at first login)
-- ============================================================================
-- INSERT INTO users (name, email, phone, password_hash, role, department_id, institution_school, qr_token)
-- VALUES (
--   'System Admin',
--   'admin@swahilipot.go.ke',
--   '0700000000',
--   '$2a$10$placeholder_hash_change_me',   -- ← replace with real bcrypt hash
--   'admin',
--   NULL,
--   'Swahilipot Hub',
--   UUID()
-- );
