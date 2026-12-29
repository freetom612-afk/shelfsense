/* ShelfSense — Neon Managed Better Auth integration (window.ShelfSenseAuth).
 *
 * Requires assets/neon.js to be loaded right before this file in <head>.
 * On any page except login.html and accessibility.html, visitors without an active
 * Neon session are redirected to login.html?next=<page>. Profile / menu / cart /
 * orna / household data are stored in Neon PostgreSQL with Row-Level Security
 * and cached locally in localStorage.
 */
(function () {
  const SESSION_KEY = 'shelfsense_session';
  const Neon = window.ShelfSenseNeon;

  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const isLogin = page === 'login.html';

  // Developer mode: ?dev=1 turns it on in this browser, ?dev=0 turns it off. It only reveals internal details
  // (e.g. SKU codes in the cart) and is NOT a permission system.
  const DEV_KEY = 'shelfsense_dev';
  try {
    const dv = new URLSearchParams(location.search).get('dev');
    if (dv === '1') localStorage.setItem(DEV_KEY, '1');
    else if (dv === '0') localStorage.removeItem(DEV_KEY);
  } catch (e) { /* storage unavailable */ }
  const isDev = () => { try { return localStorage.getItem(DEV_KEY) === '1'; } catch (e) { return false; } };

  function isValidNeonSession(s) {
    return !!(s && s.email && s.id && s.provider === 'neon');
  }

  let session = read(SESSION_KEY);
  if (session && !isValidNeonSession(session)) {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    session = null;
  }

  // Only same-site page names are allowed as a redirect target (no open redirect)
  function safeNext(n) {
    return typeof n === 'string' && /^[a-z0-9\-]+\.html([?#][^\s]*)?$/i.test(n) && !/^login\.html/i.test(n) ? n : '';
  }

  // ---- gate ----
  if (!isLogin && page !== 'accessibility.html' && !isValidNeonSession(session)) {
    document.documentElement.style.visibility = 'hidden';
    location.replace('login.html?next=' + encodeURIComponent(page + location.search + location.hash));
    return;
  }

  const normEmail = (e) => String(e || '').trim().toLowerCase();
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function handleExpiredSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    if (!isLogin && page !== 'accessibility.html') {
      location.replace('login.html?next=' + encodeURIComponent(page + location.search + location.hash));
    }
  }

  const api = {
    SESSION_KEY,
    safeNext,
    isDev,
    handleExpiredSession,
    currentUser() {
      const s = read(SESSION_KEY);
      return isValidNeonSession(s) ? { id: s.id, email: s.email, name: s.name || '' } : null;
    },
    validate(email, password) {
      if (!EMAIL_RE.test(normEmail(email))) return 'כתובת המייל לא תקינה';
      if (String(password || '').length < 8) return 'הסיסמה חייבת להכיל לפחות 8 תווים';
      return '';
    },
    async signUp(name, email, password) {
      const e = normEmail(email);
      const bad = api.validate(e, password);
      if (bad) return { ok: false, error: bad };
      if (!Neon || !Neon.signUp) return { ok: false, error: 'רכיב החיבור ל-Neon לא נטען. רעננו את הדף.' };

      const res = await Neon.signUp(name, e, password);
      if (!res.ok) return { ok: false, error: res.error };

      if (window.ShelfSense) {
        const SS = window.ShelfSense;
        const cleanName = String(name || '').trim().slice(0, 40);
        const initProfile = Object.assign({}, SS.DEFAULT_PROFILE, {
          name: cleanName || (res.user && res.user.name) || '',
          themePref: window.ShelfSenseTheme ? window.ShelfSenseTheme.get() : SS.DEFAULT_PROFILE.themePref,
          completed: false
        });
        SS.saveProfile(initProfile);
        if (SS.flushCloud) {
          try { await SS.flushCloud(); } catch (err) { /* onboarding/dashboard will retry */ }
        }
      }
      return { ok: true };
    },
    async logIn(email, password) {
      const e = normEmail(email);
      const bad = api.validate(e, password);
      if (bad) return { ok: false, error: bad };
      if (!Neon || !Neon.signIn) return { ok: false, error: 'רכיב החיבור ל-Neon לא נטען. רעננו את הדף.' };

      const res = await Neon.signIn(e, password);
      if (!res.ok) return { ok: false, error: res.error };

      if (window.ShelfSense && window.ShelfSense.syncFromCloud) {
        try { await window.ShelfSense.syncFromCloud(); } catch (err) { /* pages also sync on load */ }
      }
      return { ok: true };
    },
    async logOut() {
      if (window.ShelfSense && window.ShelfSense.flushCloud) {
        try { await window.ShelfSense.flushCloud({ keepalive: true }); } catch (e) { /* ignore */ }
      }
      if (Neon && Neon.signOut) {
        try { await Neon.signOut(); } catch (e) { /* ignore */ }
      } else {
        try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
      }
      location.href = 'login.html';
    }
  };
  window.ShelfSenseAuth = api;

  // ---- user menu (avatar button + dropdown) ----
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function applySyncBadge(detail) {
    const dot = document.getElementById('ss-neon-dot');
    const txt = document.getElementById('ss-neon-text');
    const wrap = document.getElementById('ss-neon-status');
    if (!dot || !txt || !wrap) return;
    const status = detail && detail.status ? detail.status : 'synced';
    wrap.classList.remove('ss-sync-ok', 'ss-sync-saving', 'ss-sync-err');
    if (status === 'saving' || status === 'syncing') {
      wrap.classList.add('ss-sync-saving');
      txt.textContent = status === 'syncing' ? 'טוען מ-Neon...' : 'שומר ב-Neon...';
    } else if (status === 'error') {
      wrap.classList.add('ss-sync-err');
      txt.textContent = 'שגיאת סנכרון';
    } else {
      wrap.classList.add('ss-sync-ok');
      txt.textContent = 'מסונכרן ל-Neon DB';
    }
  }

  function injectUserCss() {
    if (document.getElementById('ss-user-css')) return;
    const st = document.createElement('style');
    st.id = 'ss-user-css';
    st.textContent = `
      #ss-user-btn{display:flex;align-items:center;gap:8px;height:40px;padding:0 4px 0 12px;border-radius:9999px;border:1px solid rgb(var(--ss-outline-variant,226 232 240));background:rgb(var(--ss-surface-container-lowest,255 255 255));cursor:pointer;font:600 13px/1 Rubik,sans-serif;color:rgb(var(--ss-on-surface,15 23 42));flex-shrink:0}
      #ss-user-btn:hover{border-color:rgb(var(--ss-primary,15 118 110))}
      #ss-user-btn .ss-user-avatar{width:30px;height:30px;border-radius:9999px;background:rgb(var(--ss-primary,15 118 110));color:rgb(var(--ss-on-primary,255 255 255));display:flex;align-items:center;justify-content:center;font-weight:700}
      #ss-user-menu{position:absolute;top:calc(100% + 8px);inset-inline-end:0;min-width:242px;z-index:80;background:rgb(var(--ss-surface-container-lowest,255 255 255));border:1px solid rgb(var(--ss-outline-variant,226 232 240));border-radius:16px;box-shadow:0 12px 28px -8px rgba(15,23,42,.22);padding:8px;font:400 14px/1.4 Rubik,sans-serif;color:rgb(var(--ss-on-surface,15 23 42));text-align:right}
      html.dark #ss-user-btn{background:rgb(var(--ss-surface-container-lowest,19 28 46));border-color:rgb(var(--ss-outline-variant,41 55 77));color:rgb(var(--ss-on-surface,241 245 249))}
      html.dark #ss-user-btn .ss-user-avatar{background:rgb(var(--ss-primary,45 212 191));color:rgb(var(--ss-on-primary,4 47 46))}
      html.dark #ss-user-menu{background:rgb(var(--ss-surface-container-lowest,19 28 46));border-color:rgb(var(--ss-outline-variant,41 55 77));color:rgb(var(--ss-on-surface,241 245 249));box-shadow:0 16px 36px -8px rgba(2,6,23,.65)}
      #ss-user-menu .ss-u-head{padding:8px 12px 10px;border-bottom:1px solid rgb(var(--ss-outline-variant,226 232 240));margin-bottom:6px}
      html.dark #ss-user-menu .ss-u-head,html.dark #ss-user-menu .ss-u-theme{border-bottom-color:rgb(var(--ss-outline-variant,41 55 77))}
      #ss-user-menu .ss-u-name{font-weight:600}
      #ss-user-menu .ss-u-email{font-size:12px;color:rgb(var(--ss-on-surface-variant,71 85 105));text-align:right;overflow-wrap:anywhere}
      html.dark #ss-user-menu .ss-u-email,html.dark #ss-user-menu .ss-u-theme-lbl{color:rgb(var(--ss-on-surface-variant,203 213 225))}
      #ss-neon-status{display:flex;align-items:center;gap:6px;margin-top:6px;font-size:12px;font-weight:500}
      #ss-neon-dot{width:8px;height:8px;border-radius:9999px;flex-shrink:0}
      #ss-neon-status.ss-sync-ok{color:#047857} #ss-neon-status.ss-sync-ok #ss-neon-dot{background:#047857}
      #ss-neon-status.ss-sync-saving{color:#B45309} #ss-neon-status.ss-sync-saving #ss-neon-dot{background:#B45309}
      #ss-neon-status.ss-sync-err{color:#DC2626} #ss-neon-status.ss-sync-err #ss-neon-dot{background:#DC2626}
      html.dark #ss-neon-status.ss-sync-ok{color:#34D399} html.dark #ss-neon-status.ss-sync-ok #ss-neon-dot{background:#34D399}
      html.dark #ss-neon-status.ss-sync-saving{color:#FBBF24} html.dark #ss-neon-status.ss-sync-saving #ss-neon-dot{background:#FBBF24}
      html.dark #ss-neon-status.ss-sync-err{color:#F87171} html.dark #ss-neon-status.ss-sync-err #ss-neon-dot{background:#F87171}
      #ss-user-menu .ss-u-theme{padding:6px 12px 10px;border-bottom:1px solid rgb(var(--ss-outline-variant,226 232 240));margin-bottom:6px}
      #ss-user-menu .ss-u-theme-lbl{display:block;font-size:11px;font-weight:600;color:rgb(var(--ss-on-surface-variant,71 85 105));margin-bottom:6px}
      #ss-user-menu .ss-u-theme-row{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;background:rgb(var(--ss-surface-container,238 242 246));padding:3px;border-radius:10px}
      html.dark #ss-user-menu .ss-u-theme-row{background:rgb(var(--ss-surface-container,30 41 59))}
      #ss-user-menu .ss-u-theme-btn{border:0;border-radius:7px;background:transparent;color:rgb(var(--ss-on-surface-variant,71 85 105));font:600 12px/1.2 Rubik,sans-serif;padding:6px 4px;cursor:pointer;transition:background-color .15s,color .15s}
      html.dark #ss-user-menu .ss-u-theme-btn{color:rgb(var(--ss-on-surface-variant,203 213 225))}
      #ss-user-menu .ss-u-theme-btn[aria-pressed="true"]{background:rgb(var(--ss-surface-container-lowest,255 255 255));color:rgb(var(--ss-primary,15 118 110));box-shadow:0 1px 3px rgba(15,23,42,.12)}
      html.dark #ss-user-menu .ss-u-theme-btn[aria-pressed="true"]{background:rgb(var(--ss-surface-container-highest,51 65 85));color:rgb(var(--ss-primary,45 212 191));box-shadow:0 1px 3px rgba(2,6,23,.4)}
      #ss-user-menu .ss-u-link{display:block;padding:9px 12px;border-radius:8px;color:rgb(var(--ss-on-surface,15 23 42));text-decoration:none}
      html.dark #ss-user-menu .ss-u-link{color:rgb(var(--ss-on-surface,241 245 249))}
      #ss-user-menu .ss-u-link:hover{background:rgb(var(--ss-surface-container-low,241 245 249))}
      html.dark #ss-user-menu .ss-u-link:hover{background:rgb(var(--ss-surface-container-low,24 35 56))}
      #ss-user-menu .ss-u-dev{color:#B45309;background:#FFFBEB}
      html.dark #ss-user-menu .ss-u-dev{color:#FCD34D;background:#451A03}
      #ss-user-menu #ss-logout{display:block;width:100%;text-align:right;padding:9px 12px;border-radius:8px;border:0;background:none;color:#B91C1C;font:600 14px Rubik,sans-serif;cursor:pointer}
      #ss-user-menu #ss-logout:hover{background:rgb(var(--ss-error-container,254 226 226))}
      html.dark #ss-user-menu #ss-logout{color:#F87171}
      @media (max-width:767px){.ss-user-name{display:none}#ss-user-btn{padding:0 4px!important}}
    `;
    document.head.appendChild(st);
  }

  function mountUserMenu() {
    const user = api.currentUser();
    // No account button on the login page or inside the full-screen Reel player
    if (!user || isLogin || page === 'reel.html' || page === 'cook.html' || page === 'short.html' || document.getElementById('ss-user-btn')) return;
    const slot = document.getElementById('ss-user-slot') ||
      (document.querySelector('header > div') && Object.assign(document.createElement('span'), { id: 'ss-user-slot' }));
    if (!slot) return;
    if (!slot.isConnected) document.querySelector('header > div').appendChild(slot);
    injectUserCss();

    const label = user.name || user.email.split('@')[0];
    const initial = (label.trim()[0] || '?').toUpperCase();
    slot.style.position = 'relative';
    slot.style.display = 'inline-flex';
    slot.innerHTML = `
      <button type="button" id="ss-user-btn" aria-haspopup="true" aria-expanded="false" aria-label="חשבון: ${esc(label)}">
        <span class="ss-user-name" style="max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(label)}</span>
        <span class="ss-user-avatar">${esc(initial)}</span>
      </button>
      <div id="ss-user-menu" role="menu" hidden>
        <div class="ss-u-head">
          <div class="ss-u-name">${esc(label)}</div>
          <div dir="ltr" class="ss-u-email">${esc(user.email)}</div>
          <div id="ss-neon-status" class="ss-sync-ok">
            <span id="ss-neon-dot"></span>
            <span id="ss-neon-text">מסונכרן ל-Neon DB</span>
          </div>
        </div>
        <div class="ss-u-theme" role="group" aria-label="ערכת תצוגה">
          <span class="ss-u-theme-lbl">ערכת תצוגה</span>
          <div class="ss-u-theme-row">
            <button type="button" class="ss-u-theme-btn" data-menu-theme="light" aria-pressed="false">בהיר</button>
            <button type="button" class="ss-u-theme-btn" data-menu-theme="dark" aria-pressed="false">כהה</button>
            <button type="button" class="ss-u-theme-btn" data-menu-theme="system" aria-pressed="false">מערכת</button>
          </div>
        </div>
        <a role="menuitem" class="ss-u-link" href="cookbook.html?tab=favorites">הספר האישי שלי (מועדפים)</a>
        <a role="menuitem" class="ss-u-link" href="account.html">הגדרות חשבון ושיתוף</a>
        <a role="menuitem" class="ss-u-link" href="progress.html">מעקב התקדמות והיסטוריה</a>
        <a role="menuitem" class="ss-u-link" href="onboarding.html">עריכת פרופיל ותזונה</a>
        ${isDev() ? '<a role="menuitem" class="ss-u-link ss-u-dev" href="?dev=0">מצב מפתח פעיל · לחצו לכיבוי</a>' : ''}
        <button role="menuitem" type="button" id="ss-logout">התנתקות</button>
      </div>`;
    const btn = slot.querySelector('#ss-user-btn');
    const menu = slot.querySelector('#ss-user-menu');
    const setOpen = (open) => { menu.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false'); };
    const syncThemeBtns = () => {
      const cur = window.ShelfSenseTheme ? window.ShelfSenseTheme.get() : (document.documentElement.classList.contains('dark') ? 'dark' : 'light');
      menu.querySelectorAll('[data-menu-theme]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.menuTheme === cur));
      });
    };
    btn.addEventListener('click', (e) => { e.stopPropagation(); syncThemeBtns(); setOpen(menu.hidden); });
    menu.querySelectorAll('[data-menu-theme]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.ShelfSenseTheme) window.ShelfSenseTheme.set(b.dataset.menuTheme, { source: 'user' });
        syncThemeBtns();
      });
    });
    window.addEventListener('shelfsense:theme', syncThemeBtns);
    document.addEventListener('click', (e) => { if (!slot.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
    slot.querySelector('#ss-logout').addEventListener('click', api.logOut);
    applySyncBadge(Neon && Neon.lastSync);
    window.addEventListener('shelfsense:sync', (e) => applySyncBadge(e.detail));
    syncThemeBtns();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountUserMenu);
  else mountUserMenu();
})();
