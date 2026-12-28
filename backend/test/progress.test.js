const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../app');
const {
  computeSummary,
  normalizeDate,
  normalizeWeekStart
} = require('../progress');

function createMockDb() {
  const snapshots = new Map();
  const weights = new Map();
  const calls = [];

  const query = async (sql, params = []) => {
    calls.push({ sql, params });

    if (sql.includes('FROM public.weekly_snapshots') && sql.startsWith('SELECT')) {
      const userId = params[0];
      const rows = [...snapshots.values()]
        .filter((r) => r.user_id === userId)
        .sort((a, b) => b.week_start.localeCompare(a.week_start));
      return { rows };
    }

    if (sql.includes('FROM public.weight_logs') && sql.startsWith('SELECT')) {
      const userId = params[0];
      const rows = [...weights.values()]
        .filter((r) => r.user_id === userId)
        .sort((a, b) => b.logged_on.localeCompare(a.logged_on));
      return { rows };
    }

    if (sql.includes('INSERT INTO public.weekly_snapshots')) {
      const [
        id, user_id, week_start, store, tier, people, budget, cart_total,
        alt_store_total, item_count, pack_count, calories_target, protein_target,
        menu_snapshot_json, note
      ] = params;
      const key = `${user_id}::${week_start}`;
      const existing = snapshots.get(key);
      const row = {
        id: existing ? existing.id : id,
        user_id,
        week_start,
        store,
        tier,
        people,
        budget,
        cart_total,
        alt_store_total,
        item_count,
        pack_count,
        calories_target,
        protein_target,
        menu_snapshot: JSON.parse(menu_snapshot_json),
        note,
        created_at: existing ? existing.created_at : new Date().toISOString()
      };
      snapshots.set(key, row);
      return { rows: [row] };
    }

    if (sql.startsWith('DELETE FROM public.weekly_snapshots')) {
      const [id, user_id] = params;
      for (const [key, row] of snapshots.entries()) {
        if (row.id === id && row.user_id === user_id) {
          snapshots.delete(key);
          return { rows: [{ id }] };
        }
      }
      return { rows: [] };
    }

    if (sql.includes('INSERT INTO public.weight_logs')) {
      const [id, user_id, logged_on, weight_kg, goal, note] = params;
      const key = `${user_id}::${logged_on}`;
      const existing = weights.get(key);
      const row = {
        id: existing ? existing.id : id,
        user_id,
        logged_on,
        weight_kg,
        goal,
        note,
        created_at: existing ? existing.created_at : new Date().toISOString()
      };
      weights.set(key, row);
      return { rows: [row] };
    }

    if (sql.startsWith('DELETE FROM public.weight_logs')) {
      const [id, user_id] = params;
      for (const [key, row] of weights.entries()) {
        if (row.id === id && row.user_id === user_id) {
          weights.delete(key);
          return { rows: [{ id }] };
        }
      }
      return { rows: [] };
    }

    return { rows: [] };
  };

  return { query, calls, snapshots, weights };
}

async function withServer(fn) {
  const db = createMockDb();
  const tokens = { 'tok-a': 'user-a', 'tok-b': 'user-b' };
  const app = createApp({
    db,
    verifyToken: async (t) => {
      if (!tokens[t]) throw new Error('invalid token');
      return tokens[t];
    },
    allowedOrigins: ['https://app.example']
  });
  const server = app.listen(0);
  try {
    await fn('http://127.0.0.1:' + server.address().port, db);
  } finally {
    server.close();
  }
}

const req = (url, method, body, token) => fetch(url, {
  method,
  headers: {
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
  },
  body: body !== undefined ? JSON.stringify(body) : undefined
});

const sampleSnapshot = (overrides = {}) => Object.assign({
  week_start: '2026-12-23', // Wednesday -> normalized to Sunday 2026-12-20
  store: 'רמי לוי',
  tier: 'balanced',
  people: 2,
  budget: 760,
  cart_total: 690.5,
  alt_store_total: 745.0,
  item_count: 14,
  pack_count: 19,
  calories_target: 2150,
  protein_target: 165,
  menu_snapshot: {
    anchor1: { id: 'mex-chicken', name: 'קערת עוף מקסיקני', kcal: 620, protein: 52 }
  },
  note: 'שבוע מעולה'
}, overrides);

test('date helpers validate real calendar dates and normalize to Sunday', () => {
  assert.strictEqual(normalizeDate('2026-12-23'), '2026-12-23');
  assert.strictEqual(normalizeDate('2026-02-31'), null);
  assert.strictEqual(normalizeDate('23-12-2026'), null);
  assert.strictEqual(normalizeWeekStart('2026-12-23'), '2026-12-20'); // Wednesday -> Sunday
  assert.strictEqual(normalizeWeekStart('2026-12-20'), '2026-12-20'); // Sunday stays Sunday
});

test('all progress routes require a valid token', () => withServer(async (base, db) => {
  assert.strictEqual((await req(base + '/api/progress', 'GET')).status, 401);
  assert.strictEqual((await req(base + '/api/progress/snapshots', 'POST', sampleSnapshot(), 'bad')).status, 401);
  assert.strictEqual((await req(base + '/api/progress/snapshots/x', 'DELETE', undefined, 'bad')).status, 401);
  assert.strictEqual((await req(base + '/api/progress/weights', 'POST', { weight_kg: 78 }, 'bad')).status, 401);
  assert.strictEqual((await req(base + '/api/progress/weights/x', 'DELETE', undefined, 'bad')).status, 401);
  assert.strictEqual(db.calls.length, 0);
}));

test('empty progress returns zeroed summary and null weight metrics', () => withServer(async (base) => {
  const res = await req(base + '/api/progress', 'GET', undefined, 'tok-a');
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.deepStrictEqual(data.snapshots, []);
  assert.deepStrictEqual(data.weights, []);
  assert.deepStrictEqual(data.summary, {
    weeksCount: 0,
    totalSpent: 0,
    totalBudget: 0,
    avgWeeklySpent: 0,
    totalChainSavings: 0,
    withinBudgetCount: 0,
    withinBudgetRate: 0,
    startWeightKg: null,
    latestWeightKg: null,
    weightDeltaKg: null
  });
}));

test('validation rejects bad payloads with 400', () => withServer(async (base) => {
  const badSnaps = [
    sampleSnapshot({ budget: 0 }),
    sampleSnapshot({ cart_total: -5 }),
    sampleSnapshot({ tier: 'gold' }),
    sampleSnapshot({ store: 'חנות לא מוכרת' }),
    sampleSnapshot({ week_start: '2026-02-31' }),
    sampleSnapshot({ people: 12 }),
    sampleSnapshot({ calories_target: 300 }),
    []
  ];
  for (const body of badSnaps) {
    assert.strictEqual((await req(base + '/api/progress/snapshots', 'POST', body, 'tok-a')).status, 400);
  }

  const badWeights = [
    { weight_kg: 25 },
    { weight_kg: 280 },
    { weight_kg: 78, logged_on: '2026-02-31' },
    { weight_kg: 78, goal: 'unknown' },
    {}
  ];
  for (const body of badWeights) {
    assert.strictEqual((await req(base + '/api/progress/weights', 'POST', body, 'tok-a')).status, 400);
  }
}));

test('snapshots and weights upsert per week/day, compute summary, and isolate users', () => withServer(async (base) => {
  // User A saves a Wednesday snapshot (normalized to Sunday 2026-12-20), spoofing user_id
  const s1Res = await req(base + '/api/progress/snapshots', 'POST', sampleSnapshot({ user_id: 'user-b' }), 'tok-a');
  assert.strictEqual(s1Res.status, 201);
  const { snapshot: s1 } = await s1Res.json();
  assert.strictEqual(s1.week_start, '2026-12-20');

  // Saving same week (different day) upserts rather than duplicating
  const s1Upd = await req(base + '/api/progress/snapshots', 'POST', sampleSnapshot({ week_start: '2026-12-22', cart_total: 700, alt_store_total: 760, note: 'עודכן <script>' }), 'tok-a');
  assert.strictEqual(s1Upd.status, 201);
  const { snapshot: s1After } = await s1Upd.json();
  assert.strictEqual(s1After.id, s1.id);
  assert.strictEqual(s1After.note, 'עודכן script');

  // Second week over budget with alt_store_total < cart_total (savings clamped to 0)
  const s2Res = await req(base + '/api/progress/snapshots', 'POST', sampleSnapshot({
    week_start: '2026-12-13',
    store: 'שופרסל',
    budget: 760,
    cart_total: 800,
    alt_store_total: 780
  }), 'tok-a');
  assert.strictEqual(s2Res.status, 201);

  // Two weight check-ins + duplicate day upsert
  await req(base + '/api/progress/weights', 'POST', { logged_on: '2026-12-01', weight_kg: 80.4, goal: 'cut' }, 'tok-a');
  const w2Res = await req(base + '/api/progress/weights', 'POST', { logged_on: '2026-12-20', weight_kg: 79.1, goal: 'cut' }, 'tok-a');
  const { weight: w2 } = await w2Res.json();
  await req(base + '/api/progress/weights', 'POST', { logged_on: '2026-12-20', weight_kg: 78.6, goal: 'cut', note: 'בוקר' }, 'tok-a');

  // User A sees accurate summary
  const aGet = await (await req(base + '/api/progress', 'GET', undefined, 'tok-a')).json();
  assert.strictEqual(aGet.snapshots.length, 2);
  assert.strictEqual(aGet.weights.length, 2);
  assert.deepStrictEqual(aGet.summary, {
    weeksCount: 2,
    totalSpent: 1500,
    totalBudget: 1520,
    avgWeeklySpent: 750,
    totalChainSavings: 60,
    withinBudgetCount: 1,
    withinBudgetRate: 50,
    startWeightKg: 80.4,
    latestWeightKg: 78.6,
    weightDeltaKg: -1.8
  });

  // User B cannot see or delete User A's data
  const bGet = await (await req(base + '/api/progress', 'GET', undefined, 'tok-b')).json();
  assert.strictEqual(bGet.snapshots.length, 0);
  assert.strictEqual(bGet.weights.length, 0);
  assert.strictEqual((await req(base + '/api/progress/snapshots/' + s1.id, 'DELETE', undefined, 'tok-b')).status, 404);
  assert.strictEqual((await req(base + '/api/progress/weights/' + w2.id, 'DELETE', undefined, 'tok-b')).status, 404);

  // User A can delete own records
  assert.strictEqual((await req(base + '/api/progress/snapshots/' + s1.id, 'DELETE', undefined, 'tok-a')).status, 204);
  assert.strictEqual((await req(base + '/api/progress/weights/' + w2.id, 'DELETE', undefined, 'tok-a')).status, 204);
  const aAfter = await (await req(base + '/api/progress', 'GET', undefined, 'tok-a')).json();
  assert.strictEqual(aAfter.snapshots.length, 1);
  assert.strictEqual(aAfter.weights.length, 1);
}));

test('computeSummary handles negative savings and single weight entry', () => {
  const sum = computeSummary(
    [{ budget: 300, cart_total: 290, alt_store_total: 250 }],
    [{ logged_on: '2026-12-10', weight_kg: 75.2 }]
  );
  assert.strictEqual(sum.totalChainSavings, 0);
  assert.strictEqual(sum.withinBudgetRate, 100);
  assert.strictEqual(sum.weightDeltaKg, 0);
  assert.strictEqual(sum.startWeightKg, 75.2);
  assert.strictEqual(sum.latestWeightKg, 75.2);
});
