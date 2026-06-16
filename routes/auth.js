// ============================================================================
// Auth Routes — Login / Register / Logout
// ============================================================================

const express  = require('express');
const router   = express.Router();
const bcrypt   = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const pool     = require('../config/db');

// --- Show login page ---
router.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('auth/login', { pageTitle: 'Login' });
});

// --- Handle login ---
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      req.session.error = 'Please provide both email and password.';
      return res.redirect('/auth/login');
    }

    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    if (rows.length === 0) {
      req.session.error = 'Invalid email or password.';
      return res.redirect('/auth/login');
    }

    const user = rows[0];
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      req.session.error = 'Invalid email or password.';
      return res.redirect('/auth/login');
    }

    // Block deactivated users from logging in
    if (user.is_active === 0 || user.is_active === false) {
      req.session.error = 'Your account has been deactivated. Please contact your supervisor.';
      return res.redirect('/auth/login');
    }

    // Store minimal user info in session (avoid sensitive fields)
    req.session.user = {
      id:              user.id,
      name:            user.name,
      email:           user.email,
      role:            user.role,
      department_id:   user.department_id,
      institution_school: user.institution_school,
      qr_token:        user.qr_token
    };

    req.session.success = `Welcome back, ${user.name}!`;
    const returnTo = req.session.returnTo || '/dashboard';
    delete req.session.returnTo;
    return res.redirect(returnTo);

  } catch (err) {
    console.error('Login error:', err);
    req.session.error = 'An error occurred during login. Please try again.';
    return res.redirect('/auth/login');
  }
});

// --- Show register page ---
router.get('/register', async (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  try {
    const [departments] = await pool.query('SELECT id, department_name FROM departments ORDER BY department_name');
    res.render('auth/register', { pageTitle: 'Register', departments });
  } catch (err) {
    console.error('Register page error:', err);
    res.render('auth/register', { pageTitle: 'Register', departments: [] });
  }
});

// --- Handle register ---
router.post('/register', async (req, res) => {
  try {
    const { name, email, phone, password, password_confirm, role, department_id, institution_school } = req.body;

    // Basic validation
    if (!name || !email || !password) {
      req.session.error = 'Name, email, and password are required.';
      return res.redirect('/auth/register');
    }
    if (password !== password_confirm) {
      req.session.error = 'Passwords do not match.';
      return res.redirect('/auth/register');
    }
    if (password.length < 6) {
      req.session.error = 'Password must be at least 6 characters.';
      return res.redirect('/auth/register');
    }

    // Check for existing email
    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      req.session.error = 'An account with that email already exists.';
      return res.redirect('/auth/register');
    }

    // Hash password & generate unique QR token
    const passwordHash = await bcrypt.hash(password, 12);
    const qrToken = uuidv4();

    // Security: Only allow public roles — supervisor/admin can only be granted by existing supervisors
    const ALLOWED_PUBLIC_ROLES = ['visitor', 'member', 'attachee', 'staff'];
    const safeRole = ALLOWED_PUBLIC_ROLES.includes(role) ? role : 'attachee';

    await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role, department_id, institution_school, qr_token)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        name,
        email,
        phone || null,
        passwordHash,
        safeRole,
        department_id ? parseInt(department_id) : null,
        institution_school || null,
        qrToken
      ]
    );

    req.session.success = 'Registration successful! Please log in.';
    return res.redirect('/auth/login');

  } catch (err) {
    console.error('Registration error:', err);
    req.session.error = 'An error occurred during registration. Please try again.';
    return res.redirect('/auth/register');
  }
});

// --- Logout ---
router.get('/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) console.error('Logout error:', err);
    res.redirect('/auth/login');
  });
});

module.exports = router;
