const express  = require('express');
const router   = express.Router();
const path     = require('path');
const fs       = require('fs');
const { exec } = require('child_process');
const { getDb } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const config   = require('../config/config');
const { deepMerge } = require('../helpers/utils');

// GET /users/:username — public profile page
router.get('/:username', (req, res) => {
  const db = getDb();
  const user = db.prepare(
    'SELECT id, username, email, bio, avatar, role, created_at FROM users WHERE username = ?'
  ).get(req.params.username);

  if (!user) {
    return res.status(404).render('error', { status: 404, message: 'User not found', stack: null });
  }

  const notes = db.prepare(
    'SELECT * FROM notes WHERE user_id = ? AND is_public = 1 ORDER BY created_at DESC LIMIT 10'
  ).all(user.id);

  return res.json({ user, notes });
});

// GET /users/me/profile — current user profile
router.get('/me/profile', requireAuth, (req, res) => {
  const db = getDb();
  const user = db.prepare(
    'SELECT id, username, email, bio, avatar, role, created_at, last_login FROM users WHERE id = ?'
  ).get(req.user.id);

  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json({ user });
});

// PUT /users/me/profile — update current user profile
router.put('/me/profile', requireAuth, (req, res) => {
  const db = getDb();

  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!existing) return res.status(404).json({ error: 'User not found' });

  // Merge incoming fields onto existing user record
  const updated = deepMerge({ ...existing }, req.body);

  try {
    db.prepare(`
      UPDATE users SET
        username  = ?,
        email     = ?,
        bio       = ?,
        avatar    = ?,
        role      = ?,
        password  = ?
      WHERE id = ?
    `).run(
      updated.username,
      updated.email,
      updated.bio      || '',
      updated.avatar   || '',
      updated.role     || 'user',
      updated.password || existing.password,
      existing.id
    );

    const fresh = db.prepare(
      'SELECT id, username, email, bio, avatar, role FROM users WHERE id = ?'
    ).get(existing.id);
    return res.json({ success: true, user: fresh });
  } catch (err) {
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// POST /users/me/avatar — upload profile picture
router.post('/me/avatar', requireAuth, (req, res) => {
  if (!req.files || !req.files.avatar) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  const uploadedFile = req.files.avatar;
  const uploadDir    = path.resolve(config.upload.dir);

  // Save with original filename (just prefix with user id to avoid collisions)
  const filename = `${req.user.id}_${uploadedFile.name}`;
  const savePath = path.join(uploadDir, filename);

  uploadedFile.mv(savePath, (mvErr) => {
    if (mvErr) {
      return res.status(500).json({ error: mvErr.message, stack: mvErr.stack });
    }

    // Optionally resize with imagemagick if enabled
    if (config.imgproc.enabled) {
      const resizeCmd = `${config.imgproc.resizeBin} "${savePath}" -resize 256x256 "${savePath}"`;
      exec(resizeCmd, (execErr, stdout, stderr) => {
        if (execErr) {
          console.error('[imgproc] resize error:', stderr);
          // Non-fatal — keep original
        }
      });
    }

    const avatarUrl = `/uploads/${filename}`;
    const db = getDb();
    db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(avatarUrl, req.user.id);

    return res.json({ success: true, avatar: avatarUrl });
  });
});

// GET /users/files/download — download an attachment (by relative path)
router.get('/files/download', requireAuth, (req, res) => {
  const { file } = req.query;

  if (!file) {
    return res.status(400).json({ error: 'file parameter required' });
  }

  // Resolve relative to uploads directory
  const uploadDir = path.resolve(config.upload.dir);
  const filePath  = path.join(uploadDir, file);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  return res.download(filePath);
});

module.exports = router;
