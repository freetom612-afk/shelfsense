// Weekly progress tracking: shopping/menu snapshots and body-weight check-ins.
// All routes are scoped to req.userId taken from a verified Neon Auth JWT.
const express = require('express');
const { randomUUID } = require('crypto');

const TIERS = ['saver', 'balanced', 'free'];
const GOALS = ['cut', 'maintain', 'bulk'];
const STORES = ['רמי לוי', 'שופרסל'];
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_BATCH_SNAPSHOTS = 12;
const MAX_BATCH_WEIGHTS = 20;

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const cleanText = (v, maxLen) => String(v == null ? '' : v).replace(/[\u0000-\u001F<>]/g, '').trim().slice(0, maxLen);

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatIsoDate(v) {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(v == null ? '' : v).trim().slice(0, 10);
  const m = DATE_RE.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

function normalizeDate(val) {
  const s = String(val == null ? '' : val).trim();
  const m = DATE_RE.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function normalizeWeekStart(dateStr) {
  const norm = normalizeDate(dateStr);
  if (!norm) return null;
  const [y, mo, d] = norm.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  dt.setUTCDate(dt.getUTCDate() - dt.getUTCDay()); // Sunday = 0
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function parseNumberInRange(raw, min, max, { integer = false, exclusiveMin = false, roundFn = null } = {}) {
  if (raw === '' || raw === null || raw === undefined || typeof raw === 'boolean') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (integer && !Number.isInteger(n)) return null;
  if (exclusiveMin ? n <= min : n < min) return null;
  if (n > max) return null;
  const out = integer ? n : (roundFn ? roundFn(n) : n);
  if (exclusiveMin ? out <= min : out < min) return null;
  if (out > max) return null;
  return out;
}

function cleanMenuSnapshot(raw) {
  if (raw === undefined || raw === null) return {};
  if (!isPlainObject(raw)) return null;
  const out = {};
  const entries = Object.entries(raw).slice(0, 12);
  for (const [slot, val] of entries) {
    const cleanSlot = cleanText(slot, 32);
    if (!cleanSlot) continue;
    if (typeof val === 'string') {
      const id = cleanText(val, 64);
      if (id) out[cleanSlot] = { id, name: id, kcal: 0, protein: 0 };
    } else if (isPlainObject(val)) {
      const id = cleanText(val.id, 64);
      const name = cleanText(val.name, 100);
      if (!id && !name) continue;
      const kcal = parseNumberInRange(val.kcal, 0, 5000, { roundFn: Math.round });
      const protein = parseNumberInRange(val.protein, 0, 400, { roundFn: Math.round });
      out[cleanSlot] = {
        id: id || name,
        name: name || id,
        kcal: kcal == null ? 0 : kcal,
        protein: protein == null ? 0 : protein
      };
    } else {
      return null;
    }
  }
  return out;
}

function validateSnapshot(body) {
  if (!isPlainObject(body)) return { ok: false, error: 'INVALID_BODY' };

  let weekStart;
  if (body.week_start === undefined || body.week_start === null || String(body.week_start).trim() === '') {
    weekStart = normalizeWeekStart(todayIso());
  } else {
    weekStart = normalizeWeekStart(body.week_start);
    if (!weekStart) return { ok: false, error: 'INVALID_DATE' };
  }

  const store = body.store === undefined || body.store === null || String(body.store).trim() === ''
    ? 'רמי לוי'
    : cleanText(body.store, 40);
  if (!STORES.includes(store)) return { ok: false, error: 'INVALID_STORE' };

  if (!TIERS.includes(body.tier)) return { ok: false, error: 'INVALID_TIER' };

  const people = body.people === undefined || body.people === null
    ? 1
    : parseNumberInRange(body.people, 1, 8, { integer: true });
  if (people == null) return { ok: false, error: 'INVALID_PEOPLE' };

  const budget = parseNumberInRange(body.budget, 0, 20000, { exclusiveMin: true, roundFn: round2 });
  if (budget == null) return { ok: false, error: 'INVALID_BUDGET' };

  const cartTotal = parseNumberInRange(body.cart_total, 0, 20000, { roundFn: round2 });
  if (cartTotal == null) return { ok: false, error: 'INVALID_CART_TOTAL' };

  const altStoreTotal = body.alt_store_total === undefined || body.alt_store_total === null
    ? 0
    : parseNumberInRange(body.alt_store_total, 0, 20000, { roundFn: round2 });
  if (altStoreTotal == null) return { ok: false, error: 'INVALID_ALT_TOTAL' };

  const itemCount = body.item_count === undefined || body.item_count === null
    ? 0
    : parseNumberInRange(body.item_count, 0, 500, { integer: true });
  if (itemCount == null) return { ok: false, error: 'INVALID_ITEM_COUNT' };

  const packCount = body.pack_count === undefined || body.pack_count === null
    ? 0
    : parseNumberInRange(body.pack_count, 0, 1000, { integer: true });
  if (packCount == null) return { ok: false, error: 'INVALID_PACK_COUNT' };

  const caloriesTarget = parseNumberInRange(body.calories_target, 800, 8000, { integer: true });
  if (caloriesTarget == null) return { ok: false, error: 'INVALID_CALORIES' };

  const proteinTarget = parseNumberInRange(body.protein_target, 20, 500, { integer: true });
  if (proteinTarget == null) return { ok: false, error: 'INVALID_PROTEIN' };

  const menuSnapshot = cleanMenuSnapshot(body.menu_snapshot);
  if (menuSnapshot === null) return { ok: false, error: 'INVALID_MENU_SNAPSHOT' };

  const note = cleanText(body.note, 160);

  return {
    ok: true,
    value: {
      week_start: weekStart,
      store,
      tier: body.tier,
      people,
      budget,
      cart_total: cartTotal,
      alt_store_total: altStoreTotal,
      item_count: itemCount,
      pack_count: packCount,
      calories_target: caloriesTarget,
      protein_target: proteinTarget,
      menu_snapshot: menuSnapshot,
      note
    }
  };
}

function validateWeight(body) {
  if (!isPlainObject(body)) return { ok: false, error: 'INVALID_BODY' };

  let loggedOn;
  if (body.logged_on === undefined || body.logged_on === null || String(body.logged_on).trim() === '') {
    loggedOn = todayIso();
  } else {
    loggedOn = normalizeDate(body.logged_on);
    if (!loggedOn) return { ok: false, error: 'INVALID_DATE' };
  }

  const weightKg = parseNumberInRange(body.weight_kg, 30, 250, { roundFn: round1 });
  if (weightKg == null) return { ok: false, error: 'INVALID_WEIGHT' };

  const goal = body.goal === undefined || body.goal === null || String(body.goal).trim() === ''
    ? 'cut'
    : body.goal;
  if (!GOALS.includes(goal)) return { ok: false, error: 'INVALID_GOAL' };

  const note = cleanText(body.note, 160);

  return {
    ok: true,
    value: {
      logged_on: loggedOn,
      weight_kg: weightKg,
      goal,
      note
    }
  };
}

function serializeSnapshot(row) {
  return {
    id: row.id,
    week_start: formatIsoDate(row.week_start),
    store: row.store,
    tier: row.tier,
    people: Number(row.people) || 1,
    budget: round2(Number(row.budget) || 0),
    cart_total: round2(Number(row.cart_total) || 0),
    alt_store_total: round2(Number(row.alt_store_total) || 0),
    item_count: Number(row.item_count) || 0,
    pack_count: Number(row.pack_count) || 0,
    calories_target: Number(row.calories_target) || 0,
    protein_target: Number(row.protein_target) || 0,
    menu_snapshot: isPlainObject(row.menu_snapshot) ? row.menu_snapshot : {},
    note: row.note || '',
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : (row.created_at || null)
  };
}

function serializeWeight(row) {
  return {
    id: row.id,
    logged_on: formatIsoDate(row.logged_on),
    weight_kg: round1(Number(row.weight_kg) || 0),
    goal: row.goal || 'cut',
    note: row.note || '',
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : (row.created_at || null)
  };
}

function computeSummary(snapshots, weights) {
  const snaps = Array.isArray(snapshots) ? snapshots : [];
  const wts = Array.isArray(weights) ? weights : [];

  const weeksCount = snaps.length;
  let totalSpent = 0;
  let totalBudget = 0;
  let totalChainSavings = 0;
  let withinBudgetCount = 0;

  for (const s of snaps) {
    const spent = Number(s.cart_total) || 0;
    const budget = Number(s.budget) || 0;
    const alt = Number(s.alt_store_total) || 0;
    totalSpent += spent;
    totalBudget += budget;
    totalChainSavings += Math.max(0, alt - spent);
    if (budget > 0 && spent <= budget) withinBudgetCount++;
  }

  const sortedWeights = wts
    .filter((w) => w && w.logged_on && Number.isFinite(Number(w.weight_kg)))
    .slice()
    .sort((a, b) => String(a.logged_on).localeCompare(String(b.logged_on)));

  const startWeightKg = sortedWeights.length ? round1(Number(sortedWeights[0].weight_kg)) : null;
  const latestWeightKg = sortedWeights.length ? round1(Number(sortedWeights[sortedWeights.length - 1].weight_kg)) : null;
  const weightDeltaKg = sortedWeights.length >= 2 ? round1(latestWeightKg - startWeightKg) : (sortedWeights.length === 1 ? 0 : null);

  return {
    weeksCount,
    totalSpent: round2(totalSpent),
    totalBudget: round2(totalBudget),
    avgWeeklySpent: weeksCount ? round2(totalSpent / weeksCount) : 0,
    totalChainSavings: round2(totalChainSavings),
    withinBudgetCount,
    withinBudgetRate: weeksCount ? Math.round((withinBudgetCount / weeksCount) * 100) : 0,
    startWeightKg,
    latestWeightKg,
    weightDeltaKg
  };
}

async function withTx(db, fn) {
  if (typeof db.connect !== 'function') return fn(db);
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function upsertSnapshotRow(client, userId, v) {
  const r = await client.query(
    `INSERT INTO public.weekly_snapshots
       (id, user_id, week_start, store, tier, people, budget, cart_total, alt_store_total,
        item_count, pack_count, calories_target, protein_target, menu_snapshot, note)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     ON CONFLICT (user_id, week_start) DO UPDATE SET
       store = excluded.store,
       tier = excluded.tier,
       people = excluded.people,
       budget = excluded.budget,
       cart_total = excluded.cart_total,
       alt_store_total = excluded.alt_store_total,
       item_count = excluded.item_count,
       pack_count = excluded.pack_count,
       calories_target = excluded.calories_target,
       protein_target = excluded.protein_target,
       menu_snapshot = excluded.menu_snapshot,
       note = excluded.note
     RETURNING id, week_start, store, tier, people, budget, cart_total, alt_store_total,
               item_count, pack_count, calories_target, protein_target, menu_snapshot, note, created_at`,
    [
      randomUUID(), userId, v.week_start, v.store, v.tier, v.people, v.budget,
      v.cart_total, v.alt_store_total, v.item_count, v.pack_count, v.calories_target,
      v.protein_target, JSON.stringify(v.menu_snapshot), v.note
    ]
  );
  return serializeSnapshot(r.rows[0]);
}

async function upsertWeightRow(client, userId, v) {
  const r = await client.query(
    `INSERT INTO public.weight_logs (id, user_id, logged_on, weight_kg, goal, note)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id, logged_on) DO UPDATE SET
       weight_kg = excluded.weight_kg,
       goal = excluded.goal,
       note = excluded.note
     RETURNING id, logged_on, weight_kg, goal, note, created_at`,
    [randomUUID(), userId, v.logged_on, v.weight_kg, v.goal, v.note]
  );
  return serializeWeight(r.rows[0]);
}

async function loadUserProgress(client, userId) {
  const [snapRes, weightRes] = await Promise.all([
    client.query(
      `SELECT id, week_start, store, tier, people, budget, cart_total, alt_store_total,
              item_count, pack_count, calories_target, protein_target, menu_snapshot, note, created_at
       FROM public.weekly_snapshots
       WHERE user_id = $1
       ORDER BY week_start DESC
       LIMIT 52`,
      [userId]
    ),
    client.query(
      `SELECT id, logged_on, weight_kg, goal, note, created_at
       FROM public.weight_logs
       WHERE user_id = $1
       ORDER BY logged_on DESC
       LIMIT 90`,
      [userId]
    )
  ]);

  const snapshots = (snapRes.rows || []).map(serializeSnapshot);
  const weights = (weightRes.rows || []).map(serializeWeight);
  return { snapshots, weights, summary: computeSummary(snapshots, weights) };
}

function progressRouter(db) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const data = await loadUserProgress(db, req.userId);
    res.json(data);
  });

  router.post('/batch', async (req, res) => {
    const body = req.body;
    if (!isPlainObject(body)) return res.status(400).json({ message: 'INVALID_BODY' });
    const rawSnaps = body.snapshots === undefined ? [] : body.snapshots;
    const rawWeights = body.weights === undefined ? [] : body.weights;
    if (!Array.isArray(rawSnaps) || !Array.isArray(rawWeights)) {
      return res.status(400).json({ message: 'INVALID_BODY' });
    }
    if (!rawSnaps.length && !rawWeights.length) {
      return res.status(400).json({ message: 'INVALID_BODY', field: 'EMPTY_BATCH' });
    }
    if (rawSnaps.length > MAX_BATCH_SNAPSHOTS || rawWeights.length > MAX_BATCH_WEIGHTS) {
      return res.status(400).json({ message: 'INVALID_BODY', field: 'BATCH_TOO_LARGE' });
    }

    const validSnaps = [];
    for (let i = 0; i < rawSnaps.length; i++) {
      const check = validateSnapshot(rawSnaps[i]);
      if (!check.ok) return res.status(400).json({ message: 'INVALID_BODY', field: `snapshots[${i}].${check.error}` });
      validSnaps.push(check.value);
    }
    const validWeights = [];
    for (let i = 0; i < rawWeights.length; i++) {
      const check = validateWeight(rawWeights[i]);
      if (!check.ok) return res.status(400).json({ message: 'INVALID_BODY', field: `weights[${i}].${check.error}` });
      validWeights.push(check.value);
    }

    const data = await withTx(db, async (client) => {
      for (const s of validSnaps) await upsertSnapshotRow(client, req.userId, s);
      for (const w of validWeights) await upsertWeightRow(client, req.userId, w);
      return loadUserProgress(client, req.userId);
    });
    res.status(201).json(data);
  });

  router.delete('/', async (req, res) => {
    await withTx(db, async (client) => {
      await client.query('DELETE FROM public.weekly_snapshots WHERE user_id = $1', [req.userId]);
      await client.query('DELETE FROM public.weight_logs WHERE user_id = $1', [req.userId]);
    });
    res.sendStatus(204);
  });

  router.post('/snapshots', async (req, res) => {
    const check = validateSnapshot(req.body);
    if (!check.ok) return res.status(400).json({ message: 'INVALID_BODY', field: check.error });
    const snapshot = await upsertSnapshotRow(db, req.userId, check.value);
    res.status(201).json({ snapshot });
  });

  router.delete('/snapshots/:id', async (req, res) => {
    const id = cleanText(req.params.id, 64);
    if (!id) return res.status(400).json({ message: 'INVALID_BODY' });
    const r = await db.query(
      'DELETE FROM public.weekly_snapshots WHERE id = $1 AND user_id = $2 RETURNING id',
      [id, req.userId]
    );
    if (!r.rows || !r.rows[0]) return res.status(404).json({ message: 'NOT_FOUND' });
    res.sendStatus(204);
  });

  router.post('/weights', async (req, res) => {
    const check = validateWeight(req.body);
    if (!check.ok) return res.status(400).json({ message: 'INVALID_BODY', field: check.error });
    const weight = await upsertWeightRow(db, req.userId, check.value);
    res.status(201).json({ weight });
  });

  router.delete('/weights/:id', async (req, res) => {
    const id = cleanText(req.params.id, 64);
    if (!id) return res.status(400).json({ message: 'INVALID_BODY' });
    const r = await db.query(
      'DELETE FROM public.weight_logs WHERE id = $1 AND user_id = $2 RETURNING id',
      [id, req.userId]
    );
    if (!r.rows || !r.rows[0]) return res.status(404).json({ message: 'NOT_FOUND' });
    res.sendStatus(204);
  });

  return router;
}

module.exports = {
  progressRouter,
  computeSummary,
  formatIsoDate,
  normalizeDate,
  normalizeWeekStart,
  validateSnapshot,
  validateWeight
};
