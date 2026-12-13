/* ShelfSense — shared state between pages (localStorage cache + Neon DB cloud sync).
 * Keys:
 *   shelfsense_profile  — onboarding result (body data, goal, macros, budget tier, restrictions, dislikes)
 *   shelfsense_menu     — dashboard dish swaps per slot { anchor1: dishId, anchor2: dishId }
 *   shelfsense_cart     — cart choices { store, brands: {productId: brandIdx}, removed, extraPacks, pantryAdded }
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
    ornaA11y: 'shelfsense_orna_a11y'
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
    restrictions: ['כשר'],
    dislikes: ['כוסברה', 'חצילים', 'פטריות'],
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
    let job;
    if (kind === 'profile') job = N.upsertProfile(loadProfile(), opts);
    else if (kind === 'menu') job = N.upsertMenu(loadMenu(), opts);
    else if (kind === 'cart') job = N.upsertCart(loadCart(), opts);
    else if (kind === 'orna') job = N.upsertOrna(loadOrna(), loadOrnaA11y(), opts);
    else return Promise.resolve(null);

    const p = job.then((res) => {
      if (rev[kind] === myRev) dirty[kind] = false;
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
        write(KEYS.profile, Object.assign({}, DEFAULT_PROFILE, data.profile));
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
      }
      apply();
      return { ok: true, data };
    } catch (err) {
      handleCloudError(err);
      return { ok: false, error: err && (err.code || err.message) };
    }
  }

  const saveProfile = (p) => {
    const next = Object.assign({}, p, { updatedAt: Date.now() });
    write(KEYS.profile, next);
    notify(KEYS.profile, 'local');
    scheduleCloudSave('profile', !!next.completed);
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
    const usage = tier.budget ? (c.total / tier.budget) * 100 : 0;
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
      'budget-status': c.total <= tier.budget ? `בתוך המסגרת — נשארו ${money(tier.budget - c.total, 2)}` : `חריגה של ${money(c.total - tier.budget, 2)} מהמסגרת`,
      calories: num(p.calories),
      protein: num(p.protein),
      carbs: num(p.carbs),
      fat: num(p.fat),
      goal: goal.label,
      tier: tier.label,
      'tier-en': `${tier.label} (${tier.en})`,
      budget: money(tier.budget),
      'cart-total': money(c.total, 2),
      'cart-total-round': money(c.total),
      'budget-usage': usage.toFixed(1) + '%',
      'budget-left': money(Math.max(0, tier.budget - c.total), 2),
      'header-targets': `${goal.label}: ${num(p.calories)} קל׳ | ${num(p.protein)}ג חלבון`,
      'header-budget': `תקציב שבועי: ${money(c.total)} / ${money(tier.budget)}`,
      profile: `${goal.label} ${tier.label}`,
      _usage: Math.min(100, usage)
    };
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
  }

  window.ShelfSense = {
    KEYS, TIERS, GOALS, ACTIVITY, DEFAULT_PROFILE,
    calcMacros, loadProfile, saveProfile, loadMenu, saveMenu, loadCart, saveCart, loadOrna, saveOrna, loadOrnaA11y, saveOrnaA11y, currentMenu, currentCart,
    syncFromCloud, flushCloud,
    num, money, fields, apply
  };

  window.addEventListener('pagehide', () => flushCloud({ keepalive: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushCloud({ keepalive: true });
  });

  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const runInit = () => {
    apply();
    if (page !== 'login.html' && hasNeonSession()) {
      setTimeout(() => { syncFromCloud(); }, 0);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runInit);
  } else {
    runInit();
  }
})();
