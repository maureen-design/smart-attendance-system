// ============================================================================
// Supervisor Routes — User Management (supervisor/admin only)
// ============================================================================

const express = require('express');
const router  = express.Router();
const pool    = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const ROLES = ['admin', 'supervisor', 'staff', 'attachee', 'member', 'visitor'];

// --- GET: List all users with department info ---
router.get('/users', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const [users] = await pool.query(`
      SELECT u.id, u.name, u.email, u.phone, u.role, u.is_active, u.created_at,
             d.department_name
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      ORDER BY u.created_at DESC
    `);

    const [departments] = await pool.query(
      'SELECT id, department_name FROM departments ORDER BY department_name'
    );

    res.render('supervisor/users', {
      pageTitle: 'Manage Users',
      users,
      departments,
      roles: ROLES
    });
  } catch (err) {
    console.error('User management list error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

// --- POST: Update user role ---
router.post('/users/update-role/:id', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const { role } = req.body;
    const userId = req.params.id;

    if (!ROLES.includes(role)) {
      req.session.error = 'Invalid role selected.';
      return res.redirect('/supervisor/users');
    }

    await pool.query('UPDATE users SET role = ? WHERE id = ?', [role, userId]);
    req.session.success = `User role updated to "${role}" successfully.`;
    return res.redirect('/supervisor/users');
  } catch (err) {
    console.error('Update role error:', err);
    req.session.error = 'Failed to update role.';
    return res.redirect('/supervisor/users');
  }
});

// --- POST: Toggle user active status ---
router.post('/users/toggle-status/:id', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const userId = req.params.id;

    // Don't allow deactivating yourself
    if (parseInt(userId) === req.session.user.id) {
      req.session.error = 'You cannot deactivate your own account.';
      return res.redirect('/supervisor/users');
    }

    const [user] = await pool.query('SELECT is_active FROM users WHERE id = ?', [userId]);
    if (user.length === 0) {
      req.session.error = 'User not found.';
      return res.redirect('/supervisor/users');
    }

    const newStatus = user[0].is_active ? 0 : 1;
    await pool.query('UPDATE users SET is_active = ? WHERE id = ?', [newStatus, userId]);

    req.session.success = `User ${newStatus ? 'activated' : 'deactivated'} successfully.`;
    return res.redirect('/supervisor/users');
  } catch (err) {
    console.error('Toggle status error:', err);
    req.session.error = 'Failed to toggle user status.';
    return res.redirect('/supervisor/users');
  }
});

module.exports = router;
