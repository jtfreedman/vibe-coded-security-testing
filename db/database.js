const Database = require('better-sqlite3');
const md5 = require('md5');
const config = require('../config/config');

let db;

function getDb() {
  if (!db) {
    db = new Database(config.db.path);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    initSchema();
    seedData();
  }
  return db;
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      bio TEXT DEFAULT '',
      avatar TEXT DEFAULT '',
      reset_token TEXT,
      reset_expires INTEGER,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      last_login INTEGER
    );

    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 1,
      tags TEXT DEFAULT '',
      views INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      note_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS request_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      method TEXT,
      path TEXT,
      ip TEXT,
      user_agent TEXT,
      user_id INTEGER,
      status INTEGER,
      body TEXT,
      ts INTEGER NOT NULL DEFAULT (strftime('%s','now'))
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER,
      action TEXT,
      target TEXT,
      detail TEXT,
      ts INTEGER NOT NULL DEFAULT (strftime('%s','now'))
    );
  `);
}

function seedData() {
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get();
  if (userCount.c > 0) return;

  const adminPass = md5('admin1234');
  const alicePass = md5('password');
  const bobPass   = md5('hunter2');

  const insertUser = db.prepare(
    'INSERT INTO users (username, email, password, role, bio) VALUES (?, ?, ?, ?, ?)'
  );

  const admin = insertUser.run('admin', 'admin@notevault.io', adminPass, 'admin', 'Platform administrator');
  const alice = insertUser.run('alice',  'alice@example.com',  alicePass, 'user',  'Just here to jot things down.');
  const bob   = insertUser.run('bob',    'bob@example.com',    bobPass,   'user',  'Software dev, coffee addict.');

  const insertNote = db.prepare(
    `INSERT INTO notes (user_id, title, content, is_public, tags) VALUES (?, ?, ?, ?, ?)`
  );

  insertNote.run(alice.lastInsertRowid, 'Welcome to NoteVault!',
    'Hey everyone! Just found this app and it looks really cool. Can\'t wait to share my ideas here. 🎉',
    1, 'welcome,intro');

  insertNote.run(alice.lastInsertRowid, 'My productivity system',
    'I use a simple GTD-style approach: Inbox → Next Actions → Projects. Works great for keeping on top of everything without getting overwhelmed.',
    1, 'productivity,gtd');

  insertNote.run(bob.lastInsertRowid, 'Quick JS tips',
    'Use optional chaining (?.) and nullish coalescing (??) — they save so many null checks. Also: structuredClone() is finally native!',
    1, 'javascript,tips,dev');

  insertNote.run(bob.lastInsertRowid, 'Private note - server ideas',
    'TODO: look into deploying on fly.io, also check out bun runtime. Also need to migrate auth to something better...',
    0, 'private,todo');

  insertNote.run(admin.lastInsertRowid, 'Platform update v1.2',
    'We\'ve rolled out profile pictures, note tagging, and improved search. Thanks for all the feedback! Keep the notes coming.',
    1, 'announcement');

  const insertComment = db.prepare(
    'INSERT INTO comments (note_id, user_id, body) VALUES (?, ?, ?)'
  );
  insertComment.run(1, bob.lastInsertRowid,   'Welcome! Great platform so far.');
  insertComment.run(1, admin.lastInsertRowid, 'Thanks for joining, alice! Let us know if you run into any issues.');
  insertComment.run(3, alice.lastInsertRowid, 'Optional chaining saved my sanity last week lol');
}

module.exports = { getDb };
