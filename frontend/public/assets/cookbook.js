/* ShelfSense — Personal Cookbook client (window.ShelfSenseCookbook).
 * Manages per-user favorites, 1-5 ratings, personal notes, and cook counter (/api/cookbook)
 * with per-account localStorage caching, serialized per-dish write queue, offline pending
 * sync, single-pass catalog search/filter/sort, and ShelfSense-compliant weekly slot assignment.
 */
(function () {
  const TYPE_LABELS = {
    anchor: 'ארוחת עוגן',
    quick: 'ארוחה מהירה',
    breakfast: 'ארוחת בוקר',
    backup: 'גיבוי מהמזווה'
  };
  const DIET_LABELS = {
    meat: 'בשרי',
    fish: 'דגים',
    veg: 'צמחוני',
    vegan: 'טבעוני'
  };
  const TIER_LABELS = {
    saver: 'חסכוני',
    balanced: 'מאוזן',
    free: 'חופשי'
  };
  const MAX_NOTE_LEN = 300;
  const MAX_COOKED = 999;

  const cleanText = (v, maxLen) =>
    String(v == null ? '' : v).replace(/[\u0000-\u001F<>]/g, '').trim().slice(0, maxLen);

  function accountSuffix() {
    try {
      const s = JSON.parse(localStorage.getItem('shelfsense_session'));
      return s && s.email ? ':' + s.email : '';
    } catch (e) {
      return '';
    }
  }

  const cacheKey = () => 'shelfsense_cookbook_cache' + accountSuffix();
  const pendingKey = () => 'shelfsense_cookbook_pending' + accountSuffix();

  function normalizeEntry(dishId, raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const ratingNum = src.rating == null ? null : Number(src.rating);
    const rating = Number.isInteger(ratingNum) && ratingNum >= 1 && ratingNum <= 5 ? ratingNum : null;
    return {
      dish_id: String(dishId || src.dish_id || ''),
      favorite: !!src.favorite,
      rating,
      note: cleanText(src.note || '', MAX_NOTE_LEN),
      cooked_count: Math.max(0, Math.min(MAX_COOKED, Math.round(Number(src.cooked_count) || 0))),
      last_cooked_at: src.last_cooked_at || null,
      updated_at: src.updated_at || null
    };
  }

  function isEmptyEntry(e) {
    return !e || (!e.favorite && e.rating == null && !e.note && (!e.cooked_count || e.cooked_count <= 0));
  }

  function entriesEqual(a, b) {
    if (a === b) return true;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    const byId = new Map();
    for (let i = 0; i < a.length; i++) byId.set(a[i].dish_id, a[i]);
    for (let i = 0; i < b.length; i++) {
      const x = byId.get(b[i].dish_id);
      const y = b[i];
      if (!x) return false;
      if (
        x.favorite !== y.favorite ||
        x.rating !== y.rating ||
        x.note !== y.note ||
        x.cooked_count !== y.cooked_count ||
        (x.last_cooked_at || null) !== (y.last_cooked_at || null)
      ) return false;
    }
    return true;
  }

  function computeSummary(entries) {
    const list = Array.isArray(entries) ? entries : [];
    let favoritesCount = 0;
    let ratedCount = 0;
    let ratingSum = 0;
    let notesCount = 0;
    let totalCooked = 0;

    list.forEach((e) => {
      if (e.favorite) favoritesCount++;
      if (e.rating != null && e.rating >= 1 && e.rating <= 5) {
        ratedCount++;
        ratingSum += Number(e.rating);
      }
      if (e.note && String(e.note).trim()) notesCount++;
      totalCooked += Math.max(0, Number(e.cooked_count) || 0);
    });

    return {
      totalEntries: list.length,
      favoritesCount,
      ratedCount,
      avgRating: ratedCount ? Math.round((ratingSum / ratedCount) * 10) / 10 : null,
      notesCount,
      totalCooked
    };
  }

  function formatLastCooked(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startThat = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const days = Math.round((startToday - startThat) / 86400000);
    if (days <= 0) return 'היום';
    if (days === 1) return 'אתמול';
    if (days < 14) return `לפני ${days} ימים`;
    try {
      return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'short' });
    } catch (e) {
      return `${d.getDate()}.${d.getMonth() + 1}`;
    }
  }

  function loadCache() {
    try {
      const parsed = JSON.parse(localStorage.getItem(cacheKey()));
      if (parsed && Array.isArray(parsed.entries)) {
        const entries = parsed.entries.map((e) => normalizeEntry(e.dish_id, e)).filter((e) => e.dish_id && !isEmptyEntry(e));
        return { entries, summary: computeSummary(entries), syncedAt: parsed.syncedAt || 0 };
      }
    } catch (e) { /* storage unavailable */ }
    const empty = [];
    return { entries: empty, summary: computeSummary(empty), syncedAt: 0 };
  }

  function saveCache(entries, syncedAt, opts) {
    const clean = (Array.isArray(entries) ? entries : [])
      .map((e) => normalizeEntry(e.dish_id, e))
      .filter((e) => e.dish_id && !isEmptyEntry(e));
    const silentIfSame = !!(opts && opts.silentIfSame);
    const prev = silentIfSame ? loadCache().entries : null;
    const payload = {
      entries: clean,
      summary: computeSummary(clean),
      syncedAt: syncedAt !== undefined ? syncedAt : Date.now()
    };
    try { localStorage.setItem(cacheKey(), JSON.stringify(payload)); } catch (e) { /* ignore */ }
    if (!silentIfSame || !entriesEqual(prev, clean)) {
      try {
        window.dispatchEvent(new CustomEvent('shelfsense:cookbook', { detail: payload }));
      } catch (e) { /* ignore */ }
    }
    return payload;
  }

  // ---------- Offline pending queue ----------
  function loadPending() {
    try {
      const raw = JSON.parse(localStorage.getItem(pendingKey()));
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch (e) {
      return {};
    }
  }

  function savePending(map) {
    try {
      if (!map || !Object.keys(map).length) localStorage.removeItem(pendingKey());
      else localStorage.setItem(pendingKey(), JSON.stringify(map));
    } catch (e) { /* ignore */ }
  }

  function recordPendingPatch(dishId, patch) {
    const map = loadPending();
    const cur = map[dishId] && !map[dishId].deleted ? Object.assign({}, map[dishId]) : {};
    if (patch.favorite !== undefined) cur.favorite = !!patch.favorite;
    if (patch.rating !== undefined) cur.rating = patch.rating === null ? null : Number(patch.rating);
    if (patch.note !== undefined) cur.note = cleanText(patch.note, MAX_NOTE_LEN);
    if (patch.incrementCooked) cur.cookedDelta = (Number(cur.cookedDelta) || 0) + 1;
    delete cur.deleted;
    map[dishId] = cur;
    savePending(map);
  }

  function recordPendingDelete(dishId) {
    const map = loadPending();
    map[dishId] = { deleted: true };
    savePending(map);
  }

  function clearPendingDish(dishId) {
    const map = loadPending();
    if (map[dishId]) {
      delete map[dishId];
      savePending(map);
    }
  }

  // Per-dish promise serialization + sequence numbers prevent out-of-order responses or flicker
  const pendingByDish = new Map();
  const opSeqByDish = new Map();
  function nextDishSeq(dishId) {
    const seq = (opSeqByDish.get(dishId) || 0) + 1;
    opSeqByDish.set(dishId, seq);
    return seq;
  }
  function enqueueDishOp(dishId, task) {
    const prev = pendingByDish.get(dishId) || Promise.resolve();
    const next = prev.catch(() => {}).then(task);
    pendingByDish.set(dishId, next);
    next.finally(() => {
      if (pendingByDish.get(dishId) === next) pendingByDish.delete(dishId);
    });
    return next;
  }

  function entryFor(dishId) {
    const cache = loadCache();
    return cache.entries.find((e) => e.dish_id === dishId) || normalizeEntry(dishId, {});
  }

  function getSummary() {
    return loadCache().summary;
  }

  function neonRest(path, opts) {
    const N = window.ShelfSenseNeon;
    if (!N || !N.rest) {
      return Promise.reject(Object.assign(new Error('API_UNAVAILABLE'), { code: 'API_UNAVAILABLE' }));
    }
    return N.rest(path, opts);
  }

  let flushPromise = null;
  async function flushPending() {
    if (flushPromise) return flushPromise;
    flushPromise = (async () => {
      const ids = Object.keys(loadPending());
      if (!ids.length) return { flushed: 0, remaining: 0 };
      let flushed = 0;
      for (const dishId of ids) {
        const snapshot = loadPending()[dishId];
        if (!snapshot) continue;
        try {
          if (snapshot.deleted) {
            await neonRest('/api/cookbook/' + encodeURIComponent(dishId), { method: 'DELETE' });
          } else {
            const fieldPatch = {};
            if (snapshot.favorite !== undefined) fieldPatch.favorite = !!snapshot.favorite;
            if (snapshot.rating !== undefined) fieldPatch.rating = snapshot.rating === null ? null : Number(snapshot.rating);
            if (snapshot.note !== undefined) fieldPatch.note = cleanText(snapshot.note, MAX_NOTE_LEN);
            let delta = Math.max(0, Math.round(Number(snapshot.cookedDelta) || 0));
            const hasFields = Object.keys(fieldPatch).length > 0;
            if (hasFields) {
              const firstBody = delta > 0 ? Object.assign({}, fieldPatch, { incrementCooked: true }) : fieldPatch;
              if (delta > 0) delta -= 1;
              await neonRest('/api/cookbook/' + encodeURIComponent(dishId), { method: 'PUT', body: firstBody });
            }
            while (delta > 0) {
              await neonRest('/api/cookbook/' + encodeURIComponent(dishId), { method: 'PUT', body: { incrementCooked: true } });
              delta -= 1;
            }
          }
          clearPendingDish(dishId);
          flushed++;
        } catch (err) {
          // Stop early on offline/network errors; keep remaining queue intact
          if (err && (err.code === 'API_UNAVAILABLE' || !err.status)) break;
        }
      }
      return { flushed, remaining: Object.keys(loadPending()).length };
    })();
    try {
      return await flushPromise;
    } finally {
      flushPromise = null;
    }
  }

  async function fetchAll() {
    await flushPending().catch(() => {});
    const res = await neonRest('/api/cookbook');
    const fetched = res && Array.isArray(res.entries) ? res.entries : [];
    const pending = loadPending();
    const pendingIds = Object.keys(pending);
    if (!pendingIds.length) {
      return saveCache(fetched, Date.now(), { silentIfSame: true });
    }
    // Preserve any local offline changes that haven't synced yet
    const localEntries = loadCache().entries;
    const merged = fetched.filter((e) => !pending[e.dish_id]);
    pendingIds.forEach((id) => {
      if (pending[id].deleted) return;
      const local = localEntries.find((e) => e.dish_id === id);
      if (local && !isEmptyEntry(local)) merged.unshift(local);
    });
    return saveCache(merged, Date.now(), { silentIfSame: true });
  }

  function upsertLocalEntry(dishId, patch) {
    const cache = loadCache();
    const cur = cache.entries.find((e) => e.dish_id === dishId) || normalizeEntry(dishId, {});
    const next = normalizeEntry(dishId, {
      favorite: patch.favorite !== undefined ? patch.favorite : cur.favorite,
      rating: patch.rating !== undefined ? patch.rating : cur.rating,
      note: patch.note !== undefined ? patch.note : cur.note,
      cooked_count: patch.incrementCooked ? Math.min(MAX_COOKED, cur.cooked_count + 1) : cur.cooked_count,
      last_cooked_at: patch.incrementCooked ? new Date().toISOString() : cur.last_cooked_at,
      updated_at: new Date().toISOString()
    });
    const rest = cache.entries.filter((e) => e.dish_id !== dishId);
    if (!isEmptyEntry(next)) rest.unshift(next);
    return { payload: saveCache(rest, cache.syncedAt), entry: isEmptyEntry(next) ? null : next };
  }

  function saveEntry(dishId, patch) {
    if (!dishId) return Promise.resolve({ ok: false, error: 'INVALID_DISH_ID' });
    const safePatch = {};
    if (patch.favorite !== undefined) safePatch.favorite = !!patch.favorite;
    if (patch.rating !== undefined) safePatch.rating = patch.rating === null ? null : Number(patch.rating);
    if (patch.note !== undefined) safePatch.note = cleanText(patch.note, MAX_NOTE_LEN);
    if (patch.incrementCooked !== undefined) safePatch.incrementCooked = !!patch.incrementCooked;

    // Optimistic local update so UI reacts immediately
    const seq = nextDishSeq(dishId);
    const local = upsertLocalEntry(dishId, safePatch);

    return enqueueDishOp(dishId, async () => {
      try {
        const res = await neonRest('/api/cookbook/' + encodeURIComponent(dishId), {
          method: 'PUT',
          body: safePatch
        });
        clearPendingDish(dishId);
        // Only apply server row to local cache when no newer local mutation for this dish is queued
        if (opSeqByDish.get(dishId) === seq && !loadPending()[dishId]) {
          const cache = loadCache();
          const rest = cache.entries.filter((e) => e.dish_id !== dishId);
          if (res && res.entry && !res.deleted) rest.unshift(normalizeEntry(dishId, res.entry));
          const payload = saveCache(rest, Date.now(), { silentIfSame: true });
          return { ok: true, synced: true, entry: (res && res.entry) || null, summary: payload.summary };
        }
        return { ok: true, synced: true, entry: (res && res.entry) || null, summary: loadCache().summary };
      } catch (err) {
        recordPendingPatch(dishId, safePatch);
        return { ok: true, synced: false, entry: local.entry, summary: local.payload.summary, error: err && err.code };
      }
    });
  }

  function toggleFavorite(dishId) {
    const cur = entryFor(dishId);
    return saveEntry(dishId, { favorite: !cur.favorite });
  }

  function setRating(dishId, rating) {
    const cur = entryFor(dishId);
    const next = rating === cur.rating ? null : rating;
    return saveEntry(dishId, { rating: next });
  }

  function setNote(dishId, note) {
    return saveEntry(dishId, { note });
  }

  function recordCooked(dishId) {
    return saveEntry(dishId, { incrementCooked: true });
  }

  function deleteEntry(dishId) {
    if (!dishId) return Promise.resolve({ ok: false, error: 'INVALID_DISH_ID' });
    const seq = nextDishSeq(dishId);
    const cache = loadCache();
    const rest = cache.entries.filter((e) => e.dish_id !== dishId);
    const localPayload = saveCache(rest, cache.syncedAt);

    return enqueueDishOp(dishId, async () => {
      try {
        await neonRest('/api/cookbook/' + encodeURIComponent(dishId), { method: 'DELETE' });
        clearPendingDish(dishId);
        if (opSeqByDish.get(dishId) === seq && !loadPending()[dishId]) {
          const payload = saveCache(loadCache().entries.filter((e) => e.dish_id !== dishId), Date.now(), { silentIfSame: true });
          return { ok: true, synced: true, summary: payload.summary };
        }
        return { ok: true, synced: true, summary: loadCache().summary };
      } catch (err) {
        recordPendingDelete(dishId);
        return { ok: true, synced: false, summary: localPayload.summary, error: err && err.code };
      }
    });
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', () => {
      flushPending().then((r) => {
        if (r && r.flushed > 0) fetchAll().catch(() => {});
      }).catch(() => {});
    });
  }

  // ---------- Catalog, Cost & ShelfSense Rule Engine ----------
  function servingCost(dishId, profile, store) {
    const D = window.ShelfSenseData;
    const SS = window.ShelfSense;
    if (!D || !D.DISHES[dishId]) return 0;
    const prof = profile || (SS ? SS.loadProfile() : { tier: 'balanced' });
    const activeStore = store || (SS ? SS.loadCart().store : 'רמי לוי');
    const dish = D.dishFor(dishId, prof);
    if (!dish) return 0;
    const sum = dish.ing.reduce((acc, [pid, q]) => {
      const p = D.PRODUCTS[pid];
      if (!p || !q) return acc;
      return acc + (q / p.pack) * D.price(pid, D.defaultBrandIndex(pid, prof.tier), activeStore);
    }, 0);
    return Math.round(sum * 100) / 100;
  }

  function dietMismatchReasons(dish, restrictions) {
    const r = Array.isArray(restrictions) ? restrictions : [];
    const D = window.ShelfSenseData;
    const reasons = [];
    if (!D || !dish) return reasons;
    const dairyProducts = ['cottage', 'greek-yogurt', 'feta'];
    const hasDairy = !!dish.dairy || dish.ing.some(([p]) => dairyProducts.includes(p));
    if (r.includes('כשר') && dish.diet === 'meat' && hasDairy) {
      reasons.push('כוללת שילוב של בשר/עוף וחלב (הגבלת כשרות)');
    }
    if (r.includes('טבעוני') && dish.diet !== 'vegan') {
      reasons.push('אינה טבעונית (' + (DIET_LABELS[dish.diet] || dish.diet) + ')');
    }
    if (r.includes('צמחוני') && !['veg', 'vegan'].includes(dish.diet)) {
      reasons.push('אינה צמחונית (' + (DIET_LABELS[dish.diet] || dish.diet) + ')');
    }
    if (r.includes('ללא גלוטן') && dish.gluten && !D.dietOk(dish, ['ללא גלוטן'])) {
      reasons.push('מכילה רכיבי גלוטן ללא תחליף ישיר בקטלוג');
    }
    if (r.includes('ללא לקטוז') && hasDairy) {
      reasons.push('מכילה מוצרי חלב/לקטוז');
    }
    return reasons;
  }

  function buildSlotCandidatesMap(D, profile) {
    const map = {};
    Object.keys(D.SLOTS).forEach((slot) => {
      map[slot] = new Set(D.slotCandidates(slot, profile));
    });
    return map;
  }

  function analyzeDishEligibility(dishId, profile, menu, cartState, opts) {
    const D = window.ShelfSenseData;
    const SS = window.ShelfSense;
    if (!D || !D.DISHES[dishId]) {
      return { dishId, eligible: false, eligibleSlots: [], assignedSlots: [], reasons: ['המנה לא נמצאה בקטלוג.'] };
    }
    const o = opts && typeof opts === 'object' ? opts : {};
    const includeCostDiff = o.includeCostDiff !== false;
    const slotCandidatesMap = o.slotCandidatesMap || null;

    const prof = profile || (SS ? SS.loadProfile() : { tier: 'balanced', restrictions: [], dislikes: [], people: 1 });
    const rawDish = D.DISHES[dishId];
    const adaptedDish = D.dishFor(dishId, prof);
    const activeCart = cartState || (SS ? SS.loadCart() : { store: 'רמי לוי' });
    const activeMenu = menu || D.buildMenu(prof, SS ? SS.loadMenu() : {});
    const beforeTotal = includeCostDiff ? D.buildCart(prof, activeMenu, activeCart).total : null;

    const assignedSlots = Object.keys(D.SLOTS).filter((slot) => activeMenu[slot] === dishId);
    const eligibleSlots = [];

    Object.keys(D.SLOTS).forEach((slot) => {
      const slotDef = D.SLOTS[slot];
      if (slotDef.type !== rawDish.type) return;
      const isValid = slotCandidatesMap && slotCandidatesMap[slot]
        ? slotCandidatesMap[slot].has(dishId)
        : D.slotCandidates(slot, prof).includes(dishId);
      if (!isValid) return;

      const t = slotDef.target;
      let costDiff = null;
      if (includeCostDiff) {
        const nextMenu = Object.assign({}, activeMenu, { [slot]: dishId });
        const afterTotal = D.buildCart(prof, nextMenu, activeCart).total;
        costDiff = Math.round((afterTotal - beforeTotal) * 100) / 100;
      }
      const currentDishId = activeMenu[slot] || null;
      const currentDish = currentDishId ? D.dishFor(currentDishId, prof) : null;

      eligibleSlots.push({
        slot,
        label: slotDef.label,
        days: slotDef.days || '',
        servings: slotDef.servings,
        alreadyAssigned: currentDishId === dishId,
        currentDishId,
        currentDishName: currentDish ? currentDish.name : 'ללא מנה',
        kcalDiff: (rawDish.kcal - t.kcal) / t.kcal,
        proteinDiff: (rawDish.protein - t.protein) / t.protein,
        costDiff,
        adaptedKcal: adaptedDish.kcal,
        adaptedProtein: adaptedDish.protein
      });
    });

    const reasons = [];
    if (!eligibleSlots.length) {
      if (!rawDish.tiers.includes(prof.tier)) {
        const tierNames = rawDish.tiers.map((t) => TIER_LABELS[t] || t).join(' / ');
        reasons.push(`מיועדת לפרופיל תקציב ${tierNames} (הפרופיל שלך: ${TIER_LABELS[prof.tier] || prof.tier})`);
      }
      dietMismatchReasons(rawDish, prof.restrictions).forEach((r) => reasons.push(r));
      const blocked = D.adapt(rawDish, prof).blocked;
      if (blocked) reasons.push(`מכילה רכיב מרכזי שסימנת כשנוא: ${blocked}`);

      const matchingTypeSlots = Object.keys(D.SLOTS).filter((slot) => D.SLOTS[slot].type === rawDish.type);
      const fitsAnyMacroWindow = matchingTypeSlots.some((slot) => {
        const t = D.SLOTS[slot].target;
        return Math.abs((rawDish.kcal - t.kcal) / t.kcal) <= D.KCAL_TOL &&
          Math.abs((rawDish.protein - t.protein) / t.protein) <= D.PROTEIN_TOL;
      });
      if (!fitsAnyMacroWindow) {
        reasons.push(`מחוץ לחלון הדיוק (±5% קלוריות / ±10% חלבון) של סלוט ${TYPE_LABELS[rawDish.type] || rawDish.type}`);
      }
    }

    return {
      dishId,
      eligible: eligibleSlots.length > 0,
      eligibleSlots,
      assignedSlots,
      reasons
    };
  }

  function assignToSlot(dishId, slot) {
    const D = window.ShelfSenseData;
    const SS = window.ShelfSense;
    if (!D || !SS || !D.SLOTS[slot] || !D.DISHES[dishId]) {
      return { ok: false, error: 'INVALID_SLOT' };
    }
    const profile = SS.loadProfile();
    const valid = D.slotCandidates(slot, profile);
    if (!valid.includes(dishId)) {
      return { ok: false, error: 'NOT_ELIGIBLE' };
    }

    const prevOverrides = Object.assign({}, SS.loadMenu());
    const prevMenu = D.buildMenu(profile, prevOverrides);
    const cartState = SS.loadCart();
    const beforeTotal = D.buildCart(profile, prevMenu, cartState).total;
    const prevDishId = prevMenu[slot] || null;

    const nextOverrides = Object.assign({}, prevOverrides, { [slot]: dishId });
    const nextMenu = D.buildMenu(profile, nextOverrides);
    const afterTotal = D.buildCart(profile, nextMenu, cartState).total;
    const costDiff = Math.round((afterTotal - beforeTotal) * 100) / 100;

    SS.saveMenu(nextOverrides);
    return {
      ok: true,
      slot,
      slotLabel: D.SLOTS[slot].label,
      prevDishId,
      dishName: D.dishFor(dishId, profile).name,
      costDiff,
      undo() {
        SS.saveMenu(prevOverrides);
      }
    };
  }

  function queryWithCounts(opts) {
    const D = window.ShelfSenseData;
    const SS = window.ShelfSense;
    if (!D) return { items: [], counts: { all: 0, favorites: 0, eligible: 0, in_menu: 0 } };
    const o = opts && typeof opts === 'object' ? opts : {};
    const profile = o.profile || (SS ? SS.loadProfile() : { tier: 'balanced', restrictions: [], dislikes: [], people: 1 });
    const cartState = o.cartState || (SS ? SS.loadCart() : { store: 'רמי לוי' });
    const overrides = o.overrides !== undefined ? o.overrides : (SS ? SS.loadMenu() : {});
    const activeMenu = o.menu || D.buildMenu(profile, overrides);
    const entriesList = Array.isArray(o.entries) ? o.entries : loadCache().entries;
    const entriesById = {};
    entriesList.forEach((e) => { entriesById[e.dish_id] = normalizeEntry(e.dish_id, e); });

    const slotCandidatesMap = buildSlotCandidatesMap(D, profile);

    const q = String(o.q || '').trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const tab = o.tab || 'all';
    const typeFilter = o.type || 'all';
    const dietFilter = o.diet || 'all';
    const tierFilter = o.tier || 'all';
    const maxPrep = Number(o.maxPrep) || 0;
    const minProtein = Number(o.minProtein) || 0;
    const onlyNotes = !!o.onlyNotes;
    const onlyGf = !!o.onlyGf;
    const sortBy = o.sort || 'fit';

    const counts = { all: 0, favorites: 0, eligible: 0, in_menu: 0 };
    const items = Object.keys(D.DISHES).map((id) => {
      const rawDish = D.DISHES[id];
      const dish = D.dishFor(id, profile) || rawDish;
      const entry = entriesById[id] || normalizeEntry(id, {});
      const eligibility = analyzeDishEligibility(id, profile, activeMenu, cartState, {
        includeCostDiff: false,
        slotCandidatesMap
      });
      const cost = servingCost(id, profile, cartState.store);
      const ingNames = dish.ing.map(([pid]) => (D.PRODUCTS[pid] ? D.PRODUCTS[pid].name : '')).join(' ');
      const searchBlob = [dish.name, dish.desc, (rawDish.tags || []).join(' '), ingNames, DIET_LABELS[rawDish.diet] || '', TYPE_LABELS[rawDish.type] || '']
        .join(' ')
        .toLowerCase();
      counts.all++;
      if (entry.favorite) counts.favorites++;
      if (eligibility.eligible) counts.eligible++;
      if (eligibility.assignedSlots.length > 0) counts.in_menu++;
      return {
        id,
        dish,
        rawDish,
        cost,
        entry,
        eligibility,
        inMenuSlots: eligibility.assignedSlots,
        isGfCompatible: !rawDish.gluten || D.dietOk(rawDish, ['ללא גלוטן']),
        searchBlob
      };
    });

    const filtered = items.filter((item) => {
      if (tab === 'favorites' && !item.entry.favorite) return false;
      if (tab === 'eligible' && !item.eligibility.eligible) return false;
      if (tab === 'in_menu' && !item.inMenuSlots.length) return false;
      if (typeFilter !== 'all' && item.rawDish.type !== typeFilter) return false;
      if (dietFilter !== 'all' && item.rawDish.diet !== dietFilter) return false;
      if (tierFilter !== 'all' && !item.rawDish.tiers.includes(tierFilter)) return false;
      if (maxPrep > 0 && item.rawDish.prep > maxPrep) return false;
      if (minProtein > 0 && item.dish.protein < minProtein) return false;
      if (onlyNotes && !item.entry.note) return false;
      if (onlyGf && !item.isGfCompatible) return false;
      if (tokens.length && !tokens.every((t) => item.searchBlob.includes(t))) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'cost') return a.cost - b.cost || b.dish.protein - a.dish.protein;
      if (sortBy === 'protein') return b.dish.protein - a.dish.protein || a.dish.kcal - b.dish.kcal;
      if (sortBy === 'kcal') return a.dish.kcal - b.dish.kcal || b.dish.protein - a.dish.protein;
      if (sortBy === 'prep') return a.rawDish.prep - b.rawDish.prep || a.cost - b.cost;
      if (sortBy === 'cooked') {
        const ca = a.entry.cooked_count || 0;
        const cb = b.entry.cooked_count || 0;
        if (cb !== ca) return cb - ca;
        const la = a.entry.last_cooked_at || '';
        const lb = b.entry.last_cooked_at || '';
        if (lb !== la) return lb.localeCompare(la);
        const ra = a.entry.rating || 0;
        const rb = b.entry.rating || 0;
        if (rb !== ra) return rb - ra;
        return a.dish.name.localeCompare(b.dish.name, 'he');
      }
      if (sortBy === 'rating') {
        const ra = a.entry.rating || 0;
        const rb = b.entry.rating || 0;
        if (rb !== ra) return rb - ra;
        if (a.entry.favorite !== b.entry.favorite) return a.entry.favorite ? -1 : 1;
        return a.dish.name.localeCompare(b.dish.name, 'he');
      }
      // Default 'fit': in-menu first -> favorites -> eligible -> dish image -> Hebrew name
      if (!!b.inMenuSlots.length !== !!a.inMenuSlots.length) return b.inMenuSlots.length - a.inMenuSlots.length;
      if (b.entry.favorite !== a.entry.favorite) return (b.entry.favorite ? 1 : 0) - (a.entry.favorite ? 1 : 0);
      if (b.eligibility.eligible !== a.eligibility.eligible) return (b.eligibility.eligible ? 1 : 0) - (a.eligibility.eligible ? 1 : 0);
      if (!!b.dish.img !== !!a.dish.img) return (b.dish.img ? 1 : 0) - (a.dish.img ? 1 : 0);
      return a.dish.name.localeCompare(b.dish.name, 'he');
    });

    return { items: filtered, counts };
  }

  function queryDishes(opts) {
    return queryWithCounts(opts).items;
  }

  window.ShelfSenseCookbook = {
    TYPE_LABELS,
    DIET_LABELS,
    TIER_LABELS,
    MAX_NOTE_LEN,
    computeSummary,
    formatLastCooked,
    loadCache,
    loadPending,
    flushPending,
    entryFor,
    getSummary,
    fetchAll,
    saveEntry,
    toggleFavorite,
    setRating,
    setNote,
    recordCooked,
    deleteEntry,
    servingCost,
    analyzeDishEligibility,
    assignToSlot,
    queryWithCounts,
    queryDishes
  };
})();
