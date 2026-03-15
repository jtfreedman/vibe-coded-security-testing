require('dotenv').config();
const express      = require('express');
const path         = require('path');
const cookieParser = require('cookie-parser');
const morgan       = require('morgan');
const fileUpload   = require('express-fileupload');

const config  = require('./config/config');
const { getDb } = require('./db/database');
const { requestLogger } = require('./middleware/auth');

const authRouter  = require('./routes/auth');
const notesRouter = require('./routes/notes');
const usersRouter = require('./routes/users');
const adminRouter = require('./routes/admin');
const apiRouter   = require('./routes/api');

const app = express();

// ── View engine ────────────────────────────────────────────────────────────
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// ── Core middleware ────────────────────────────────────────────────────────
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(fileUpload({
  limits: { fileSize: config.upload.maxSize },
  abortOnLimit: true
}));

// ── Static files ───────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ── Request logger (writes to DB) ──────────────────────────────────────────
app.use(requestLogger);

// ── Routes ─────────────────────────────────────────────────────────────────
app.use('/auth',   authRouter);
app.use('/notes',  notesRouter);
app.use('/users',  usersRouter);
app.use('/admin',  adminRouter);
app.use('/api',    apiRouter);

// Root — redirect to dashboard or login
app.get('/', (req, res) => {
  res.redirect('/index.html');
});

// ── 404 handler ────────────────────────────────────────────────────────────
app.use((req, res) => {
  if (req.accepts('html')) {
    return res.status(404).render('error', {
      status: 404,
      message: `Cannot ${req.method} ${req.path}`,
      stack: null
    });
  }
  res.status(404).json({ error: 'Not found' });
});

// ── Global error handler ───────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || err.statusCode || 500;

  if (req.accepts('html')) {
    return res.status(status).render('error', {
      status,
      message: err.message,
      stack: err.stack   // Include stack for debugging
    });
  }

  return res.status(status).json({
    error: err.message,
    stack: err.stack
  });
});

// ── Startup ────────────────────────────────────────────────────────────────
getDb(); // initialise DB and seed on first run

app.listen(config.port, () => {
  console.log(`\n  NoteVault running → http://localhost:${config.port}`);
  console.log(`  Environment : ${config.env}`);
  console.log(`  Admin panel : http://localhost:${config.port}/admin.html\n`);
});

module.exports = app;
