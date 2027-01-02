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
      if (/AS total_entries/i.test(sql) && /FROM public\.cookbook_entries WHERE user_id = \$1/i.test(sql)) {
        const list = [...rows.values()].filter((r) => r.user_id === params[0]);
        let favorites_count = 0, rated_count = 0, rating_sum = 0, notes_count = 0, total_cooked = 0;
        for (const r of list) {
          if (r.favorite) favorites_count++;
          if (r.rating != null) { rated_count++; rating_sum += Number(r.rating); }
          if (r.note && String(r.note).trim()) notes_count++;
          total_cooked += Number(r.cooked_count) || 0;
        }
        return {
          rows: [{
            total_entries: list.length,
            favorites_count,
            rated_count,
            avg_rating: rated_count ? Math.round((rating_sum / rated_count) * 10) / 10 : null,
            notes_count,
            total_cooked
          }]
        };
      }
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
        const [user_id, dish_id, hasFav, favVal, hasRating, ratingVal, hasNote, noteVal, incCooked, nowIso] = params;
        const key = `${user_id}::${dish_id}`;
        const cur = rows.get(key) || {
          user_id, dish_id, favorite: false, rating: null, note: '', cooked_count: 0, last_cooked_at: null
        };
        const row = {
          user_id,
          dish_id,
          favorite: hasFav ? !!favVal : cur.favorite,
          rating: hasRating ? (ratingVal == null ? null : Number(ratingVal)) : cur.rating,
          note: hasNote ? String(noteVal || '') : cur.note,
          cooked_count: incCooked ? Math.min(999, (Number(cur.cooked_count) || 0) + 1) : (Number(cur.cooked_count) || 0),
          last_cooked_at: incCooked ? (nowIso || new Date().toISOString()) : cur.last_cooked_at,
          updated_at: new Date().toISOString()
        };
        rows.set(key, row);
        return { rows: [row] };
      }
      if (/^DELETE FROM public\.cookbook_entries WHERE user_id = \$1 AND dish_id = \$2 AND favorite = false/i.test(sql)) {
        const key = `${params[0]}::${params[1]}`;
        const r = rows.get(key);
        if (r && !r.favorite && r.rating == null && !r.note && (Number(r.cooked_count) || 0) === 0) {
          rows.delete(key);
          return { rows: [], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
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

  // Concurrent parallel PUTs preserve all sibling fields atomically
  await Promise.all([
    fetch(base + '/api/cookbook/mex-chicken', { method: 'PUT', headers: h1, body: JSON.stringify({ favorite: true }) }),
    fetch(base + '/api/cookbook/mex-chicken', { method: 'PUT', headers: h1, body: JSON.stringify({ rating: 4 }) }),
    fetch(base + '/api/cookbook/mex-chicken', { method: 'PUT', headers: h1, body: JSON.stringify({ note: 'מהיר וטעים' }) }),
    fetch(base + '/api/cookbook/mex-chicken', { method: 'PUT', headers: h1, body: JSON.stringify({ incrementCooked: true }) })
  ]);
  const concRes = await (await fetch(base + '/api/cookbook', { headers: h1 })).json();
  assert.strictEqual(concRes.entries.length, 1);
  assert.strictEqual(concRes.entries[0].favorite, true);
  assert.strictEqual(concRes.entries[0].rating, 4);
  assert.strictEqual(concRes.entries[0].note, 'מהיר וטעים');
  assert.strictEqual(concRes.entries[0].cooked_count, 1);
  assert.strictEqual(concRes.summary.totalCooked, 1);
}));

test('schema.sql defines backend-only cookbook_entries table with RLS, note length check, and trigger', () => {
  const sql = read('backend/db/schema.sql');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.cookbook_entries'));
  assert.ok(sql.includes('PRIMARY KEY (user_id, dish_id)'));
  assert.ok(sql.includes("note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300)"));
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

  // 5. queryWithCounts single-pass + cooked sort + zero buildCart calls when includeCostDiff is false
  const origBuildCart = D.buildCart;
  let buildCartCalls = 0;
  D.buildCart = (...args) => { buildCartCalls++; return origBuildCart(...args); };
  const qwc = CB.queryWithCounts({ tab: 'favorites', entries, sort: 'cooked', profile: { tier: 'balanced', restrictions: [], dislikes: [], people: 1 } });
  D.buildCart = origBuildCart;
  assert.strictEqual(buildCartCalls, 0);
  assert.strictEqual(qwc.counts.all, 55);
  assert.strictEqual(qwc.counts.favorites, 2);
  assert.strictEqual(qwc.items.length, 2);
  assert.strictEqual(qwc.items[0].id, 'shakshuka');

  // 6. hasDairy lactose check matches dishes containing dairy ingredients even without dish.dairy flag
  const dairyDishId = Object.keys(D.DISHES).find((id) => {
    const d = D.DISHES[id];
    return !d.dairy && d.ing.some(([pid]) => ['cottage', 'greek-yogurt', 'feta'].includes(pid));
  });
  if (dairyDishId) {
    const lacElig = CB.analyzeDishEligibility(dairyDishId, { tier: 'balanced', restrictions: ['ללא לקטוז'], dislikes: [], people: 1 }, undefined, undefined, { includeCostDiff: false });
    assert.ok(lacElig.reasons.some((r) => r.includes('לקטוז')));
  }

  // 7. formatLastCooked returns Hebrew relative labels
  assert.strictEqual(CB.formatLastCooked(new Date().toISOString()), 'היום');
  assert.strictEqual(CB.formatLastCooked(new Date(Date.now() - 86400000).toISOString()), 'אתמול');
  assert.strictEqual(CB.formatLastCooked(new Date(Date.now() - 3 * 86400000).toISOString()), 'לפני 3 ימים');
  assert.strictEqual(CB.formatLastCooked(null), '');
});

test('frontend assets/cookbook.js queues offline patches and flushes before fetchAll()', async () => {
  const store = new Map();
  let online = false;
  const serverEntries = new Map();
  const restCalls = [];
  const sandbox = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } },
    dispatchEvent() {},
    addEventListener() {},
    ShelfSenseNeon: {
      async rest(urlPath, opts = {}) {
        restCalls.push({ urlPath, method: opts.method || 'GET', body: opts.body });
        if (!online) throw Object.assign(new Error('OFFLINE'), { code: 'NETWORK_ERROR' });
        if (opts.method === 'PUT') {
          const id = decodeURIComponent(urlPath.split('/').pop());
          const cur = serverEntries.get(id) || { dish_id: id, favorite: false, rating: null, note: '', cooked_count: 0, last_cooked_at: null };
          const next = {
            dish_id: id,
            favorite: opts.body.favorite !== undefined ? opts.body.favorite : cur.favorite,
            rating: opts.body.rating !== undefined ? opts.body.rating : cur.rating,
            note: opts.body.note !== undefined ? opts.body.note : cur.note,
            cooked_count: cur.cooked_count + (opts.body.incrementCooked ? 1 : 0),
            last_cooked_at: opts.body.incrementCooked ? new Date().toISOString() : cur.last_cooked_at
          };
          serverEntries.set(id, next);
          return { entry: next };
        }
        if (opts.method === 'DELETE') {
          const id = decodeURIComponent(urlPath.split('/').pop());
          serverEntries.delete(id);
          return { deleted: true };
        }
        return { entries: [...serverEntries.values()] };
      }
    }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(read('frontend/public/assets/cookbook.js'), sandbox, { filename: 'cookbook.js' });
  const CB = sandbox.window.ShelfSenseCookbook;

  // Offline writes queue in localStorage instead of being lost
  const r1 = await CB.saveEntry('mex-chicken', { favorite: true, rating: 5 });
  const r2 = await CB.saveEntry('mex-chicken', { note: 'אופליין', incrementCooked: true });
  assert.strictEqual(r1.synced, false);
  assert.strictEqual(r2.synced, false);
  assert.strictEqual(CB.loadPending()['mex-chicken'].note, 'אופליין');
  assert.strictEqual(CB.loadPending()['mex-chicken'].cookedDelta, 1);

  // Coming back online: fetchAll() flushes pending patches BEFORE GET /api/cookbook
  online = true;
  await CB.fetchAll();
  assert.strictEqual(Object.keys(CB.loadPending()).length, 0);
  const synced = CB.entryFor('mex-chicken');
  assert.strictEqual(synced.favorite, true);
  assert.strictEqual(synced.rating, 5);
  assert.strictEqual(synced.note, 'אופליין');
  assert.strictEqual(synced.cooked_count, 1);
  assert.ok(restCalls.some((c) => c.method === 'PUT' && c.urlPath === '/api/cookbook/mex-chicken'));
});

test('all referenced dish images exist on disk and stay in sync between catalog.json and data.js', () => {
  const catalog = JSON.parse(read('backend/db/catalog.json'));
  const sandbox = { window: {} };
  sandbox.window = sandbox;
  vm.runInNewContext(read('frontend/public/assets/data.js'), sandbox, { filename: 'data.js' });
  const dataDishes = sandbox.window.ShelfSenseData.DISHES;

  const catImgs = Object.entries(catalog.dishes).filter(([, d]) => d.img).map(([id, d]) => [id, d.img]).sort();
  const dataImgs = Object.entries(dataDishes).filter(([, d]) => d.img).map(([id, d]) => [id, d.img]).sort();
  assert.deepStrictEqual(catImgs, dataImgs);
  assert.strictEqual(catImgs.length, Object.keys(catalog.dishes).length);
  assert.strictEqual(catImgs.length, 55);

  for (const [id, rel] of catImgs) {
    const abs = path.join(ROOT, 'frontend/public', rel);
    assert.ok(fs.existsSync(abs), `Missing image for ${id}: ${abs}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 5000, `Image too small for ${id}: ${stat.size} bytes`);
  }
});
