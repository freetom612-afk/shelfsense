// Env: PORT, DATABASE_URL, NEON_AUTH_URL, FRONTEND_ORIGIN (comma separated).
const { Pool } = require('pg');
const { createApp } = require('./app');
const { createVerifier } = require('./auth');

const need = (name) => {
  if (!process.env[name]) { console.error(name + ' is not set'); process.exit(1); }
  return process.env[name];
};

const db = new Pool({ connectionString: need('DATABASE_URL'), max: 5, idleTimeoutMillis: 30000 });
db.on('error', (e) => console.error('database connection error:', e.message));

const app = createApp({
  db,
  verifyToken: createVerifier(need('NEON_AUTH_URL').replace(/\/$/, '')),
  allowedOrigins: need('FRONTEND_ORIGIN').split(',').map((s) => s.trim().replace(/\/$/, ''))
});

const port = Number(process.env.PORT) || 8080;
app.listen(port, () => console.log('ShelfSense backend on port ' + port));
