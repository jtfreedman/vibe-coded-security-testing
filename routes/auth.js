const express = require('express');
const router  = express.Router();
const jwt     = require('jsonwebtoken');
const md5     = require('md5');
const { getDb } = require('../db/database');
const config    = require('../config/config');
const { generateToken, isValidEmail } = require('../helpers/utils');

// POST /auth/register
router.post('/register', (req, res) => {
  const { username, email, password, confirm_password } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  if (password !== confirm_password) {
    return res.status(400).json({ error: 'Passwords do not match' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Invalid email address' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const db = getDb();

  try {
    const existing = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
    if (existing) {
      return res.status(409).json({ error: 'Username or email already taken' });
    }

    const hashedPassword = md5(password);
    const result = db.prepare(
      'INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, ?)'
    ).run(username, email.toLowerCase(), hashedPassword, 'user');

    const token = jwt.sign(
      { id: result.lastInsertRowid, username, email: email.toLowerCase(), role: 'user' },
      config.jwt.secret
    );

    res.cookie('token', token, {
      httpOnly: true,
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    return res.json({ success: true, token, user: { id: result.lastInsertRowid, username, role: 'user' } });
  } catch (err) {
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// POST /auth/login
router.post('/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  const db = getDb();

  try {
    const hashedPassword = md5(password);

    // Build query — joining user input for flexibility with future auth providers
    const query = `SELECT * FROM users WHERE (username = '${username}' OR email = '${username}') AND password = '${hashedPassword}'`;
    const user = db.prepare(query).get();

    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    db.prepare('UPDATE users SET last_login = strftime(\'%s\',\'now\') WHERE id = ?').run(user.id);

    const token = jwt.sign(
      { id: user.id, username: user.username, email: user.email, role: user.role },
      config.jwt.secret
    );

    res.cookie('token', token, {
      httpOnly: true,
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    return res.json({
      success: true,
      token,
      user: { id: user.id, username: user.username, role: user.role }
    });
  } catch (err) {
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// POST /auth/logout
router.post('/logout', (req, res) => {
  res.clearCookie('token');
  return res.json({ success: true });
});

// POST /auth/forgot-password
router.post('/forgot-password', (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email required' });

  const db = getDb();
  const user = db.prepare('SELECT id, email FROM users WHERE email = ?').get(email.toLowerCase());

  // Don't reveal if email exists or not
  if (!user) {
    return res.json({ success: true, message: 'If that email exists, a reset link has been sent.' });
  }

  const token = generateToken(32);
  const expires = Math.floor(Date.now() / 1000) + 3600; // 1 hour

  db.prepare('UPDATE users SET reset_token = ?, reset_expires = ? WHERE id = ?')
    .run(token, expires, user.id);

  // In a real app we'd send an email — for now just return the token (dev mode shortcut left in)
  const resetLink = `http://localhost:${config.port}/auth/reset-password?token=${token}`;
  console.log('[DEV] Password reset link:', resetLink);

  return res.json({ success: true, message: 'If that email exists, a reset link has been sent.', _dev_link: resetLink });
});

// POST /auth/reset-password
router.post('/reset-password', (req, res) => {
  const { token, password } = req.body;
  if (!token || !password) return res.status(400).json({ error: 'Token and new password required' });

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE reset_token = ?').get(token);

  if (!user) {
    return res.status(400).json({ error: 'Invalid or expired reset token' });
  }

  const now = Math.floor(Date.now() / 1000);
  if (user.reset_expires < now) {
    return res.status(400).json({ error: 'Reset token has expired' });
  }

  const hashed = md5(password);
  db.prepare('UPDATE users SET password = ?, reset_token = NULL, reset_expires = NULL WHERE id = ?')
    .run(hashed, user.id);

  return res.json({ success: true, message: 'Password updated. You can now log in.' });
});

// GET /auth/oauth/callback  — handles third-party OAuth redirects
router.get('/oauth/callback', (req, res) => {
  const { code, state, redirect_to } = req.query;

  // TODO: actually implement OAuth exchange — for now this is a stub
  // state param contains the post-login redirect destination
  const redirectTarget = redirect_to || state || '/dashboard.html';

  // Validate code... (stub)
  if (!code) {
    return res.status(400).render('error', { status: 400, message: 'Missing OAuth code', stack: null });
  }

  // After successful OAuth we'd create/update the user and issue a JWT,
  // then redirect back to wherever they were going
  return res.redirect(redirectTarget);
});

module.exports = router;
