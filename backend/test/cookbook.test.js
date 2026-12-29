const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createApp } = require('../app');
const { validateDishId, validateEntryPatch, computeSummary } = require('../cookbook');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMockCookbookDb() {
  const rows = new Map(); // `${user_id}::${dish_id}` -> row
  return {
    rows,
    async query(rawSql, params = []) {
      const sql = rawSql.replace(/\s+/g, ' ').trim();
      if (/FROM public\.cookbook_entries WHERE user_id = \$1 AND dish_id = \$2/i.test(sql) && /^SELECT/i.test(sql)) {
        const r = rows.get(`${params[0]}::${params[1]}`);
        return { rows: r ? [r] : [] };
      }
      if (/FROM public\.cookbook_entries WHERE user_id = \$1/i.test(sql) && /^SELECT/i.test(sql)) {
        const list = [...rows.values()]
          .filter((r) => r.user_id === params[0])
          .sort((a, b) => (Number(b.favorite) - Number(a.favorite)) || String(b.updated_at || '').localeCompare(String(a.updated_at || '')) || a.dish_id.localeCompare(b.dish_id));
        return { rows: list };
      }
      if (/^INSERT INTO public\.cookbook_entries/i.test(sql)) {
        const [user_id, dish_id, favorite, rating, note, cooked_count, last_cooked_at] = params;
        const row = {
          user_id,
          dish_id,
          favorite: !!favorite,
          rating: rating == null ? null : Number(rating),
          note: String(note || ''),
          cooked_count: Number(cooked_count) || 0,
          last_cooked_at: last_cooked_at || null,
          updated_at: new Date().toISOString()
        };
        rows.set(`${user_id}::${dish_id}`, row);
        return { rows: [row] };
      }
      if (/^DELETE FROM public\.cookbook_entries WHERE user_id = \$1 AND dish_id = \$2/i.test(sql)) {
        const key = `${params[0]}::${params[1]}`;
        const existed = rows.delete(key);
        return { rows: [], rowCount: existed ? 1 : 0 };
      }
      return { rows: [], rowCount: 0 };
    }
  };
}

async function withCookbookServer(fn) {
  const db = createMockCookbookDb();
  const app = createApp({
    db,
    verifyToken: async (t) => {
      if (t === 'u1') return 'user-1';
      if (t === 'u2') return 'user-2';
      throw new Error('bad token');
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

test('cookbook pure validators enforce catalog dish IDs, integer ratings, and safe note sanitization', () => {
  assert.strictEqual(validateDishId('mex-chicken'), 'mex-chicken');
  assert.strictEqual(validateDishId('nonexistent-dish'), null);
  assert.strictEqual(validateDishId('../etc/passwd'), null);
  assert.strictEqual(validateDishId(''), null);

  assert.strictEqual(validateEntryPatch({}).ok, false);
  assert.strictEqual(validateEntryPatch([]).ok, false);
  assert.strictEqual(validateEntryPatch({ favorite: 'yes' }).ok, false);
  assert.strictEqual(validateEntryPatch({ rating: 3.5 }).ok, false);
  assert.strictEqual(validateEntryPatch({ rating: 0 }).ok, false);
  assert.strictEqual(validateEntryPatch({ rating: 6 }).ok, false);
  assert.strictEqual(validateEntryPatch({ rating: '5' }).ok, false);
  assert.strictEqual(validateEntryPatch({ incrementCooked: 1 }).ok, false);

  const ok = validateEntryPatch({ favorite: true, rating: 5, note: '  <b>להוסיף</b>\u0007 לימון  ', incrementCooked: true });
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.patch.note, 'bלהוסיף/b לימון');

  const clearRating = validateEntryPatch({ rating: null, note: null });
  assert.strictEqual(clearRating.ok, true);
  assert.strictEqual(clearRating.patch.rating, null);
  assert.strictEqual(clearRating.patch.note, '');

  const sum = computeSummary([
    { favorite: true, rating: 5, note: 'טעים', cooked_count: 2 },
    { favorite: false, rating: 4, note: '', cooked_count: 1 },
    { favorite: true, rating: null, note: 'מהיר', cooked_count: 0 }
  ]);
  assert.deepStrictEqual(sum, {
    totalEntries: 3,
    favoritesCount: 2,
    ratedCount: 2,
    avgRating: 4.5,
    notesCount: 2,
    totalCooked: 3
  });
});

test('cookbook API requires valid Bearer token on all routes', () => withCookbookServer(async (base) => {
  assert.strictEqual((await fetch(base + '/api/cookbook')).status, 401);
  assert.strictEqual((await fetch(base + '/api/cookbook/mex-chicken', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ favorite: true }) })).status, 401);
  assert.strictEqual((await fetch(base + '/api/cookbook/mex-chicken', { method: 'DELETE' })).status, 401);
}));

test('cookbook API supports partial upsert, incrementCooked, auto-prune, validation, and user isolation', () => withCookbookServer(async (base) => {
  const h1 = { Authorization: 'Bearer u1', 'Content-Type': 'application/json' };
  const h2 = { Authorization: 'Bearer u2', 'Content-Type': 'application/json' };

  // Invalid dish ID & invalid rating -> 400
  assert.strictEqual((await fetch(base + '/api/cookbook/fake-dish', { method: 'PUT', headers: h1, body: JSON.stringify({ favorite: true }) })).status, 400);
  assert.strictEqual((await fetch(base + '/api/cookbook/mex-chicken', { method: 'PUT', headers: h1, body: JSON.stringify({ rating: 2.5 }) })).status, 400);

  // Partial upsert: favorite -> rating -> note -> incrementCooked (none clobbers siblings!)
  let res = await fetch(base + '/api/cookbook/mex-chicken', { method: 'PUT', headers: h1, body: JSON.stringify({ favorite: true }) });
  assert.strictEqual(res.status, 200);
  res = await fetch(base + '/api/cookbook/mex-chicken', { method: 'PUT', headers: h1, body: JSON.stringify({ rating: 5 }) });
  let body = await res.json();
  assert.strictEqual(body.entry.favorite, true);
  assert.strictEqual(body.entry.rating, 5);

  res = await fetch(base + '/api/cookbook/mex-chicken', { method: 'PUT', headers: h1, body: JSON.stringify({ note: 'עם כוסברה' }) });
  body = await res.json();
  assert.strictEqual(body.entry.favorite, true);
  assert.strictEqual(body.entry.rating, 5);
  assert.strictEqual(body.entry.note, 'עם כוסברה');

  res = await fetch(base + '/api/cookbook/mex-chicken', { method: 'PUT', headers: h1, body: JSON.stringify({ incrementCooked: true }) });
  body = await res.json();
  assert.strictEqual(body.entry.cooked_count, 1);
  assert.ok(body.entry.last_cooked_at);
  assert.strictEqual(body.summary.totalCooked, 1);
  assert.strictEqual(body.summary.avgRating, 5);

  // User 2 cannot see User 1's entries or delete them
  const u2List = await (await fetch(base + '/api/cookbook', { headers: h2 })).json();
  assert.strictEqual(u2List.entries.length, 0);
  const u2Del = await (await fetch(base + '/api/cookbook/mex-chicken', { method: 'DELETE', headers: h2 })).json();
  assert.strictEqual(u2Del.deleted, false);

  // User 1's entry is still intact
  const u1List = await (await fetch(base + '/api/cookbook', { headers: h1 })).json();
  assert.strictEqual(u1List.entries.length, 1);

  // Auto-prune when all fields are cleared
  const u1Del = await (await fetch(base + '/api/cookbook/mex-chicken', { method: 'DELETE', headers: h1 })).json();
  assert.strictEqual(u1Del.deleted, true);
  assert.strictEqual(u1Del.summary.totalEntries, 0);

  await fetch(base + '/api/cookbook/shakshuka', { method: 'PUT', headers: h1, body: JSON.stringify({ favorite: true }) });
  const pruned = await (await fetch(base + '/api/cookbook/shakshuka', { method: 'PUT', headers: h1, body: JSON.stringify({ favorite: false }) })).json();
  assert.strictEqual(pruned.deleted, true);
  assert.strictEqual(pruned.entry, null);
  assert.strictEqual(pruned.summary.totalEntries, 0);
}));

test('schema.sql defines backend-only cookbook_entries table with RLS and trigger', () => {
  const sql = read('backend/db/schema.sql');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.cookbook_entries'));
  assert.ok(sql.includes('PRIMARY KEY (user_id, dish_id)'));
  assert.ok(sql.includes('REVOKE ALL ON public.cookbook_entries FROM PUBLIC, anonymous, authenticated'));
  assert.ok(sql.includes('ALTER TABLE public.cookbook_entries ENABLE ROW LEVEL SECURITY'));
});

test('frontend assets/cookbook.js enforces ShelfSense slot rules, explains ineligibility, searches Hebrew, and sorts', () => {
  const store = new Map();
  const sandbox = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } },
    dispatchEvent() {},
    ShelfSense: {
      loadProfile: () => ({ tier: 'saver', restrictions: ['צמחוני'], dislikes: [], people: 1 }),
      loadCart: () => ({ store: 'רמי לוי', brands: {}, removed: [], extraPacks: {}, pantryAdded: [] }),
      loadMenu: () => ({}),
      saveMenu: () => {}
    }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(read('frontend/public/assets/data.js'), sandbox, { filename: 'data.js' });
  vm.runInNewContext(read('frontend/public/assets/cookbook.js'), sandbox, { filename: 'cookbook.js' });

  const CB = sandbox.window.ShelfSenseCookbook;
  const D = sandbox.window.ShelfSenseData;

  // 1. Vegetarian saver profile: meat dish 'mex-chicken' must be ineligible with clear Hebrew reasons
  const meatElig = CB.analyzeDishEligibility('mex-chicken', { tier: 'saver', restrictions: ['צמחוני'], dislikes: [], people: 1 });
  assert.strictEqual(meatElig.eligible, false);
  assert.ok(meatElig.reasons.some((r) => r.includes('צמחונית')));

  // 2. Free-tier dish 'salmon-quinoa' under saver profile explains budget tier mismatch
  const salmonElig = CB.analyzeDishEligibility('salmon-quinoa', { tier: 'saver', restrictions: [], dislikes: [], people: 1 });
  assert.strictEqual(salmonElig.eligible, false);
  assert.ok(salmonElig.reasons.some((r) => r.includes('תקציב')));

  // 3. Eligible dish under balanced omnivore profile returns valid slots with numeric costDiff
  const balancedElig = CB.analyzeDishEligibility('turkey-shawarma', { tier: 'balanced', restrictions: [], dislikes: [], people: 1 });
  assert.strictEqual(balancedElig.eligible, true);
  assert.ok(balancedElig.eligibleSlots.length >= 1);
  assert.strictEqual(typeof balancedElig.eligibleSlots[0].costDiff, 'number');

  // 4. Hebrew ingredient search + filter + sort
  const salmonHits = CB.queryDishes({ q: 'סלמון', profile: { tier: 'free', restrictions: [], dislikes: [], people: 1 } });
  assert.ok(salmonHits.length >= 2);
  assert.ok(salmonHits.every((x) => x.searchBlob.includes('סלמון')));

  const entries = [
    { dish_id: 'shakshuka', favorite: true, rating: 5, note: 'חריף!', cooked_count: 3 },
    { dish_id: 'mex-chicken', favorite: true, rating: 3, note: '', cooked_count: 1 }
  ];
  const favs = CB.queryDishes({ tab: 'favorites', entries, sort: 'rating', profile: { tier: 'balanced', restrictions: [], dislikes: [], people: 1 } });
  assert.strictEqual(favs.length, 2);
  assert.strictEqual(favs[0].id, 'shakshuka');

  const fastHighProt = CB.queryDishes({ maxPrep: 15, minProtein: 30, sort: 'cost', profile: { tier: 'balanced', restrictions: [], dislikes: [], people: 1 } });
  assert.ok(fastHighProt.length >= 1);
  for (let i = 1; i < fastHighProt.length; i++) {
    assert.ok(fastHighProt[i].cost >= fastHighProt[i - 1].cost);
  }
  assert.strictEqual(Object.keys(D.DISHES).length, 55);
});
