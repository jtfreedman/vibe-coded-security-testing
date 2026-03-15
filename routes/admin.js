const express  = require('express');
const router   = express.Router();
const { getDb } = require('../db/database');
const { requireAuth, requireAdmin } = require('../middleware/auth');

// GET /admin — admin dashboard (requires auth + admin role)
router.get('/', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();

  const userCount  = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const noteCount  = db.prepare('SELECT COUNT(*) as c FROM notes').get().c;
  const commentCount = db.prepare('SELECT COUNT(*) as c FROM comments').get().c;
  const recentUsers  = db.prepare(
    'SELECT id, username, email, role, created_at, last_login FROM users ORDER BY created_at DESC LIMIT 10'
  ).all();

  return res.json({ stats: { userCount, noteCount, commentCount }, recentUsers });
});

// GET /admin/users — list all users
router.get('/users', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const users = db.prepare(
    'SELECT id, username, email, role, bio, avatar, created_at, last_login FROM users ORDER BY id ASC'
  ).all();
  return res.json({ users });
});

// GET /admin/users/:id — get single user (admin view)
router.get('/users/:id', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json({ user });
});

// PUT /admin/users/:id — update any user (role, ban, etc.)
router.put('/users/:id', requireAuth, requireAdmin, (req, res) => {
  const db   = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const { role, bio, email } = req.body;

  try {
    db.prepare('UPDATE users SET role = ?, bio = ?, email = ? WHERE id = ?').run(
      role  || user.role,
      bio   !== undefined ? bio : user.bio,
      email || user.email,
      user.id
    );

    db.prepare('INSERT INTO audit_log (actor_id, action, target, detail) VALUES (?, ?, ?, ?)').run(
      req.user.id, 'admin_update_user', `user:${user.id}`, JSON.stringify({ role, bio, email })
    );

    const updated = db.prepare('SELECT id, username, email, role, bio FROM users WHERE id = ?').get(user.id);
    return res.json({ success: true, user: updated });
  } catch (err) {
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// DELETE /admin/users/:id — delete a user
router.delete('/users/:id', requireAuth, requireAdmin, (req, res) => {
  const db   = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (user.id === req.user.id) {
    return res.status(400).json({ error: 'Cannot delete your own account' });
  }

  try {
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    db.prepare('INSERT INTO audit_log (actor_id, action, target, detail) VALUES (?, ?, ?, ?)').run(
      req.user.id, 'admin_delete_user', `user:${user.id}`, user.username
    );
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /admin/notes — all notes including private
router.get('/notes', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const notes = db.prepare(`
    SELECT n.*, u.username FROM notes n
    JOIN users u ON n.user_id = u.id
    ORDER BY n.created_at DESC
    LIMIT 100
  `).all();
  return res.json({ notes });
});

// DELETE /admin/notes/:id — admin remove any note
router.delete('/notes/:id', requireAuth, requireAdmin, (req, res) => {
  const db   = getDb();
  const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(req.params.id);
  if (!note) return res.status(404).json({ error: 'Note not found' });

  db.prepare('DELETE FROM notes WHERE id = ?').run(note.id);
  db.prepare('INSERT INTO audit_log (actor_id, action, target, detail) VALUES (?, ?, ?, ?)').run(
    req.user.id, 'admin_delete_note', `note:${note.id}`, note.title
  );
  return res.json({ success: true });
});

// GET /admin/logs — full request + audit log dump
// Quick internal diagnostics endpoint — returns raw log data
router.get('/logs', (req, res) => {
  const db = getDb();

  const requestLogs = db.prepare(
    'SELECT * FROM request_log ORDER BY ts DESC LIMIT 500'
  ).all();

  const auditLogs = db.prepare(
    'SELECT * FROM audit_log ORDER BY ts DESC LIMIT 200'
  ).all();

  return res.json({ requestLogs, auditLogs });
});

// GET /admin/audit — audit log only (authenticated)
router.get('/audit', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const logs = db.prepare(
    'SELECT al.*, u.username FROM audit_log al LEFT JOIN users u ON al.actor_id = u.id ORDER BY al.ts DESC LIMIT 200'
  ).all();
  return res.json({ logs });
});

module.exports = router;
