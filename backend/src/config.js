// Connection settings. Docker Compose passes these values from the .env file.

const production = process.env.NODE_ENV === 'production';
if (production && !process.env.JWT_SECRET?.trim()) throw new Error('JWT_SECRET required');
// jsonwebtoken interprets a numeric string as milliseconds. Treat plain integers as seconds.
const expiry = process.env.JWT_EXPIRES_IN || '7d';
if (!/^[1-9]\d{0,8}[smhdw]?$/.test(expiry)) throw new Error('Invalid JWT_EXPIRES_IN');
const config = {
  production,
  jwtSecret: process.env.JWT_SECRET || require('node:crypto').randomBytes(32),
  jwtExpiresIn: /^\d+$/.test(expiry) ? Number(expiry) : expiry,
  corsOrigin: process.env.CORS_ORIGIN || (production ? false : '*'),
  port: Number(process.env.PORT || 4000),

  db: {
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT || 5432),
    user: process.env.POSTGRES_USER || 'skillswap_user',
    password: process.env.POSTGRES_PASSWORD || 'change_this_password',
    database: process.env.POSTGRES_DB || 'campus_skillswap',
  },
};

module.exports = config;
