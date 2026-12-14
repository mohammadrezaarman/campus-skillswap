// Connection settings. Docker Compose passes these values from the .env file.

const config = {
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
