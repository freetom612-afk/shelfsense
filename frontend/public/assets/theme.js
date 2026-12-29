/* ShelfSense — Fresh Precision theme (designed in Stitch, project "ShelfSense").
 * Shared Tailwind config for the Tailwind-CDN pages (onboarding, dashboard, recipe, cart, progress, etc.).
 * Load right after https://cdn.tailwindcss.com. Token names are the Material names the
 * pages already use; their values map dynamically to CSS RGB-channel variables (--ss-*)
 * so both Light and Dark modes work natively with Tailwind opacity modifiers (e.g. bg-surface/90).
 */
(function () {
  const PALETTE = {
    light: {
      // Primary — emerald
      'primary': '#0F766E',
      'primary-container': '#0F766E',
      'on-primary': '#FFFFFF',
      'on-primary-container': '#CCFBF1',
      'surface-tint': '#115E59',
      'primary-fixed': '#CCFBF1',
      'primary-fixed-dim': '#99F6E4',
      'on-primary-fixed': '#134E4A',
      'on-primary-fixed-variant': '#115E59',
      'inverse-primary': '#5EEAD4',
      // Secondary — amber (AA-safe #AD4E08 for text/filled buttons)
      'secondary': '#AD4E08',
      'secondary-container': '#FEF3C7',
      'on-secondary': '#FFFFFF',
      'on-secondary-container': '#92400E',
      'secondary-fixed': '#FFFBEB',
      'secondary-fixed-dim': '#FCD34D',
      'on-secondary-fixed': '#78350F',
      'on-secondary-fixed-variant': '#92400E',
      // Tertiary — savings / protein (AA-safe #047857)
      'tertiary': '#047857',
      'tertiary-container': '#047857',
      'on-tertiary': '#FFFFFF',
      'on-tertiary-container': '#ECFDF5',
      'tertiary-fixed': '#ECFDF5',
      'tertiary-fixed-dim': '#6EE7B7',
      'on-tertiary-fixed': '#047857',
      'on-tertiary-fixed-variant': '#065F46',
      // Neutrals — slate
      'background': '#F8FAFC',
      'on-background': '#0F172A',
      'surface': '#F8FAFC',
      'surface-bright': '#F8FAFC',
      'surface-dim': '#E2E8F0',
      'surface-variant': '#E2E8F0',
      'surface-container-lowest': '#FFFFFF',
      'surface-container-low': '#F1F5F9',
      'surface-container': '#EEF2F6',
      'surface-container-high': '#E2E8F0',
      'surface-container-highest': '#DCE3EC',
      'on-surface': '#0F172A',
      'on-surface-variant': '#475569',
      'outline': '#5F6F85',
      'outline-variant': '#E2E8F0',
      'inverse-surface': '#0F172A',
      'inverse-on-surface': '#F8FAFC',
      // Error
      'error': '#DC2626',
      'on-error': '#FFFFFF',
      'error-container': '#FEE2E2',
      'on-error-container': '#991B1B',
      // Macros
      'macro-protein': '#047857',
      'macro-protein-bg': '#ECFDF5',
      'macro-carbs': '#D97706',
      'macro-carbs-bg': '#FFFBEB',
      'macro-carbs-text': '#B45309',
      'macro-fat': '#B45309',
      'macro-fat-bg': '#F8FAFC',
      'macro-fat-text': '#92400E'
    },
    dark: {
      // Primary — luminous emerald/teal
      'primary': '#2DD4BF',
      'primary-container': '#2DD4BF',
      'on-primary': '#042F2E',
      'on-primary-container': '#042F2E',
      'surface-tint': '#5EEAD4',
      'primary-fixed': '#134E4A',
      'primary-fixed-dim': '#115E59',
      'on-primary-fixed': '#99F6E4',
      'on-primary-fixed-variant': '#99F6E4',
      'inverse-primary': '#0F766E',
      // Secondary — warm amber
      'secondary': '#FBBF24',
      'secondary-container': '#572306',
      'on-secondary': '#451A03',
      'on-secondary-container': '#FDE68A',
      'secondary-fixed': '#451A03',
      'secondary-fixed-dim': '#78350F',
      'on-secondary-fixed': '#FDE68A',
      'on-secondary-fixed-variant': '#FDE68A',
      // Tertiary — savings / protein
      'tertiary': '#34D399',
      'tertiary-container': '#34D399',
      'on-tertiary': '#022C22',
      'on-tertiary-container': '#022C22',
      'tertiary-fixed': '#064E3B',
      'tertiary-fixed-dim': '#047857',
      'on-tertiary-fixed': '#A7F3D0',
      'on-tertiary-fixed-variant': '#A7F3D0',
      // Neutrals — deep slate
      'background': '#0B1120',
      'on-background': '#F1F5F9',
      'surface': '#0B1120',
      'surface-bright': '#283548',
      'surface-dim': '#1E293B',
      'surface-variant': '#1E293B',
      'surface-container-lowest': '#131C2E',
      'surface-container-low': '#182338',
      'surface-container': '#1E293B',
      'surface-container-high': '#283548',
      'surface-container-highest': '#334155',
      'on-surface': '#F1F5F9',
      'on-surface-variant': '#CBD5E1',
      'outline': '#8496AE',
      'outline-variant': '#29374D',
      'inverse-surface': '#020617',
      'inverse-on-surface': '#F8FAFC',
      // Error
      'error': '#F87171',
      'on-error': '#450A0A',
      'error-container': '#4C1111',
      'on-error-container': '#FECACA',
      // Macros
      'macro-protein': '#34D399',
      'macro-protein-bg': '#064E3B',
      'macro-carbs': '#FBBF24',
      'macro-carbs-bg': '#451A03',
      'macro-carbs-text': '#FCD34D',
      'macro-fat': '#FB923C',
      'macro-fat-bg': '#1E293B',
      'macro-fat-text': '#FDBA74'
    }
  };

  window.ShelfSensePalette = PALETTE;

  const hexToRgb = (hex) => {
    const clean = String(hex).replace('#', '');
    const n = parseInt(clean, 16);
    return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
  };

  const tokenColors = Object.fromEntries(
    Object.keys(PALETTE.light).map((k) => [k, `rgb(var(--ss-${k}) / <alpha-value>)`])
  );

  if (typeof tailwind !== 'undefined') {
    tailwind.config = {
      darkMode: 'class',
      theme: {
        extend: {
          colors: tokenColors,
          borderRadius: {
            DEFAULT: '0.25rem',
            md: '0.5rem',
            lg: '0.5rem',
            xl: '1rem',
            '2xl': '1.25rem',
            full: '9999px'
          },
          spacing: {
            'space-xs': '0.25rem',
            'space-sm': '0.5rem',
            'space-md': '1rem',
            'space-lg': '1.5rem',
            'space-xl': '2.5rem',
            'gutter-mobile': '0.75rem',
            'gutter': '1.25rem',
            'margin-mobile': '1rem',
            'margin': '2rem'
          },
          fontFamily: Object.fromEntries(
            ['body-sm', 'body-md', 'body-lg', 'label-sm', 'label-md', 'label-lg', 'headline-sm', 'headline-md',
              'headline-lg', 'display-lg', 'display-lg-mobile', 'numeric-stat'].map((k) => [k, ['Rubik', 'sans-serif']])
          ),
          fontSize: {
            'body-sm': ['12px', { lineHeight: '18px', fontWeight: '400' }],
            'body-md': ['14px', { lineHeight: '20px', fontWeight: '400' }],
            'body-lg': ['16px', { lineHeight: '24px', fontWeight: '400' }],
            'label-sm': ['11px', { lineHeight: '14px', letterSpacing: '0.02em', fontWeight: '600' }],
            'label-md': ['12px', { lineHeight: '16px', letterSpacing: '0.01em', fontWeight: '500' }],
            'label-lg': ['14px', { lineHeight: '20px', fontWeight: '600' }],
            'headline-sm': ['18px', { lineHeight: '26px', fontWeight: '600' }],
            'headline-md': ['22px', { lineHeight: '30px', letterSpacing: '-0.01em', fontWeight: '600' }],
            'headline-lg': ['28px', { lineHeight: '36px', letterSpacing: '-0.015em', fontWeight: '700' }],
            'display-lg': ['40px', { lineHeight: '48px', letterSpacing: '-0.02em', fontWeight: '700' }],
            'display-lg-mobile': ['32px', { lineHeight: '40px', letterSpacing: '-0.01em', fontWeight: '700' }],
            'numeric-stat': ['24px', { lineHeight: '28px', letterSpacing: '-0.02em', fontWeight: '700' }]
          }
        }
      }
    };
  }

  const varsBlock = (obj) =>
    Object.entries(obj).map(([k, v]) => `--ss-${k}:${hexToRgb(v)}`).join(';');

  const css = `
    :root { ${varsBlock(PALETTE.light)}; }
    html.dark { ${varsBlock(PALETTE.dark)}; }
    body { font-family: 'Rubik', sans-serif; font-variant-numeric: tabular-nums; }
    /* clip (not hidden): hidden would make <body> a scroll container and break position:sticky */
    body { max-width: 100%; overflow-x: clip; }
    /* The hidden attribute must win over display utilities (flex/inline-flex) — wizard panels & buttons rely on it */
    [hidden] { display: none !important; }
    .wizard-panel, section[id] { scroll-margin-top: 88px; }
    /* White/elevated cards: 16px radius + 1px border (Stitch card spec) */
    .rounded-xl.bg-surface-container-lowest, article.rounded-xl { border: 1px solid rgb(var(--ss-outline-variant)); }
    .shadow-sm { box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04), 0 4px 12px -2px rgba(15, 23, 42, 0.05) !important; }
    .shadow-md { box-shadow: 0 4px 16px -4px rgba(15, 23, 42, 0.08) !important; }
    html.dark .shadow-sm { box-shadow: 0 1px 3px rgba(2, 6, 23, 0.45), 0 4px 14px -2px rgba(2, 6, 23, 0.4) !important; }
    html.dark .shadow-md { box-shadow: 0 6px 20px -4px rgba(2, 6, 23, 0.55) !important; }
    html.dark .ss-art-shadow { fill: #020617; opacity: 0.45; }
    :focus-visible { outline: 2px solid rgb(var(--ss-primary)); outline-offset: 2px; }
    /* Header / floating theme toggle */
    #ss-theme-toggle {
      width: 40px; height: 40px; flex-shrink: 0; border-radius: 9999px;
      border: 1px solid rgb(var(--ss-outline-variant));
      background: rgb(var(--ss-surface-container-lowest));
      color: rgb(var(--ss-on-surface));
      display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; transition: background-color .15s, border-color .15s, color .15s;
    }
    #ss-theme-toggle:hover { border-color: rgb(var(--ss-primary)); color: rgb(var(--ss-primary)); }
    #ss-theme-toggle svg { width: 20px; height: 20px; display: block; }
    #ss-theme-toggle.ss-theme-float { position: fixed; top: 16px; inset-inline-end: 16px; z-index: 50; box-shadow: 0 4px 14px -4px rgba(15,23,42,.2); }
    html.dark #ss-theme-toggle.ss-theme-float { box-shadow: 0 6px 18px -4px rgba(2,6,23,.6); }
    /* Mobile tab bar (Stitch dashboard): תפריט · מתכונים · סל · מעקב · פרופיל */
    #ss-tabbar { display: none; }
    @media (max-width: 767px) {
      #ss-tabbar { display: grid; grid-template-columns: repeat(5, 1fr); position: fixed; inset-inline: 0; bottom: 0; z-index: 45;
        height: 64px; padding-bottom: env(safe-area-inset-bottom); background: rgb(var(--ss-surface-container-lowest) / 0.96); backdrop-filter: blur(12px);
        border-top: 1px solid rgb(var(--ss-outline-variant)); box-shadow: 0 -4px 16px -8px rgba(15,23,42,0.12); }
      html.dark #ss-tabbar { box-shadow: 0 -6px 20px -8px rgba(2,6,23,0.65); }
      #ss-tabbar a { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
        font: 500 11px/14px 'Rubik', sans-serif; color: rgb(var(--ss-on-surface-variant)); text-decoration: none; position: relative; }
      #ss-tabbar a .material-symbols-outlined { font-size: 24px; line-height: 1; }
      #ss-tabbar a[aria-current="page"] { color: rgb(var(--ss-primary)); font-weight: 600; }
      #ss-tabbar a[aria-current="page"] .material-symbols-outlined { font-variation-settings: 'FILL' 1; }
      #ss-tabbar .ss-badge { position: absolute; top: 6px; inset-inline-start: calc(50% + 6px); min-width: 18px; height: 18px; padding: 0 5px;
        border-radius: 9999px; background: rgb(var(--ss-secondary)); color: rgb(var(--ss-on-secondary)); font: 600 10px/18px 'Rubik', sans-serif; text-align: center; }
      body.ss-has-tabbar { padding-bottom: 72px; }
      body.ss-has-tabbar .ss-dock { bottom: 64px !important; }
      body.ss-has-tabbar.ss-has-dock { padding-bottom: 140px; }
    }
  `;
  const style = document.createElement('style');
  style.id = 'shelfsense-theme';
  style.textContent = css;
  document.head.appendChild(style);

  const SUN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const MOON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

  function syncToggleBtn(btn) {
    if (!btn) return;
    const isDark = window.ShelfSenseTheme
      ? window.ShelfSenseTheme.isDark()
      : document.documentElement.classList.contains('dark');
    btn.innerHTML = isDark ? SUN_SVG : MOON_SVG;
    btn.setAttribute('aria-pressed', String(isDark));
    const label = isDark ? 'מעבר למצב בהיר' : 'מעבר למצב כהה';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  }

  function mountThemeToggle() {
    const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (page === 'cook.html' || page === 'short.html' || page === 'reel.html' || document.getElementById('ss-theme-toggle')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'ss-theme-toggle';
    syncToggleBtn(btn);
    btn.addEventListener('click', () => {
      if (window.ShelfSenseTheme) window.ShelfSenseTheme.toggle();
    });
    window.addEventListener('shelfsense:theme', () => syncToggleBtn(btn));

    const headerInner = document.querySelector('header > div');
    if (headerInner) {
      const userSlot = document.getElementById('ss-user-slot');
      if (userSlot && userSlot.parentNode === headerInner) {
        headerInner.insertBefore(btn, userSlot);
      } else {
        headerInner.appendChild(btn);
      }
    } else if (page === 'login.html') {
      btn.classList.add('ss-theme-float');
      document.body.appendChild(btn);
    }
  }

  const TABS = [
    { href: 'dashboard.html', icon: 'calendar_view_week', label: 'תפריט' },
    { href: 'cookbook.html', icon: 'menu_book', label: 'מתכונים' },
    { href: 'cart.html', icon: 'shopping_cart', label: 'סל', badge: true },
    { href: 'progress.html', icon: 'monitoring', label: 'מעקב' },
    { href: 'onboarding.html', icon: 'person', label: 'פרופיל' }
  ];
  function mountTabbar() {
    const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (page === 'onboarding.html' || page === 'login.html' || page === 'cook.html' || page === 'short.html' || page === 'accessibility.html' || document.getElementById('ss-tabbar')) return;
    const nav = document.createElement('nav');
    nav.id = 'ss-tabbar';
    nav.setAttribute('aria-label', 'ניווט ראשי');
    const current = (page === 'recipe.html' || page === 'low-calorie-recipes.html') ? 'cookbook.html' : page;
    nav.innerHTML = TABS.map((t) => `<a href="${t.href}"${t.href === current ? ' aria-current="page"' : ''}>
        <span class="material-symbols-outlined" aria-hidden="true">${t.icon}</span><span>${t.label}</span>
        ${t.badge ? '<span class="ss-badge" data-ss="cart-lines"></span>' : ''}</a>`).join('');
    document.body.appendChild(nav);
    document.body.classList.add('ss-has-tabbar');
    if (document.querySelector('.ss-dock')) document.body.classList.add('ss-has-dock');
    if (window.ShelfSense && window.ShelfSense.apply) window.ShelfSense.apply(nav);
  }

  function boot() {
    mountThemeToggle();
    mountTabbar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
