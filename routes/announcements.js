// ============================================================================
// Announcements Routes — Lightweight targeted notice board
// ============================================================================

const express = require('express');
const router  = express.Router();
const pool    = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

// --- View all active announcements ---
router.get('/', requireAuth, async (req, res) => {
  try {
    const [announcements] = await pool.query(`
      SELECT a.id, a.title, a.message, a.target_department, a.expiry_date,
             u.name AS created_by_name, a.created_at
      FROM announcements a
      LEFT JOIN users u ON a.created_by = u.id
      WHERE a.is_active = TRUE
        AND (a.expiry_date IS NULL OR a.expiry_date >= CURDATE())
      ORDER BY a.created_at DESC
    `);

    res.render('announcements/list', {
      pageTitle:     'Notice Board',
      announcements
    });
  } catch (err) {
    console.error('Announcements list error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

// --- Show create form (supervisor/admin only) ---
router.get('/create', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const [departments] = await pool.query('SELECT * FROM departments ORDER BY department_name');
    res.render('announcements/create', {
      pageTitle:   'Post Announcement',
      departments
    });
  } catch (err) {
    console.error('Create announcement form error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

// --- Handle create ---
router.post('/create', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const { title, message, target_department, expiry_date } = req.body;

    if (!title || !message) {
      req.session.error = 'Title and message are required.';
      return res.redirect('/announcements/create');
    }

    await pool.query(
      `INSERT INTO announcements (title, message, target_department, created_by, expiry_date)
       VALUES (?, ?, ?, ?, ?)`,
      [
        title,
        message,
        target_department || 'All',
        req.session.user.id,
        expiry_date || null
      ]
    );

    req.session.success = 'Announcement posted successfully!';
    return res.redirect('/announcements');

  } catch (err) {
    console.error('Create announcement error:', err);
    req.session.error = 'Failed to post announcement.';
    return res.redirect('/announcements/create');
  }
});

// --- Deactivate an announcement (soft delete) ---
router.post('/:id/deactivate', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    await pool.query('UPDATE announcements SET is_active = FALSE WHERE id = ?', [req.params.id]);
    req.session.success = 'Announcement removed.';
    return res.redirect('/announcements');
  } catch (err) {
    console.error('Deactivate announcement error:', err);
    req.session.error = 'Failed to remove announcement.';
    return res.redirect('/announcements');
  }
});

module.exports = router;
