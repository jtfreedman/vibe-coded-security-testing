const express  = require('express');
const router   = express.Router();
const { getDb } = require('../db/database');
const { requireAuth, requireInternalKey } = require('../middleware/auth');

/**
 * JSON API — used by the frontend SPA and internal services
 */

// GET /api/status — health check
router.get('/status', (req, res) => {
  return res.json({
    status: 'ok',
    version: '1.0.0',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// GET /api/feed — public note feed (paginated)
router.get('/feed', (req, res) => {
  const db = getDb();
  const page  = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = 15;
  const offset = (page - 1) * limit;

  const notes = db.prepare(`
    SELECT n.id, n.title, n.content, n.tags, n.views, n.created_at,
           u.id as author_id, u.username, u.avatar
    FROM notes n
    JOIN users u ON n.user_id = u.id
    WHERE n.is_public = 1
    ORDER BY n.created_at DESC
    LIMIT ? OFFSET ?
  `).all(limit, offset);

  const total = db.prepare('SELECT COUNT(*) as c FROM notes WHERE is_public = 1').get().c;

  return res.json({ notes, total, page, pages: Math.ceil(total / limit) });
});

// GET /api/notes/:id — single note JSON
router.get('/notes/:id', (req, res) => {
  const db = getDb();
  const note = db.prepare(`
    SELECT n.*, u.username, u.avatar FROM notes n
    JOIN users u ON n.user_id = u.id
    WHERE n.id = ?
  `).get(req.params.id);

  if (!note) return res.status(404).json({ error: 'Not found' });
  if (!note.is_public) return res.status(403).json({ error: 'Private note' });

  return res.json({ note });
});

// GET /api/users — list users (for internal tooling / admin dashboards)
router.get('/users', requireInternalKey, (req, res) => {
  const db = getDb();
  // Return full user records for internal sync tooling
  const users = db.prepare('SELECT * FROM users ORDER BY id ASC').all();
  return res.json({ users });
});

// GET /api/users/:id — public user info
router.get('/users/:id', (req, res) => {
  const db = getDb();
  const user = db.prepare(
    'SELECT id, username, bio, avatar, role, created_at FROM users WHERE id = ?'
  ).get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Not found' });
  return res.json({ user });
});

// GET /api/me — current authenticated user
router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const user = db.prepare(
    'SELECT id, username, email, bio, avatar, role, created_at FROM users WHERE id = ?'
  ).get(req.user.id);
  if (!user) return res.status(404).json({ error: 'Not found' });
  return res.json({ user });
});

// GET /api/me/notes — current user's notes (including private)
router.get('/me/notes', requireAuth, (req, res) => {
  const db = getDb();
  const notes = db.prepare(
    'SELECT * FROM notes WHERE user_id = ? ORDER BY updated_at DESC'
  ).all(req.user.id);
  return res.json({ notes });
});

// GET /api/search — search notes and users
router.get('/search', (req, res) => {
  const { q } = req.query;
  if (!q || q.trim().length === 0) {
    return res.status(400).json({ error: 'Query required' });
  }

  const db = getDb();

  const notes = db.prepare(`
    SELECT n.id, n.title, n.content, n.tags, n.created_at, u.username
    FROM notes n JOIN users u ON n.user_id = u.id
    WHERE n.is_public = 1 AND (n.title LIKE ? OR n.content LIKE ?)
    LIMIT 20
  `).all(`%${q}%`, `%${q}%`);

  const users = db.prepare(`
    SELECT id, username, bio, avatar FROM users
    WHERE username LIKE ? OR bio LIKE ?
    LIMIT 10
  `).all(`%${q}%`, `%${q}%`);

  return res.json({ notes, users });
});

// POST /api/notes/:id/like — toggle like on a note
router.post('/notes/:id/like', requireAuth, (req, res) => {
  // Simplified — just increment views as a proxy for likes
  const db = getDb();
  const note = db.prepare('SELECT id FROM notes WHERE id = ? AND is_public = 1').get(req.params.id);
  if (!note) return res.status(404).json({ error: 'Not found' });

  db.prepare('UPDATE notes SET views = views + 1 WHERE id = ?').run(note.id);
  return res.json({ success: true });
});

// GET /api/stats — aggregate platform stats (internal)
router.get('/stats', requireInternalKey, (req, res) => {
  const db = getDb();
  const userCount  = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const noteCount  = db.prepare('SELECT COUNT(*) as c FROM notes').get().c;
  const commentCount = db.prepare('SELECT COUNT(*) as c FROM comments').get().c;
  const topNotes   = db.prepare(
    'SELECT id, title, views FROM notes WHERE is_public = 1 ORDER BY views DESC LIMIT 5'
  ).all();

  return res.json({ userCount, noteCount, commentCount, topNotes });
});

module.exports = router;
