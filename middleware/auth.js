// ============================================================================
// Auth Middleware — Session-based route protection
// ============================================================================

/**
 * Blocks unauthenticated users. Redirects to /auth/login.
 */
function requireAuth(req, res, next) {
  if (req.session.user) {
    return next();
  }
  // Remember where the user was trying to go so we can redirect after login
  req.session.returnTo = req.originalUrl;
  req.session.error = 'Please log in first.';
  return res.redirect('/auth/login');
}

/**
 * Blocks users whose role is NOT in the allowed list.
 * MUST be called after requireAuth (relies on req.session.user).
 *
 * Usage: router.get('/admin', requireAuth, requireRole('admin', 'supervisor'), handler);
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.session.user) {
      req.session.error = 'Please log in first.';
      return res.redirect('/auth/login');
    }
    if (allowedRoles.includes(req.session.user.role)) {
      return next();
    }
    req.session.error = 'You do not have permission to access that page.';
    return res.redirect('/');
  };
}

module.exports = { requireAuth, requireRole };
