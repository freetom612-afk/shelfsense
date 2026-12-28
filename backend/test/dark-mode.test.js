const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const PUBLIC = path.join(ROOT, 'frontend', 'public');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function relLuminance(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const chan = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}

function contrastRatio(fg, bg) {
  const l1 = relLuminance(fg);
  const l2 = relLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function loadThemePalette() {
  const src = read('frontend/public/assets/theme.js');
  const styleNodes = [];
  const head = { appendChild: (el) => styleNodes.push(el) };
  const sandbox = {
    window: {},
    document: {
      readyState: 'loading',
      head,
      body: { appendChild() {}, classList: { add() {} } },
      documentElement: { classList: { contains: () => false } },
      createElement: () => ({ id: '', textContent: '', innerHTML: '', setAttribute() {}, addEventListener() {}, classList: { add() {} } }),
      getElementById: () => null,
      querySelector: () => null,
      addEventListener() {}
    },
    location: { pathname: '/dashboard.html' },
    tailwind: {}
  };
  sandbox.window = sandbox;
  vm.runInNewContext(src, sandbox, { filename: 'theme.js' });
  return { palette: sandbox.window.ShelfSensePalette, tailwind: sandbox.tailwind, styleText: styleNodes.map((n) => n.textContent).join('\n') };
}

function loadA11yThemeHarness({ initialStorage = {}, systemDark = false, pathname = '/dashboard.html' } = {}) {
  const storage = new Map(Object.entries(initialStorage));
  const classes = new Set();
  const events = [];
  const listeners = new Map();
  let mqlChange = null;
  const meta = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };

  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k)
  };
  const classList = {
    toggle: (cls, force) => {
      const on = force === undefined ? !classes.has(cls) : !!force;
      if (on) classes.add(cls);
      else classes.delete(cls);
      return on;
    },
    contains: (cls) => classes.has(cls)
  };
  const styleProps = {};
  const mql = {
    matches: systemDark,
    addEventListener: (ev, fn) => { if (ev === 'change') mqlChange = fn; },
    addListener: (fn) => { mqlChange = fn; }
  };

  class FakeCustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init && init.detail;
    }
  }

  const sandbox = {
    localStorage,
    location: { pathname },
    matchMedia: () => mql,
    CustomEvent: FakeCustomEvent,
    setTimeout,
    MutationObserver: class { observe() {} },
    document: {
      readyState: 'loading',
      head: { appendChild() {} },
      documentElement: {
        classList,
        style: {
          colorScheme: '',
          setProperty(k, v) { styleProps[k] = v; }
        }
      },
      body: { insertBefore() {}, appendChild() {} },
      createElement: () => ({ id: '', textContent: '', innerHTML: '', setAttribute() {}, addEventListener() {} }),
      getElementById: () => null,
      querySelector: (sel) => (sel === 'meta[name="theme-color"]' ? meta : null),
      querySelectorAll: () => [],
      addEventListener() {}
    },
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent: (ev) => {
      events.push(ev);
      (listeners.get(ev.type) || []).forEach((fn) => fn(ev));
    }
  };
  sandbox.window = sandbox;

  const src = read('frontend/public/assets/a11y.js');
  vm.runInNewContext(src, sandbox, { filename: 'a11y.js' });

  return {
    theme: sandbox.window.ShelfSenseTheme,
    storage,
    classes,
    events,
    meta,
    style: sandbox.document.documentElement.style,
    triggerSystemDark(next) {
      mql.matches = next;
      if (mqlChange) mqlChange({ matches: next });
    }
  };
}

test('palette exposes matching light and dark tokens with RGB CSS vars for Tailwind opacity modifiers', () => {
  const { palette, tailwind, styleText } = loadThemePalette();
  assert.ok(palette && palette.light && palette.dark);
  assert.deepStrictEqual(Object.keys(palette.dark).sort(), Object.keys(palette.light).sort());
  assert.strictEqual(tailwind.config.darkMode, 'class');
  assert.strictEqual(tailwind.config.theme.extend.colors.surface, 'rgb(var(--ss-surface) / <alpha-value>)');
  assert.ok(styleText.includes(':root {'));
  assert.ok(styleText.includes('html.dark {'));
  assert.ok(styleText.includes('--ss-background:11 17 32'));
});

test('light and dark palettes pass WCAG 2.1 AA contrast ratios (>= 4.5:1 text, >= 3.0:1 UI border)', () => {
  const { palette } = loadThemePalette();
  const textPairs = [
    ['on-surface', 'background'],
    ['on-surface', 'surface-container-lowest'],
    ['on-surface', 'surface-container-low'],
    ['on-surface-variant', 'background'],
    ['on-surface-variant', 'surface-container-lowest'],
    ['on-surface-variant', 'surface-container-low'],
    ['on-surface-variant', 'surface-container-high'],
    ['primary', 'surface-container-lowest'],
    ['on-primary', 'primary'],
    ['on-primary-fixed', 'primary-fixed'],
    ['secondary', 'surface-container-lowest'],
    ['on-secondary', 'secondary'],
    ['on-secondary-container', 'secondary-container'],
    ['tertiary', 'surface-container-lowest'],
    ['on-tertiary', 'tertiary'],
    ['on-tertiary-fixed', 'tertiary-fixed'],
    ['on-error', 'error'],
    ['on-error-container', 'error-container'],
    ['macro-protein', 'macro-protein-bg'],
    ['macro-carbs-text', 'macro-carbs-bg'],
    ['macro-fat-text', 'macro-fat-bg']
  ];

  for (const mode of ['light', 'dark']) {
    const p = palette[mode];
    for (const [fgKey, bgKey] of textPairs) {
      const ratio = contrastRatio(p[fgKey], p[bgKey]);
      assert.ok(ratio >= 4.5, `${mode}: ${fgKey} (${p[fgKey]}) on ${bgKey} (${p[bgKey]}) contrast ${ratio.toFixed(2)} < 4.5`);
    }
    const outlineRatio = contrastRatio(p.outline, p['surface-container-lowest']);
    assert.ok(outlineRatio >= 3.0, `${mode}: outline (${p.outline}) on card (${p['surface-container-lowest']}) contrast ${outlineRatio.toFixed(2)} < 3.0`);
  }
});

test('ShelfSenseTheme handles default light, dark toggle, system matchMedia, and per-account keys', () => {
  const h = loadA11yThemeHarness({
    initialStorage: { shelfsense_session: JSON.stringify({ email: 'ron@example.com' }) },
    systemDark: true
  });
  assert.strictEqual(h.theme.get(), 'light');
  assert.strictEqual(h.classes.has('dark'), false);
  assert.strictEqual(h.meta.attrs.content, '#F8FAFC');

  h.theme.toggle();
  assert.strictEqual(h.theme.get(), 'dark');
  assert.strictEqual(h.classes.has('dark'), true);
  assert.strictEqual(h.style.colorScheme, 'dark');
  assert.strictEqual(h.meta.attrs.content, '#0B1120');
  assert.strictEqual(h.storage.get('shelfsense_theme:ron@example.com'), 'dark');
  assert.strictEqual(h.storage.get('shelfsense_theme'), 'dark');

  h.theme.set('system');
  assert.strictEqual(h.theme.isDark(), true);
  assert.strictEqual(h.classes.has('dark'), true);
  h.triggerSystemDark(false);
  assert.strictEqual(h.theme.isDark(), false);
  assert.strictEqual(h.classes.has('dark'), false);

  const last = h.events[h.events.length - 1];
  assert.strictEqual(last.detail.pref, 'system');
  assert.strictEqual(last.detail.dark, false);
});

test('ShelfSenseTheme does not flip dark class on immersive pages', () => {
  const h = loadA11yThemeHarness({
    initialStorage: { shelfsense_theme: 'dark' },
    pathname: '/cook.html'
  });
  assert.strictEqual(h.theme.get(), 'dark');
  assert.strictEqual(h.classes.has('dark'), false);
});

test('High contrast CSS overrides appear after html.dark CSS in a11y.js', () => {
  const src = read('frontend/public/assets/a11y.js');
  const darkIdx = src.indexOf('html.dark #ss-a11y-panel');
  const hcIdx = src.indexOf('html.ss-hc body *:not(');
  const hcLinkIdx = src.indexOf('html.ss-hc body a,html.ss-hc body a *');
  const hcPanelIdx = src.indexOf('html.ss-hc #ss-a11y-panel,html.dark.ss-hc #ss-a11y-panel');
  const hcBtnIdx = src.indexOf('html.ss-hc #ss-a11y-btn');
  assert.ok(darkIdx > 0 && hcIdx > darkIdx && hcLinkIdx > hcIdx && hcPanelIdx > darkIdx && hcBtnIdx > darkIdx);
});

test('all HTML pages load a11y.js in head, avoid button-inside-a, and drop leftover dark:bg-inverse-surface', () => {
  const files = fs.readdirSync(PUBLIC).filter((f) => f.endsWith('.html'));
  assert.ok(files.length >= 12);
  for (const f of files) {
    const html = fs.readFileSync(path.join(PUBLIC, f), 'utf8');
    const headEnd = html.indexOf('</head>');
    assert.ok(headEnd > 0, `${f} missing </head>`);
    const head = html.slice(0, headEnd);
    assert.ok(head.includes('assets/a11y.js'), `${f} must load assets/a11y.js inside <head> for Zero-FOUC`);
    assert.ok(!html.includes('dark:bg-inverse-surface'), `${f} still has leftover dark:bg-inverse-surface`);
    assert.ok(!/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*?<button\b/i.test(html), `${f} appears to nest <button> inside <a>`);
  }
});

test('schema.sql adds theme_pref column idempotently with CHECK constraint', () => {
  const sql = read('backend/db/schema.sql');
  assert.ok(sql.includes("theme_pref text NOT NULL DEFAULT 'light' CHECK (theme_pref IN ('light', 'dark', 'system'))"));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS theme_pref'));
});

test('auth.js defines dark fallback styles for index.html and recipe.html keeps inverse-on-surface on video overlays', () => {
  const authJs = read('frontend/public/assets/auth.js');
  assert.ok(authJs.includes('html.dark #ss-user-btn{background:rgb(var(--ss-surface-container-lowest,19 28 46))'));
  assert.ok(authJs.includes('html.dark #ss-user-menu{background:rgb(var(--ss-surface-container-lowest,19 28 46))'));
  const recipeHtml = read('frontend/public/recipe.html');
  assert.ok(!recipeHtml.includes('bg-inverse-surface/80 backdrop-blur-md text-surface'));
  assert.ok(recipeHtml.includes('bg-inverse-surface/80 backdrop-blur-md text-inverse-on-surface'));
});
