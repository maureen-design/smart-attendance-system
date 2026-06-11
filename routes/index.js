// ============================================================================
// Index / Dashboard Routes
// ============================================================================

const express = require('express');
const router  = express.Router();
const { requireAuth, requireRole } = require('../middleware/auth');

// --- Public landing ---
router.get('/', (req, res) => {
  if (req.session.user) {
    return res.redirect('/dashboard');
  }
  res.render('index', { pageTitle: 'Welcome' });
});

// --- Role-aware dashboard ---
router.get('/dashboard', requireAuth, async (req, res) => {
  try {
    const user = req.session.user;
    if (user.role === 'admin' || user.role === 'supervisor') {
      // Fetch pending absence requests for supervisor dashboard
      const pool = require('../config/db');
      const [pendingAbsences] = await pool.query(`
        SELECT al.id, u.name, d.department_name, al.absence_type, al.date, al.reason
        FROM absence_logs al
        JOIN users u ON al.user_id = u.id
        LEFT JOIN departments d ON u.department_id = d.id
        WHERE al.status = 'Pending'
        ORDER BY al.date DESC
      `);
      return res.render('dashboard/supervisor', { 
        pageTitle: 'Supervisor Dashboard',
        pendingAbsences 
      });
    }
    // For attachees/members/staff: fetch recently reviewed absence notifications
    const pool = require('../config/db');
    const [recentReviews] = await pool.query(`
      SELECT al.absence_type, al.date, al.status, al.reason
      FROM absence_logs al
      WHERE al.user_id = ?
        AND al.status IN ('Approved', 'Rejected')
      ORDER BY al.id DESC
      LIMIT 3
    `, [user.id]);

    return res.render('dashboard/attachee', {
      pageTitle: 'My Dashboard',
      recentReviews
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

// --- Live "Who's In" dashboard (supervisor only) ---
router.get('/live', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const pool = require('../config/db');
    const today = new Date().toISOString().slice(0, 10);

    const [rows] = await pool.query(`
      SELECT u.name, u.department_id, d.department_name, a.check_in_time
      FROM attendance_logs a
      JOIN users u ON a.user_id = u.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE a.date = ? AND a.status = 'checked_in'
      ORDER BY a.check_in_time DESC
    `, [today]);

    res.render('dashboard/live', { pageTitle: 'Live — Who\'s In', rows });
  } catch (err) {
    console.error('Live dashboard error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

// --- Analytics Dashboard (supervisor only) ---
router.get('/dashboard/analytics', requireAuth, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const pool = require('../config/db');
    const today = new Date().toISOString().slice(0, 10);

    // Query A: Today's Attendance Headcount
    const [totalUsers] = await pool.query(
      `SELECT COUNT(*) AS total FROM users WHERE role IN ('attachee', 'member', 'staff')`
    );
    const [presentToday] = await pool.query(
      `SELECT COUNT(*) AS present FROM attendance_logs WHERE date = ? AND status IN ('checked_in', 'checked_out', 'auto_checkout')`,
      [today]
    );

    // Query B: Department Check-In Rate (today)
    const [deptStats] = await pool.query(`
      SELECT d.department_name,
             COUNT(DISTINCT al.user_id) AS present_count
      FROM departments d
      LEFT JOIN users u ON u.department_id = d.id AND u.role IN ('attachee', 'member', 'staff')
      LEFT JOIN attendance_logs al ON al.user_id = u.id AND al.date = ?
      GROUP BY d.id, d.department_name
      ORDER BY present_count DESC
    `, [today]);

    // Also get total users per department for percentage
    const [deptTotals] = await pool.query(`
      SELECT d.department_name, COUNT(u.id) AS total_count
      FROM departments d
      LEFT JOIN users u ON u.department_id = d.id AND u.role IN ('attachee', 'member', 'staff')
      GROUP BY d.id, d.department_name
    `);

    // Query C: Top Challenges This Week (from quick_challenges_json)
    const [challenges] = await pool.query(`
      SELECT dr.quick_challenges_json
      FROM daily_reports dr
      WHERE dr.submitted_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
        AND dr.quick_challenges_json IS NOT NULL
    `);

    // Parse JSON arrays and count individual challenges
    const challengeCounts = {};
    challenges.forEach(row => {
      try {
        const tags = typeof row.quick_challenges_json === 'string'
          ? JSON.parse(row.quick_challenges_json)
          : row.quick_challenges_json;
        if (Array.isArray(tags)) {
          tags.forEach(tag => {
            const t = tag.trim();
            if (t) challengeCounts[t] = (challengeCounts[t] || 0) + 1;
          });
        }
      } catch (e) { /* skip malformed JSON */ }
    });

    // Sort challenges by frequency (top 6)
    const sortedChallenges = Object.entries(challengeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, count]) => ({ label, count }));

    // Quick stats
    const totalRegistered = totalUsers[0].total;
    const presentCount = presentToday[0].present;
    const attendanceRate = totalRegistered > 0
      ? Math.round((presentCount / totalRegistered) * 100)
      : 0;
    const topChallenge = sortedChallenges.length > 0 ? sortedChallenges[0].label : 'None reported';

    res.render('dashboard/analytics', {
      pageTitle: 'System Analytics',
      totalRegistered,
      presentCount,
      attendanceRate,
      topChallenge,
      deptStats,
      deptTotals,
      sortedChallenges
    });
  } catch (err) {
    console.error('Analytics error:', err);
    res.status(500).render('errors/500', { pageTitle: 'Error', message: err.message });
  }
});

module.exports = router;

// --- API: Departments list (for register form) ---
router.get('/api/departments', async (req, res) => {
  try {
    const pool = require('../config/db');
    const [rows] = await pool.query('SELECT id, department_name FROM departments ORDER BY department_name');
    res.json(rows);
  } catch (err) {
    console.error('Departments API error:', err);
    res.status(500).json([]);
  }
});
