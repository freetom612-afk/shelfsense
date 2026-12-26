/* Redesigned pages: keep visitors inside the new design and show the real logo.
   Links that shared scripts build with old page names are pointed at the new copies.
   Links marked data-old ("previous version") and sign-in are left alone. */
(function () {
  const PAGES = {
    'index': 'index-v2', 'dashboard': 'plan-v2', 'cart': 'list-v2', 'recipe': 'recipe-v2', 'cook': 'cook-v2',
    'onboarding': 'onboarding-v2', 'household': 'household-v2', 'account': 'account-v2',
    'accessibility': 'accessibility-v2', 'low-calorie-recipes': 'low-calorie-recipes-v2',
    'short': 'short-v2', 'reel': 'reel-v2'
  };
  // a detailed page's links to itself stay on it
  ['dashboard', 'cart'].forEach((p) => { if (document.body.classList.contains('v2-' + p)) PAGES[p] = p + '-v2'; });
  const RE = /^(\.\/)?([a-z-]+)\.html(?=$|[?#])/;
  const LOGO = '<svg class="v2-mark" viewBox="600 520 420 340" aria-hidden="true"><image href="assets/screen1.png" width="1600" height="1600"/></svg>' +
    '<svg class="v2-word" viewBox="245 910 1110 170" aria-hidden="true"><image href="assets/screen1.png" width="1600" height="1600"/></svg>';

  function retarget() {
    document.querySelectorAll('a[href]:not([data-old])').forEach((a) => {
      const href = a.getAttribute('href');
      const m = RE.exec(href);
      if (m && PAGES[m[2]]) a.setAttribute('href', PAGES[m[2]] + '.html' + href.slice(m[0].length));
    });
  }

  function brand() {
    if (!document.body.classList.contains('v2')) return;
    // the old text-and-icon logo in page headers becomes the exact logo artwork
    document.querySelectorAll('header a, header .logo-wrap').forEach((el) => {
      if (el.dataset.v2Brand || !/^(\s*restaurant_menu)?\s*ShelfSense/.test(el.textContent)) return;
      el.dataset.v2Brand = '1';
      el.classList.add('v2-brand');
      el.setAttribute('aria-label', 'ShelfSense');
      el.innerHTML = LOGO;
    });
  }

  // video pages: the real logo on a light chip, readable over the footage
  function chips() {
    document.querySelectorAll('.v2-short .hud .brand, .v2-short .cta .lg, .v2-reel :is(h1, h2, span, div)').forEach((el) => {
      if (el.dataset.v2Brand || !/^(restaurant_menu)?\s*ShelfSense(\s*Reel)?$/.test(el.textContent.trim())) return;
      el.dataset.v2Brand = '1';
      el.classList.add('v2-brand', 'v2-chip');
      el.setAttribute('aria-label', 'ShelfSense');
      el.innerHTML = LOGO;
    });
  }

  // the shared tab bar finds the current page by the old file names
  function current() {
    const file = location.pathname.split('/').pop();
    const here = file === 'low-calorie-recipes-v2.html' ? 'recipe-v2.html' : file;
    document.querySelectorAll('#ss-tabbar a:not([aria-current])').forEach((a) => {
      if (a.getAttribute('href') === here) a.setAttribute('aria-current', 'page');
    });
  }

  // the shared invite helper still builds a link to the old account page
  function invites() {
    const SS = window.ShelfSense;
    if (!SS || !SS.inviteLink || SS.inviteLink.v2) return;
    const old = SS.inviteLink;
    SS.inviteLink = (rel) => old(rel).replace('/account.html?', '/account-v2.html?');
    SS.inviteLink.v2 = true;
  }

  // onboarding: the assistant button stays above the bar with "back" and "continue"
  function clearBar() {
    if (!document.body.classList.contains('v2-onboarding')) return;
    const bar = document.querySelector('#wizard-finish')?.closest('section');
    if (!bar) return;
    const place = () => {
      const lift = Math.max(16, Math.round(innerHeight - bar.getBoundingClientRect().top) + 12);
      document.documentElement.style.setProperty('--v2-bar-clear', lift + 'px');
    };
    place();
    addEventListener('scroll', place, { passive: true });
    addEventListener('resize', place);
    new ResizeObserver(place).observe(bar);
    new ResizeObserver(place).observe(document.body);
  }

  // recipe page: the assistant button must not sit on the video's controls
  function clearVideo() {
    if (!document.body.classList.contains('v2-recipe')) return;
    const place = () => {
      const fab = document.querySelector('#orna-fab-wrap');
      const bar = document.querySelector('#reel-play')?.closest('.absolute');
      if (!fab || !bar) return;
      // the button's usual corner: bottom left
      const w = (fab.offsetWidth || 210) + 28, top = innerHeight - (fab.offsetHeight || 52) - 28;
      let barTop = innerHeight;
      const hit = [...bar.querySelectorAll('button, #reel-progress')].some((el) => {
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.top < barTop) barTop = r.top;
        return r.height > 0 && r.left < w && r.bottom > top && r.top < innerHeight;
      });
      if (hit) document.documentElement.style.setProperty('--v2-video-clear', Math.round(innerHeight - barTop + 12) + 'px');
      document.body.classList.toggle('v2-orna-away', hit);
    };
    place();
    addEventListener('scroll', place, { passive: true });
    addEventListener('resize', place);
    addEventListener('load', place);
    new ResizeObserver(place).observe(document.body);
    new MutationObserver(place).observe(document.body, { childList: true });
  }

  function run() { retarget(); brand(); chips(); current(); invites(); }
  run();
  clearBar();
  clearVideo();
  document.addEventListener('DOMContentLoaded', run);
  new MutationObserver(run).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
})();
