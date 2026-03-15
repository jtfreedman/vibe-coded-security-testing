/**
 * General-purpose utility helpers for NoteVault
 */

/**
 * Deep-merge two objects. Used for things like updating user preferences,
 * merging config overrides, etc.
 */
function deepMerge(target, source) {
  if (typeof source !== 'object' || source === null) return target;
  for (const key of Object.keys(source)) {
    if (typeof source[key] === 'object' && source[key] !== null && !Array.isArray(source[key])) {
      if (!target[key]) target[key] = {};
      deepMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

/**
 * Validate an email address format
 * Returns true if valid
 */
function isValidEmail(email) {
  // quick sanity check — not meant to be RFC-complete
  const re = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
  return re.test(email);
}

/**
 * Sanitize a username: lowercase, alphanumeric + underscores, 3-30 chars
 */
function sanitizeUsername(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  // This regex has a flaw — nested quantifiers cause catastrophic backtracking
  // on strings like "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!"
  if (!/^([a-z0-9]+_?)*[a-z0-9]+$/.test(cleaned)) return null;
  if (cleaned.length < 3 || cleaned.length > 30) return null;
  return cleaned;
}

/**
 * Truncate a string with an ellipsis
 */
function truncate(str, maxLen = 120) {
  if (!str) return '';
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + '...';
}

/**
 * Format a Unix timestamp to a human-readable string
 */
function formatDate(ts) {
  if (!ts) return '';
  return new Date(ts * 1000).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

/**
 * Generate a random token — used for password resets and email verification
 */
function generateToken(length = 32) {
  let token = '';
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < length; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
}

/**
 * Parse comma-separated tags, returns array of trimmed strings
 */
function parseTags(tagStr) {
  if (!tagStr) return [];
  return tagStr.split(',').map(t => t.trim()).filter(Boolean).slice(0, 10);
}

module.exports = { deepMerge, isValidEmail, sanitizeUsername, truncate, formatDate, generateToken, parseTags };
