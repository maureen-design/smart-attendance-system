// ============================================================================
// Attendance Routes — QR Scan, Check-In / Check-Out toggle
// ============================================================================

const express = require('express');
const router  = express.Router();
const pool    = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const QRCode  = require('qrcode');

// --- QR Scan page (the "door" — attachee scans here) ---
router.get('/scan', requireAuth, (req, res) => {
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const scanUrl = `${baseUrl}/attendance/scan`;
  res.render('attendance/scan', {
    pageTitle: 'Scan to Check In/Out',
    qrToken:   req.session.user.qr_token,
    scanUrl:   scanUrl
  });
});

// --- Process scan (called by the scan page or external QR) ---
// Accepts a qr_token in the POST body and toggles check-in / check-out
router.post('/scan', async (req, res) => {
  try {
    const { qr_token } = req.body;

    if (!qr_token) {
      return res.status(400).json({ success: false, message: 'Missing QR token.' });
    }

    // Look up user by QR token
    const [users] = await pool.query('SELECT id, name FROM users WHERE qr_token = ?', [qr_token]);
    if (users.length === 0) {
      return res.status(404).json({ success: false, message: 'Invalid QR token.' });
    }

    const userId = users[0].id;
    const userName = users[0].name;
    const today  = new Date().toISOString().slice(0, 10);  // YYYY-MM-DD
    const now    = new Date();

    // Check if user already has a log for today
    const [logs] = await pool.query(
      'SELECT id, status FROM attendance_logs WHERE user_id = ? AND date = ?',
      [userId, today]
    );

    if (logs.length === 0) {
      // --- CHECK-IN: No log yet today ---
      // Flag as late if check-in is after 10:00 AM
      const checkInHour = now.getHours();
      const checkInMin  = now.getMinutes();
      const isLate = (checkInHour > 10) || (checkInHour === 10 && checkInMin > 0);

      await pool.query(
        'INSERT INTO attendance_logs (user_id, check_in_time, date, status, is_late) VALUES (?, ?, ?, ?, ?)',
        [userId, now, today, 'checked_in', isLate ? 1 : 0]
      );

      // --- Check for active announcements for this user's department ---
      const [userDept] = await pool.query(
        'SELECT department_id FROM users WHERE id = ?', [userId]
      );
      let announcement = null;

      if (userDept.length > 0 && userDept[0].department_id) {
        const [dept] = await pool.query(
          'SELECT department_name FROM departments WHERE id = ?',
          [userDept[0].department_id]
        );

        if (dept.length > 0) {
          const [notices] = await pool.query(
            `SELECT title, message FROM announcements
             WHERE is_active = TRUE
               AND (target_department = ? OR target_department = 'All')
               AND (expiry_date IS NULL OR expiry_date >= ?)
             ORDER BY created_at DESC LIMIT 1`,
            [dept[0].department_name, today]
          );
          if (notices.length > 0) announcement = notices[0];
        }
      }

      return res.json({
        success:      true,
        action:       'check_in',
        message:      isLate
          ? `Welcome, ${userName}! You are checked in. \u26a0\ufe0f Note: You arrived after 10:00 AM (late).`
          : `Welcome, ${userName}! You are checked in.`,
        announcement: announcement || null
      });

    } else if (logs[0].status === 'checked_in') {
      // --- CHECK-OUT: Already checked in today, treat as check-out ---
      await pool.query(
        'UPDATE attendance_logs SET check_out_time = ?, status = ? WHERE id = ?',
        [now, 'checked_out', logs[0].id]
      );

      return res.json({
        success:    true,
        action:     'check_out',
        message:    `Goodbye, ${userName}! Please fill in your daily report.`,
        logId:      logs[0].id,
        redirectTo: '/reports/daily'
      });

    } else {
      // Already checked out (or auto-checked out)
      return res.json({
        success: false,
        message: `You have already checked out for today, ${userName}.`
      });
    }

  } catch (err) {
    console.error('Scan error:', err);
    return res.status(500).json({ success: false, message: 'Scan processing failed.' });
  }
});

// --- View attendance history (for the logged-in user) ---
router.get('/history', requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const [logs] = await pool.query(`
      SELECT a.date, a.check_in_time, a.check_out_time, a.status,
             TIMEDIFF(a.check_out_time, a.check_in_time) AS hours_logged
      FROM attendance_logs a
      WHERE a.user_id = ?
      ORDER BY a.date DESC
      LIMIT 30
    `, [userId]);

    res.render('attendance/history', { pageTitle: 'My Attendance', logs });
  } catch (err) {
    console.error('History error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

// --- Door QR Code Generator (supervisor only) ---
// Generates a printable QR code that links to the scan page
router.get('/door-qr', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    // The URL that the door QR will point to — the scan page
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const scanUrl = `${baseUrl}/attendance/scan`;

    // Generate QR code as a base64 data URL (renders directly in <img>)
    const qrDataUrl = await QRCode.toDataURL(scanUrl, {
      width: 400,
      margin: 2,
      color: {
        dark: '#1a73e8',   // Swahilipot blue
        light: '#ffffff'
      }
    });

    res.render('attendance/door-qr', {
      pageTitle: 'Door QR Code',
      scanUrl,
      qrDataUrl
    });
  } catch (err) {
    console.error('Door QR error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

module.exports = router;
