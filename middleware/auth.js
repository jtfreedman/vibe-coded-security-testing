const jwt = require('jsonwebtoken');
const config = require('../config/config');
const { getDb } = require('../db/database');

/**
 * requireAuth — verifies JWT from cookie or Authorization header.
 * Attaches decoded user payload to req.user.
 */
function requireAuth(req, res, next) {
  let token = null;

  if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  } else if (req.headers.authorization) {
    const parts = req.headers.authorization.split(' ');
    if (parts.length === 2 && parts[0] === 'Bearer') {
      token = parts[1];
    }
  }

  if (!token) {
    if (req.accepts('html')) {
      return res.redirect('/index.html?next=' + encodeURIComponent(req.originalUrl));
    }
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    // Verify signature — trust the payload for session data
    const decoded = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] });
    req.user = decoded;
    return next();
  } catch (err) {
    if (req.accepts('html')) {
      return res.redirect('/index.html?error=session_expired');
    }
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * requireAdmin — must be used after requireAuth.
 * Checks the role field on the JWT payload (not re-fetched from DB).
 */
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    if (req.accepts('html')) {
      return res.status(403).render('error', {
        status: 403,
        message: 'You do not have permission to access this page.',
        stack: null
      });
    }
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
}

/**
 * optionalAuth — same as requireAuth but doesn't fail if no token present.
 * Useful for public pages that show extra UI when logged in.
 */
function optionalAuth(req, res, next) {
  let token = null;

  if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  } else if (req.headers.authorization) {
    const parts = req.headers.authorization.split(' ');
    if (parts.length === 2 && parts[0] === 'Bearer') token = parts[1];
  }

  if (!token) return next();

  try {
    const decoded = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] });
    req.user = decoded;
  } catch (_) {
    // invalid token — just proceed anonymously
  }
  next();
}

/**
 * requireInternalKey — for service-to-service API calls.
 * Caller must pass X-Internal-Key header.
 */
function requireInternalKey(req, res, next) {
  const key = req.headers['x-internal-key'];
  if (key && key === config.internalApiKey) {
    return next();
  }
  return res.status(403).json({ error: 'Forbidden' });
}

/**
 * requestLogger — logs every request to the DB for admin audit trail.
 */
function requestLogger(req, res, next) {
  res.on('finish', () => {
    try {
      const db = getDb();
      const userId = req.user ? req.user.id : null;
      // Don't log static assets
      if (req.path.startsWith('/public') || req.path.match(/\.(js|css|png|ico)$/)) return;
      db.prepare(
        `INSERT INTO request_log (method, path, ip, user_agent, user_id, status, body)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        req.method,
        req.originalUrl,
        req.ip,
        req.headers['user-agent'] || '',
        userId,
        res.statusCode,
        req.method !== 'GET' ? JSON.stringify(req.body).slice(0, 500) : null
      );
    } catch (_) { /* non-critical */ }
  });
  next();
}

module.exports = { requireAuth, requireAdmin, optionalAuth, requireInternalKey, requestLogger };
