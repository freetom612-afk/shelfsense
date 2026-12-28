/* ShelfSense — Weekly progress, shopping history & analytics client (window.ShelfSenseProgress).
 * Backed by /api/progress/* (Neon PostgreSQL via Express backend) with a per-account localStorage cache.
 * Zero third-party charting dependencies: renders accessible, high-contrast-safe inline SVG charts.
 */
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'
  }[c]));

  const round1 = (n) => Math.round(n * 10) / 10;
  const round2 = (n) => Math.round(n * 100) / 100;

  function cacheKey() {
    try {
      const s = JSON.parse(localStorage.getItem('shelfsense_session'));
      return 'shelfsense_progress' + (s && s.email ? ':' + s.email : '');
    } catch (e) {
      return 'shelfsense_progress';
    }
  }

  function readCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(cacheKey()));
      if (!raw || typeof raw !== 'object') return { snapshots: [], weights: [], summary: computeSummary([], []) };
      const snapshots = Array.isArray(raw.snapshots) ? raw.snapshots : [];
      const weights = Array.isArray(raw.weights) ? raw.weights : [];
      return { snapshots, weights, summary: raw.summary || computeSummary(snapshots, weights) };
    } catch (e) {
      return { snapshots: [], weights: [], summary: computeSummary([], []) };
    }
  }

  function writeCache(data) {
    try {
      localStorage.setItem(cacheKey(), JSON.stringify({
        snapshots: Array.isArray(data.snapshots) ? data.snapshots : [],
        weights: Array.isArray(data.weights) ? data.weights : [],
        summary: data.summary || computeSummary(data.snapshots, data.weights),
        cachedAt: Date.now()
      }));
    } catch (e) { /* storage unavailable */ }
  }

  function todayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function weekStartSunday(input) {
    let dt;
    if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
      const [y, m, d] = input.split('-').map(Number);
      dt = new Date(Date.UTC(y, m - 1, d));
    } else if (input instanceof Date && !Number.isNaN(input.getTime())) {
      dt = new Date(Date.UTC(input.getFullYear(), input.getMonth(), input.getDate()));
    } else {
      const now = new Date();
      dt = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    }
    dt.setUTCDate(dt.getUTCDate() - dt.getUTCDay());
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  }

  function addDaysIso(iso, deltaDays) {
    const [y, m, d] = String(iso).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  }

  function fmtDate(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return String(iso || '');
    const [y, m, d] = String(iso).split('-');
    return `${d}/${m}/${y}`;
  }

  function fmtShortDate(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return String(iso || '');
    const [, m, d] = String(iso).split('-');
    return `${d}/${m}`;
  }

  function money(n, digits) {
    return '₪' + Number(n || 0).toLocaleString('he-IL', {
      minimumFractionDigits: digits || 0,
      maximumFractionDigits: digits || 0
    });
  }

  function computeSummary(snapshots, weights) {
    const snaps = Array.isArray(snapshots) ? snapshots : [];
    const wts = Array.isArray(weights) ? weights : [];
    const weeksCount = snaps.length;
    let totalSpent = 0;
    let totalBudget = 0;
    let totalChainSavings = 0;
    let withinBudgetCount = 0;

    snaps.forEach((s) => {
      const spent = Number(s.cart_total) || 0;
      const budget = Number(s.budget) || 0;
      const alt = Number(s.alt_store_total) || 0;
      totalSpent += spent;
      totalBudget += budget;
      totalChainSavings += Math.max(0, alt - spent);
      if (budget > 0 && spent <= budget) withinBudgetCount++;
    });

    const sortedW = wts
      .filter((w) => w && w.logged_on && Number.isFinite(Number(w.weight_kg)))
      .slice()
      .sort((a, b) => String(a.logged_on).localeCompare(String(b.logged_on)));

    const startWeightKg = sortedW.length ? round1(Number(sortedW[0].weight_kg)) : null;
    const latestWeightKg = sortedW.length ? round1(Number(sortedW[sortedW.length - 1].weight_kg)) : null;
    const weightDeltaKg = sortedW.length >= 2
      ? round1(latestWeightKg - startWeightKg)
      : (sortedW.length === 1 ? 0 : null);

    return {
      weeksCount,
      totalSpent: round2(totalSpent),
      totalBudget: round2(totalBudget),
      avgWeeklySpent: weeksCount ? round2(totalSpent / weeksCount) : 0,
      totalChainSavings: round2(totalChainSavings),
      withinBudgetCount,
      withinBudgetRate: weeksCount ? Math.round((withinBudgetCount / weeksCount) * 100) : 0,
      startWeightKg,
      latestWeightKg,
      weightDeltaKg
    };
  }

  function buildCurrentSnapshot(opts) {
    const o = opts || {};
    const SS = window.ShelfSense;
    const D = window.ShelfSenseData;
    if (!SS || !D) throw new Error('STATE_UNAVAILABLE');

    const profile = SS.loadProfile();
    const menu = SS.currentMenu();
    const cart = SS.currentCart();
    const tierInfo = SS.TIERS[profile.tier] || SS.TIERS.balanced;
    const people = SS.clampPeople ? SS.clampPeople(profile.people) : Math.max(1, Math.min(8, Math.round(Number(profile.people) || 1)));
    const budget = round2(tierInfo.budget * people);
    const store = (cart && cart.store) || 'רמי לוי';
    const other = store === 'רמי לוי' ? 'שופרסל' : 'רמי לוי';
    const cartTotal = cart ? round2(cart.total) : 0;
    const altTotal = cart && cart.chains && Number.isFinite(Number(cart.chains[other]))
      ? round2(cart.chains[other])
      : cartTotal;

    const menuSnapshot = {};
    Object.keys(menu || {}).forEach((slot) => {
      const id = menu[slot];
      if (!id) return;
      const dish = (D.dishFor && D.dishFor(id, profile)) || D.DISHES[id];
      if (!dish) return;
      menuSnapshot[slot] = {
        id,
        name: String(dish.name || id).slice(0, 100),
        kcal: Math.round(Number(dish.kcal) || 0),
        protein: Math.round(Number(dish.protein) || 0)
      };
    });

    return {
      week_start: weekStartSunday(o.weekStart || todayIso()),
      store,
      tier: SS.TIERS[profile.tier] ? profile.tier : 'balanced',
      people,
      budget,
      cart_total: cartTotal,
      alt_store_total: altTotal,
      item_count: cart && Array.isArray(cart.inCart) ? cart.inCart.length : 0,
      pack_count: cart ? Number(cart.packs) || 0 : 0,
      calories_target: Math.round(Number(profile.calories) || 2150),
      protein_target: Math.round(Number(profile.protein) || 165),
      menu_snapshot: menuSnapshot,
      note: String(o.note || '').trim().slice(0, 160)
    };
  }

  function neonRest(path, opts) {
    const N = window.ShelfSenseNeon;
    if (!N || !N.rest) return Promise.reject(Object.assign(new Error('API_UNAVAILABLE'), { code: 'API_UNAVAILABLE' }));
    return N.rest(path, opts);
  }

  async function fetchProgress() {
    const data = await neonRest('/api/progress');
    const normalized = {
      snapshots: Array.isArray(data && data.snapshots) ? data.snapshots : [],
      weights: Array.isArray(data && data.weights) ? data.weights : [],
      summary: (data && data.summary) || computeSummary(data && data.snapshots, data && data.weights)
    };
    writeCache(normalized);
    return normalized;
  }

  async function saveSnapshot(payload) {
    const res = await neonRest('/api/progress/snapshots', { method: 'POST', body: payload });
    const snapshot = res && res.snapshot;
    const cached = readCache();
    if (snapshot) {
      const next = cached.snapshots.filter((s) => s.id !== snapshot.id && s.week_start !== snapshot.week_start);
      next.push(snapshot);
      next.sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)));
      writeCache({ snapshots: next, weights: cached.weights, summary: computeSummary(next, cached.weights) });
    }
    return snapshot;
  }

  async function saveCurrentWeek(opts) {
    const payload = buildCurrentSnapshot(opts);
    return saveSnapshot(payload);
  }

  async function deleteSnapshot(id) {
    await neonRest('/api/progress/snapshots/' + encodeURIComponent(id), { method: 'DELETE' });
    const cached = readCache();
    const next = cached.snapshots.filter((s) => s.id !== id);
    writeCache({ snapshots: next, weights: cached.weights, summary: computeSummary(next, cached.weights) });
  }

  async function saveWeight(payload) {
    const res = await neonRest('/api/progress/weights', { method: 'POST', body: payload });
    const weight = res && res.weight;
    const cached = readCache();
    if (weight) {
      const next = cached.weights.filter((w) => w.id !== weight.id && w.logged_on !== weight.logged_on);
      next.push(weight);
      next.sort((a, b) => String(b.logged_on).localeCompare(String(a.logged_on)));
      writeCache({ snapshots: cached.snapshots, weights: next, summary: computeSummary(cached.snapshots, next) });
    }
    return weight;
  }

  async function deleteWeight(id) {
    await neonRest('/api/progress/weights/' + encodeURIComponent(id), { method: 'DELETE' });
    const cached = readCache();
    const next = cached.weights.filter((w) => w.id !== id);
    writeCache({ snapshots: cached.snapshots, weights: next, summary: computeSummary(cached.snapshots, next) });
  }

  async function seedDemoData() {
    const SS = window.ShelfSense;
    const profile = SS ? SS.loadProfile() : { tier: 'balanced', people: 1, goal: 'cut', weight: 78, calories: 2150, protein: 165 };
    const base = buildCurrentSnapshot({});
    const thisSunday = weekStartSunday(todayIso());
    const spendFactors = [0.96, 1.04, 0.91, 0.89, 0.94, 0.90];
    const altMultipliers = [1.07, 1.05, 1.09, 1.08, 1.06, 1.08];
    const notes = [
      'שבוע ראשון בשיטת הלגו — מיפוי מזווה מלא',
      'אירוח קל בשישי — חריגה קטנה מהתקציב',
      'שדרוג למותג פרטי בירקות ובקטניות',
      'השתמשתי במוצרי מזווה קיימים מהשבוע הקודם',
      'בישול מוקדם לראשון-רביעי, אפס בזבוז',
      'הסל הכי משתלם בחודש האחרון'
    ];
    const baseWeight = Number(profile.weight) || 78;
    const goal = profile.goal || 'cut';
    const step = goal === 'cut' ? -0.45 : (goal === 'bulk' ? 0.3 : 0.05);
    const weightOffsets = goal === 'maintain'
      ? [0.2, -0.1, 0.1, -0.2, 0.0, 0.0]
      : [0, 1, 2, 3, 4, 5].map((i) => round1(step * (i - 5)));

    const weightNotes = [
      'שקילת פתיחה בבוקר',
      'אחרי שבוע עבודה שגרתי',
      'מגמה יציבה לפי היעד',
      'אנרגיה טובה באימונים',
      'הקפדה על יעד החלבון',
      'שקילה עדכנית'
    ];

    for (let i = 0; i < 6; i++) {
      const weeksAgo = 5 - i;
      const weekStart = addDaysIso(thisSunday, -weeksAgo * 7);
      const cartTotal = round2(base.budget * spendFactors[i]);
      const altTotal = round2(cartTotal * altMultipliers[i]);
      await saveSnapshot({
        week_start: weekStart,
        store: i === 1 ? 'שופרסל' : 'רמי לוי',
        tier: base.tier,
        people: base.people,
        budget: base.budget,
        cart_total: cartTotal,
        alt_store_total: altTotal,
        item_count: Math.max(8, base.item_count + (i % 3) - 1),
        pack_count: Math.max(10, base.pack_count + (i % 4) - 1),
        calories_target: base.calories_target,
        protein_target: base.protein_target,
        menu_snapshot: base.menu_snapshot,
        note: notes[i]
      });

      const loggedOn = addDaysIso(weekStart, 1);
      const wVal = Math.max(30, Math.min(250, round1(baseWeight + weightOffsets[i])));
      await saveWeight({
        logged_on: loggedOn,
        weight_kg: wVal,
        goal: ['cut', 'maintain', 'bulk'].includes(goal) ? goal : 'cut',
        note: weightNotes[i]
      });
    }
    return fetchProgress();
  }

  // ---- Accessible inline SVG charts (zero external libraries) ----
  function renderBudgetChartSvg(snapshots) {
    const ordered = (Array.isArray(snapshots) ? snapshots : [])
      .slice()
      .sort((a, b) => String(a.week_start).localeCompare(String(b.week_start)))
      .slice(-10);

    if (!ordered.length) return '';

    const W = 640;
    const H = 260;
    const pad = { top: 28, right: 24, bottom: 52, left: 60 };
    const chartW = W - pad.left - pad.right;
    const chartH = H - pad.top - pad.bottom;

    const maxVal = Math.max(
      100,
      ...ordered.flatMap((s) => [Number(s.budget) || 0, Number(s.cart_total) || 0, Number(s.alt_store_total) || 0])
    ) * 1.12;
    const niceMax = Math.ceil(maxVal / 50) * 50;
    const yPos = (v) => pad.top + chartH - (v / niceMax) * chartH;

    const gridSteps = 4;
    let grid = '';
    for (let i = 0; i <= gridSteps; i++) {
      const val = (niceMax / gridSteps) * i;
      const y = yPos(val);
      grid += `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-width="1"/>`;
      grid += `<text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" direction="ltr" font-size="11" fill="#475569" font-family="Rubik, sans-serif">&#x2066;₪${Math.round(val)}&#x2069;</text>`;
    }

    const slotW = chartW / ordered.length;
    const barW = Math.min(24, Math.max(10, (slotW - 14) / 2));
    let bars = '';
    let budgetPts = [];

    ordered.forEach((s, idx) => {
      const cx = pad.left + slotW * idx + slotW / 2;
      const spent = Number(s.cart_total) || 0;
      const alt = Number(s.alt_store_total) || 0;
      const budget = Number(s.budget) || 0;
      const within = budget <= 0 || spent <= budget;
      const fill = within ? '#0F766E' : '#AD4E08';
      const labelDate = fmtShortDate(s.week_start);
      const otherStore = s.store === 'רמי לוי' ? 'שופרסל' : 'רמי לוי';

      const ySpent = yPos(spent);
      const hSpent = Math.max(2, pad.top + chartH - ySpent);
      const yAlt = yPos(alt);
      const hAlt = Math.max(2, pad.top + chartH - yAlt);

      bars += `<g class="ss-bar-group">`;
      bars += `<rect class="ss-chart-spent" x="${(cx - barW - 2).toFixed(1)}" y="${ySpent.toFixed(1)}" width="${barW.toFixed(1)}" height="${hSpent.toFixed(1)}" rx="4" fill="${fill}">` +
        `<title>שבוע ${esc(fmtDate(s.week_start))}: ${esc(s.store)} ${esc(money(spent, 2))} (תקציב ${esc(money(budget))})</title></rect>`;
      if (alt > 0) {
        bars += `<rect class="ss-chart-alt" x="${(cx + 2).toFixed(1)}" y="${yAlt.toFixed(1)}" width="${barW.toFixed(1)}" height="${hAlt.toFixed(1)}" rx="4" fill="#CBD5E1">` +
          `<title>שבוע ${esc(fmtDate(s.week_start))}: ${esc(otherStore)} ${esc(money(alt, 2))}</title></rect>`;
      }
      bars += `<text x="${cx.toFixed(1)}" y="${(pad.top + chartH + 18).toFixed(1)}" text-anchor="middle" font-size="11" fill="#475569" font-family="Rubik, sans-serif">${esc(labelDate)}</text>`;
      bars += `</g>`;

      if (budget > 0) budgetPts.push(`${cx.toFixed(1)},${yPos(budget).toFixed(1)}`);
    });

    let budgetLine = '';
    if (budgetPts.length === 1) {
      const yB = budgetPts[0].split(',')[1];
      budgetLine = `<line class="ss-chart-budget-line" x1="${pad.left}" y1="${yB}" x2="${W - pad.right}" y2="${yB}" stroke="#0F172A" stroke-width="2" stroke-dasharray="6 4"/>`;
    } else if (budgetPts.length > 1) {
      budgetLine = `<polyline class="ss-chart-budget-line" fill="none" stroke="#0F172A" stroke-width="2" stroke-dasharray="6 4" points="${budgetPts.join(' ')}"/>`;
    }

    const totalSpent = ordered.reduce((acc, s) => acc + (Number(s.cart_total) || 0), 0);
    const aria = `גרף הוצאות שבועיות ל-${ordered.length} שבועות. סך הכל הוצאה ${money(totalSpent, 2)}.`;

    return `<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" direction="ltr" style="direction:ltr" role="img" aria-label="${esc(aria)}">
      <title>${esc(aria)}</title>
      ${grid}
      ${bars}
      ${budgetLine}
      <line x1="${pad.left}" y1="${pad.top + chartH}" x2="${W - pad.right}" y2="${pad.top + chartH}" stroke="#94A3B8" stroke-width="1"/>
    </svg>`;
  }

  function renderWeightChartSvg(weights) {
    const ordered = (Array.isArray(weights) ? weights : [])
      .filter((w) => w && w.logged_on && Number.isFinite(Number(w.weight_kg)))
      .slice()
      .sort((a, b) => String(a.logged_on).localeCompare(String(b.logged_on)))
      .slice(-20);

    if (!ordered.length) return '';

    const W = 640;
    const H = 260;
    const pad = { top: 28, right: 24, bottom: 52, left: 60 };
    const chartW = W - pad.left - pad.right;
    const chartH = H - pad.top - pad.bottom;

    const vals = ordered.map((w) => Number(w.weight_kg));
    const minRaw = Math.min(...vals);
    const maxRaw = Math.max(...vals);
    const spread = Math.max(2, maxRaw - minRaw);
    const minY = Math.floor((minRaw - spread * 0.25) * 2) / 2;
    const maxY = Math.ceil((maxRaw + spread * 0.25) * 2) / 2;
    const yPos = (v) => pad.top + chartH - ((v - minY) / (maxY - minY || 1)) * chartH;
    const xPos = (i) => ordered.length === 1
      ? pad.left + chartW / 2
      : pad.left + (chartW / (ordered.length - 1)) * i;

    const gridSteps = 4;
    let grid = '';
    for (let i = 0; i <= gridSteps; i++) {
      const val = minY + ((maxY - minY) / gridSteps) * i;
      const y = yPos(val);
      grid += `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-width="1"/>`;
      grid += `<text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#475569" font-family="Rubik, sans-serif">${val.toFixed(1)}</text>`;
    }

    const pts = ordered.map((w, i) => ({ x: xPos(i), y: yPos(Number(w.weight_kg)), w }));
    const linePoints = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPoints = ordered.length > 1
      ? `${pts[0].x.toFixed(1)},${(pad.top + chartH).toFixed(1)} ${linePoints} ${pts[pts.length - 1].x.toFixed(1)},${(pad.top + chartH).toFixed(1)}`
      : '';

    const labelStep = Math.max(1, Math.ceil(ordered.length / 7));
    let dots = '';
    pts.forEach((p, idx) => {
      dots += `<circle class="ss-chart-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="#0F766E" stroke="#FFFFFF" stroke-width="2">` +
        `<title>${esc(fmtDate(p.w.logged_on))}: ${Number(p.w.weight_kg).toFixed(1)} ק״ג${p.w.note ? ' — ' + esc(p.w.note) : ''}</title></circle>`;
      if (idx === 0 || idx === pts.length - 1 || idx % labelStep === 0) {
        dots += `<text x="${p.x.toFixed(1)}" y="${(pad.top + chartH + 18).toFixed(1)}" text-anchor="middle" font-size="11" fill="#475569" font-family="Rubik, sans-serif">${esc(fmtShortDate(p.w.logged_on))}</text>`;
      }
    });

    const first = Number(ordered[0].weight_kg).toFixed(1);
    const last = Number(ordered[ordered.length - 1].weight_kg).toFixed(1);
    const aria = `גרף מגמת משקל עם ${ordered.length} שקילות, מ-${first} קילוגרם עד ${last} קילוגרם.`;

    return `<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" direction="ltr" style="direction:ltr" role="img" aria-label="${esc(aria)}">
      <title>${esc(aria)}</title>
      <defs>
        <linearGradient id="ss-weight-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0F766E" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#0F766E" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${grid}
      ${areaPoints ? `<polygon class="ss-chart-area" points="${areaPoints}" fill="url(#ss-weight-fill)"/>` : ''}
      ${ordered.length > 1 ? `<polyline class="ss-chart-line" fill="none" stroke="#0F766E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${linePoints}"/>` : ''}
      ${dots}
      <line x1="${pad.left}" y1="${pad.top + chartH}" x2="${W - pad.right}" y2="${pad.top + chartH}" stroke="#94A3B8" stroke-width="1"/>
    </svg>`;
  }

  function csvCell(v) {
    const s = String(v == null ? '' : v).replace(/\r?\n/g, ' ');
    return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function buildCsv(data) {
    const lines = [];
    lines.push(['סוג רשומה', 'תאריך', 'רשת / מטרה', 'תקציב (₪)', 'סל בפועל (₪)', 'רשת מתחרה (₪)', 'חיסכון (₪)', 'סועדים', 'פריטים', 'משקל (ק״ג)', 'הערה'].map(csvCell).join(','));

    (data.snapshots || []).forEach((s) => {
      const savings = round2(Math.max(0, (Number(s.alt_store_total) || 0) - (Number(s.cart_total) || 0)));
      lines.push([
        'שבוע קניות',
        s.week_start,
        s.store,
        Number(s.budget || 0).toFixed(2),
        Number(s.cart_total || 0).toFixed(2),
        Number(s.alt_store_total || 0).toFixed(2),
        savings.toFixed(2),
        s.people,
        s.item_count,
        '',
        s.note || ''
      ].map(csvCell).join(','));
    });

    (data.weights || []).forEach((w) => {
      lines.push([
        'שקילה',
        w.logged_on,
        w.goal === 'cut' ? 'חיטוב' : (w.goal === 'bulk' ? 'מסה' : 'שמירה'),
        '', '', '', '', '', '',
        Number(w.weight_kg || 0).toFixed(1),
        w.note || ''
      ].map(csvCell).join(','));
    });

    return '\uFEFF' + lines.join('\r\n');
  }

  function exportToCsv(data) {
    const csv = buildCsv(data || readCache());
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shelfsense-progress-${todayIso()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  window.ShelfSenseProgress = {
    readCache,
    todayIso,
    weekStartSunday,
    fmtDate,
    money,
    computeSummary,
    buildCurrentSnapshot,
    fetchProgress,
    saveSnapshot,
    saveCurrentWeek,
    deleteSnapshot,
    saveWeight,
    deleteWeight,
    seedDemoData,
    renderBudgetChartSvg,
    renderWeightChartSvg,
    buildCsv,
    exportToCsv
  };
})();
