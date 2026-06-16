// ============================================================================
// Swahilipot Hub — Smart Attendance & Resource Management System
// Entry Point (app.js)
// ============================================================================

require('dotenv').config();

const express        = require('express');
const session        = require('express-session');
const MySQLStore     = require('express-mysql-session')(session);
const path           = require('path');
const pool           = require('./config/db');

// --- Route imports ---
const indexRoutes         = require('./routes/index');
const authRoutes          = require('./routes/auth');
const attendanceRoutes    = require('./routes/attendance');
const reportsRoutes       = require('./routes/reports');
const announcementsRoutes = require('./routes/announcements');
const absenceRoutes       = require('./routes/absence');
const supervisorRoutes    = require('./routes/supervisor');

const app = express();

// Trust reverse proxy (Render) so req.protocol returns https
app.set('trust proxy', 1);

// ---------------------------------------------------------------------------
// Session store (MySQL-backed — survives server restarts)
// ---------------------------------------------------------------------------
const sessionStore = new MySQLStore({
  host:               process.env.DB_HOST || 'localhost',
  port:               process.env.DB_PORT || 3306,
  user:               process.env.DB_USER || 'root',
  password:           process.env.DB_PASSWORD || '',
  database:           process.env.DB_NAME || 'swahilipot_attendance',
  createDatabaseTable: true,
  schema: {
    tableName:      'sessions',
    columnNames: {
      session_id:   'session_id',
      expires:      'expires',
      data:         'data'
    }
  }
});

app.use(session({
  key:    'swahilipot_sid',
  secret: process.env.SESSION_SECRET || 'dev-secret-change-in-production',
  store:  sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge:   1000 * 60 * 60 * 8,  // 8-hour session
    httpOnly: true,
    secure:   false                  // set true if using HTTPS
  }
}));

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Make session user & flash globally available to all EJS views
app.use((req, res, next) => {
  res.locals.user  = req.session.user || null;
  res.locals.error = req.session.error || null;
  res.locals.success = req.session.success || null;
  delete req.session.error;
  delete req.session.success;
  next();
});

// ---------------------------------------------------------------------------
// View engine
// ---------------------------------------------------------------------------
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// EJS config: allow includes relative to the views directory
const ejs = require('ejs');
app.engine('ejs', (filePath, options, cb) => {
  options.settings = options.settings || {};
  options.settings['view options'] = options.settings['view options'] || {};
  ejs.renderFile(filePath, options, cb);
});

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.use('/',            indexRoutes);
app.use('/auth',        authRoutes);
app.use('/attendance',  attendanceRoutes);
app.use('/reports',     reportsRoutes);
app.use('/announcements', announcementsRoutes);
app.use('/absence',     absenceRoutes);
app.use('/supervisor',  supervisorRoutes);

// ---------------------------------------------------------------------------
// 404 handler
// ---------------------------------------------------------------------------
app.use((req, res) => {
  res.status(404).render('errors/404', { pageTitle: 'Page Not Found' });
});

// ---------------------------------------------------------------------------
// Global error handler
// ---------------------------------------------------------------------------
app.use((err, req, res, next) => {
  console.error('Server error:', err.stack);
  res.status(500).render('errors/500', {
    pageTitle: 'Server Error',
    message:   process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong.'
  });
});

// ---------------------------------------------------------------------------
// Midnight Auto-Checkout Cron (runs when server starts)
// ---------------------------------------------------------------------------
require('./cron/autoCheckout');

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 ${process.env.APP_NAME || 'Attendance System'} running on http://localhost:${PORT}\n`);
});
