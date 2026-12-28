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
    if (status === 'saving' || status === 'syncing') {
      dot.style.background = '#B45309';
      wrap.style.color = '#B45309';
      txt.textContent = status === 'syncing' ? 'טוען מ-Neon...' : 'שומר ב-Neon...';
    } else if (status === 'error') {
      dot.style.background = '#DC2626';
      wrap.style.color = '#DC2626';
      txt.textContent = 'שגיאת סנכרון';
    } else {
      dot.style.background = '#047857';
      wrap.style.color = '#047857';
      txt.textContent = 'מסונכרן ל-Neon DB';
    }
  }

  function mountUserMenu() {
    const user = api.currentUser();
    // No account button on the login page or inside the full-screen Reel player
    if (!user || isLogin || page === 'reel.html' || page === 'cook.html' || page === 'short.html' || document.getElementById('ss-user-btn')) return;
    const slot = document.getElementById('ss-user-slot') ||
      (document.querySelector('header > div') && Object.assign(document.createElement('span'), { id: 'ss-user-slot' }));
    if (!slot) return;
    if (!slot.isConnected) document.querySelector('header > div').appendChild(slot);

    const label = user.name || user.email.split('@')[0];
    const initial = (label.trim()[0] || '?').toUpperCase();
    slot.style.position = 'relative';
    slot.style.display = 'inline-flex';
    slot.innerHTML = `
      <button type="button" id="ss-user-btn" aria-haspopup="true" aria-expanded="false" aria-label="חשבון: ${esc(label)}"
        style="display:flex;align-items:center;gap:8px;height:40px;padding:0 4px 0 12px;border-radius:9999px;border:1px solid #E2E8F0;background:#fff;cursor:pointer;font:600 13px/1 Rubik,sans-serif;color:#0F172A">
        <span class="ss-user-name" style="max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(label)}</span>
        <span style="width:30px;height:30px;border-radius:9999px;background:#0F766E;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700">${esc(initial)}</span>
      </button>
      <div id="ss-user-menu" role="menu" hidden
        style="position:absolute;top:calc(100% + 8px);inset-inline-end:0;min-width:230px;z-index:80;background:#fff;border:1px solid #E2E8F0;border-radius:16px;box-shadow:0 12px 28px -8px rgba(15,23,42,.22);padding:8px;font:400 14px/1.4 Rubik,sans-serif;color:#0F172A;text-align:right">
        <div style="padding:8px 12px 10px;border-bottom:1px solid #E2E8F0;margin-bottom:6px">
          <div style="font-weight:600">${esc(label)}</div>
          <div dir="ltr" style="font-size:12px;color:#475569;text-align:right;overflow-wrap:anywhere">${esc(user.email)}</div>
          <div id="ss-neon-status" style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:12px;color:#047857;font-weight:500">
            <span id="ss-neon-dot" style="width:8px;height:8px;border-radius:9999px;background:#047857;flex-shrink:0"></span>
            <span id="ss-neon-text">מסונכרן ל-Neon DB</span>
          </div>
        </div>
        <a role="menuitem" href="account.html" style="display:block;padding:9px 12px;border-radius:8px;color:#0F172A;text-decoration:none">הגדרות חשבון ושיתוף</a>
        <a role="menuitem" href="progress.html" style="display:block;padding:9px 12px;border-radius:8px;color:#0F172A;text-decoration:none">מעקב התקדמות והיסטוריה</a>
        <a role="menuitem" href="onboarding.html" style="display:block;padding:9px 12px;border-radius:8px;color:#0F172A;text-decoration:none">עריכת פרופיל ותזונה</a>
        ${isDev() ? '<a role="menuitem" href="?dev=0" style="display:block;padding:9px 12px;border-radius:8px;color:#B45309;text-decoration:none;background:#FFFBEB">מצב מפתח פעיל · לחצו לכיבוי</a>' : ''}
        <button role="menuitem" type="button" id="ss-logout" style="display:block;width:100%;text-align:right;padding:9px 12px;border-radius:8px;border:0;background:none;color:#B91C1C;font:600 14px Rubik,sans-serif;cursor:pointer">התנתקות</button>
      </div>`;
    const btn = slot.querySelector('#ss-user-btn');
    const menu = slot.querySelector('#ss-user-menu');
    const setOpen = (open) => { menu.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false'); };
    btn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(menu.hidden); });
    document.addEventListener('click', (e) => { if (!slot.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
    slot.querySelector('#ss-logout').addEventListener('click', api.logOut);
    applySyncBadge(Neon && Neon.lastSync);
    window.addEventListener('shelfsense:sync', (e) => applySyncBadge(e.detail));
    // On phones show only the avatar so the header stays compact
    const st = document.createElement('style');
    st.textContent = '@media (max-width:767px){.ss-user-name{display:none}#ss-user-btn{padding:0 4px!important}}';
    document.head.appendChild(st);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountUserMenu);
  else mountUserMenu();
})();
