// ShelfSense API. All user data is scoped to the user id taken from a verified Neon Auth token.
const express = require('express');
const { householdRouter } = require('./household');
const { progressRouter } = require('./progress');
const { ornaRouter } = require('./orna');
const { cookbookRouter } = require('./cookbook');

const TABLES = {
  profile: {
    table: 'user_profiles',
    columns: ['display_name', 'sex', 'age', 'height_cm', 'weight_kg', 'activity', 'goal', 'calories', 'protein',
      'carbs', 'fat', 'tier', 'restrictions', 'dislikes', 'theme_pref', 'completed'],
    json: ['restrictions', 'dislikes']
  },
  menu: { table: 'weekly_menus', columns: ['overrides'], json: ['overrides'] },
  cart: { table: 'shopping_carts', columns: ['store', 'brands', 'removed', 'extra_packs', 'pantry_added'],
    json: ['brands', 'removed', 'extra_packs', 'pantry_added'] },
  orna: { table: 'orna_state', columns: ['chat_state', 'a11y_prefs'], json: ['chat_state', 'a11y_prefs'] }
};

// db: { query(sql, params) }, verifyToken: (token) => Promise<userId>
function createApp({ db, verifyToken, allowedOrigins, orna }) {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: '256kb' }));

  app.get('/health', async (req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ ok: true, environment: process.env.RAILWAY_ENVIRONMENT_NAME || 'local' });
    } catch (e) {
      res.status(503).json({ ok: false });
    }
  });

  app.get('/api/catalog', async (req, res) => {
    const [products, dishes] = await Promise.all([
      db.query('SELECT id, data FROM public.products'),
      db.query('SELECT id, data FROM public.dishes')
    ]);
    const byId = (r) => Object.fromEntries(r.rows.map((row) => [row.id, row.data]));
    res.json({ products: byId(products), dishes: byId(dishes) });
  });

  const requireUser = async (req, res, next) => {
    const match = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!match) return res.status(401).json({ message: 'AUTH_REQUIRED' });
    try {
      req.userId = await verifyToken(match[1]);
    } catch (e) {
      return res.status(401).json({ message: 'AUTH_REQUIRED' });
    }
    next();
  };

  const me = express.Router();
  me.use(requireUser);

  me.get('/', async (req, res) => {
    const out = {};
    for (const [key, spec] of Object.entries(TABLES)) {
      const r = await db.query(`SELECT * FROM public.${spec.table} WHERE user_id = $1`, [req.userId]);
      out[key] = r.rows[0] || null;
    }
    res.json(out);
  });

  me.put('/:resource', async (req, res) => {
    const spec = Object.hasOwn(TABLES, req.params.resource) ? TABLES[req.params.resource] : null;
    if (!spec) return res.status(404).json({ message: 'NOT_FOUND' });
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ message: 'INVALID_BODY' });
    // Only known columns are written; user_id always comes from the token, never from the body.
    const columns = spec.columns.filter((c) => body[c] !== undefined && body[c] !== null);
    if (!columns.length) return res.status(400).json({ message: 'INVALID_BODY' });
    const values = columns.map((c) => (spec.json.includes(c) ? JSON.stringify(body[c]) : body[c]));
    const sql = `INSERT INTO public.${spec.table} (user_id, ${columns.join(', ')})
      VALUES ($1, ${columns.map((c, i) => '$' + (i + 2)).join(', ')})
      ON CONFLICT (user_id) DO UPDATE SET ${columns.map((c) => `${c} = excluded.${c}`).join(', ')}
      RETURNING *`;
    const r = await db.query(sql, [req.userId, ...values]);
    res.json(r.rows[0]);
  });

  app.use('/api/me', me);
  app.use('/api/household', requireUser, householdRouter(db));
  app.use('/api/progress', requireUser, progressRouter(db));
  app.use('/api/orna', requireUser, ornaRouter(Object.assign({ db }, orna || {})));
  app.use('/api/cookbook', requireUser, cookbookRouter(db));
  app.use((req, res) => res.status(404).json({ message: 'NOT_FOUND' }));
  app.use((err, req, res, next) => {
    // 22xxx / 23xxx: the database rejected the values (type or CHECK constraint)
    const bad = err.type === 'entity.parse.failed' || /^2[23]/.test(err.code || '');
    if (!bad) console.error(err.message);
    res.status(err.status || (bad ? 400 : 500)).json({ message: bad ? 'INVALID_BODY' : 'SERVER_ERROR' });
  });
  return app;
}

module.exports = { createApp };
