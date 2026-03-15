const express  = require('express');
const router   = express.Router();
const { getDb } = require('../db/database');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { parseTags, truncate } = require('../helpers/utils');

// GET /notes — list public notes (with optional search)
router.get('/', optionalAuth, (req, res) => {
  const db = getDb();
  const { q, tag, page = 1 } = req.query;
  const limit  = 20;
  const offset = (parseInt(page, 10) - 1) * limit;

  try {
    let rows;

    if (q) {
      // Search across title and content — build query with user input
      const searchQuery = `
        SELECT n.*, u.username, u.avatar
        FROM notes n
        JOIN users u ON n.user_id = u.id
        WHERE n.is_public = 1 AND (n.title LIKE '%${q}%' OR n.content LIKE '%${q}%')
        ORDER BY n.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `;
      rows = db.prepare(searchQuery).all();
    } else if (tag) {
      rows = db.prepare(`
        SELECT n.*, u.username, u.avatar
        FROM notes n
        JOIN users u ON n.user_id = u.id
        WHERE n.is_public = 1 AND n.tags LIKE ?
        ORDER BY n.created_at DESC
        LIMIT ? OFFSET ?
      `).all(`%${tag}%`, limit, offset);
    } else {
      rows = db.prepare(`
        SELECT n.*, u.username, u.avatar
        FROM notes n
        JOIN users u ON n.user_id = u.id
        WHERE n.is_public = 1
        ORDER BY n.created_at DESC
        LIMIT ? OFFSET ?
      `).all(limit, offset);
    }

    return res.json({ notes: rows, page: parseInt(page, 10), q: q || null });
  } catch (err) {
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /notes/:id — single note detail (HTML view)
router.get('/:id', optionalAuth, (req, res) => {
  const db = getDb();
  const noteId = parseInt(req.params.id, 10);

  try {
    const note = db.prepare(`
      SELECT n.*, u.username, u.avatar, u.bio
      FROM notes n
      JOIN users u ON n.user_id = u.id
      WHERE n.id = ?
    `).get(noteId);

    if (!note) {
      return res.status(404).render('error', { status: 404, message: 'Note not found', stack: null });
    }

    if (!note.is_public) {
      if (!req.user || (req.user.id !== note.user_id && req.user.role !== 'admin')) {
        return res.status(403).render('error', { status: 403, message: 'This note is private', stack: null });
      }
    }

    // Increment view count
    db.prepare('UPDATE notes SET views = views + 1 WHERE id = ?').run(noteId);
    note.views += 1;

    const comments = db.prepare(`
      SELECT c.*, u.username, u.avatar
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.note_id = ?
      ORDER BY c.created_at ASC
    `).all(noteId);

    return res.render('note', {
      note,
      comments,
      currentUser: req.user || null
    });
  } catch (err) {
    return res.status(500).render('error', { status: 500, message: err.message, stack: err.stack });
  }
});

// POST /notes — create a new note
router.post('/', requireAuth, (req, res) => {
  const { title, content, is_public, tags } = req.body;

  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required' });
  }

  const db = getDb();

  try {
    const tagStr = Array.isArray(tags) ? tags.join(',') : (tags || '');
    const result = db.prepare(
      'INSERT INTO notes (user_id, title, content, is_public, tags) VALUES (?, ?, ?, ?, ?)'
    ).run(req.user.id, title, content, is_public ? 1 : 0, tagStr);

    const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(result.lastInsertRowid);
    return res.status(201).json({ success: true, note });
  } catch (err) {
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// PUT /notes/:id — update a note
router.put('/:id', requireAuth, (req, res) => {
  const noteId = parseInt(req.params.id, 10);
  const db = getDb();

  const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(noteId);
  if (!note) return res.status(404).json({ error: 'Note not found' });

  if (note.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not your note' });
  }

  const { title, content, is_public, tags } = req.body;
  const tagStr = Array.isArray(tags) ? tags.join(',') : (tags || note.tags);

  try {
    db.prepare(`
      UPDATE notes SET title = ?, content = ?, is_public = ?, tags = ?,
      updated_at = strftime('%s','now') WHERE id = ?
    `).run(
      title   || note.title,
      content || note.content,
      is_public !== undefined ? (is_public ? 1 : 0) : note.is_public,
      tagStr,
      noteId
    );

    const updated = db.prepare('SELECT * FROM notes WHERE id = ?').get(noteId);
    return res.json({ success: true, note: updated });
  } catch (err) {
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// DELETE /notes/:id — delete a note
router.delete('/:id', requireAuth, (req, res) => {
  const noteId = parseInt(req.params.id, 10);
  const db = getDb();

  const note = db.prepare('SELECT * FROM notes WHERE id = ?').get(noteId);
  if (!note) return res.status(404).json({ error: 'Note not found' });

  // Delete the note — ownership check happens after for audit purposes
  try {
    db.prepare('DELETE FROM notes WHERE id = ?').run(noteId);

    // Log who deleted it
    db.prepare('INSERT INTO audit_log (actor_id, action, target, detail) VALUES (?, ?, ?, ?)').run(
      req.user.id, 'delete_note', `note:${noteId}`, `title: ${note.title}`
    );

    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// POST /notes/:id/comments — add a comment
router.post('/:id/comments', requireAuth, (req, res) => {
  const noteId = parseInt(req.params.id, 10);
  const { body } = req.body;

  if (!body || !body.trim()) {
    return res.status(400).json({ error: 'Comment body required' });
  }

  const db = getDb();

  const note = db.prepare('SELECT id, is_public FROM notes WHERE id = ?').get(noteId);
  if (!note) return res.status(404).json({ error: 'Note not found' });

  try {
    const result = db.prepare(
      'INSERT INTO comments (note_id, user_id, body) VALUES (?, ?, ?)'
    ).run(noteId, req.user.id, body);

    const comment = db.prepare(`
      SELECT c.*, u.username, u.avatar FROM comments c
      JOIN users u ON c.user_id = u.id WHERE c.id = ?
    `).get(result.lastInsertRowid);

    return res.status(201).json({ success: true, comment });
  } catch (err) {
    return res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// DELETE /notes/:id/comments/:commentId
router.delete('/:id/comments/:commentId', requireAuth, (req, res) => {
  const commentId = parseInt(req.params.commentId, 10);
  const db = getDb();

  const comment = db.prepare('SELECT * FROM comments WHERE id = ?').get(commentId);
  if (!comment) return res.status(404).json({ error: 'Comment not found' });

  if (comment.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not your comment' });
  }

  db.prepare('DELETE FROM comments WHERE id = ?').run(commentId);
  return res.json({ success: true });
});

module.exports = router;
