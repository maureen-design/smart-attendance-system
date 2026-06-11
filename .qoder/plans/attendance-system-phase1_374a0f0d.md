# Phase 1: Database Schema & Project Initialization

## Task 1: Generate SQL Schema Script
- Create `schema.sql` with 6 normalized tables:
  - `departments` — department catalog
  - `users` — core user profiles with bcrypt-hashed passwords, roles, QR tokens
  - `attendance_logs` — daily check-in/out records with auto-checkout support
  - `daily_reports` — quick-tag challenges + tasks + progress tied to attendance
  - `announcements` — department-targeted notices with expiry
  - `absence_logs` — lightweight sick/exam/emergency notes
- All tables include proper foreign key constraints, indexes, and ENUM types
- Seed sample departments (Technology, Communication, Creatives, Youth & Engagement, Community Experience)

## Task 2: Initialize Node.js Project
- `package.json` with all core dependencies (express, mysql2, ejs, express-session, express-mysql-session, bcryptjs, dotenv, node-cron)
- `.env` and `.env.example` for database credentials and session secrets
- `.gitignore` configured for Node.js

## Task 3: Create Directory Architecture
- Full folder structure: config/, cron/, middleware/, public/, routes/, views/
- Stub entry point `app.js` with Express server, EJS config, session middleware
- `config/db.js` — MySQL2 connection pool
- `middleware/auth.js` — session-based auth guard
- Route stubs for auth, attendance, reports, announcements, absence
