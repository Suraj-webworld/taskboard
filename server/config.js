const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const config = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  dbPath: process.env.DB_PATH
    ? path.resolve(__dirname, '..', process.env.DB_PATH)
    : path.resolve(__dirname, '../database/taskboard.db'),
  jwtSecret:
    process.env.JWT_SECRET ||
    (process.env.NODE_ENV === 'test'
      ? 'test_only_jwt_secret_key'
      : (() => {
          if (process.env.NODE_ENV === 'production') {
            throw new Error('JWT_SECRET environment variable must be set in production.');
          }
          return 'taskboard_local_dev_fallback_secret';
        })()),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  smtp: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || process.env.SMTP_USER || ''
  }
};

module.exports = config;
