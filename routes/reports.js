// ============================================================================
// Reports Routes — Daily progress reports (tied to check-out)
// ============================================================================

const express = require('express');
const router  = express.Router();
const pool    = require('../config/db');
const { requireAuth } = require('../middleware/auth');

// --- Show daily report form (after check-out) ---
router.get('/daily', requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const today  = new Date().toISOString().slice(0, 10);

    // Find today's attendance log for this user
    const [logs] = await pool.query(
      'SELECT id FROM attendance_logs WHERE user_id = ? AND date = ?',
      [userId, today]
    );

    if (logs.length === 0) {
      req.session.error = 'No attendance log found for today. Please scan first.';
      return res.redirect('/attendance/scan');
    }

    res.render('reports/daily', {
      pageTitle: 'Daily Progress Report',
      logId:     logs[0].id
    });
  } catch (err) {
    console.error('Daily report form error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

// --- Submit daily report ---
router.post('/daily', requireAuth, async (req, res) => {
  try {
    const { attendance_log_id, tasks_completed, quick_challenges, custom_challenges, progress_status } = req.body;
    const userId = req.session.user.id;

    if (!attendance_log_id) {
      req.session.error = 'Missing attendance log reference.';
      return res.redirect('/reports/daily');
    }

    // Parse quick_challenges — can be a JSON array or comma-separated string
    let challengesJson = null;
    if (quick_challenges) {
      if (Array.isArray(quick_challenges)) {
        challengesJson = JSON.stringify(quick_challenges);
      } else if (typeof quick_challenges === 'string') {
        // If sent as comma-separated from checkboxes
        challengesJson = JSON.stringify(quick_challenges.split(',').map(s => s.trim()).filter(Boolean));
      }
    }

    await pool.query(
      `INSERT INTO daily_reports (user_id, attendance_log_id, tasks_completed, quick_challenges_json, custom_challenges, progress_status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        userId,
        parseInt(attendance_log_id),
        tasks_completed || null,
        challengesJson,
        custom_challenges || null,
        progress_status || null
      ]
    );

    req.session.success = 'Daily report submitted — see you tomorrow!';
    return res.redirect('/dashboard');

  } catch (err) {
    console.error('Report submission error:', err);
    req.session.error = 'Failed to submit report. Please try again.';
    return res.redirect('/reports/daily');
  }
});

// --- Supervisor: View all reports (CSV-exportable) ---
router.get('/all', requireAuth, async (req, res) => {
  try {
    const { requireRole } = require('../middleware/auth');
    if (!['admin', 'supervisor'].includes(req.session.user.role)) {
      req.session.error = 'Access denied.';
      return res.redirect('/dashboard');
    }

    const [reports] = await pool.query(`
      SELECT dr.id, u.name, u.email, d.department_name,
             dr.tasks_completed, dr.quick_challenges_json,
             dr.custom_challenges, dr.progress_status,
             dr.submitted_at, a.date AS attendance_date
      FROM daily_reports dr
      JOIN users u ON dr.user_id = u.id
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN attendance_logs a ON dr.attendance_log_id = a.id
      ORDER BY dr.submitted_at DESC
    `);

    res.render('reports/all', { pageTitle: 'All Daily Reports', reports });
  } catch (err) {
    console.error('View all reports error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

// --- Supervisor: CSV export ---
router.get('/export', requireAuth, async (req, res) => {
  try {
    const { requireRole } = require('../middleware/auth');
    if (!['admin', 'supervisor'].includes(req.session.user.role)) {
      return res.status(403).send('Access denied.');
    }

    const [rows] = await pool.query(`
      SELECT u.name AS Name, u.email AS Email, d.department_name AS Department,
             dr.tasks_completed AS Tasks,
             dr.quick_challenges_json AS Challenges,
             dr.custom_challenges AS Custom_Note,
             dr.progress_status AS Progress,
             DATE_FORMAT(dr.submitted_at, '%Y-%m-%d %H:%i') AS Submitted
      FROM daily_reports dr
      JOIN users u ON dr.user_id = u.id
      LEFT JOIN departments d ON u.department_id = d.id
      ORDER BY dr.submitted_at DESC
    `);

    // Convert to CSV
    const headers = Object.keys(rows[0] || {});
    let csv = headers.join(',') + '\n';
    rows.forEach(row => {
      const vals = headers.map(h => {
        const val = (row[h] || '').toString().replace(/"/g, '""');
        return `"${val}"`;
      });
      csv += vals.join(',') + '\n';
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=daily_reports_${new Date().toISOString().slice(0,10)}.csv`);
    res.send(csv);

  } catch (err) {
    console.error('CSV export error:', err);
    res.status(500).send('Export failed.');
  }
});

module.exports = router;
