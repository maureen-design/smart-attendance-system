// ============================================================================
// Midnight Auto-Checkout Cron Job
// Runs at 11:59 PM daily — auto-checks out anyone still "checked_in"
// ============================================================================

const cron = require('node-cron');
const pool = require('../config/db');

// Schedule: "59 23 * * *" = every day at 23:59 (11:59 PM)
cron.schedule('59 23 * * *', async () => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const now   = new Date();

    console.log(`\n[CRON ${new Date().toISOString()}] Running midnight auto-checkout for ${today}...`);

    const [result] = await pool.query(
      `UPDATE attendance_logs
       SET check_out_time = ?, status = 'auto_checkout'
       WHERE date = ? AND status = 'checked_in'`,
      [now, today]
    );

    console.log(`✓ Auto-checked out ${result.affectedRows} user(s).\n`);

  } catch (err) {
    console.error('❌ Cron auto-checkout failed:', err);
  }
}, {
  timezone: 'Africa/Nairobi'  // Adjust to your local timezone
});

console.log('✓ Midnight auto-checkout cron is armed (11:59 PM EAT).\n');
