/* ShelfSense — Neon Managed Better Auth + Neon Data API client (window.ShelfSenseNeon).
 *
 * Public endpoints ONLY (no database password, no secret keys, no connection string).
 * User isolation is enforced in PostgreSQL via JWT verification and Row-Level Security (RLS).
 */
(function () {
  const CONFIG = {
    authUrl: 'https://ep-damp-recipe-bhn3i4mz.neonauth.c-10.eu-central-1.aws.neon.tech/neondb/auth',
    dataApiUrl: 'https://ep-damp-recipe-bhn3i4mz.apirest.c-10.eu-central-1.aws.neon.tech/neondb/rest/v1'
  };

  const SESSION_KEY = 'shelfsense_session';
  const normEmail = (e) => String(e || '').trim().toLowerCase();
  const isJwt = (t) => typeof t === 'string' && t.split('.').length === 3 && t.length > 20;

  let lastSync = { status: 'idle', at: 0, error: '' };
  let refreshPromise = null;

  function readSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; }
  }

  function writeSession(s) {
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESSION_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  function decodeJwtExp(jwt) {
    if (!isJwt(jwt)) return 0;
    try {
      const b64 = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const payload = JSON.parse(atob(pad));
      return Number.isFinite(Number(payload.exp)) ? Number(payload.exp) * 1000 : 0;
    } catch (e) {
      return 0;
    }
  }

  function emitSync(status, error) {
    lastSync = { status, at: Date.now(), error: error || '' };
    api.lastSync = lastSync;
    try {
      window.dispatchEvent(new CustomEvent('shelfsense:sync', { detail: lastSync }));
    } catch (e) { /* ignore */ }
  }

  function mapAuthError(errObj, status, networkErr) {
    if (networkErr) {
      if (window.location && window.location.protocol === 'file:') {
        return 'לעבודה עם מסד הנתונים Neon יש להריץ דרך שרת מקומי (http://localhost:5517) או האתר החי.';
      }
      return 'לא ניתן להתחבר לשרת Neon כרגע. בדקו חיבור לאינטרנט ונסו שוב.';
    }
    const code = String((errObj && (errObj.code || errObj.error)) || '').toUpperCase();
    const msg = String((errObj && errObj.message) || '');
    if (code.includes('USER_ALREADY_EXISTS') || /already exists/i.test(msg)) {
      return 'כבר קיים חשבון עם המייל הזה. אפשר להתחבר.';
    }
    if (code.includes('INVALID_EMAIL_OR_PASSWORD') || code.includes('INVALID_CREDENTIALS') || /invalid email or password/i.test(msg)) {
      return 'המייל או הסיסמה שגויים';
    }
    if (code.includes('PASSWORD_TOO_SHORT') || /password.*short/i.test(msg)) {
      return 'הסיסמה חייבת להכיל לפחות 8 תווים';
    }
    if (code.includes('INVALID_EMAIL') || /invalid email/i.test(msg)) {
      return 'כתובת המייל לא תקינה';
    }
    if (status === 429) {
      return 'בוצעו יותר מדי ניסיונות כניסה. נסו שוב בעוד דקה.';
    }
    return 'שגיאה בהתחברות (' + (status || 'שרת') + ')';
  }

  async function safeJson(res) {
    const text = await res.text();
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return { message: text }; }
  }

  async function tryJwtRequest(url, sessionToken, useBearer) {
    const headers = {};
    if (useBearer && sessionToken) headers.Authorization = 'Bearer ' + sessionToken;
    const res = await fetch(url, { method: 'GET', credentials: 'include', headers });
    const hdrJwt = res.headers.get('set-auth-jwt');
    const data = await safeJson(res);
    const bodyJwt = (data && data.token) || (data && data.session && data.session.token) || '';
    const token = isJwt(hdrJwt) ? hdrJwt : (isJwt(bodyJwt) ? bodyJwt : '');
    return { ok: res.ok, status: res.status, token };
  }

  async function fetchJwt(sessionToken) {
    let sawUnauthorized = false;
    try {
      const r1 = await tryJwtRequest(CONFIG.authUrl + '/token', sessionToken, false);
      if (r1.token) return { token: r1.token, unauthorized: false };
      if (r1.status === 401 || r1.status === 403) sawUnauthorized = true;

      if (sessionToken) {
        const r2 = await tryJwtRequest(CONFIG.authUrl + '/token', sessionToken, true);
        if (r2.token) return { token: r2.token, unauthorized: false };
        if (r2.status === 401 || r2.status === 403) sawUnauthorized = true;
      }

      const r3 = await tryJwtRequest(CONFIG.authUrl + '/get-session', sessionToken, !!sessionToken);
      if (r3.token) return { token: r3.token, unauthorized: false };
      if (r3.status === 401 || r3.status === 403) sawUnauthorized = true;

      return { token: '', unauthorized: sawUnauthorized };
    } catch (err) {
      return { token: '', unauthorized: false, networkError: true };
    }
  }

  async function authenticate(endpoint, payload) {
    let res;
    let data = null;
    try {
      res = await fetch(CONFIG.authUrl + endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      data = await safeJson(res);
    } catch (err) {
      return { ok: false, error: mapAuthError(null, 0, true) };
    }

    if (!res.ok) {
      return { ok: false, error: mapAuthError(data, res.status, false) };
    }

    const user = (data && data.user) || {};
    const userId = user.id || (data && data.session && data.session.userId) || '';
    const email = normEmail(user.email || payload.email);
    const name = String(user.name || payload.name || '').trim();
    const sessionToken = (data && data.token) || (data && data.session && data.session.token) || '';

    const hdrJwt = res.headers.get('set-auth-jwt') || '';
    let jwt = isJwt(hdrJwt) ? hdrJwt : (isJwt(sessionToken) ? sessionToken : '');
    if (!jwt) {
      const fetched = await fetchJwt(sessionToken);
      jwt = fetched.token || '';
    }

    if (!userId || !email || !jwt) {
      return { ok: false, error: 'ההתחברות בוצעה אך לא התקבל אסימון אבטחה תקין מ-Neon. נסו שוב.' };
    }

    const session = {
      id: userId,
      email,
      name,
      sessionToken,
      jwt,
      jwtExp: decodeJwtExp(jwt),
      provider: 'neon',
      at: Date.now()
    };
    if (!writeSession(session)) {
      return { ok: false, error: 'לא ניתן לשמור התחברות בדפדפן הזה (האחסון חסום).' };
    }
    emitSync('synced');
    return { ok: true, user: { id: userId, email, name } };
  }

  async function signUp(name, email, password) {
    const cleanEmail = normEmail(email);
    const cleanName = String(name || '').trim().slice(0, 40) || cleanEmail.split('@')[0];
    return authenticate('/sign-up/email', {
      name: cleanName,
      email: cleanEmail,
      password: String(password || '')
    });
  }

  async function signIn(email, password) {
    return authenticate('/sign-in/email', {
      email: normEmail(email),
      password: String(password || '')
    });
  }

  async function signOut() {
    const s = readSession();
    const headers = { 'Content-Type': 'application/json' };
    if (s && s.sessionToken) headers.Authorization = 'Bearer ' + s.sessionToken;
    try {
      await fetch(CONFIG.authUrl + '/sign-out', {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers,
        body: '{}'
      });
    } catch (e) { /* ignore network errors during sign-out */ }
    writeSession(null);
    emitSync('idle');
  }

  async function getValidJwt(forceRefresh) {
    const s = readSession();
    if (!s || s.provider !== 'neon' || !s.id) {
      return { jwt: '', unauthorized: true };
    }
    if (!forceRefresh && isJwt(s.jwt) && s.jwtExp > Date.now() + 60000) {
      return { jwt: s.jwt, unauthorized: false };
    }
    if (!refreshPromise) {
      refreshPromise = (async () => {
        const res = await fetchJwt(s.sessionToken);
        if (res.token) {
          const cur = readSession() || s;
          cur.jwt = res.token;
          cur.jwtExp = decodeJwtExp(res.token);
          writeSession(cur);
          return { jwt: res.token, unauthorized: false };
        }
        return { jwt: '', unauthorized: !!res.unauthorized };
      })().finally(() => { refreshPromise = null; });
    }
    return refreshPromise;
  }

  async function rest(path, opts) {
    const options = opts || {};
    let auth = await getValidJwt(false);
    if (!auth.jwt) {
      const code = auth.unauthorized ? 'AUTH_REQUIRED' : 'NETWORK_ERROR';
      throw Object.assign(new Error(code), { code });
    }

    const doFetch = (token) => {
      const headers = {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json'
      };
      if (options.prefer) headers.Prefer = options.prefer;
      return fetch(CONFIG.dataApiUrl + path, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        keepalive: !!options.keepalive
      });
    };

    let res = await doFetch(auth.jwt);
    if (res.status === 401) {
      auth = await getValidJwt(true);
      if (!auth.jwt) {
        const code = auth.unauthorized ? 'AUTH_REQUIRED' : 'NETWORK_ERROR';
        throw Object.assign(new Error(code), { code });
      }
      res = await doFetch(auth.jwt);
      if (res.status === 401) {
        throw Object.assign(new Error('AUTH_REQUIRED'), { code: 'AUTH_REQUIRED' });
      }
    }

    if (!res.ok) {
      const errData = await safeJson(res);
      throw Object.assign(new Error((errData && errData.message) || ('HTTP_' + res.status)), {
        code: 'HTTP_' + res.status,
        status: res.status
      });
    }

    if (res.status === 204) return null;
    const text = await res.text();
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  const clampInt = (v, min, max, def) => {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return def;
    return Math.min(max, Math.max(min, n));
  };
  const clampWeight = (v, min, max, def) => {
    const n = Math.round(Number(v) * 10) / 10;
    if (!Number.isFinite(n)) return def;
    return Math.min(max, Math.max(min, n));
  };
  const pickOne = (v, allowed, def) => (allowed.includes(v) ? v : def);
  const strList = (v, fallback) =>
    Array.isArray(v) ? v.map((x) => String(x || '').trim()).filter(Boolean) : fallback;

  function toProfileRow(userId, p) {
    const src = p || {};
    return {
      user_id: userId,
      display_name: String(src.name || '').trim().slice(0, 60),
      sex: pickOne(src.sex, ['male', 'female'], 'male'),
      age: clampInt(src.age, 14, 120, 28),
      height_cm: clampInt(src.height, 120, 240, 180),
      weight_kg: clampWeight(src.weight, 30, 250, 78),
      activity: pickOne(src.activity, ['low', 'moderate', 'high'], 'moderate'),
      goal: pickOne(src.goal, ['cut', 'maintain', 'bulk'], 'cut'),
      calories: clampInt(src.calories, 800, 8000, 2150),
      protein: clampInt(src.protein, 20, 500, 165),
      carbs: clampInt(src.carbs, 0, 1200, 190),
      fat: clampInt(src.fat, 10, 400, 62),
      tier: pickOne(src.tier, ['saver', 'balanced', 'free'], 'balanced'),
      restrictions: strList(src.restrictions, ['כשר']),
      dislikes: strList(src.dislikes, ['כוסברה', 'חצילים', 'פטריות']),
      completed: !!src.completed
    };
  }

  function fromProfileRow(row, ssMeta) {
    if (!row) return null;
    const out = {
      name: row.display_name || '',
      sex: row.sex || 'male',
      age: Number(row.age) || 28,
      height: Number(row.height_cm) || 180,
      weight: Number(row.weight_kg) || 78,
      activity: row.activity || 'moderate',
      goal: row.goal || 'cut',
      calories: Number(row.calories) || 2150,
      protein: Number(row.protein) || 165,
      carbs: Number(row.carbs) || 190,
      fat: Number(row.fat) || 62,
      tier: row.tier || 'balanced',
      restrictions: Array.isArray(row.restrictions) ? row.restrictions : ['כשר'],
      dislikes: Array.isArray(row.dislikes) ? row.dislikes : ['כוסברה', 'חצילים', 'פטריות'],
      completed: !!row.completed,
      updatedAt: row.updated_at ? Date.parse(row.updated_at) || Date.now() : Date.now()
    };
    if (row.people != null) {
      out.people = clampInt(row.people, 1, 8, 1);
    } else if (ssMeta && ssMeta.people != null) {
      out.people = clampInt(ssMeta.people, 1, 8, 1);
    }
    return out;
  }

  async function loadAllUserData() {
    emitSync('syncing');
    try {
      const [profiles, menus, carts, ornas] = await Promise.all([
        rest('/user_profiles?select=*&limit=1'),
        rest('/weekly_menus?select=*&limit=1'),
        rest('/shopping_carts?select=*&limit=1'),
        rest('/orna_state?select=*&limit=1')
      ]);

      const profileRow = Array.isArray(profiles) ? profiles[0] : null;
      const menuRow = Array.isArray(menus) ? menus[0] : null;
      const cartRow = Array.isArray(carts) ? carts[0] : null;
      const ornaRow = Array.isArray(ornas) ? ornas[0] : null;

      const chat = ornaRow && ornaRow.chat_state && Object.keys(ornaRow.chat_state).length > 0
        ? ornaRow.chat_state
        : null;
      const rawA11y = (ornaRow && ornaRow.a11y_prefs && typeof ornaRow.a11y_prefs === 'object')
        ? ornaRow.a11y_prefs
        : null;
      const ssMeta = (rawA11y && rawA11y.__ss_meta && typeof rawA11y.__ss_meta === 'object')
        ? rawA11y.__ss_meta
        : null;
      let a11y = null;
      if (rawA11y) {
        const cleanA11y = Object.assign({}, rawA11y);
        delete cleanA11y.__ss_meta;
        if (Object.keys(cleanA11y).length > 0) a11y = cleanA11y;
      }
      const household = (ssMeta && ssMeta.household && typeof ssMeta.household === 'object')
        ? ssMeta.household
        : null;

      emitSync('synced');
      return {
        profile: fromProfileRow(profileRow, ssMeta),
        menu: menuRow && menuRow.overrides && typeof menuRow.overrides === 'object' ? menuRow.overrides : null,
        cart: cartRow ? {
          store: cartRow.store || 'רמי לוי',
          brands: cartRow.brands || {},
          removed: Array.isArray(cartRow.removed) ? cartRow.removed : [],
          extraPacks: cartRow.extra_packs || {},
          pantryAdded: Array.isArray(cartRow.pantry_added) ? cartRow.pantry_added : []
        } : null,
        orna: chat,
        ornaA11y: a11y,
        household
      };
    } catch (err) {
      emitSync('error', err && (err.code || err.message));
      throw err;
    }
  }

  async function upsertProfile(profile, opts) {
    const s = readSession();
    if (!s || !s.id || s.provider !== 'neon') return null;
    emitSync('saving');
    try {
      const rows = await rest('/user_profiles?on_conflict=user_id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: toProfileRow(s.id, profile),
        keepalive: !!(opts && opts.keepalive)
      });
      emitSync('synced');
      return Array.isArray(rows) ? rows[0] : rows;
    } catch (err) {
      emitSync('error', err && (err.code || err.message));
      throw err;
    }
  }

  async function upsertMenu(overrides, opts) {
    const s = readSession();
    if (!s || !s.id || s.provider !== 'neon') return null;
    emitSync('saving');
    try {
      const rows = await rest('/weekly_menus?on_conflict=user_id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: { user_id: s.id, overrides: overrides && typeof overrides === 'object' ? overrides : {} },
        keepalive: !!(opts && opts.keepalive)
      });
      emitSync('synced');
      return Array.isArray(rows) ? rows[0] : rows;
    } catch (err) {
      emitSync('error', err && (err.code || err.message));
      throw err;
    }
  }

  async function upsertCart(cart, opts) {
    const s = readSession();
    if (!s || !s.id || s.provider !== 'neon') return null;
    const c = cart || {};
    emitSync('saving');
    try {
      const rows = await rest('/shopping_carts?on_conflict=user_id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: {
          user_id: s.id,
          store: String(c.store || 'רמי לוי'),
          brands: c.brands && typeof c.brands === 'object' ? c.brands : {},
          removed: Array.isArray(c.removed) ? c.removed : [],
          extra_packs: c.extraPacks && typeof c.extraPacks === 'object' ? c.extraPacks : {},
          pantry_added: Array.isArray(c.pantryAdded) ? c.pantryAdded : []
        },
        keepalive: !!(opts && opts.keepalive)
      });
      emitSync('synced');
      return Array.isArray(rows) ? rows[0] : rows;
    } catch (err) {
      emitSync('error', err && (err.code || err.message));
      throw err;
    }
  }

  async function upsertOrna(chatState, a11yPrefs, opts, ssMeta) {
    const s = readSession();
    if (!s || !s.id || s.provider !== 'neon') return null;
    emitSync('saving');
    const a11yPayload = a11yPrefs && typeof a11yPrefs === 'object' ? Object.assign({}, a11yPrefs) : {};
    delete a11yPayload.__ss_meta;
    if (ssMeta && typeof ssMeta === 'object') {
      const meta = {};
      if (ssMeta.people !== undefined) meta.people = clampInt(ssMeta.people, 1, 8, 1);
      if (ssMeta.household !== undefined) meta.household = ssMeta.household;
      if (Object.keys(meta).length > 0) a11yPayload.__ss_meta = meta;
    }
    try {
      const rows = await rest('/orna_state?on_conflict=user_id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: {
          user_id: s.id,
          chat_state: chatState && typeof chatState === 'object' ? chatState : {},
          a11y_prefs: a11yPayload
        },
        keepalive: !!(opts && opts.keepalive)
      });
      emitSync('synced');
      return Array.isArray(rows) ? rows[0] : rows;
    } catch (err) {
      emitSync('error', err && (err.code || err.message));
      throw err;
    }
  }

  const api = {
    CONFIG,
    SESSION_KEY,
    lastSync,
    readSession,
    writeSession,
    signUp,
    signIn,
    signOut,
    getValidJwt,
    rest,
    loadAllUserData,
    upsertProfile,
    upsertMenu,
    upsertCart,
    upsertOrna
  };
  window.ShelfSenseNeon = api;
})();
