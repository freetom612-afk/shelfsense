/* ShelfSense — Personal Cookbook client (window.ShelfSenseCookbook).
 * Manages per-user favorites, 1-5 ratings, personal notes, and cook counter (/api/cookbook)
 * with per-account localStorage caching, plus dish catalog search/filter/sort and
 * ShelfSense-compliant weekly slot assignment.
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

  function cacheKey() {
    try {
      const s = JSON.parse(localStorage.getItem('shelfsense_session'));
      return 'shelfsense_cookbook_cache' + (s && s.email ? ':' + s.email : '');
    } catch (e) {
      return 'shelfsense_cookbook_cache';
    }
  }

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

  function saveCache(entries, syncedAt) {
    const clean = (Array.isArray(entries) ? entries : [])
      .map((e) => normalizeEntry(e.dish_id, e))
      .filter((e) => e.dish_id && !isEmptyEntry(e));
    const payload = {
      entries: clean,
      summary: computeSummary(clean),
      syncedAt: syncedAt !== undefined ? syncedAt : Date.now()
    };
    try { localStorage.setItem(cacheKey(), JSON.stringify(payload)); } catch (e) { /* ignore */ }
    try {
      window.dispatchEvent(new CustomEvent('shelfsense:cookbook', { detail: payload }));
    } catch (e) { /* ignore */ }
    return payload;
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

  async function fetchAll() {
    const res = await neonRest('/api/cookbook');
    const entries = res && Array.isArray(res.entries) ? res.entries : [];
    return saveCache(entries, Date.now());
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

  async function saveEntry(dishId, patch) {
    if (!dishId) return { ok: false, error: 'INVALID_DISH_ID' };
    const safePatch = {};
    if (patch.favorite !== undefined) safePatch.favorite = !!patch.favorite;
    if (patch.rating !== undefined) safePatch.rating = patch.rating === null ? null : Number(patch.rating);
    if (patch.note !== undefined) safePatch.note = cleanText(patch.note, MAX_NOTE_LEN);
    if (patch.incrementCooked !== undefined) safePatch.incrementCooked = !!patch.incrementCooked;

    // Optimistic local update so UI reacts immediately
    const local = upsertLocalEntry(dishId, safePatch);
    try {
      const res = await neonRest('/api/cookbook/' + encodeURIComponent(dishId), {
        method: 'PUT',
        body: safePatch
      });
      const cache = loadCache();
      const rest = cache.entries.filter((e) => e.dish_id !== dishId);
      if (res && res.entry && !res.deleted) rest.unshift(normalizeEntry(dishId, res.entry));
      const payload = saveCache(rest, Date.now());
      return { ok: true, synced: true, entry: (res && res.entry) || null, summary: payload.summary };
    } catch (err) {
      return { ok: true, synced: false, entry: local.entry, summary: local.payload.summary, error: err && err.code };
    }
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

  async function deleteEntry(dishId) {
    if (!dishId) return { ok: false, error: 'INVALID_DISH_ID' };
    const cache = loadCache();
    const rest = cache.entries.filter((e) => e.dish_id !== dishId);
    const localPayload = saveCache(rest, cache.syncedAt);
    try {
      await neonRest('/api/cookbook/' + encodeURIComponent(dishId), { method: 'DELETE' });
      const payload = saveCache(rest, Date.now());
      return { ok: true, synced: true, summary: payload.summary };
    } catch (err) {
      return { ok: true, synced: false, summary: localPayload.summary, error: err && err.code };
    }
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
    if (r.includes('ללא לקטוז') && dish.dairy) {
      reasons.push('מכילה מוצרי חלב/לקטוז');
    }
    return reasons;
  }

  function analyzeDishEligibility(dishId, profile, menu, cartState) {
    const D = window.ShelfSenseData;
    const SS = window.ShelfSense;
    if (!D || !D.DISHES[dishId]) {
      return { dishId, eligible: false, eligibleSlots: [], assignedSlots: [], reasons: ['המנה לא נמצאה בקטלוג.'] };
    }
    const prof = profile || (SS ? SS.loadProfile() : { tier: 'balanced', restrictions: [], dislikes: [], people: 1 });
    const rawDish = D.DISHES[dishId];
    const adaptedDish = D.dishFor(dishId, prof);
    const activeCart = cartState || (SS ? SS.loadCart() : { store: 'רמי לוי' });
    const activeMenu = menu || D.buildMenu(prof, SS ? SS.loadMenu() : {});
    const beforeTotal = D.buildCart(prof, activeMenu, activeCart).total;

    const assignedSlots = Object.keys(D.SLOTS).filter((slot) => activeMenu[slot] === dishId);
    const eligibleSlots = [];

    Object.keys(D.SLOTS).forEach((slot) => {
      const slotDef = D.SLOTS[slot];
      if (slotDef.type !== rawDish.type) return;
      const valid = D.slotCandidates(slot, prof);
      if (!valid.includes(dishId)) return;

      const t = slotDef.target;
      const nextMenu = Object.assign({}, activeMenu, { [slot]: dishId });
      const afterTotal = D.buildCart(prof, nextMenu, activeCart).total;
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
        costDiff: Math.round((afterTotal - beforeTotal) * 100) / 100,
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

  function queryDishes(opts) {
    const D = window.ShelfSenseData;
    const SS = window.ShelfSense;
    if (!D) return [];
    const o = opts && typeof opts === 'object' ? opts : {};
    const profile = o.profile || (SS ? SS.loadProfile() : { tier: 'balanced', restrictions: [], dislikes: [], people: 1 });
    const cartState = o.cartState || (SS ? SS.loadCart() : { store: 'רמי לוי' });
    const overrides = o.overrides !== undefined ? o.overrides : (SS ? SS.loadMenu() : {});
    const activeMenu = o.menu || D.buildMenu(profile, overrides);
    const entriesList = Array.isArray(o.entries) ? o.entries : loadCache().entries;
    const entriesById = {};
    entriesList.forEach((e) => { entriesById[e.dish_id] = normalizeEntry(e.dish_id, e); });

    const q = String(o.q || '').trim().toLowerCase();
    const tab = o.tab || 'all';
    const typeFilter = o.type || 'all';
    const dietFilter = o.diet || 'all';
    const tierFilter = o.tier || 'all';
    const maxPrep = Number(o.maxPrep) || 0;
    const minProtein = Number(o.minProtein) || 0;
    const onlyNotes = !!o.onlyNotes;
    const onlyGf = !!o.onlyGf;
    const sortBy = o.sort || 'fit';

    const items = Object.keys(D.DISHES).map((id) => {
      const rawDish = D.DISHES[id];
      const dish = D.dishFor(id, profile) || rawDish;
      const entry = entriesById[id] || normalizeEntry(id, {});
      const eligibility = analyzeDishEligibility(id, profile, activeMenu, cartState);
      const cost = servingCost(id, profile, cartState.store);
      const ingNames = dish.ing.map(([pid]) => (D.PRODUCTS[pid] ? D.PRODUCTS[pid].name : '')).join(' ');
      const searchBlob = [dish.name, dish.desc, (rawDish.tags || []).join(' '), ingNames, DIET_LABELS[rawDish.diet] || '', TYPE_LABELS[rawDish.type] || '']
        .join(' ')
        .toLowerCase();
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
      if (q) {
        const tokens = q.split(/\s+/).filter(Boolean);
        if (!tokens.every((t) => item.searchBlob.includes(t))) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'cost') return a.cost - b.cost || b.dish.protein - a.dish.protein;
      if (sortBy === 'protein') return b.dish.protein - a.dish.protein || a.dish.kcal - b.dish.kcal;
      if (sortBy === 'kcal') return a.dish.kcal - b.dish.kcal || b.dish.protein - a.dish.protein;
      if (sortBy === 'prep') return a.rawDish.prep - b.rawDish.prep || a.cost - b.cost;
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

    return filtered;
  }

  window.ShelfSenseCookbook = {
    TYPE_LABELS,
    DIET_LABELS,
    TIER_LABELS,
    MAX_NOTE_LEN,
    computeSummary,
    loadCache,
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
    queryDishes
  };
})();
