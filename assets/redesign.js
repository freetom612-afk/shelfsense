/* ShelfSense redesign: small view helpers for home-v2, plan-v2, list-v2. No app logic or data here. */
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Same week label as dashboard.html
  function weekLabel() {
    const now = new Date();
    const t = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    const week = Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
    return `שבוע ${week} • ${now.toLocaleDateString('he-IL', { month: 'long' })}`;
  }

  // Dish photo, or for dishes without one a plate drawn from their fresh ingredients
  const CROP = ['tortilla', 'noodles'];
  function thumb(dish, alt) {
    if (dish.img) {
      const crop = CROP.some((n) => dish.img.includes(n)) ? ' class="crop"' : '';
      return `<div class="thumb"><img src="${dish.img}" alt="${esc(alt || '')}"${crop}></div>`;
    }
    const D = window.ShelfSenseData, Art = window.ShelfSenseArt;
    const ids = dish.ing.map((i) => i[0]).sort((a, b) => (D.PRODUCTS[a].cat === 'fresh' ? 0 : 1) - (D.PRODUCTS[b].cat === 'fresh' ? 0 : 1)).slice(0, 3);
    return `<div class="thumb art" aria-hidden="true">${Art ? ids.map((id) => Art.html(id, 64)).join('') : ''}</div>`;
  }

  // Basket by category against the budget
  const AISLES = [
    { key: 'בשר ודגים', color: '#F59E0B' },
    { key: 'חלב וביצים', color: '#FFFFFF' },
    { key: 'ירקות ופירות', color: '#84C13C' },
    { key: 'לחמים', color: '#E8C99A' },
    { key: 'מהמזווה', color: '#7DD3C7' }
  ];
  const aisleOf = (line) => (line.product.cat === 'pantry' ? 'מהמזווה' : line.product.group);
  function budgetState() {
    const SS = window.ShelfSense;
    const p = SS.loadProfile();
    const cart = SS.currentCart();
    const budget = (SS.TIERS[p.tier] || SS.TIERS.balanced).budget * SS.clampPeople(p.people);
    return { profile: p, cart, budget, left: Math.round((budget - cart.total) * 100) / 100 };
  }
  function shelf(state) {
    const SS = window.ShelfSense;
    const sums = AISLES.map((a) => Object.assign({ sum: state.cart.inCart.filter((l) => aisleOf(l) === a.key).reduce((s, l) => s + l.total, 0) }, a)).filter((a) => a.sum > 0);
    const whole = Math.max(state.budget, state.cart.total) || 1;
    const seg = sums.map((a) => `<span style="flex:${a.sum / whole} 1 0;background:${a.color};--c:${a.color}"></span>`).join('');
    const rest = state.left > 0 ? `<span class="left" style="flex:${state.left / whole} 1 0"></span>` : '';
    const legend = sums.map((a) => `<li><i style="background:${a.color};--c:${a.color}"></i>${a.key} ${SS.money(a.sum, 2)}</li>`).join('') +
      (state.left > 0 ? `<li><i class="left" style="border:1px dashed #fff"></i>פנוי ${SS.money(state.left, 2)}</li>` : '');
    return `<div class="shelf" aria-hidden="true">${seg}${rest}</div><ul class="legend" aria-label="חלוקת הסל לפי מחלקה">${legend}</ul>`;
  }

  // Native <dialog> with the site's focus trap when available
  function openDialog(dlg) {
    const opener = document.activeElement;
    const openerKey = opener && opener.dataset ? opener.dataset.k : null;
    document.body.classList.add('v2-modal-open');
    dlg.showModal();
    dlg.scrollTop = 0;
    dlg.addEventListener('close', () => {
      document.body.classList.remove('v2-modal-open');
      const back = openerKey ? document.querySelector(`[data-k="${openerKey}"]`) : opener;
      if (back && back.isConnected) back.focus();
    }, { once: true });
  }

  // Focus an element, or the nearest usable control when it is hidden in a closed section or disabled
  function focusKey(k) {
    const find = (key) => document.querySelector(`[data-k="${key}"]`);
    let el = find(k) || find('sum-' + k.slice(2));
    if (!el) return;
    let closed = null;
    for (let d = el.closest('details:not([open])'); d; d = d.parentElement.closest('details:not([open])')) closed = d;
    if (closed) el = closed.querySelector('summary');
    else if (el.disabled) el = el.parentElement.querySelector('button:not(:disabled)');
    if (el) el.focus({ preventScroll: true });
  }

  // Re-render a region without losing keyboard focus
  function keepFocus(render) {
    const k = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
    render();
    if (k) focusKey(k);
  }

  // The diners stepper (state.js) rebuilds its buttons on every click; put focus back
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pp]');
    if (!b) return;
    const step = b.dataset.pp, host = b.closest('[data-people-stepper]');
    setTimeout(() => {
      const same = host.querySelector(`[data-pp="${step}"]`);
      const el = same && !same.disabled ? same : host.querySelector('[data-pp]:not(:disabled)');
      if (el) el.focus({ preventScroll: true });
    }, 0);
  });

  // Counted ingredients: words instead of decimals such as "0.8 units"
  const BELOW_ONE = { garlic: 'פחות מראש אחד', herbs: 'פחות מצרור אחד' };
  function amount(pid, n) {
    const D = window.ShelfSenseData;
    const v = Math.round(n * 10) / 10;
    if (D.PRODUCTS[pid].unit !== 'unit' || Number.isInteger(v)) return D.fmtAmount(pid, n);
    if (v < 1) return BELOW_ONE[pid] || 'פחות מיחידה אחת';
    return (v % 1 === 0.5 ? `${Math.floor(v)}½` : `כ־${Math.round(v)}`) + ' יח׳';
  }

  // The assistant chat links to the previous screens: point them at the new ones. Recipes stay on the old page.
  const NEW_PAGES = { "dashboard.html": "plan-v2.html", "cart.html": "list-v2.html" };
  const retarget = () => document.querySelectorAll("#orna-root a[href]").forEach((a) => {
    const to = NEW_PAGES[a.getAttribute("href")];
    if (to) a.setAttribute("href", to);
  });
  new MutationObserver(retarget).observe(document.documentElement, { childList: true, subtree: true });
  window.ShelfSenseV2 = { esc, weekLabel, thumb, AISLES, aisleOf, budgetState, shelf, openDialog, keepFocus, focusKey, amount };
})();
