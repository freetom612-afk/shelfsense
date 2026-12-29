/* ShelfSense — shared state between pages (localStorage cache + Neon DB cloud sync).
 * Keys:
 *   shelfsense_profile   — onboarding result (body data, goal, macros, budget tier, people, restrictions, dislikes)
 *   shelfsense_menu      — dashboard dish swaps per slot { anchor1: dishId, anchor2: dishId }
 *   shelfsense_cart      — cart choices { store, brands: {productId: brandIdx}, removed, extraPacks, pantryAdded }
 *   shelfsense_household — household (couple / roommates): linked members (from the backend), date night, shared cart choices
 * Menu and cart contents are computed from assets/data.js (load it before this file).
 * Every page loads this file and marks elements with data-ss="<field>" to be filled in.
 */
(function () {
  // Data is cached locally per signed-in account (assets/auth.js): "shelfsense_profile:<email>".
  // Without a session (e.g. login page) the plain key is used.
  const acct = () => {
    try { const s = JSON.parse(localStorage.getItem('shelfsense_session')); return s && s.email ? ':' + s.email : ''; } catch (e) { return ''; }
  };
  const KEYS = {
    get profile() { return 'shelfsense_profile' + acct(); },
    get menu() { return 'shelfsense_menu' + acct(); },
    get cart() { return 'shelfsense_cart' + acct(); },
    get orna() { return 'shelfsense_orna' + acct(); },
    ornaA11y: 'shelfsense_orna_a11y',
    get household() { return 'shelfsense_household' + acct(); }
  };

  const TIERS = {
    saver:    { label: 'חסכוני', en: 'Basic',    budget: 280 },
    balanced: { label: 'מאוזן',  en: 'Standard', budget: 380 },
    free:     { label: 'חופשי',  en: 'Premium',  budget: 520 }
  };

  const GOALS = {
    cut:      { label: 'חיטוב', delta: -380, proteinPerKg: 2.0 },
    maintain: { label: 'שמירה', delta: 0,    proteinPerKg: 1.8 },
    bulk:     { label: 'מסה',   delta: 250,  proteinPerKg: 2.2 } // spec: surplus + high protein
  };

  const ACTIVITY = {
    low:      { label: 'יושבני', factor: 1.2 },
    moderate: { label: 'מתונה',  factor: 1.55 },
    high:     { label: 'גבוהה',  factor: 1.725 }
  };

  // Default profile matches the numbers the pages showed before onboarding existed.
  const DEFAULT_PROFILE = {
    name: '',
    sex: 'male', age: 28, height: 180, weight: 78,
    activity: 'moderate', goal: 'cut',
    calories: 2150, protein: 165, carbs: 190, fat: 62,
    tier: 'balanced',
    people: 1, // how many people this account cooks for (cart amounts and budget scale with it)
    restrictions: [],
    dislikes: [],
    themePref: 'light',
    completed: false
  };

  // Cart choices only — the cart itself is always rebuilt from the menu (assets/data.js).
  const DEFAULT_CART = { store: 'רמי לוי', brands: {}, removed: [], extraPacks: {}, pantryAdded: [] };

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
  }

  function calcMacros(p) {
    const s = p.sex === 'female' ? -161 : 5;
    const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + s;
    const tdee = Math.round(bmr * (ACTIVITY[p.activity] || ACTIVITY.moderate).factor);
    const goal = GOALS[p.goal] || GOALS.cut;
    const delta = goal.delta;
    const calories = Math.max(1400, tdee + delta);
    const proteinPerKg = goal.proteinPerKg;
    const protein = Math.round(p.weight * proteinPerKg);
    const fat = Math.round((calories * 0.26) / 9);
    const carbs = Math.max(0, Math.round((calories - (protein * 4 + fat * 9)) / 4));
    return { tdee, delta, calories, protein, carbs, fat, proteinPerKg };
  }

  function notify(key, source) {
    try { window.dispatchEvent(new CustomEvent('shelfsense:change', { detail: { key, source: source || 'local' } })); } catch (e) {}
  }

  const loadProfile = () => {
    const p = Object.assign({}, DEFAULT_PROFILE, read(KEYS.profile) || {});
    if (!p.name) {
      const s = read('shelfsense_session');
      if (s && s.name) p.name = s.name;
    }
    return p;
  };
  const loadMenu = () => read(KEYS.menu) || {};
  const loadCart = () => Object.assign({}, DEFAULT_CART, read(KEYS.cart) || {});
  const clampPeople = (n) => Math.max(1, Math.min(8, Math.round(Number(n) || 1)));

  // ---------- household ----------
  // How the other person relates to you; chosen by whoever creates the invite code.
  const RELATIONS = {
    partner:  { label: 'בן/בת זוג',     icon: 'favorite' },
    roommate: { label: 'שותפ/ה לדירה', icon: 'groups' },
    family:   { label: 'משפחה / אחר',   icon: 'family_restroom' }
  };
  const DEFAULT_HOUSEHOLD = { members: [], dateNight: { on: false, dish: '', with: '' }, cart: Object.assign({}, DEFAULT_CART) };
  function normalizeHousehold(h) {
    const src = (h && typeof h === 'object') ? h : {};
    return Object.assign({}, DEFAULT_HOUSEHOLD, src, {
      members: Array.isArray(src.members) ? src.members : [],
      dateNight: Object.assign({}, DEFAULT_HOUSEHOLD.dateNight, src.dateNight || {}),
      cart: Object.assign({}, DEFAULT_CART, src.cart || {})
    });
  }
  const loadHousehold = () => normalizeHousehold(read(KEYS.household));

  /** The signed-in user as a household member (always live, never a snapshot). */
  function selfMember() {
    const p = loadProfile();
    return { id: 'self', self: true, name: (p.name || '').trim() || 'אני', tier: p.tier, calories: p.calories, protein: p.protein, carbs: p.carbs,
      fat: p.fat, restrictions: p.restrictions || [], dislikes: p.dislikes || [], people: clampPeople(p.people), menu: currentMenu() };
  }

  // ---------- connections between accounts (stored by the backend, so both sides see them) ----------
  // The code holds only a random single-use token; no personal data travels inside it.
  const api = (path, opts) => window.ShelfSenseNeon.rest('/api/household' + path, opts);
  const INVITE_ERRORS = {
    INVITE_NOT_FOUND: 'הקוד לא תקף: הוא כבר נוצל, פג תוקפו או הועתק חלקית. בקשו קוד חדש.',
    OWN_INVITE: 'זה הקוד שלכם. שלחו אותו לאדם שרוצים להתחבר אליו.',
    HOUSEHOLD_FULL: 'אפשר לחבר עד 5 אנשים.'
  };
  const inviteError = (err) => ({ ok: false, error: INVITE_ERRORS[err && err.message] || 'לא ניתן להגיע לשרת כרגע. נסו שוב בעוד רגע.' });
  const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001F<>]/g, '').trim().slice(0, n);
  // so the other side sees the current name, targets and menu as soon as the accounts are linked
  async function pushMine() {
    ['profile', 'menu', 'orna'].forEach((k) => scheduleCloudSave(k, false));
    await flushCloud();
  }

  // rel = how YOU relate to the person who will receive the code (partner / roommate / family)
  async function makeInvite(rel) {
    try {
      await pushMine();
      const r = await api('/invites', { method: 'POST', body: { rel: RELATIONS[rel] ? rel : 'family' } });
      return { ok: true, code: 'SS2.' + r.token };
    } catch (err) { return inviteError(err); }
  }
  function inviteLink(code) { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'account.html?join=' + encodeURIComponent(code); }
  /** Check a code (or a link containing one). Returns { ok, invite: { token, name, rel } } or { ok:false, error }. */
  async function parseInvite(input) {
    let code = String(input || '').trim();
    const m = code.match(/[?&]join=([^&\s#]+)/); if (m) code = decodeURIComponent(m[1]);
    if (code.startsWith('SS1.')) return { ok: false, error: 'זה קוד מהגרסה הישנה. בקשו מהשולח קוד חדש.' };
    const t = code.match(/^SS2\.([A-Za-z0-9_-]{10,64})$/);
    if (!t) return { ok: false, error: 'הקוד לא תקין. הוא צריך להתחיל ב-SS2.' };
    try {
      const r = await api('/invites/' + t[1]);
      return { ok: true, invite: { token: t[1], name: str(r.name, 30) || 'חבר/ה', rel: RELATIONS[r.rel] ? r.rel : 'family' } };
    } catch (err) { return inviteError(err); }
  }
  async function acceptInvite(token) {
    try {
      await pushMine();
      const r = await api('/invites/' + token + '/accept', { method: 'POST', body: {} });
      await refreshLinks();
      const member = loadHousehold().members.find((x) => x.id === r.id);
      return member ? { ok: true, member } : inviteError();
    } catch (err) { return inviteError(err); }
  }

  function toMember(row) {
    const D = window.ShelfSenseData;
    const num1 = (v, lo, hi, def) => { const x = Number(v); return v != null && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : def; };
    const arr = (v) => (Array.isArray(v) ? v.slice(0, 20).map((x) => str(x, 30)).filter(Boolean) : []);
    const overrides = {};
    Object.keys(row.overrides || {}).forEach((slot) => { const id = row.overrides[slot]; if (!D || (D.SLOTS[slot] && D.DISHES[id])) overrides[slot] = id; });
    const member = {
      id: str(row.id, 64), linked: true, rel: RELATIONS[row.rel] ? row.rel : 'family', name: str(row.display_name, 30) || 'חבר/ה',
      tier: TIERS[row.tier] ? row.tier : 'balanced', calories: num1(row.calories, 800, 8000, 2150), protein: num1(row.protein, 0, 500, 165),
      carbs: num1(row.carbs, 0, 1200, 190), fat: num1(row.fat, 0, 400, 62), restrictions: arr(row.restrictions), dislikes: arr(row.dislikes),
      people: clampPeople(row.people), addedAt: Date.parse(row.created_at) || Date.now()
    };
    member.menu = D ? D.buildMenu(member, overrides) : overrides;
    return member;
  }

  /** Replace the linked members with what the server holds now. Returns false when the server can't be reached. */
  async function refreshLinks() {
    if (!hasNeonSession()) return false;
    const owner = KEYS.household;
    let rows;
    try { rows = (await api('/members')).members; } catch (e) { return false; }
    if (!Array.isArray(rows) || owner !== KEYS.household) return false;
    const h = loadHousehold();
    const linked = rows.map(toMember);
    // an old one-way snapshot of someone who is now linked would count them twice
    const old = h.members.filter((m) => !m.linked && !linked.some((l) => l.name === m.name));
    const members = linked.concat(old);
    if (JSON.stringify(members) !== JSON.stringify(h.members)) {
      write(owner, Object.assign(h, { members }));
      notify(owner, 'cloud');
    }
    return true;
  }
  async function removeMember(id) {
    const gone = loadHousehold().members.find((x) => x.id === id);
    if (gone && gone.linked) {
      try { await api('/members/' + encodeURIComponent(id), { method: 'DELETE' }); }
      catch (e) { return { ok: false }; }
    }
    const next = loadHousehold();
    next.members = next.members.filter((x) => x.id !== id);
    if (next.dateNight.with === id) next.dateNight = { on: false, dish: '', with: '' };
    saveHousehold(next);
    return { ok: true, name: gone ? gone.name : '' };
  }

  const loadOrna = () => read(KEYS.orna) || null;
  const loadOrnaA11y = () => read(KEYS.ornaA11y) || null;

  // ---- Neon cloud sync layer ----
  const dirty = { profile: false, menu: false, cart: false, orna: false };
  const rev = { profile: 0, menu: 0, cart: 0, orna: 0 };
  const timers = { profile: null, menu: null, cart: null, orna: null };
  const inFlight = { profile: null, menu: null, cart: null, orna: null };

  function hasNeonSession() {
    const N = window.ShelfSenseNeon;
    if (!N) return false;
    const s = N.readSession ? N.readSession() : read('shelfsense_session');
    return !!(s && s.provider === 'neon' && s.id);
  }

  function handleCloudError(err, opts) {
    if (err && err.code === 'AUTH_REQUIRED' && !(opts && opts.keepalive)) {
      if (window.ShelfSenseAuth && window.ShelfSenseAuth.handleExpiredSession) {
        window.ShelfSenseAuth.handleExpiredSession();
      }
    }
  }

  function pushKind(kind, opts) {
    if (timers[kind]) { clearTimeout(timers[kind]); timers[kind] = null; }
    const N = window.ShelfSenseNeon;
    if (!N || !hasNeonSession()) return Promise.resolve(null);

    const myRev = rev[kind];
    const pushedTheme = window.ShelfSenseTheme ? window.ShelfSenseTheme.get() : loadProfile().themePref;
    let job;
    if (kind === 'profile') job = N.upsertProfile(loadProfile(), opts);
    else if (kind === 'menu') job = N.upsertMenu(loadMenu(), opts);
    else if (kind === 'cart') job = N.upsertCart(loadCart(), opts);
    else if (kind === 'orna') {
      const h = loadHousehold();
      // linked members live in their own server table; never copy another account's data into this one
      const meta = {
        people: clampPeople(loadProfile().people),
        themePref: pushedTheme,
        household: Object.assign({}, h, { members: h.members.filter((m) => !m.linked) })
      };
      job = N.upsertOrna(loadOrna(), loadOrnaA11y(), opts, meta);
    }
    else return Promise.resolve(null);

    const p = job.then((res) => {
      if (rev[kind] === myRev) dirty[kind] = false;
      const T = window.ShelfSenseTheme;
      if (res && T && T.markSynced && pushedTheme) {
        const profileMatched = kind === 'profile' && res.theme_pref === pushedTheme;
        const ornaMatched = kind === 'orna' && res.a11y_prefs && res.a11y_prefs.__ss_meta && res.a11y_prefs.__ss_meta.themePref === pushedTheme;
        if (profileMatched || ornaMatched) {
          const serverTs = res.updated_at ? Date.parse(res.updated_at) || 0 : 0;
          T.markSynced(pushedTheme, serverTs);
        }
      }
      return res;
    }).catch((err) => {
      handleCloudError(err, opts);
      return null;
    });
    inFlight[kind] = p;
    return p;
  }

  function scheduleCloudSave(kind, immediate) {
    rev[kind]++;
    dirty[kind] = true;
    if (!hasNeonSession()) return;
    if (timers[kind]) { clearTimeout(timers[kind]); timers[kind] = null; }
    if (immediate) {
      pushKind(kind);
    } else {
      timers[kind] = setTimeout(() => {
        timers[kind] = null;
        pushKind(kind);
      }, 350);
    }
  }

  async function flushCloud(opts) {
    if (!hasNeonSession()) return;
    const jobs = ['profile', 'menu', 'cart', 'orna'].map((kind) => {
      if (timers[kind] || dirty[kind]) return pushKind(kind, opts);
      if (inFlight[kind]) return inFlight[kind];
      return null;
    }).filter(Boolean);
    if (jobs.length) await Promise.allSettled(jobs);
  }

  async function syncFromCloud() {
    const N = window.ShelfSenseNeon;
    if (!N || !hasNeonSession()) return { ok: false, skipped: true };
    try {
      const data = await N.loadAllUserData();
      if (!dirty.profile && data.profile) {
        const localProfile = read(KEYS.profile);
        const mergedProfile = Object.assign({}, DEFAULT_PROFILE, data.profile);
        if (data.profile.people != null) {
          mergedProfile.people = clampPeople(data.profile.people);
        } else if (localProfile && localProfile.people != null) {
          mergedProfile.people = clampPeople(localProfile.people);
        }
        const VALID_THEMES = ['light', 'dark', 'system'];
        const T = window.ShelfSenseTheme;
        const localTheme = T ? T.get() : (localProfile && localProfile.themePref);
        const localDirty = !!(T && T.isDirty && T.isDirty());
        const localTs = (T && T.getUpdatedAt) ? T.getUpdatedAt() : 0;
        const cloudTheme = VALID_THEMES.includes(data.profile.themePref) ? data.profile.themePref : undefined;
        const cloudTs = Number(data.profile.updatedAt) || 0;
        let shouldPushTheme = false;

        if (localDirty) {
          mergedProfile.themePref = VALID_THEMES.includes(localTheme) ? localTheme : DEFAULT_PROFILE.themePref;
          if (cloudTheme === mergedProfile.themePref && T && T.markSynced) {
            T.markSynced(mergedProfile.themePref, cloudTs);
          } else {
            shouldPushTheme = true;
          }
        } else if (cloudTheme) {
          if (localTs === 0 || cloudTs > localTs) {
            mergedProfile.themePref = cloudTheme;
            if (T && T.set) T.set(cloudTheme, { source: 'cloud', updatedAt: cloudTs });
          } else if (VALID_THEMES.includes(localTheme) && localTheme !== cloudTheme) {
            mergedProfile.themePref = localTheme;
            shouldPushTheme = true;
          } else {
            mergedProfile.themePref = cloudTheme;
          }
        } else {
          mergedProfile.themePref = VALID_THEMES.includes(localTheme) ? localTheme : DEFAULT_PROFILE.themePref;
        }

        write(KEYS.profile, mergedProfile);
        if (shouldPushTheme) {
          scheduleCloudSave('profile', true);
          scheduleCloudSave('orna', true);
        }
        notify(KEYS.profile, 'cloud');
      }
      if (!dirty.menu && data.menu) {
        write(KEYS.menu, data.menu);
        notify(KEYS.menu, 'cloud');
      }
      if (!dirty.cart && data.cart) {
        write(KEYS.cart, Object.assign({}, DEFAULT_CART, data.cart));
        notify(KEYS.cart, 'cloud');
      }
      if (!dirty.orna) {
        if (data.orna) {
          write(KEYS.orna, data.orna);
          notify(KEYS.orna, 'cloud');
        }
        if (data.ornaA11y) {
          write(KEYS.ornaA11y, data.ornaA11y);
          notify(KEYS.ornaA11y, 'cloud');
        }
        if (data.household) {
          const next = normalizeHousehold(data.household);
          next.members = loadHousehold().members.filter((m) => m.linked).concat(next.members.filter((m) => !m.linked));
          write(KEYS.household, next);
          notify(KEYS.household, 'cloud');
        }
      }
      await refreshLinks();
      apply();
      return { ok: true, data };
    } catch (err) {
      handleCloudError(err);
      return { ok: false, error: err && (err.code || err.message) };
    }
  }

  const saveProfile = (p) => {
    const src = p || {};
    const curPeople = src.people != null ? src.people : loadProfile().people;
    const VALID_THEMES = ['light', 'dark', 'system'];
    const curTheme = VALID_THEMES.includes(src.themePref)
      ? src.themePref
      : (window.ShelfSenseTheme ? window.ShelfSenseTheme.get() : loadProfile().themePref);
    const next = Object.assign({}, src, {
      people: clampPeople(curPeople),
      themePref: VALID_THEMES.includes(curTheme) ? curTheme : DEFAULT_PROFILE.themePref,
      updatedAt: Date.now()
    });
    write(KEYS.profile, next);
    notify(KEYS.profile, 'local');
    scheduleCloudSave('profile', !!next.completed);
    scheduleCloudSave('orna', !!next.completed);
  };
  const saveMenu = (m) => {
    write(KEYS.menu, m);
    notify(KEYS.menu, 'local');
    scheduleCloudSave('menu', false);
  };
  const saveCart = (c) => {
    write(KEYS.cart, Object.assign(loadCart(), c));
    notify(KEYS.cart, 'local');
    scheduleCloudSave('cart', false);
  };
  const saveHousehold = (h) => {
    write(KEYS.household, normalizeHousehold(h));
    notify(KEYS.household, 'local');
    scheduleCloudSave('orna', false);
  };
  const saveOrna = (data) => {
    write(KEYS.orna, data);
    scheduleCloudSave('orna', false);
  };
  const saveOrnaA11y = (prefs) => {
    write(KEYS.ornaA11y, prefs);
    scheduleCloudSave('orna', false);
  };

  const num = (n) => Math.round(n).toLocaleString('he-IL');
  const money = (n, digits) => '₪' + Number(n).toLocaleString('he-IL', {
    minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0
  });

  // Live menu + cart (requires assets/data.js on the page)
  function currentMenu() {
    const D = window.ShelfSenseData;
    return D ? D.buildMenu(loadProfile(), loadMenu()) : {};
  }
  function currentCart() {
    const D = window.ShelfSenseData;
    return D ? D.buildCart(loadProfile(), currentMenu(), loadCart()) : null;
  }

  // Values available to data-ss="<field>"
  function fields() {
    const p = loadProfile();
    const cart = currentCart();
    const c = cart ? { total: cart.total, store: cart.store } : { total: 0, store: loadCart().store };
    const tier = TIERS[p.tier] || TIERS.balanced;
    const goal = GOALS[p.goal] || GOALS.cut;
    const activity = ACTIVITY[p.activity] || ACTIVITY.moderate;
    const people = clampPeople(p.people);
    const budget = tier.budget * people;
    const usage = budget ? (c.total / budget) * 100 : 0;
    const other = c.store === 'רמי לוי' ? 'שופרסל' : 'רמי לוי';
    const savings = cart ? Math.max(0, cart.chains[other] - cart.chains[c.store]) : 0;
    const auth = read('shelfsense_session');
    const displayName = (p.name && String(p.name).trim())
      ? String(p.name).trim()
      : (auth && auth.name ? auth.name : 'איתי ברקוביץ׳');
    return {
      'user-name': displayName,
      activity: activity.label,
      store: c.store,
      'cart-packs': cart ? String(cart.packs) : '',
      'cart-lines': cart ? String(cart.inCart.length) : '',
      'cart-savings': money(savings, 2),
      'price-rami': cart ? money(cart.chains['רמי לוי'], 2) : '',
      'price-shufersal': cart ? money(cart.chains['שופרסל'], 2) : '',
      people: String(people),
      'budget-status': c.total <= budget ? `בתוך המסגרת — נשארו ${money(budget - c.total, 2)}` : `חריגה של ${money(c.total - budget, 2)} מהמסגרת`,
      calories: num(p.calories),
      protein: num(p.protein),
      carbs: num(p.carbs),
      fat: num(p.fat),
      goal: goal.label,
      tier: tier.label,
      'tier-en': `${tier.label} (${tier.en})`,
      budget: money(budget),
      'cart-total': money(c.total, 2),
      'cart-total-round': money(c.total),
      'budget-usage': usage.toFixed(1) + '%',
      'budget-left': money(Math.max(0, budget - c.total), 2),
      'header-targets': `${goal.label}: ${num(p.calories)} קל׳ | ${num(p.protein)}ג חלבון`,
      'header-budget': `תקציב שבועי: ${money(c.total)} / ${money(budget)}`,
      profile: `${goal.label} ${tier.label}`,
      _usage: Math.min(100, usage)
    };
  }

  // ---------- "number of diners" stepper: <div data-people-stepper></div> ----------
  // Saves profile.people; pages re-render on the 'shelfsense:change' event.
  let peopleListenerBound = false;
  function injectPeopleCss() {
    if (document.getElementById('ss-people-css')) return;
    const s = document.createElement('style'); s.id = 'ss-people-css';
    s.textContent = '.ss-people{display:inline-flex;align-items:center;gap:6px;font-family:Rubik,sans-serif;font-size:14px;font-weight:600;color:rgb(var(--ss-on-surface,15 23 42))}' +
      '.ss-people output{min-width:28px;text-align:center;font-size:18px;font-weight:700}' +
      '.ss-pp-btn{width:40px;height:40px;border-radius:10px;border:1px solid rgb(var(--ss-outline,148 163 184));background:rgb(var(--ss-surface-container-lowest,255 255 255));color:rgb(var(--ss-on-surface,15 23 42));font:700 20px/1 sans-serif;cursor:pointer}' +
      '.ss-pp-btn:disabled{opacity:.4;cursor:default}.ss-pp-btn:not(:disabled):hover{border-color:rgb(var(--ss-primary,15 118 110));color:rgb(var(--ss-primary,15 118 110))}';
    document.head.appendChild(s);
  }
  function renderPeople() {
    if (!document.querySelector('[data-people-stepper]')) return;
    injectPeopleCss();
    const n = clampPeople(loadProfile().people);
    document.querySelectorAll('[data-people-stepper]').forEach((el) => {
      el.innerHTML = '<span class="ss-people" role="group" aria-label="מספר סועדים"><span>סועדים</span>' +
        '<button type="button" class="ss-pp-btn" data-pp="-1" aria-label="הפחתת סועד"' + (n <= 1 ? ' disabled' : '') + '>−</button>' +
        '<output aria-live="polite">' + n + '</output>' +
        '<button type="button" class="ss-pp-btn" data-pp="1" aria-label="הוספת סועד"' + (n >= 8 ? ' disabled' : '') + '>+</button></span>';
    });
  }
  function initPeople() {
    if (!document.querySelector('[data-people-stepper]')) return;
    injectPeopleCss();
    renderPeople();
    if (peopleListenerBound) return;
    peopleListenerBound = true;
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pp]'); if (!b) return;
      const p = loadProfile(); p.people = clampPeople(clampPeople(p.people) + Number(b.dataset.pp));
      saveProfile(p); renderPeople(); apply();
    });
  }

  function apply(root) {
    const f = fields();
    (root || document).querySelectorAll('[data-ss]').forEach((el) => {
      const v = f[el.dataset.ss];
      if (v !== undefined) el.textContent = v;
    });
    const p = loadProfile();
    if (p.name && String(p.name).trim()) {
      (root || document).querySelectorAll('.ss-user-name').forEach((el) => {
        el.textContent = String(p.name).trim();
      });
    }
    (root || document).querySelectorAll('[data-ss-width="budget-usage"]').forEach((el) => {
      el.style.width = f._usage.toFixed(1) + '%';
    });
    if (!root || root === document) renderPeople();
  }

  window.ShelfSense = {
    KEYS, TIERS, GOALS, ACTIVITY, DEFAULT_PROFILE,
    calcMacros, loadProfile, saveProfile, loadMenu, saveMenu, loadCart, saveCart, loadOrna, saveOrna, loadOrnaA11y, saveOrnaA11y, currentMenu, currentCart,
    clampPeople, RELATIONS, loadHousehold, saveHousehold, selfMember, makeInvite, inviteLink, parseInvite, acceptInvite, refreshLinks, removeMember,
    syncFromCloud, flushCloud,
    num, money, fields, apply
  };

  window.addEventListener('shelfsense:theme', (e) => {
    const d = e && e.detail;
    if (!d || d.source !== 'user' || !d.pref) return;
    const p = loadProfile();
    const changed = p.themePref !== d.pref;
    p.themePref = d.pref;
    p.updatedAt = Date.now();
    write(KEYS.profile, p);
    if (changed) notify(KEYS.profile, 'local');
    scheduleCloudSave('profile', true);
    scheduleCloudSave('orna', true);
  });

  window.addEventListener('pagehide', () => flushCloud({ keepalive: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushCloud({ keepalive: true });
  });

  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const runInit = () => {
    initPeople();
    apply();
    if (page !== 'login.html' && page !== 'accessibility.html' && hasNeonSession()) {
      setTimeout(() => { syncFromCloud(); }, 0);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runInit);
  } else {
    runInit();
  }
})();
