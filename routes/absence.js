// ============================================================================
// Absence Routes — Lightweight sick/exam/emergency logging
// ============================================================================

const express = require('express');
const router  = express.Router();
const pool    = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

// --- Show absence submission form ---
router.get('/submit', requireAuth, (req, res) => {
  res.render('absence/submit', { pageTitle: 'Report Absence' });
});

// --- Handle absence submission ---
router.post('/submit', requireAuth, async (req, res) => {
  try {
    const { absence_type, date, reason } = req.body;
    const userId = req.session.user.id;

    if (!absence_type || !date) {
      req.session.error = 'Absence type and date are required.';
      return res.redirect('/absence/submit');
    }

    await pool.query(
      `INSERT INTO absence_logs (user_id, absence_type, date, reason, status) VALUES (?, ?, ?, ?, 'Pending')`,
      [userId, absence_type, date, reason || null]
    );

    req.session.success = `Absence reported for ${date}. Your supervisor has been notified.`;
    return res.redirect('/dashboard');

  } catch (err) {
    console.error('Absence submission error:', err);
    req.session.error = 'Failed to report absence. Please try again.';
    return res.redirect('/absence/submit');
  }
});

// --- View my absences ---
router.get('/my', requireAuth, async (req, res) => {
  try {
    const [absences] = await pool.query(
      `SELECT absence_type, date, reason, status, created_at
       FROM absence_logs
       WHERE user_id = ?
       ORDER BY date DESC`,
      [req.session.user.id]
    );

    res.render('absence/my', { pageTitle: 'My Absences', absences });
  } catch (err) {
    console.error('My absences error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

// --- Supervisor: View today's absence roster ---
router.get('/roster', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);

    const [absences] = await pool.query(`
      SELECT al.id, u.name, u.email, d.department_name,
             al.absence_type, al.date, al.reason, al.status, al.created_at,
             rv.name AS reviewed_by_name
      FROM absence_logs al
      JOIN users u ON al.user_id = u.id
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN users rv ON al.reviewed_by = rv.id
      WHERE al.date >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
      ORDER BY 
        CASE al.status WHEN 'Pending' THEN 1 ELSE 2 END,
        al.date DESC
    `);

    res.render('absence/roster', {
      pageTitle: 'Absence Roster',
      absences,
      today
    });
  } catch (err) {
    console.error('Absence roster error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

// --- Supervisor: Review absence request (Approve/Reject) ---
router.post('/review/:id', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const { status } = req.body;
    const absenceId = req.params.id;

    if (!['Approved', 'Rejected'].includes(status)) {
      req.session.error = 'Invalid review status.';
      return res.redirect('/absence/roster');
    }

    await pool.query(
      `UPDATE absence_logs SET status = ?, reviewed_by = ? WHERE id = ?`,
      [status, req.session.user.id, absenceId]
    );

    req.session.success = `Absence request ${status.toLowerCase()}.`;
    return res.redirect('/absence/roster');

  } catch (err) {
    console.error('Absence review error:', err);
    req.session.error = 'Failed to process review.';
    return res.redirect('/absence/roster');
  }
});

module.exports = router;
