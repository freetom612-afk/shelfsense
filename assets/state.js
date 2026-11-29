/* ShelfSense — shared state between pages (localStorage).
 * Keys:
 *   shelfsense_profile  — onboarding result (body data, goal, macros, budget tier, restrictions, dislikes)
 *   shelfsense_menu     — dashboard dish swaps per slot { anchor1: dishId, anchor2: dishId }
 *   shelfsense_cart     — cart choices { store, brands: {productId: brandIdx}, removed, extraPacks, pantryAdded }
 *   shelfsense_household — household (couple / roommates): linked members (invite-code snapshots), date night, shared cart choices
 * Menu and cart contents are computed from assets/data.js (load it before this file).
 * Every page loads this file and marks elements with data-ss="<field>" to be filled in.
 */
(function () {
  // Data is stored per signed-in account (assets/auth.js): "shelfsense_profile:<email>".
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

  function notify(key) {
    try { window.dispatchEvent(new CustomEvent('shelfsense:change', { detail: { key } })); } catch (e) {}
  }

  const loadProfile = () => {
    const p = Object.assign({}, DEFAULT_PROFILE, read(KEYS.profile) || {});
    if (!p.name) {
      const s = read('shelfsense_session');
      if (s && s.name) p.name = s.name;
    }
    return p;
  };
  const saveProfile = (p) => { write(KEYS.profile, Object.assign({}, p, { updatedAt: Date.now() })); notify(KEYS.profile); };
  const loadMenu = () => read(KEYS.menu) || {};
  const saveMenu = (m) => { write(KEYS.menu, m); notify(KEYS.menu); };
  const loadCart = () => Object.assign({}, DEFAULT_CART, read(KEYS.cart) || {});
  const saveCart = (c) => { write(KEYS.cart, Object.assign(loadCart(), c)); notify(KEYS.cart); };
  const clampPeople = (n) => Math.max(1, Math.min(8, Math.round(Number(n) || 1)));

  // ---------- household ----------
  // How the other person relates to you; chosen by whoever creates the invite code.
  const RELATIONS = {
    partner:  { label: 'בן/בת זוג',     icon: 'favorite' },
    roommate: { label: 'שותפ/ה לדירה', icon: 'groups' },
    family:   { label: 'משפחה / אחר',   icon: 'family_restroom' }
  };
  const DEFAULT_HOUSEHOLD = { members: [], dateNight: { on: false, dish: '', with: '' }, cart: Object.assign({}, DEFAULT_CART) };
  const loadHousehold = () => {
    const h = read(KEYS.household) || {};
    return Object.assign({}, DEFAULT_HOUSEHOLD, h, {
      members: Array.isArray(h.members) ? h.members : [],
      dateNight: Object.assign({}, DEFAULT_HOUSEHOLD.dateNight, h.dateNight || {}),
      cart: Object.assign({}, DEFAULT_CART, h.cart || {})
    });
  };
  const saveHousehold = (h) => { write(KEYS.household, h); notify(KEYS.household); };

  /** The signed-in user as a household member (always live, never a snapshot). */
  function selfMember() {
    const p = loadProfile();
    return { id: 'self', self: true, name: (p.name || '').trim() || 'אני', tier: p.tier, calories: p.calories, protein: p.protein, carbs: p.carbs,
      fat: p.fat, restrictions: p.restrictions || [], dislikes: p.dislikes || [], people: clampPeople(p.people), menu: currentMenu() };
  }

  // Invite code = 'SS1.' + base64url(JSON snapshot of a person's profile summary + weekly menu). No password, no email, no server.
  const b64u = {
    enc(str) { let s = ''; new TextEncoder().encode(str).forEach((b) => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    dec(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))); }
  };
  // rel = how YOU relate to the person who will receive the code (partner / roommate / family)
  function makeInvite(rel) {
    const m = selfMember();
    return 'SS1.' + b64u.enc(JSON.stringify({ v: 1, q: RELATIONS[rel] ? rel : 'family', n: m.name, t: m.tier, k: m.calories, p: m.protein, c: m.carbs, f: m.fat, r: m.restrictions, d: m.dislikes, x: m.people, m: m.menu }));
  }
  function inviteLink(rel) { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'account.html?join=' + encodeURIComponent(makeInvite(rel)); }
  /** Validate and sanitise an invite code (or a link containing one). Returns { ok, member } or { ok:false, error }. */
  function parseInvite(input) {
    const D = window.ShelfSenseData;
    let code = String(input || '').trim();
    const m = code.match(/[?&]join=([^&\s#]+)/); if (m) code = decodeURIComponent(m[1]);
    if (!code.startsWith('SS1.')) return { ok: false, error: 'הקוד לא תקין. הוא צריך להתחיל ב-SS1.' };
    let o;
    try { o = JSON.parse(b64u.dec(code.slice(4))); } catch (e) { return { ok: false, error: 'לא ניתן לקרוא את הקוד. כדאי להעתיק אותו שוב במלואו.' }; }
    if (!o || o.v !== 1 || typeof o.m !== 'object' || !o.m) return { ok: false, error: 'גרסת הקוד לא נתמכת.' };
    const menu = {};
    Object.keys(o.m).forEach((slot) => { if (D && D.SLOTS[slot] && D.DISHES[o.m[slot]]) menu[slot] = o.m[slot]; });
    if (!Object.keys(menu).length) return { ok: false, error: 'בקוד אין תפריט שבועי תקין.' };
    const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001F<>]/g, '').trim().slice(0, n);
    const num1 = (v, lo, hi) => { v = Number(v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : lo; };
    const arr = (v) => (Array.isArray(v) ? v.slice(0, 20).map((x) => str(x, 30)).filter(Boolean) : []);
    const member = {
      rel: RELATIONS[o.q] ? o.q : 'family', name: str(o.n, 30) || 'חבר/ה', tier: TIERS[o.t] ? o.t : 'balanced', calories: num1(o.k, 1000, 6000), protein: num1(o.p, 0, 500), carbs: num1(o.c, 0, 900), fat: num1(o.f, 0, 400),
      restrictions: arr(o.r), dislikes: arr(o.d), people: clampPeople(o.x), menu, addedAt: Date.now()
    };
    let h = 5381; const sig = member.name + JSON.stringify(menu); for (let i = 0; i < sig.length; i++) h = ((h << 5) + h + sig.charCodeAt(i)) >>> 0;
    member.id = 'm_' + h.toString(16);
    return { ok: true, member };
  }

  const loadOrna = () => read(KEYS.orna) || null;
  const saveOrna = (data) => write(KEYS.orna, data);
  const loadOrnaA11y = () => read(KEYS.ornaA11y) || null;
  const saveOrnaA11y = (prefs) => write(KEYS.ornaA11y, prefs);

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

  // ---------- "number of diners" stepper: <div data-people-stepper></div> ----------
  // Saves profile.people; pages re-render on the 'shelfsense:change' event.
  function injectPeopleCss() {
    if (document.getElementById('ss-people-css')) return;
    const s = document.createElement('style'); s.id = 'ss-people-css';
    s.textContent = '.ss-people{display:inline-flex;align-items:center;gap:6px;font-family:Rubik,sans-serif;font-size:14px;font-weight:600;color:#0F172A}' +
      '.ss-people output{min-width:28px;text-align:center;font-size:18px;font-weight:700}' +
      '.ss-pp-btn{width:40px;height:40px;border-radius:10px;border:1px solid #94A3B8;background:#fff;color:#0F172A;font:700 20px/1 sans-serif;cursor:pointer}' +
      '.ss-pp-btn:disabled{opacity:.4;cursor:default}.ss-pp-btn:not(:disabled):hover{border-color:#0F766E;color:#0F766E}';
    document.head.appendChild(s);
  }
  function renderPeople() {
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
    injectPeopleCss(); renderPeople();
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pp]'); if (!b) return;
      const p = loadProfile(); p.people = clampPeople(clampPeople(p.people) + Number(b.dataset.pp));
      saveProfile(p); renderPeople(); apply();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPeople); else initPeople();
  window.ShelfSense = {
    KEYS, TIERS, GOALS, ACTIVITY, DEFAULT_PROFILE,
    calcMacros, loadProfile, saveProfile, loadMenu, saveMenu, loadCart, saveCart, loadOrna, saveOrna, loadOrnaA11y, saveOrnaA11y, currentMenu, currentCart,
    clampPeople, RELATIONS, loadHousehold, saveHousehold, selfMember, makeInvite, inviteLink, parseInvite,

    num, money, fields, apply
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => apply());
  } else {
    apply();
  }
})();
