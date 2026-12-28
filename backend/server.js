// Env: PORT, DATABASE_URL, NEON_AUTH_URL, FRONTEND_ORIGIN (comma separated).
// Optional Orna AI env: GEMINI_API_KEY (or GOOGLE_API_KEY), GEMINI_MODEL,
// ORNA_RATE_LIMIT_PER_MIN, ORNA_DAILY_LIMIT.
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { createApp } = require('./app');
const { createVerifier } = require('./auth');
const { DEFAULT_MODEL } = require('./orna');

// Load local gitignored .env file if present (Node >= 22 native support).
if (typeof process.loadEnvFile === 'function') {
  for (const envPath of [path.join(__dirname, '.env'), path.join(__dirname, '..', '.env')]) {
    if (fs.existsSync(envPath)) {
      try { process.loadEnvFile(envPath); } catch (e) { /* ignore malformed/missing */ }
    }
  }
}

const need = (name) => {
  if (!process.env[name]) { console.error(name + ' is not set'); process.exit(1); }
  return process.env[name];
};

const db = new Pool({ connectionString: need('DATABASE_URL'), max: 5, idleTimeoutMillis: 30000 });
db.on('error', (e) => console.error('database connection error:', e.message));

const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
const model = (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
const rateLimitPerMin = Number(process.env.ORNA_RATE_LIMIT_PER_MIN) || 20;
const rateLimitPerDay = Number(process.env.ORNA_DAILY_LIMIT) || 150;

const app = createApp({
  db,
  verifyToken: createVerifier(need('NEON_AUTH_URL').replace(/\/$/, '')),
  allowedOrigins: need('FRONTEND_ORIGIN').split(',').map((s) => s.trim().replace(/\/$/, '')),
  orna: { apiKey, model, rateLimitPerMin, rateLimitPerDay }
});

const port = Number(process.env.PORT) || 8080;
app.listen(port, () => {
  console.log('ShelfSense backend on port ' + port);
  console.log('Orna AI: ' + (apiKey ? 'enabled (' + model + ')' : 'local fallback (GEMINI_API_KEY not set)'));
});
