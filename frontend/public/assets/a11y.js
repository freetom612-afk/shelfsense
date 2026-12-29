/* ShelfSense — accessibility layer (window.ShelfSenseA11y).
 * Load right after assets/auth.js in <head> of every page.
 *
 *  1. Settings toolbar ("נגישות"): text size, high contrast, underlined links, readable font, text spacing,
 *     stop animations. Saved in localStorage (shelfsense_a11y) and applied on every page.
 *  2. Skip link ("דלג לתוכן הראשי") + a focusable main landmark.
 *  3. Global :focus-visible ring, and prefers-reduced-motion support.
 *  4. Screen-reader hygiene: icon-font ligatures ("close", "arrow_back") and decorative SVG/separators are hidden
 *     from assistive technology (also for elements added later).
 *  5. Link to the accessibility statement (accessibility.html) in the panel and in page footers.
 *  6. trapFocus(): focus containment + Escape for dialogs.
 *
 * This is a helper layer. The real conformance work is in the page markup (labels, landmarks, contrast, titles).
 */
(function () {
  const KEY = 'shelfsense_a11y';
  const THEME_KEY = 'shelfsense_theme';
  const THEME_TS_KEY = 'shelfsense_theme_ts';
  const THEME_DIRTY_KEY = 'shelfsense_theme_dirty';
  const VALID_THEMES = ['light', 'dark', 'system'];
  const DEFAULT_THEME = 'light';
  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const IMMERSIVE = page === 'reel.html' || page === 'cook.html' || page === 'short.html'; // full-screen pages: apply settings, no floating button

  // ---------- Zero-FOUC theme engine (window.ShelfSenseTheme) ----------
  const sessionEmail = () => {
    try { const s = JSON.parse(localStorage.getItem('shelfsense_session')); return s && s.email ? String(s.email) : ''; } catch (e) { return ''; }
  };
  const scopedKey = (base) => { const em = sessionEmail(); return em ? base + ':' + em : ''; };
  const acctThemeKey = () => scopedKey(THEME_KEY);
  const normTheme = (v) => (VALID_THEMES.includes(v) ? v : DEFAULT_THEME);
  const readThemePref = () => {
    try {
      const ak = acctThemeKey();
      const v = (ak && localStorage.getItem(ak)) || localStorage.getItem(THEME_KEY);
      return normTheme(v);
    } catch (e) { return DEFAULT_THEME; }
  };
  const readThemeTs = () => {
    try {
      const ak = scopedKey(THEME_TS_KEY);
      const raw = (ak && localStorage.getItem(ak)) || localStorage.getItem(THEME_TS_KEY);
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch (e) { return 0; }
  };
  const isThemeDirty = () => {
    try {
      const ak = scopedKey(THEME_DIRTY_KEY);
      if (ak && localStorage.getItem(ak) !== null) return localStorage.getItem(ak) === '1';
      return localStorage.getItem(THEME_DIRTY_KEY) === '1';
    } catch (e) { return false; }
  };
  const writeThemeMeta = (ts, dirty) => {
    try {
      const akTs = scopedKey(THEME_TS_KEY);
      const akDirty = scopedKey(THEME_DIRTY_KEY);
      if (ts !== null && ts !== undefined) {
        const val = String(Math.max(0, Number(ts) || 0));
        if (akTs) localStorage.setItem(akTs, val);
        localStorage.setItem(THEME_TS_KEY, val);
      }
      if (dirty !== null && dirty !== undefined) {
        if (dirty) {
          if (akDirty) localStorage.setItem(akDirty, '1');
          localStorage.setItem(THEME_DIRTY_KEY, '1');
        } else {
          if (akDirty) localStorage.removeItem(akDirty);
          localStorage.removeItem(THEME_DIRTY_KEY);
        }
      }
    } catch (e) { /* storage blocked */ }
  };
  const writeThemePref = (pref) => {
    try {
      const ak = acctThemeKey();
      if (ak) localStorage.setItem(ak, pref);
      localStorage.setItem(THEME_KEY, pref);
    } catch (e) { /* storage blocked */ }
  };
  const mql = (() => {
    try { return window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null; } catch (e) { return null; }
  })();
  const resolveDark = (pref) => pref === 'dark' || (pref === 'system' && !!(mql && mql.matches));
  let themePref = readThemePref();

  function applyTheme(pref, source) {
    const clean = normTheme(pref);
    const isDark = resolveDark(clean);
    if (!IMMERSIVE) {
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
      if (document.head) {
        let meta = document.querySelector('meta[name="theme-color"]');
        if (!meta) {
          meta = document.createElement('meta');
          meta.setAttribute('name', 'theme-color');
          document.head.appendChild(meta);
        }
        meta.setAttribute('content', isDark ? '#0B1120' : '#F8FAFC');
      }
    }
    try {
      window.dispatchEvent(new CustomEvent('shelfsense:theme', { detail: { pref: clean, dark: isDark, source: source || 'init' } }));
    } catch (e) { /* ignore */ }
  }

  const themeApi = {
    VALID: VALID_THEMES.slice(),
    DEFAULT: DEFAULT_THEME,
    get: () => themePref,
    isDark: () => resolveDark(themePref),
    getUpdatedAt: () => readThemeTs(),
    isDirty: () => isThemeDirty(),
    markSynced(syncedPref, serverTs) {
      if (syncedPref && syncedPref !== themePref) return false;
      const curTs = readThemeTs();
      const nextTs = serverTs && Number(serverTs) > curTs ? Number(serverTs) : null;
      writeThemeMeta(nextTs, false);
      return true;
    },
    set(pref, opts) {
      const clean = normTheme(pref);
      const src = (opts && opts.source) || 'user';
      themePref = clean;
      writeThemePref(clean);
      if (src === 'user') {
        writeThemeMeta(Date.now(), true);
      } else if (src === 'cloud') {
        const ts = (opts && Number(opts.updatedAt) > 0) ? Number(opts.updatedAt) : Date.now();
        writeThemeMeta(ts, false);
      }
      applyTheme(clean, src);
      return clean;
    },
    toggle() {
      return themeApi.set(themeApi.isDark() ? 'light' : 'dark', { source: 'user' });
    },
    syncFromAccount(source) {
      const next = readThemePref();
      themePref = next;
      applyTheme(next, source || 'account');
      return next;
    }
  };
  window.ShelfSenseTheme = themeApi;
  applyTheme(themePref, 'init');

  if (mql) {
    const onSystemChange = () => { if (themePref === 'system') applyTheme('system', 'system'); };
    if (mql.addEventListener) mql.addEventListener('change', onSystemChange);
    else if (mql.addListener) mql.addListener(onSystemChange);
  }
  window.addEventListener('storage', (e) => {
    if (!e || (e.key !== THEME_KEY && e.key !== acctThemeKey())) return;
    const next = readThemePref();
    if (next !== themePref) {
      themePref = next;
      applyTheme(next, 'storage');
    }
  });
  // Re-sync when restored from browser Back/Forward Cache (bfcache)
  window.addEventListener('pageshow', () => {
    themeApi.syncFromAccount('pageshow');
  });

  const DEFAULTS = { size: 0, contrast: false, links: false, font: false, spacing: false, motion: false };
  const SIZES = [1, 1.15, 1.3, 1.5];
  const read = () => { try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { return Object.assign({}, DEFAULTS); } };
  const write = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage blocked */ } };
  let st = read();

  // ---------- CSS ----------
  const css = `
.ss-skip{position:fixed;top:8px;inset-inline-start:8px;z-index:100000;background:#0F172A;color:#fff;padding:12px 18px;border-radius:8px;font:600 16px 'Rubik',sans-serif;text-decoration:none;transform:translateY(-220%);transition:transform .15s}
.ss-skip:focus{transform:none}
:focus-visible{outline:3px solid #0F766E!important;outline-offset:2px!important;box-shadow:0 0 0 6px #fff!important}
main:focus{outline:none!important;box-shadow:none!important}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}
html.ss-nomotion *,html.ss-nomotion *::before,html.ss-nomotion *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
html.ss-links a{text-decoration:underline!important;text-underline-offset:3px}
html.ss-font body *:not(.material-symbols-outlined):not(svg *){font-family:Arial,'Segoe UI',Tahoma,sans-serif!important}
html.ss-spacing body *:not(.material-symbols-outlined){line-height:1.8!important;letter-spacing:.04em!important;word-spacing:.12em!important}
html.ss-s1{zoom:1.15}html.ss-s2{zoom:1.3}html.ss-s3{zoom:1.5}

#ss-a11y-root{position:fixed;inset-inline-start:16px;bottom:16px;z-index:9981;font-family:'Rubik',Arial,sans-serif;direction:rtl}
body.ss-has-tabbar #ss-a11y-root{bottom:76px}
body.ss-has-tabbar.ss-has-dock #ss-a11y-root{bottom:148px}
@media (min-width:768px){#ss-a11y-root{bottom:20px}}
/* phone: the panel opens above the button, so its height must leave room for the bars under it */
@media (max-width:767px){body.ss-has-tabbar #ss-a11y-panel{max-height:calc(100vh / var(--ss-z,1) - 152px)}body.ss-has-tabbar.ss-has-dock #ss-a11y-panel{max-height:calc(100vh / var(--ss-z,1) - 224px)}}
#ss-a11y-btn{width:52px;height:52px;border-radius:9999px;background:#1D4ED8;color:#fff;border:3px solid #fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 8px 22px -6px rgba(15,23,42,.5)}
#ss-a11y-btn:hover{background:#1E40AF}
#ss-a11y-panel{position:absolute;bottom:64px;inset-inline-start:0;width:min(320px,calc((100vw - 32px) / var(--ss-z,1)));max-height:min(calc(78vh / var(--ss-z,1)),560px);overflow:auto;background:#fff;color:#0F172A;border:1px solid #CBD5E1;border-radius:16px;box-shadow:0 20px 44px -12px rgba(15,23,42,.35);padding:14px;text-align:right}
#ss-a11y-panel[hidden]{display:none}
#ss-a11y-panel h2{font:700 18px 'Rubik',sans-serif;margin:0}
.ss-a-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
.ss-a-x{width:36px;height:36px;border-radius:8px;border:1px solid #CBD5E1;background:#fff;color:#0F172A;font:700 20px/1 sans-serif;cursor:pointer}
.ss-a-size{display:flex;align-items:center;gap:8px;margin-bottom:10px}
.ss-a-size output{flex:1;text-align:center;font:600 15px 'Rubik',sans-serif}
.ss-a-theme-wrap{margin-bottom:10px}
.ss-a-theme-lbl{display:block;font:600 13px 'Rubik',sans-serif;margin-bottom:6px;color:#475569}
.ss-a-theme{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.ss-a-btn{min-height:44px;border-radius:10px;border:1px solid #94A3B8;background:#fff;color:#0F172A;font:600 15px 'Rubik',sans-serif;cursor:pointer;padding:0 12px;display:flex;align-items:center;justify-content:center;gap:8px}
.ss-a-btn[aria-pressed="true"]{background:#0F172A;color:#fff;border-color:#0F172A}
.ss-a-theme .ss-a-btn{min-height:38px;padding:0 6px;font-size:13px}
.ss-a-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ss-a-foot{display:flex;flex-direction:column;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid #E2E8F0}
.ss-a-foot a{color:#1D4ED8;font:600 15px 'Rubik',sans-serif}
.ss-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
html.dark .ss-skip{background:#2DD4BF;color:#042F2E}
html.dark :focus-visible{outline:3px solid #2DD4BF!important;outline-offset:2px!important;box-shadow:0 0 0 6px #0B1120!important}
html.dark #ss-a11y-btn{border-color:#0B1120}
html.dark #ss-a11y-panel{background:#131C2E;color:#F1F5F9;border-color:#29374D;box-shadow:0 20px 44px -12px rgba(2,6,23,.65)}
html.dark .ss-a-x{background:#1E293B;color:#F1F5F9;border-color:#334155}
html.dark .ss-a-theme-lbl{color:#CBD5E1}
html.dark .ss-a-btn{background:#1E293B;color:#F1F5F9;border-color:#475569}
html.dark .ss-a-btn[aria-pressed="true"]{background:#2DD4BF;color:#042F2E;border-color:#2DD4BF}
html.dark .ss-a-foot{border-top-color:#29374D}
html.dark .ss-a-foot a{color:#5EEAD4}
/* High contrast (always last so it overrides both light and dark modes) */
html.ss-hc body{background:#000!important}
html.ss-hc body *:not(:where(img,svg,svg *,video,canvas,.material-symbols-outlined)){background-color:#000!important;background-image:none!important;color:#fff!important;border-color:#fff!important;box-shadow:none!important;text-shadow:none!important}
html.ss-hc body a,html.ss-hc body a *,html.ss-hc .ss-a-foot a,html.dark.ss-hc .ss-a-foot a{color:#FFEB3B!important}
html.ss-hc button,html.ss-hc input,html.ss-hc select,html.ss-hc textarea{border:2px solid #fff!important}
html.ss-hc :focus-visible,html.dark.ss-hc :focus-visible{outline-color:#FFEB3B!important;box-shadow:none!important}
html.ss-hc svg{filter:contrast(1.2) saturate(1.2)}
html.ss-hc #ss-a11y-btn,html.dark.ss-hc #ss-a11y-btn{background:#000!important;border-color:#FFEB3B!important;color:#FFEB3B!important}
html.ss-hc #ss-a11y-panel,html.dark.ss-hc #ss-a11y-panel{background:#000!important;color:#fff!important;border-color:#fff!important;box-shadow:none!important}
html.ss-hc .ss-a-btn[aria-pressed="true"],html.dark.ss-hc .ss-a-btn[aria-pressed="true"]{background:#000!important;color:#FFEB3B!important;border-color:#FFEB3B!important}
html.ss-hc #ss-theme-toggle,html.dark.ss-hc #ss-theme-toggle{background:#000!important;color:#FFEB3B!important;border-color:#FFEB3B!important}
`;
  function injectCss() {
    if (document.getElementById('ss-a11y-css')) return;
    const s = document.createElement('style'); s.id = 'ss-a11y-css'; s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }

  // ---------- apply settings ----------
  function apply() {
    const c = document.documentElement.classList;
    SIZES.forEach((_, i) => c.toggle('ss-s' + i, i > 0 && st.size === i));
    document.documentElement.style.setProperty('--ss-z', String(SIZES[st.size] || 1));
    c.toggle('ss-hc', !!st.contrast); c.toggle('ss-links', !!st.links); c.toggle('ss-font', !!st.font);
    c.toggle('ss-spacing', !!st.spacing); c.toggle('ss-nomotion', !!st.motion);
  }
  injectCss(); apply();

  // ---------- helpers ----------
  const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  const focusables = (root) => [...root.querySelectorAll(FOCUSABLE)].filter((e) => e.offsetParent !== null || e === document.activeElement);

  /** Keep Tab inside `root`, call onEscape on Esc. Returns a release function. */
  function trapFocus(root, onEscape) {
    const h = (e) => {
      if (e.key === 'Escape') { if (onEscape) { e.stopPropagation(); onEscape(); } return; }
      if (e.key !== 'Tab') return;
      const f = focusables(root); if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', h, true);
    return () => document.removeEventListener('keydown', h, true);
  }

  // ---------- DOM fixes ----------
  function hideDecorative(root) {
    (root || document).querySelectorAll('.material-symbols-outlined:not([aria-hidden]), svg:not([role]):not([aria-label]):not([aria-hidden])').forEach((e) => e.setAttribute('aria-hidden', 'true'));
    (root || document).querySelectorAll('span:not([aria-hidden])').forEach((e) => {
      if (!e.children.length && /^[•·|\/–—]$/.test(e.textContent.trim())) e.setAttribute('aria-hidden', 'true');
    });
  }

  function landmarks() {
    const main = document.querySelector('main, [role=main]');
    if (main) {
      if (!main.id) main.id = 'ss-main';
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    }
    if (!document.querySelector('.ss-skip') && main) {
      const a = document.createElement('a'); a.className = 'ss-skip'; a.href = '#' + main.id; a.textContent = 'דלג לתוכן הראשי';
      a.addEventListener('click', (e) => { e.preventDefault(); main.focus(); main.scrollIntoView({ block: 'start' }); });
      document.body.insertBefore(a, document.body.firstChild);
    }
    // several <nav> landmarks need distinct names
    const navs = [...document.querySelectorAll('nav')].filter((n) => !n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby'));
    if (document.querySelectorAll('nav').length > 1) navs.forEach((n, i) => n.setAttribute('aria-label', n.closest('footer') ? 'קישורי תחתית' : (i === 0 ? 'ניווט ראשי' : 'ניווט משני')));
  }

  function statementLinks() {
    if (page === 'accessibility.html') return;
    document.querySelectorAll('footer').forEach((f) => {
      if (f.querySelector('a[href="accessibility.html"]')) return;
      const a = document.createElement('a'); a.href = 'accessibility.html'; a.textContent = 'הצהרת נגישות';
      a.style.cssText = 'display:inline-block;margin:6px 12px;font-weight:600;text-decoration:underline;color:inherit';
      f.appendChild(a);
    });
  }

  // ---------- toolbar ----------
  function toolbar() {
    if (IMMERSIVE || document.getElementById('ss-a11y-root') || !document.body) return;
    const root = document.createElement('div'); root.id = 'ss-a11y-root';
    root.innerHTML = `
      <button type="button" id="ss-a11y-btn" aria-expanded="false" aria-controls="ss-a11y-panel" aria-label="תפריט נגישות" title="נגישות">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm8 6.5-5.5.8v3.2l2.1 8.2-2 .6-1.9-6.6h-1.4l-1.9 6.6-2-.6 2.1-8.2V9.3L4 8.5l.3-2 6.6.9h2.2l6.6-.9z"/></svg>
      </button>
      <div id="ss-a11y-panel" role="dialog" aria-label="הגדרות נגישות" hidden>
        <div class="ss-a-head"><h2>נגישות</h2><button type="button" class="ss-a-x" id="ss-a-close" aria-label="סגירת תפריט הנגישות">×</button></div>
        <div class="ss-a-size" role="group" aria-label="גודל טקסט">
          <button type="button" class="ss-a-btn" id="ss-a-dec" aria-label="הקטנת טקסט">א−</button>
          <output id="ss-a-size-out" aria-live="polite"></output>
          <button type="button" class="ss-a-btn" id="ss-a-inc" aria-label="הגדלת טקסט">א+</button>
        </div>
        <div class="ss-a-theme-wrap">
          <span class="ss-a-theme-lbl" id="ss-a-theme-lbl">ערכת תצוגה</span>
          <div class="ss-a-theme" role="group" aria-labelledby="ss-a-theme-lbl">
            <button type="button" class="ss-a-btn" data-theme-pref="light" aria-pressed="false">בהיר</button>
            <button type="button" class="ss-a-btn" data-theme-pref="dark" aria-pressed="false">כהה</button>
            <button type="button" class="ss-a-btn" data-theme-pref="system" aria-pressed="false">מערכת</button>
          </div>
        </div>
        <div class="ss-a-grid">
          <button type="button" class="ss-a-btn" data-opt="contrast" aria-pressed="false">ניגודיות גבוהה</button>
          <button type="button" class="ss-a-btn" data-opt="links" aria-pressed="false">קישורים עם קו תחתון</button>
          <button type="button" class="ss-a-btn" data-opt="font" aria-pressed="false">גופן קריא</button>
          <button type="button" class="ss-a-btn" data-opt="spacing" aria-pressed="false">ריווח טקסט</button>
          <button type="button" class="ss-a-btn" data-opt="motion" aria-pressed="false">עצירת אנימציות</button>
          <button type="button" class="ss-a-btn" id="ss-a-reset">איפוס הגדרות</button>
        </div>
        <div class="ss-a-foot"><a href="accessibility.html">הצהרת נגישות</a></div>
        <div class="ss-sr" role="status" aria-live="polite" id="ss-a-live"></div>
      </div>`;
    document.body.appendChild(root);
    const btn = root.querySelector('#ss-a11y-btn'), panel = root.querySelector('#ss-a11y-panel'), live = root.querySelector('#ss-a-live');
    const out = root.querySelector('#ss-a-size-out');
    let release = null;
    const open = (on) => {
      panel.hidden = !on; btn.setAttribute('aria-expanded', String(on));
      if (on) { release = trapFocus(panel, () => open(false)); root.querySelector('#ss-a-close').focus(); }
      else { if (release) release(); release = null; btn.focus(); }
    };
    const refresh = (msg) => {
      out.textContent = 'גודל טקסט: ' + Math.round(SIZES[st.size] * 100) + '%';
      root.querySelectorAll('[data-opt]').forEach((b) => b.setAttribute('aria-pressed', String(!!st[b.dataset.opt])));
      root.querySelectorAll('[data-theme-pref]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themePref === themeApi.get())));
      root.querySelector('#ss-a-dec').disabled = st.size === 0; root.querySelector('#ss-a-inc').disabled = st.size === SIZES.length - 1;
      if (msg) live.textContent = msg;
    };
    const THEME_LABELS = { light: 'מצב בהיר', dark: 'מצב כהה', system: 'לפי מערכת ההפעלה' };
    btn.addEventListener('click', () => open(panel.hidden));
    root.querySelector('#ss-a-close').addEventListener('click', () => open(false));
    root.querySelector('#ss-a-dec').addEventListener('click', () => { st.size = Math.max(0, st.size - 1); write(st); apply(); refresh('גודל הטקסט ' + Math.round(SIZES[st.size] * 100) + '%'); });
    root.querySelector('#ss-a-inc').addEventListener('click', () => { st.size = Math.min(SIZES.length - 1, st.size + 1); write(st); apply(); refresh('גודל הטקסט ' + Math.round(SIZES[st.size] * 100) + '%'); });
    root.querySelectorAll('[data-theme-pref]').forEach((b) => b.addEventListener('click', () => {
      const p = themeApi.set(b.dataset.themePref, { source: 'user' });
      refresh('ערכת התצוגה שונתה ל' + (THEME_LABELS[p] || p));
    }));
    window.addEventListener('shelfsense:theme', () => refresh());
    root.querySelectorAll('[data-opt]').forEach((b) => b.addEventListener('click', () => {
      st[b.dataset.opt] = !st[b.dataset.opt]; write(st); apply(); refresh(b.textContent + (st[b.dataset.opt] ? ': פעיל' : ': כבוי'));
    }));
    root.querySelector('#ss-a-reset').addEventListener('click', () => {
      st = Object.assign({}, DEFAULTS); write(st); apply();
      themeApi.set(DEFAULT_THEME, { source: 'user' });
      refresh('ההגדרות אופסו');
    });
    refresh();
  }

  // ---------- boot ----------
  let queued = false;
  function sweep() { queued = false; hideDecorative(); }
  function boot() {
    landmarks(); hideDecorative(); statementLinks(); toolbar();
    new MutationObserver(() => { if (!queued) { queued = true; setTimeout(sweep, 30); } }).observe(document.body, { childList: true, subtree: true });
    // other scripts (tab bar, dashboard dock) add body classes after load: keep the toolbar clear of them
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.ShelfSenseA11y = { trapFocus, focusables, settings: () => Object.assign({}, st) };
})();
