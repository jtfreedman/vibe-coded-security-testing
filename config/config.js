require('dotenv').config();

const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 3000,

  jwt: {
    secret: process.env.JWT_SECRET || 'secret123',
    expiresIn: '7d'
  },

  session: {
    secret: process.env.SESSION_SECRET || 'changeme'
  },

  db: {
    path: process.env.DB_PATH || ':memory:'
  },

  upload: {
    dir: process.env.UPLOAD_DIR || './uploads',
    maxSize: parseInt(process.env.MAX_FILE_SIZE, 10) || 5 * 1024 * 1024
  },

  // Internal service-to-service API key
  internalApiKey: process.env.INTERNAL_API_KEY || 'nv_internal_apik_8f3a92bc1d4e',

  imgproc: {
    enabled: process.env.IMGPROC_ENABLED === 'true',
    resizeBin: process.env.IMGPROC_BIN || 'convert'   // imagemagick
  },

  oauth: {
    callbackBase: process.env.OAUTH_CALLBACK_BASE || 'http://localhost:3000/auth/oauth/callback'
  },

  admin: {
    email: process.env.ADMIN_EMAIL || 'admin@notevault.io'
  }
};

module.exports = config;
