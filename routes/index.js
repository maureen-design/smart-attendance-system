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
    // For attachees/members/staff: fetch only un-notified absence reviews (show once)
    const pool = require('../config/db');
    const [recentReviews] = await pool.query(`
      SELECT al.id, al.absence_type, al.date, al.status, al.reason
      FROM absence_logs al
      WHERE al.user_id = ?
        AND al.status IN ('Approved', 'Rejected')
        AND al.notified = FALSE
      ORDER BY al.id DESC
      LIMIT 3
    `, [user.id]);

    // Mark these as notified so they don't show again
    if (recentReviews.length > 0) {
      const ids = recentReviews.map(r => r.id);
      await pool.query(
        `UPDATE absence_logs SET notified = TRUE WHERE id IN (?)`,
        [ids]
      );
    }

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
    const filterDept = req.query.department || '';
    const filterLate = req.query.late === '1';

    // Build dynamic WHERE clause
    let where = "WHERE a.date = ? AND a.status = 'checked_in'";
    const params = [today];

    if (filterDept) {
      where += ' AND u.department_id = ?';
      params.push(parseInt(filterDept));
    }
    if (filterLate) {
      where += ' AND a.is_late = TRUE';
    }

    const [rows] = await pool.query(`
      SELECT u.name, u.department_id, d.department_name,
             a.check_in_time, a.is_late
      FROM attendance_logs a
      JOIN users u ON a.user_id = u.id
      LEFT JOIN departments d ON u.department_id = d.id
      ${where}
      ORDER BY a.is_late DESC, a.check_in_time DESC
    `, params);

    // Get all departments for filter dropdown
    const [departments] = await pool.query(
      'SELECT id, department_name FROM departments ORDER BY department_name'
    );

    // Count late arrivals
    const lateCount = rows.filter(r => r.is_late).length;

    res.render('dashboard/live', {
      pageTitle: 'Live \u2014 Who\'s In',
      rows,
      departments,
      filterDept,
      filterLate,
      lateCount
    });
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

    // ── Attendance Overview: Daily / Weekly / Monthly ──
    const period = req.query.period || 'daily';  // daily | weekly | monthly

    // Calculate date range based on period
    let startDate, endDate, periodLabel;
    const now = new Date();

    if (period === 'weekly') {
      // Monday of this week
      const dayOfWeek = now.getDay();
      const monday = new Date(now);
      monday.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
      startDate = monday.toISOString().slice(0, 10);
      endDate = today;
      periodLabel = 'This Week';
    } else if (period === 'monthly') {
      startDate = today.slice(0, 8) + '01'; // 1st of current month
      endDate = today;
      periodLabel = 'This Month';
    } else {
      startDate = today;
      endDate = today;
      periodLabel = 'Today';
    }

    // Fetch attendance records for the selected period
    const [overviewRows] = await pool.query(`
      SELECT u.name, d.department_name,
             a.date, a.check_in_time, a.check_out_time, a.status, a.is_late,
             TIMEDIFF(a.check_out_time, a.check_in_time) AS hours_logged
      FROM attendance_logs a
      JOIN users u ON a.user_id = u.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE a.date BETWEEN ? AND ?
      ORDER BY a.date DESC, a.check_in_time DESC
      LIMIT 200
    `, [startDate, endDate]);

    // Summary stats for the period
    const overviewTotal  = overviewRows.length;
    const overviewLate   = overviewRows.filter(r => r.is_late).length;
    const overviewOnTime = overviewTotal - overviewLate;
    const uniqueDays     = [...new Set(overviewRows.map(r => {
      const d = new Date(r.date);
      return d.toISOString().slice(0, 10);
    }))].length;

    res.render('dashboard/analytics', {
      pageTitle: 'System Analytics',
      totalRegistered,
      presentCount,
      attendanceRate,
      topChallenge,
      deptStats,
      deptTotals,
      sortedChallenges,
      // Attendance overview
      period,
      periodLabel,
      overviewRows,
      overviewTotal,
      overviewLate,
      overviewOnTime,
      uniqueDays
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
