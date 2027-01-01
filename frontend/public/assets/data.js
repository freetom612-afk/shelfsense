/* ShelfSense — prototype data + menu/cart engine (shared by dashboard.html, cart.html, recipe.html).
 * Spec rules implemented here:
 *  - Lego week: 2 anchor meals (batch, 3 servings each), quick meals (10–15 min), 1 backup pantry meal.
 *  - Whole-dish swaps only: same budget tier, ±5% kcal and ±10% protein vs the slot target, no disliked
 *    ingredients, respecting diet restrictions.
 *  - Cart: ingredients from all dishes are summed per product and converted to whole shelf packs.
 *    Perishables go to the cart; pantry products are "at home" by default.
 *  - Brand swaps in the cart only between SKUs of the exact same product.
 * All prices are illustrative prototype values (₪), not live chain data.
 */
(function () {
  // ---------- Products ----------
  // cat: 'fresh' (auto in cart) | 'pantry' (assumed at home). unit: 'g' | 'ml' | 'unit'.
  // brands are ordered cheapest → premium; price is the Rami Levy shelf price per pack.
  // shuf: Shufersal price factor for this product.
  const P = (name, cat, unit, pack, packLabel, brands, extra) =>
    Object.assign({ name, cat, unit, pack, packLabel, brands, shuf: 1.06 }, extra || {});
  const B = (name, price, privateLabel) => ({ name, price, privateLabel: !!privateLabel });

  const PRODUCTS = {
    // Meat & fish
    'chicken-breast': P('חזה עוף טרי', 'fresh', 'g', 1000, '1 ק״ג', [B('מותג פרטי רמי לוי', 32.90, true), B('עוף טוב', 40.90), B('זוגלובק אורגני', 64.90)], { group: 'בשר ודגים' }),
    'chicken-thighs': P('פרגיות עוף טריות', 'fresh', 'g', 1000, '1 ק״ג', [B('מותג פרטי רמי לוי', 39.90, true), B('עוף טוב', 47.90), B('זוגלובק אורגני', 72.90)], { group: 'בשר ודגים' }),
    'turkey':         P('פרגית הודו טרייה', 'fresh', 'g', 1000, '1 ק״ג', [B('מותג פרטי רמי לוי', 44.90, true), B('מאמא עוף', 52.90)], { group: 'בשר ודגים' }),
    'ground-beef':    P('בשר בקר טחון', 'fresh', 'g', 500, '500 ג׳', [B('מותג פרטי רמי לוי', 29.90, true), B('טירת צבי', 36.90), B('אנגוס טחון טרי', 54.90)], { group: 'בשר ודגים', shuf: 1.08 }),
    'beef-strips':    P('רצועות בקר למוקפץ', 'fresh', 'g', 500, '500 ג׳', [B('מותג פרטי רמי לוי', 44.90, true), B('טירת צבי', 52.90), B('אנגוס', 69.90)], { group: 'בשר ודגים', shuf: 1.08 }),
    'entrecote':      P('סטייק אנטריקוט', 'fresh', 'g', 500, '500 ג׳', [B('טירת צבי', 89.90), B('אנטריקוט מיושן 21 יום', 119.90)], { group: 'בשר ודגים', shuf: 1.04 }),
    'salmon':         P('פילה סלמון נורבגי טרי', 'fresh', 'g', 500, '500 ג׳', [B('דגי הים', 64.90), B('סלמון פרימיום', 79.90)], { group: 'בשר ודגים' }),
    'frozen-fish':    P('פילה מושט קפוא', 'fresh', 'g', 800, '800 ג׳', [B('מותג פרטי רמי לוי', 34.90, true), B('דגי עדן', 42.90)], { group: 'בשר ודגים' }),
    'tilapia':        P('פילה אמנון טרי', 'fresh', 'g', 500, '500 ג׳', [B('מותג פרטי רמי לוי', 29.90, true), B('דגי עדן', 36.90)], { group: 'בשר ודגים' }),
    'ground-turkey':  P('הודו טחון', 'fresh', 'g', 500, '500 ג׳', [B('מותג פרטי רמי לוי', 24.90, true), B('מאמא עוף', 29.90)], { group: 'בשר ודגים' }),
    // Dairy, eggs, tofu
    'eggs':           P('ביצים L', 'fresh', 'unit', 12, '12 יח׳', [B('מותג פרטי רמי לוי', 12.90, true), B('ביצי חופש גליל', 18.90), B('ביצים אורגניות', 26.90)], { group: 'חלב וביצים' }),
    'cottage':        P('קוטג׳ 5%', 'fresh', 'g', 250, '250 ג׳', [B('מותג פרטי רמי לוי', 5.40, true), B('תנובה', 6.90)], { group: 'חלב וביצים' }),
    'greek-yogurt':   P('יוגורט חלבון 0%', 'fresh', 'unit', 4, '4 גביעים × 200 ג׳', [B('מותג פרטי רמי לוי', 15.90, true), B('GO', 22.90)], { group: 'חלב וביצים' }),
    'feta':           P('גבינת פטה 5%', 'fresh', 'g', 200, '200 ג׳', [B('מותג פרטי רמי לוי', 11.90, true), B('פיראוס', 16.90)], { group: 'חלב וביצים' }),
    'tofu':           P('טופו קשה', 'fresh', 'g', 300, '300 ג׳', [B('מותג פרטי רמי לוי', 8.90, true), B('טופו אורגני', 12.90)], { group: 'חלב וביצים' }),
    'soy-milk':       P('משקה סויה', 'fresh', 'ml', 1000, '1 ליטר', [B('מותג פרטי רמי לוי', 9.90, true), B('אלפרו', 14.90)], { group: 'חלב וביצים' }),
    // Produce
    'tomatoes':       P('עגבניות', 'fresh', 'g', 1000, '1 ק״ג', [B('תפזורת', 7.90), B('מגי מובחרות', 12.90)], { group: 'ירקות ופירות' }),
    'cucumbers':      P('מלפפונים', 'fresh', 'g', 1000, '1 ק״ג', [B('תפזורת', 5.90), B('מארז מובחר', 8.90)], { group: 'ירקות ופירות' }),
    'peppers':        P('פלפלים אדומים', 'fresh', 'g', 1000, '1 ק״ג', [B('תפזורת', 12.90), B('מארז מובחר', 16.90)], { group: 'ירקות ופירות' }),
    'onion':          P('בצל יבש', 'fresh', 'g', 1000, '1 ק״ג', [B('תפזורת', 4.90), B('מארז', 6.90)], { group: 'ירקות ופירות' }),
    'potatoes':       P('תפוחי אדמה', 'fresh', 'g', 1000, '1 ק״ג', [B('תפזורת', 4.90), B('מארז מובחר', 7.90)], { group: 'ירקות ופירות' }),
    'sweet-potato':   P('בטטה', 'fresh', 'g', 1000, '1 ק״ג', [B('תפזורת', 7.90), B('מארז מובחר', 10.90)], { group: 'ירקות ופירות' }),
    'broccoli':       P('ברוקולי טרי', 'fresh', 'g', 500, '500 ג׳', [B('תפזורת', 9.90), B('מארז שטוף', 13.90)], { group: 'ירקות ופירות' }),
    'mushrooms':      P('פטריות שמפיניון', 'fresh', 'g', 250, '250 ג׳', [B('מותג פרטי רמי לוי', 7.90, true), B('תנובות השדה', 9.90)], { group: 'ירקות ופירות' }),
    'leafy':          P('עלי בייבי / חסה', 'fresh', 'g', 250, '250 ג׳', [B('מותג פרטי רמי לוי', 7.90, true), B('עלה עלה', 9.90)], { group: 'ירקות ופירות' }),
    'avocado':        P('אבוקדו', 'fresh', 'unit', 4, '4 יח׳', [B('מארז', 12.90), B('האס מובחר', 16.90)], { group: 'ירקות ופירות' }),
    'banana':         P('בננות', 'fresh', 'g', 1000, '1 ק״ג', [B('תפזורת', 7.90), B('מארז אורגני', 12.90)], { group: 'ירקות ופירות' }),
    'zucchini':       P('קישואים', 'fresh', 'g', 1000, '1 ק״ג', [B('תפזורת', 6.90), B('מארז מובחר', 9.90)], { group: 'ירקות ופירות' }),
    'carrots':        P('גזר', 'fresh', 'g', 1000, '1 ק״ג', [B('תפזורת', 4.90), B('מארז מובחר', 7.90)], { group: 'ירקות ופירות' }),
    'cherry-tomatoes': P('עגבניות שרי', 'fresh', 'g', 500, '500 ג׳', [B('מארז', 8.90), B('שרי תמר מובחר', 12.90)], { group: 'ירקות ופירות' }),
    'green-beans':    P('שעועית ירוקה', 'fresh', 'g', 500, '500 ג׳', [B('תפזורת', 9.90), B('מארז שטוף', 12.90)], { group: 'ירקות ופירות' }),
    'spinach':        P('תרד טרי', 'fresh', 'g', 250, '250 ג׳', [B('מותג פרטי רמי לוי', 7.90, true), B('עלה עלה', 9.90)], { group: 'ירקות ופירות' }),
    'leek':           P('כרישה', 'fresh', 'unit', 3, '3 יח׳', [B('תפזורת', 6.90), B('מארז מובחר', 8.90)], { group: 'ירקות ופירות' }),
    'pumpkin':        P('דלעת', 'fresh', 'g', 1000, '1 ק״ג', [B('תפזורת', 6.90), B('מארז חתוך', 9.90)], { group: 'ירקות ופירות' }),
    'lemons':         P('לימונים', 'fresh', 'unit', 4, '4 יח׳', [B('תפזורת', 5.90), B('מארז מובחר', 7.90)], { group: 'ירקות ופירות' }),
    'herbs':          P('עשבי תיבול טריים (פטרוזיליה / שמיר)', 'fresh', 'unit', 1, 'צרור', [B('תפזורת', 3.90), B('צרור אורגני', 5.90)], { group: 'ירקות ופירות' }),
    'ginger':         P('ג׳ינג׳ר טרי', 'fresh', 'g', 100, '100 ג׳', [B('תפזורת', 3.90), B('מארז', 5.90)], { group: 'ירקות ופירות' }),
    'garlic':         P('שום', 'fresh', 'unit', 3, '3 ראשים', [B('תפזורת', 4.90), B('מארז מובחר', 6.90)], { group: 'ירקות ופירות' }),
    // Bread
    'bread':          P('לחם מחמצת', 'fresh', 'g', 750, '750 ג׳', [B('מותג פרטי רמי לוי', 14.90, true), B('מאפיית אנג׳ל', 19.90)], { group: 'לחמים' }),
    'tortillas':      P('טורטיות מחיטה מלאה', 'fresh', 'unit', 8, '8 יח׳', [B('מותג פרטי רמי לוי', 9.90, true), B('מאפיית אנג׳ל', 11.90)], { group: 'לחמים' }),
    // Gluten-free replacements and plant protein
    'gf-bread':       P('לחם ללא גלוטן', 'fresh', 'g', 400, '400 ג׳', [B('מותג פרטי רמי לוי', 19.90, true), B('שר', 26.90)], { group: 'לחמים' }),
    // Pantry (assumed at home by default)
    'gf-pasta':       P('פסטה ללא גלוטן', 'pantry', 'g', 500, '500 ג׳', [B('מותג פרטי רמי לוי', 9.90, true), B('ברילה ללא גלוטן', 14.90)]),
    'tamari':         P('רוטב טמארי ללא גלוטן (סויה)', 'pantry', 'ml', 250, '250 מ״ל', [B('מותג פרטי רמי לוי', 14.90, true), B('קיקומן טמארי', 19.90)]),
    'soy-flakes':     P('חלבון סויה טחון יבש', 'pantry', 'g', 300, '300 ג׳', [B('מותג פרטי רמי לוי', 9.90, true), B('תבואות', 13.90)]),
    'olive-oil':      P('שמן זית כתית מעולה', 'pantry', 'ml', 750, '750 מ״ל', [B('מותג פרטי רמי לוי', 29.90, true), B('יד מרדכי', 39.90)]),
    'soy-sauce':      P('רוטב סויה', 'pantry', 'ml', 250, '250 מ״ל', [B('מותג פרטי רמי לוי', 8.90, true), B('קיקומן', 12.90)]),
    'teriyaki':       P('רוטב טריאקי', 'pantry', 'ml', 250, '250 מ״ל', [B('מותג פרטי רמי לוי', 9.90, true), B('קיקומן', 14.90)]),
    'spices':         P('תבלינים: פפריקה, כמון, כורכום, אורגנו, פלפל שחור, מלח', 'pantry', 'unit', 1, 'ערכה', [B('מותג פרטי רמי לוי', 6.90, true), B('פרג', 11.90)]),
    'tahini':         P('טחינה גולמית', 'pantry', 'g', 500, '500 ג׳', [B('מותג פרטי רמי לוי', 9.90, true), B('הר ברכה', 16.90)]),
    'rice-basmati':   P('אורז בסמטי', 'pantry', 'g', 1000, '1 ק״ג', [B('מותג פרטי רמי לוי', 8.90, true), B('סוגת', 11.90)]),
    'rice-brown':     P('אורז מלא', 'pantry', 'g', 1000, '1 ק״ג', [B('מותג פרטי רמי לוי', 9.90, true), B('סוגת', 12.90)]),
    'quinoa':         P('קינואה אדומה', 'pantry', 'g', 500, '500 ג׳', [B('מותג פרטי רמי לוי', 14.90, true), B('סוגת', 19.90)]),
    'bulgur':         P('בורגול מלא', 'pantry', 'g', 1000, '1 ק״ג', [B('מותג פרטי רמי לוי', 7.90, true), B('סוגת', 10.90)]),
    'ptitim':         P('פתיתים מלאים', 'pantry', 'g', 500, '500 ג׳', [B('מותג פרטי רמי לוי', 4.90, true), B('אסם', 6.90)]),
    'oats':           P('שיבולת שועל', 'pantry', 'g', 1000, '1 ק״ג', [B('מותג פרטי רמי לוי', 9.90, true), B('קוואקר', 15.90)]),
    'peanut-butter':  P('חמאת בוטנים', 'pantry', 'g', 350, '350 ג׳', [B('מותג פרטי רמי לוי', 11.90, true), B('שוקולד פרה בוטנים', 17.90)]),
    'lentils':        P('עדשים ירוקות', 'pantry', 'g', 1000, '1 ק״ג', [B('מותג פרטי רמי לוי', 9.90, true), B('סוגת', 13.90)]),
    'black-beans':    P('שעועית שחורה בשימורים', 'pantry', 'g', 1200, '3 × 400 ג׳', [B('מותג פרטי רמי לוי', 11.90, true), B('פרי ניר', 15.90)]),
    'crushed-tomatoes': P('עגבניות מרוסקות', 'pantry', 'g', 800, '800 ג׳', [B('מותג פרטי רמי לוי', 5.90, true), B('פרי ניר', 7.90)]),
    'tuna':           P('טונה במים', 'pantry', 'g', 640, '4 × 160 ג׳', [B('מותג פרטי רמי לוי', 17.90, true), B('סטארקיסט', 24.90)]),
    'egg-noodles':    P('אטריות ביצים', 'pantry', 'g', 400, '400 ג׳', [B('מותג פרטי רמי לוי', 5.90, true), B('אסם', 8.90)]),
    'rice-noodles':   P('אטריות אורז', 'pantry', 'g', 400, '400 ג׳', [B('מותג פרטי רמי לוי', 7.90, true), B('תאי שף', 11.90)]),
    'frozen-peas':    P('אפונה קפואה', 'pantry', 'g', 800, '800 ג׳', [B('מותג פרטי רמי לוי', 8.90, true), B('סנפרוסט', 12.90)]),
    'red-lentils':    P('עדשים כתומות', 'pantry', 'g', 1000, '1 ק״ג', [B('מותג פרטי רמי לוי', 9.90, true), B('סוגת', 13.90)]),
    'chickpeas':      P('גרגירי חומוס בשימורים', 'pantry', 'g', 1200, '3 × 400 ג׳', [B('מותג פרטי רמי לוי', 11.90, true), B('פרי ניר', 15.90)]),
    'olives':         P('זיתים ירוקים מגולענים', 'pantry', 'g', 560, '560 ג׳', [B('מותג פרטי רמי לוי', 7.90, true), B('יכין', 11.90)]),
    'sesame-oil':     P('שמן שומשום', 'pantry', 'ml', 250, '250 מ״ל', [B('מותג פרטי רמי לוי', 12.90, true), B('קיקומן', 18.90)]),
    'sesame':         P('שומשום', 'pantry', 'g', 100, '100 ג׳', [B('מותג פרטי רמי לוי', 4.90, true), B('פרג', 8.90)]),
    'silan':          P('סילאן טבעי', 'pantry', 'g', 350, '350 ג׳', [B('מותג פרטי רמי לוי', 9.90, true), B('הר ברכה', 14.90)])
  };

  // ---------- Dishes ----------
  // type: anchor | quick | breakfast | backup. diet: meat | fish | veg | vegan.
  // ing: per serving [productId, amount in product unit].
  // tags: words matched against the user's disliked ingredients.
  const D = (o) => Object.assign({ dairy: false, gluten: false, tags: [], img: '' }, o);
  const IMG = {
    mex: 'assets/img/dish-mex.jpg',
    meatballs: 'assets/img/dish-meatballs.jpg',
    shakshuka: 'assets/img/dish-shakshuka.jpg',
    tortilla: 'assets/img/dish-tortilla.jpg',
    noodles: 'assets/img/dish-noodles.jpg'
  };

  const DISHES = {
    // --- Anchor slot 1 (target 620 kcal / 52 g protein) ---
    'mex-chicken': D({ type: 'anchor', name: 'קערת עוף מקסיקני, בסמטי ושעועית שחורה', desc: 'חזה עוף מושרה בתבליני פפריקה מעושנת, כמון ושום לצד אורז בסמטי מתובל, עגבניות צלויות ושעועית עשירה.', kcal: 620, protein: 52, carbs: 64, fat: 14, prep: 45, tiers: ['saver', 'balanced', 'free'], diet: 'meat', tags: ['עוף', 'אורז', 'שעועית', 'פלפל'], icon: 'skillet', img: IMG.mex,
      ing: [['chicken-breast', 200], ['rice-basmati', 75], ['black-beans', 80], ['tomatoes', 100], ['peppers', 75], ['onion', 40], ['olive-oil', 10], ['spices', 0], ['garlic', 0.25]] }),
    'turkey-shawarma': D({ type: 'anchor', name: 'שווארמה הודו ביתית ופילאף בורגול', desc: 'פרגית הודו בתיבול שווארמה, בורגול מלא עם בצל מקורמל וסלט ירקות קצוץ.', kcal: 605, protein: 54, carbs: 60, fat: 14, prep: 40, tiers: ['saver', 'balanced'], diet: 'meat', gluten: true, tags: ['הודו', 'בורגול', 'טחינה'], icon: 'kebab_dining',
      ing: [['turkey', 200], ['bulgur', 70], ['onion', 50], ['cucumbers', 100], ['tomatoes', 100], ['tahini', 15], ['spices', 0]] }),
    'teriyaki-chicken': D({ type: 'anchor', name: 'חזה עוף טריאקי ואורז מלא', desc: 'קוביות חזה עוף ברוטב טריאקי ושומשום, אורז מלא וברוקולי מאודה.', kcal: 615, protein: 53, carbs: 66, fat: 12, prep: 35, tiers: ['saver', 'balanced'], diet: 'meat', gluten: true, tags: ['עוף', 'אורז', 'ברוקולי', 'סויה'], icon: 'ramen_dining',
      ing: [['chicken-breast', 200], ['rice-brown', 75], ['broccoli', 150], ['teriyaki', 20], ['sesame', 3]] }),
    'thighs-sweetpot': D({ type: 'anchor', name: 'פרגיות בסילאן ובטטה צלויה', desc: 'פרגיות עוף צלויות בסילאן ולימון, קוביות בטטה צלויה וטחינה גולמית.', kcal: 640, protein: 49, carbs: 58, fat: 22, prep: 50, tiers: ['balanced', 'free'], diet: 'meat', tags: ['עוף', 'בטטה', 'טחינה'], icon: 'outdoor_grill',
      ing: [['chicken-thighs', 220], ['sweet-potato', 200], ['tahini', 15], ['olive-oil', 10], ['spices', 0], ['silan', 15], ['lemons', 0.25]] }),
    'frozen-fish': D({ type: 'anchor', name: 'פילה מושט בעשבי תיבול ואורז בסמטי', desc: 'פילה מושט אפוי בשמן זית ולימון, אורז בסמטי ופלפלים קלויים.', kcal: 610, protein: 50, carbs: 66, fat: 14, prep: 35, tiers: ['balanced'], diet: 'fish', tags: ['דגים', 'מושט', 'אורז'], icon: 'set_meal',
      ing: [['frozen-fish', 250], ['rice-basmati', 75], ['peppers', 100], ['tomatoes', 100], ['olive-oil', 10], ['herbs', 0.25], ['lemons', 0.25]] }),
    'salmon-quinoa': D({ type: 'anchor', name: 'סלמון בעשבי תיבול וקינואה אדומה', desc: 'פילה סלמון טרי בעשבי תיבול, קינואה אדומה וברוקולי צלוי.', kcal: 635, protein: 50, carbs: 52, fat: 24, prep: 35, tiers: ['free'], diet: 'fish', tags: ['דגים', 'סלמון', 'קינואה'], icon: 'set_meal',
      ing: [['salmon', 200], ['quinoa', 70], ['broccoli', 150], ['olive-oil', 10], ['herbs', 0.25]] }),
    'tofu-teriyaki': D({ type: 'anchor', name: 'טופו טריאקי צרוב, אורז מלא וברוקולי', desc: 'קוביות טופו קשה צרובות ברוטב טריאקי, אורז מלא וברוקולי מאודה.', kcal: 625, protein: 48, carbs: 62, fat: 20, prep: 30, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', gluten: true, tags: ['טופו', 'סויה', 'אורז', 'ברוקולי'], icon: 'eco',
      ing: [['tofu', 300], ['rice-brown', 60], ['broccoli', 150], ['teriyaki', 20]] }),
    'lentil-tofu': D({ type: 'anchor', name: 'קערת עדשים וטופו צרוב', desc: 'עדשים ירוקות, טופו צרוב בסויה וירקות שורש קלויים.', kcal: 610, protein: 36, carbs: 70, fat: 18, prep: 35, tiers: ['saver', 'balanced'], diet: 'vegan', gluten: true, tags: ['טופו', 'עדשים', 'סויה'], icon: 'eco',
      ing: [['lentils', 80], ['tofu', 150], ['sweet-potato', 150], ['soy-sauce', 10]] }),
    // --- Anchor slot 2 (target 680 kcal / 48 g protein) ---
    'beef-meatballs': D({ type: 'anchor', name: 'קציצות בקר ברוטב עגבניות ופירה', desc: 'קציצות בקר טחון עם עשבי תיבול ובצל זהוב ברוטב עגבניות ופפריקה על מצע פירה.', kcal: 680, protein: 48, carbs: 58, fat: 22, prep: 55, tiers: ['balanced', 'free'], diet: 'meat', tags: ['בקר', 'תפוחי אדמה', 'עגבניות'], icon: 'skillet', img: IMG.meatballs,
      ing: [['ground-beef', 160], ['potatoes', 250], ['crushed-tomatoes', 130], ['onion', 40], ['olive-oil', 10], ['spices', 0], ['herbs', 0.25]] }),
    'chicken-ptitim': D({ type: 'anchor', name: 'קציצות עוף ברוטב עגבניות ופתיתים', desc: 'קציצות עוף טחון עם פטרוזיליה ברוטב עגבניות ביתי, פתיתים מלאים.', kcal: 665, protein: 50, carbs: 70, fat: 16, prep: 45, tiers: ['saver', 'balanced'], diet: 'meat', gluten: true, tags: ['עוף', 'פתיתים', 'עגבניות'], icon: 'soup_kitchen',
      ing: [['chicken-breast', 180], ['ptitim', 70], ['crushed-tomatoes', 130], ['onion', 40], ['spices', 0], ['herbs', 0.25]] }),
    'beef-stirfry': D({ type: 'anchor', name: 'בקר מוקפץ ואורז בסמטי', desc: 'רצועות בקר מוקפצות עם פלפלים ובצל, רוטב סויה ואורז בסמטי.', kcal: 695, protein: 47, carbs: 66, fat: 20, prep: 30, tiers: ['balanced', 'free'], diet: 'meat', gluten: true, tags: ['בקר', 'אורז', 'סויה', 'פלפל'], icon: 'ramen_dining',
      ing: [['beef-strips', 180], ['rice-basmati', 75], ['peppers', 120], ['onion', 40], ['soy-sauce', 15]] }),
    'beef-mushroom': D({ type: 'anchor', name: 'תבשיל בקר ופטריות ופירה', desc: 'נתחי בקר מבושלים לאט עם פטריות שמפיניון, פירה חלק.', kcal: 690, protein: 46, carbs: 54, fat: 26, prep: 70, tiers: ['balanced', 'free'], diet: 'meat', tags: ['בקר', 'פטריות', 'תפוחי אדמה'], icon: 'skillet',
      ing: [['beef-strips', 180], ['mushrooms', 100], ['potatoes', 250], ['onion', 40], ['olive-oil', 10]] }),
    'entrecote': D({ type: 'anchor', name: 'אנטריקוט צלוי ותפוחי אדמה אפויים', desc: 'סטייק אנטריקוט, תפוחי אדמה בעשבי תיבול וסלט עלים.', kcal: 705, protein: 51, carbs: 42, fat: 34, prep: 40, tiers: ['free'], diet: 'meat', tags: ['בקר', 'תפוחי אדמה'], icon: 'outdoor_grill',
      ing: [['entrecote', 220], ['potatoes', 250], ['leafy', 50], ['olive-oil', 10], ['herbs', 0.25]] }),
    'lentil-chili': D({ type: 'anchor', name: 'צ׳ילי עדשים וטופו עם אורז מלא', desc: 'עדשים ירוקות, טופו מפורר ועגבניות מרוסקות בתיבול מעושן, לצד אורז מלא.', kcal: 670, protein: 45, carbs: 80, fat: 14, prep: 45, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', tags: ['עדשים', 'טופו', 'עגבניות', 'פלפל'], icon: 'eco',
      ing: [['lentils', 90], ['tofu', 150], ['crushed-tomatoes', 150], ['rice-brown', 50], ['peppers', 80], ['onion', 40], ['spices', 0]] }),

    // --- Quick dinner slot 1 (target 440 / 32) ---
    'shakshuka': D({ type: 'quick', name: 'שקשוקה, פטה ולחם מחמצת', desc: 'שקשוקה עגבניות ופלפלים עם 2 ביצים, פטה 5% ופרוסת מחמצת.', kcal: 440, protein: 32, carbs: 38, fat: 18, prep: 12, tiers: ['saver', 'balanced', 'free'], diet: 'veg', dairy: true, gluten: true, tags: ['ביצים', 'גבינה', 'עגבניות'], icon: 'egg', img: IMG.shakshuka,
      ing: [['eggs', 2], ['feta', 50], ['bread', 80], ['tomatoes', 200], ['peppers', 100], ['olive-oil', 5]] }),
    'tuna-salad': D({ type: 'quick', name: 'סלט עשיר עם טונה וביצים', desc: 'מלפפון, עגבניה ועלים עם טונה במים, 2 ביצים קשות ושמן זית.', kcal: 450, protein: 34, carbs: 14, fat: 26, prep: 10, tiers: ['saver', 'balanced', 'free'], diet: 'fish', tags: ['טונה', 'דגים', 'ביצים'], icon: 'set_meal',
      ing: [['tuna', 160], ['eggs', 2], ['cucumbers', 150], ['tomatoes', 150], ['leafy', 40], ['olive-oil', 10]] }),
    'tofu-shakshuka': D({ type: 'quick', name: 'שקשוקת טופו מפורר', desc: 'טופו מפורר ברוטב עגבניות ופלפלים בתיבול כורכום, עם פרוסת מחמצת.', kcal: 430, protein: 30, carbs: 40, fat: 16, prep: 12, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', gluten: true, tags: ['טופו', 'עגבניות'], icon: 'eco',
      ing: [['tofu', 200], ['tomatoes', 200], ['peppers', 100], ['bread', 80], ['olive-oil', 5], ['spices', 0]] }),
    // --- Quick dinner slot 2 (target 490 / 42) ---
    'chicken-tortilla': D({ type: 'quick', name: 'טורטייה עוף מפורק וגוואקמולי', desc: 'חזה עוף צלוי מפורק בטורטייה מלאה, גוואקמולי ביתי ועלי בייבי.', kcal: 490, protein: 42, carbs: 40, fat: 16, prep: 10, tiers: ['saver', 'balanced', 'free'], diet: 'meat', gluten: true, tags: ['עוף', 'אבוקדו'], icon: 'lunch_dining', img: IMG.tortilla,
      ing: [['chicken-breast', 150], ['tortillas', 2], ['avocado', 0.5], ['leafy', 40], ['tomatoes', 60]] }),
    'tuna-tortilla': D({ type: 'quick', name: 'טורטייה טונה וירקות', desc: 'טונה במים עם מלפפון, עלים וטחינה בטורטייה מחיטה מלאה.', kcal: 480, protein: 40, carbs: 42, fat: 15, prep: 10, tiers: ['saver', 'balanced', 'free'], diet: 'fish', gluten: true, tags: ['טונה', 'דגים', 'טחינה'], icon: 'lunch_dining',
      ing: [['tuna', 160], ['tortillas', 2], ['cucumbers', 100], ['leafy', 40], ['tahini', 15]] }),
    'tofu-wrap': D({ type: 'quick', name: 'ראפ טופו צרוב ואבוקדו', desc: 'טופו צרוב בסויה, אבוקדו ועלים בטורטייה מלאה.', kcal: 485, protein: 38, carbs: 42, fat: 18, prep: 12, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', gluten: true, tags: ['טופו', 'אבוקדו', 'סויה'], icon: 'lunch_dining',
      ing: [['tofu', 250], ['tortillas', 2], ['avocado', 0.5], ['leafy', 40], ['soy-sauce', 10]] }),
    'lentil-tahini-bowl': D({ type: 'quick', name: 'קערת עדשים, טופו וטחינה', desc: 'עדשים מבושלות (מנת אצווה), קוביות טופו, מלפפון ועגבניה עם טחינה — טבעוני וללא גלוטן.', kcal: 495, protein: 40, carbs: 48, fat: 16, prep: 12, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', tags: ['עדשים', 'טופו', 'טחינה'], icon: 'eco',
      ing: [['lentils', 80], ['tofu', 150], ['cucumbers', 100], ['tomatoes', 100], ['tahini', 15]] }),
    'chicken-rice-bowl': D({ type: 'quick', name: 'קערת עוף, אורז וירקות טריים', desc: 'חזה עוף צלוי, אורז בסמטי, מלפפון ועגבניה — ללא גלוטן.', kcal: 495, protein: 43, carbs: 52, fat: 10, prep: 15, tiers: ['saver', 'balanced', 'free'], diet: 'meat', tags: ['עוף', 'אורז'], icon: 'rice_bowl',
      ing: [['chicken-breast', 150], ['rice-basmati', 60], ['cucumbers', 100], ['tomatoes', 100]] }),
    // --- Breakfast slot (target 380 / 30) ---
    'oats-yogurt': D({ type: 'breakfast', name: 'שיבולת שועל ויוגורט חלבון', desc: 'שיבולת שועל עם יוגורט חלבון 0% ובננה פרוסה.', kcal: 380, protein: 30, carbs: 56, fat: 5, prep: 5, tiers: ['saver', 'balanced', 'free'], diet: 'veg', dairy: true, gluten: true, tags: ['יוגורט', 'בננה', 'שיבולת שועל'], icon: 'breakfast_dining',
      ing: [['oats', 60], ['greek-yogurt', 1], ['banana', 120]] }),
    'cottage-toast': D({ type: 'breakfast', name: 'טוסט מחמצת, קוטג׳ וביצה', desc: 'פרוסות מחמצת עם קוטג׳ 5%, ביצה קשה ומלפפון.', kcal: 370, protein: 31, carbs: 34, fat: 12, prep: 8, tiers: ['saver', 'balanced', 'free'], diet: 'veg', dairy: true, gluten: true, tags: ['גבינה', 'ביצים'], icon: 'bakery_dining',
      ing: [['cottage', 125], ['bread', 80], ['eggs', 1], ['cucumbers', 100]] }),
    'oats-pb': D({ type: 'breakfast', name: 'שיבולת שועל, משקה סויה וחמאת בוטנים', desc: 'דייסת שיבולת שועל במשקה סויה עם חמאת בוטנים ובננה.', kcal: 385, protein: 28, carbs: 52, fat: 12, prep: 6, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', gluten: true, tags: ['סויה', 'בוטנים', 'בננה'], icon: 'breakfast_dining',
      ing: [['oats', 70], ['soy-milk', 300], ['peanut-butter', 20], ['banana', 100]] }),
    'eggs-potato': D({ type: 'breakfast', name: 'חביתה, תפוח אדמה אפוי וירקות', desc: 'חביתה מ-3 ביצים, תפוח אדמה אפוי וסלט ירקות — ללא גלוטן וללא לקטוז.', kcal: 375, protein: 29, carbs: 30, fat: 15, prep: 12, tiers: ['saver', 'balanced', 'free'], diet: 'veg', tags: ['ביצים', 'תפוחי אדמה'], icon: 'egg',
      ing: [['eggs', 3], ['potatoes', 200], ['cucumbers', 100], ['tomatoes', 100]] }),
    // --- Backup pantry meal (target 510 / 38) — pantry products only ---
    'noodles-tuna': D({ type: 'backup', name: 'מוקפץ נודלס, טונה, אפונה וטריאקי', desc: 'אטריות ביצים, טונה במים, אפונה קפואה ורוטב טריאקי — הכל מהמזווה.', kcal: 510, protein: 38, carbs: 62, fat: 10, prep: 10, tiers: ['saver', 'balanced', 'free'], diet: 'fish', gluten: true, tags: ['טונה', 'דגים', 'סויה'], icon: 'ramen_dining', img: IMG.noodles,
      ing: [['egg-noodles', 90], ['tuna', 160], ['frozen-peas', 100], ['teriyaki', 20]] }),
    'lentil-noodles': D({ type: 'backup', name: 'מוקפץ עדשים, אטריות אורז ואפונה', desc: 'עדשים מבושלות, אטריות אורז ואפונה קפואה ברוטב סויה — הכל מהמזווה.', kcal: 505, protein: 35, carbs: 80, fat: 6, prep: 15, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', gluten: true, tags: ['עדשים', 'סויה'], icon: 'eco',
      ing: [['lentils', 100], ['rice-noodles', 70], ['frozen-peas', 100], ['soy-sauce', 15]] }),
    'tuna-rice': D({ type: 'backup', name: 'אורז, טונה ושעועית שחורה', desc: 'אורז בסמטי עם טונה, שעועית שחורה ועגבניות מרוסקות — ללא גלוטן.', kcal: 515, protein: 40, carbs: 70, fat: 6, prep: 15, tiers: ['saver', 'balanced', 'free'], diet: 'fish', tags: ['טונה', 'דגים', 'שעועית', 'אורז'], icon: 'rice_bowl',
      ing: [['rice-basmati', 70], ['tuna', 160], ['black-beans', 100], ['crushed-tomatoes', 100]] }),

    // --- Low-calorie library (low-calorie-recipes.html) — full-meal versions sized to each slot's target ---
    // `library: true` + `side`: what was added to the light recipe so it meets the slot's ±5% kcal / ±10% protein window.
    'lemon-chicken-tray': D({ type: 'anchor', library: true, side: 'מנת עוף גדולה ו-60 ג׳ אורז בסמטי', name: 'עוף בלימון ושום, ירקות צלויים ואורז בסמטי', desc: 'חזה עוף במרינדת לימון, שום ופפריקה, צלוי בתבנית אחת עם קישואים, גזר ובצל, לצד אורז בסמטי.', kcal: 615, protein: 54, carbs: 67, fat: 13, prep: 40, tiers: ['saver', 'balanced', 'free'], diet: 'meat', tags: ['עוף', 'קישוא', 'גזר', 'לימון', 'אורז'], icon: 'set_meal',
      ing: [['chicken-breast', 200], ['zucchini', 200], ['carrots', 100], ['onion', 50], ['lemons', 0.5], ['rice-basmati', 60], ['olive-oil', 10], ['spices', 0], ['garlic', 0.25]] }),
    'herb-salmon': D({ type: 'anchor', library: true, side: 'נתח סלמון גדול ותפוחי אדמה אפויים', name: 'סלמון בעשבי תיבול, שעועית ירוקה ותפוחי אדמה', desc: 'פילה סלמון עם קרום שמיר, פטרוזיליה וגרידת לימון, שעועית ירוקה ותפוחי אדמה אפויים.', kcal: 615, protein: 49, carbs: 40, fat: 27, prep: 30, tiers: ['free'], diet: 'fish', tags: ['דגים', 'סלמון', 'שעועית', 'תפוחי אדמה'], icon: 'phishing',
      ing: [['salmon', 210], ['green-beans', 200], ['potatoes', 150], ['herbs', 0.25], ['lemons', 0.5], ['spices', 0]] }),
    'turkey-meatballs': D({ type: 'anchor', library: true, side: '70 ג׳ אורז מלא', name: 'קציצות הודו ברוטב עגבניות וקישואים, אורז מלא', desc: 'קציצות הודו טחון עם קישוא מגורר ופטרוזיליה, מבושלות ברוטב עגבניות, לצד אורז מלא.', kcal: 690, protein: 46, carbs: 66, fat: 25, prep: 40, tiers: ['saver', 'balanced'], diet: 'meat', tags: ['הודו', 'קישוא', 'עגבניות', 'אורז'], icon: 'soup_kitchen',
      ing: [['ground-turkey', 190], ['crushed-tomatoes', 150], ['zucchini', 100], ['onion', 40], ['herbs', 0.25], ['rice-brown', 70], ['olive-oil', 10], ['spices', 0]] }),
    'stuffed-peppers': D({ type: 'anchor', library: true, side: 'מנה מוגדלת של מילוי בקר', name: 'פלפלים ממולאים בבקר ובורגול', desc: 'פלפלים אדומים במילוי בקר טחון, בורגול ועשבי תיבול, אפויים ברוטב עגבניות קליל.', kcal: 685, protein: 49, carbs: 62, fat: 26, prep: 50, tiers: ['balanced', 'free'], diet: 'meat', gluten: true, tags: ['בקר', 'בורגול', 'פלפל'], icon: 'restaurant',
      ing: [['ground-beef', 200], ['bulgur', 50], ['peppers', 250], ['onion', 40], ['herbs', 0.25], ['crushed-tomatoes', 100], ['olive-oil', 5], ['spices', 0]] }),
    'lentil-pumpkin-soup': D({ type: 'anchor', library: true, side: '150 ג׳ טופו צרוב', name: 'מרק עדשים כתומות ודלעת עם טופו צרוב', desc: 'מרק סמיך של עדשים כתומות, דלעת, גזר וג׳ינג׳ר, עם קוביות טופו צרובות. מצוין להכנה מראש.', kcal: 680, protein: 46, carbs: 79, fat: 20, prep: 35, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', tags: ['עדשים', 'דלעת', 'טופו', 'ג׳ינג׳ר'], icon: 'ramen_dining',
      ing: [['red-lentils', 85], ['tofu', 150], ['pumpkin', 200], ['carrots', 100], ['onion', 50], ['ginger', 5], ['olive-oil', 5], ['spices', 0]] }),
    'green-shakshuka': D({ type: 'quick', library: true, side: 'פרוסת מחמצת', name: 'שקשוקה ירוקה עם תרד, קוטג׳ ופרוסת מחמצת', desc: 'ביצים על מצע תרד, כרישה וקישוא, עם קוטג׳ 5% ופרוסת מחמצת לצד.', kcal: 450, protein: 31, carbs: 36, fat: 20, prep: 15, tiers: ['saver', 'balanced', 'free'], diet: 'veg', dairy: true, gluten: true, tags: ['ביצים', 'תרד', 'כרישה', 'גבינה', 'קוטג׳'], icon: 'egg',
      ing: [['eggs', 2], ['spinach', 100], ['leek', 0.5], ['zucchini', 100], ['cottage', 80], ['bread', 50], ['olive-oil', 5], ['spices', 0]] }),
    'baked-tilapia': D({ type: 'quick', library: true, side: 'פרוסת מחמצת', name: 'פילה אמנון בתנור עם עגבניות שרי, זיתים ומחמצת', desc: 'פילה אמנון על מצע עגבניות שרי, בצל וזיתים עם אורגנו ולימון, ופרוסת מחמצת לנגב את הרוטב.', kcal: 450, protein: 34, carbs: 39, fat: 17, prep: 20, tiers: ['saver', 'balanced', 'free'], diet: 'fish', gluten: true, tags: ['דגים', 'אמנון', 'זיתים', 'עגבניות'], icon: 'set_meal',
      ing: [['tilapia', 140], ['cherry-tomatoes', 150], ['onion', 30], ['lemons', 0.25], ['olives', 30], ['bread', 60], ['olive-oil', 10], ['spices', 0]] }),
    'tuna-chickpea-salad': D({ type: 'quick', library: true, side: 'מנה מוגדלת של טונה וחומוס', name: 'סלט טונה ים-תיכוני עם גרגירי חומוס', desc: 'מלפפון, עגבניות ועשבי תיבול עם טונה במים וגרגירי חומוס ברוטב לימון ושמן זית. בלי בישול.', kcal: 480, protein: 45, carbs: 41, fat: 15, prep: 10, tiers: ['saver', 'balanced', 'free'], diet: 'fish', tags: ['טונה', 'דגים', 'חומוס'], icon: 'lunch_dining',
      ing: [['tuna', 130], ['chickpeas', 150], ['cucumbers', 150], ['tomatoes', 150], ['herbs', 0.25], ['lemons', 0.5], ['olive-oil', 10], ['spices', 0]] }),
    'tofu-broccoli-stirfry': D({ type: 'quick', library: true, side: 'מנת טופו מוגדלת', name: 'מוקפץ טופו וברוקולי עם אורז מלא', desc: 'קוביות טופו צרובות עם ברוקולי ופלפל אדום ברוטב סויה וג׳ינג׳ר, מעל אורז מלא (מבושל מראש).', kcal: 495, protein: 42, carbs: 40, fat: 19, prep: 20, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', gluten: true, tags: ['טופו', 'ברוקולי', 'סויה', 'אורז'], icon: 'rice_bowl',
      ing: [['tofu', 200], ['broccoli', 150], ['peppers', 75], ['ginger', 5], ['rice-brown', 30], ['soy-sauce', 15], ['sesame-oil', 3], ['spices', 0]] }),
    'quinoa-egg-bowl': D({ type: 'breakfast', library: true, side: 'שתי ביצים וקוטג׳ במקום אבוקדו וטחינה', name: 'קערת קינואה, ביצים וקוטג׳', desc: 'קינואה עם 2 ביצים רכות, קוטג׳ 5%, עגבנייה, מלפפון ועלי בייבי. בוקר עשיר בחלבון וללא גלוטן.', kcal: 385, protein: 29, carbs: 33, fat: 15, prep: 15, tiers: ['saver', 'balanced', 'free'], diet: 'veg', dairy: true, tags: ['ביצים', 'קינואה', 'גבינה'], icon: 'egg_alt',
      ing: [['eggs', 2], ['quinoa', 35], ['cottage', 80], ['tomatoes', 100], ['cucumbers', 100], ['leafy', 30], ['spices', 0]] }),

    // --- More original dishes (macros computed from the ingredient list with generic nutrition values; sized to the slot targets) ---
    // `steps`: [text, minutes (0 = no timer)] — used by the cooking mode and the recipe page.
    'tahini-chicken-quinoa': D({ type: 'anchor', name: 'חזה עוף בלימון וטחינה עם קינואה וקישואים', desc: 'חזה עוף צלוי, קינואה וקישואים קלויים, עם רוטב טחינה ולימון.', kcal: 616, protein: 56, carbs: 54, fat: 20, prep: 40, tiers: ['balanced', 'free'], diet: 'meat', tags: ['עוף', 'קינואה', 'טחינה', 'קישוא', 'לימון'], icon: 'rice_bowl',
      ing: [['chicken-breast', 185], ['quinoa', 70], ['zucchini', 150], ['tahini', 12], ['lemons', 0.25], ['olive-oil', 4], ['herbs', 0.1], ['spices', 0]],
      steps: [['מבשלים את הקינואה במים כפולים מכמותה כ-15 דקות, ומשהים מכוסה.', 15], ['חותכים את הקישואים לחצאי עיגולים וצולים במחבת חמה או בתנור עד שהם מזהיבים.', 10], ['מתבלים את חזה העוף במלח, פלפל ופפריקה וצורבים 5-6 דקות מכל צד. משהים 3 דקות וחותכים לפרוסות.', 12], ['מערבבים טחינה עם מיץ לימון ומעט מים עד לרוטב חלק, ומזלפים על הקערה.', 0], ['מחלקים לקופסאות: קינואה, קישואים ועוף, והרוטב בצד.', 0]] }),
    'stuffed-sweet-potato': D({ type: 'anchor', name: 'בטטה ממולאת בהודו מתובל ושעועית שחורה', desc: 'בטטה אפויה במילוי הודו קצוץ, פלפל ובצל מוקפצים ושעועית שחורה.', kcal: 638, protein: 54, carbs: 72, fat: 14, prep: 55, tiers: ['saver', 'balanced'], diet: 'meat', tags: ['הודו', 'בטטה', 'שעועית', 'פלפל', 'בצל'], icon: 'skillet',
      ing: [['turkey', 200], ['sweet-potato', 250], ['black-beans', 80], ['peppers', 80], ['onion', 40], ['olive-oil', 4], ['spices', 0], ['garlic', 0.25]],
      steps: [['אופים בטטות שלמות בתנור חם (200 מעלות) עד שהן רכות לגמרי.', 45], ['מקפיצים בצל ופלפל קצוץ בשמן, מוסיפים את ההודו הקצוץ דק ומתבלים בפפריקה, כמון ושום.', 8], ['מוסיפים שעועית שחורה מסוננת ומחממים יחד כמה דקות.', 3], ['פותחים את הבטטות לאורכן וממלאים בתערובת. אפשר לחמם שוב לפני האכילה.', 0]] }),
    'beef-potato-skillet': D({ type: 'anchor', name: 'מחבת בקר טחון ותפוחי אדמה עם ביצה', desc: 'תפוחי אדמה זהובים עם בקר טחון, בצל ופלפל, ועל כל מנה ביצה מטוגנת.', kcal: 679, protein: 47, carbs: 59, fat: 27, prep: 40, tiers: ['balanced', 'free'], diet: 'meat', tags: ['בקר', 'תפוחי אדמה', 'ביצים', 'פלפל', 'בצל'], icon: 'skillet',
      ing: [['ground-beef', 160], ['potatoes', 280], ['onion', 50], ['peppers', 100], ['eggs', 1], ['olive-oil', 5], ['spices', 0]],
      steps: [['חותכים את תפוחי האדמה לקוביות קטנות ומבשלים במים רותחים עד שהם כמעט רכים.', 10], ['מטגנים במחבת רחבה את הבצל והפלפל, ומוסיפים את הבקר הטחון ומפוררים עד להשחמה.', 8], ['מוסיפים את תפוחי האדמה המסוננים ומתבלים בפפריקה, מלח ופלפל. מטגנים עד לקרום זהוב.', 8], ['מחלקים לקופסאות. בעת ההגשה מוסיפים ביצה מטוגנת או קשה.', 0]] }),
    'lentil-chicken-feta-salad': D({ type: 'anchor', name: 'סלט עדשים ים-תיכוני עם עוף ופטה', desc: 'עדשים, בורגול וירקות קצוצים עם פרוסות עוף ופטה, ברוטב לימון ושמן זית.', kcal: 663, protein: 51, carbs: 84, fat: 14, prep: 35, tiers: ['saver', 'balanced', 'free'], diet: 'meat', dairy: true, gluten: true, tags: ['עוף', 'עדשים', 'פטה', 'גבינה', 'בורגול', 'מלפפון', 'עגבניות'], icon: 'eco',
      ing: [['chicken-breast', 90], ['lentils', 70], ['feta', 40], ['cucumbers', 120], ['tomatoes', 120], ['bulgur', 45], ['olive-oil', 8], ['lemons', 0.25], ['herbs', 0.1]],
      steps: [['מבשלים את העדשים במים עד שהן רכות אך שלמות, ומסננים.', 20], ['משרים את הבורגול במים רותחים מכוסה.', 10], ['צורבים את חזה העוף 5 דקות מכל צד, משהים וחותכים לרצועות.', 12], ['קוצצים מלפפון, עגבנייה ועשבי תיבול ומערבבים עם העדשים והבורגול.', 0], ['מתבלים בשמן זית, מיץ לימון ומלח, ומפזרים מעל פטה מפוררת ועוף.', 0]] }),
    'salmon-bulgur': D({ type: 'anchor', name: 'סלמון אפוי עם בורגול וברוקולי', desc: 'פילה סלמון אפוי בלימון, לצד בורגול ופרחי ברוקולי צלויים.', kcal: 690, protein: 44, carbs: 73, fat: 27, prep: 35, tiers: ['free'], diet: 'fish', gluten: true, tags: ['דגים', 'סלמון', 'בורגול', 'ברוקולי', 'לימון'], icon: 'phishing',
      ing: [['salmon', 150], ['bulgur', 80], ['broccoli', 150], ['olive-oil', 6], ['lemons', 0.25]],
      steps: [['משרים את הבורגול במים רותחים עם מעט מלח, מכוסה, עד שהוא רך.', 15], ['מניחים את הברוקולי בתבנית, מזלפים שמן ומתבלים, ואופים ב-200 מעלות.', 12], ['מוסיפים לתבנית את הסלמון עם מיץ לימון ומלח, ואופים עד שהוא מתפרק בקלות.', 12], ['מרכיבים לקופסאות: בורגול, ברוקולי וסלמון. מגישים עם פלח לימון.', 0]] }),
    'feta-spinach-omelet': D({ type: 'quick', name: 'חביתת תרד ופטה עם פרוסת לחם', desc: 'חביתה מ-2 ביצים עם תרד וגבינת פטה, ופרוסת לחם לצד.', kcal: 450, protein: 30, carbs: 35, fat: 20, prep: 12, tiers: ['saver', 'balanced', 'free'], diet: 'veg', dairy: true, gluten: true, tags: ['ביצים', 'גבינה', 'פטה', 'תרד'], icon: 'egg',
      ing: [['eggs', 2], ['feta', 50], ['spinach', 100], ['bread', 60], ['olive-oil', 4]],
      steps: [['מאדים את התרד בשמן במחבת עד שהוא מצטמק.', 3], ['טורפים את הביצים עם מלח ופלפל ויוצקים על התרד.', 0], ['מפזרים פטה מפוררת, מקפלים ומטגנים עד להתייצבות.', 4], ['מגישים עם פרוסת לחם.', 0]] }),
    'tofu-veggie-wrap': D({ type: 'quick', name: 'ראפ טופו מקושקש וירקות', desc: 'טופו מפורר עם פלפל ותרד בכורכום, עטוף בטורטייה מחיטה מלאה.', kcal: 443, protein: 31, carbs: 38, fat: 20, prep: 12, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', gluten: true, tags: ['טופו', 'פלפל', 'תרד'], icon: 'lunch_dining',
      ing: [['tofu', 180], ['tortillas', 1], ['peppers', 100], ['spinach', 60], ['olive-oil', 4], ['spices', 0]],
      steps: [['מפוררים את הטופו במחבת חמה עם שמן ומתבלים בכורכום, כמון ומלח.', 6], ['מוסיפים פלפל פרוס דק ותרד ומקפיצים עד שהירקות רכים.', 4], ['ממלאים בטורטייה, גוללים ומחממים במחבת עד להזהבה.', 2]] }),
    'chicken-veggie-wrap': D({ type: 'quick', name: 'ראפ עוף, מלפפון וטחינה', desc: 'פרוסות חזה עוף עם מלפפון ועגבנייה ורוטב טחינה בשתי טורטיות מלאות.', kcal: 512, protein: 41, carbs: 57, fat: 13, prep: 12, tiers: ['saver', 'balanced', 'free'], diet: 'meat', gluten: true, tags: ['עוף', 'טחינה', 'מלפפון', 'עגבניות'], icon: 'lunch_dining',
      ing: [['chicken-breast', 130], ['tortillas', 2], ['cucumbers', 80], ['tomatoes', 80], ['tahini', 5]],
      steps: [['חותכים את העוף לרצועות דקות ומטגנים עם מלח ופפריקה כ-6 דקות.', 6], ['מערבבים טחינה עם מעט מים ולימון לרוטב חלק.', 0], ['פורסים מלפפון ועגבנייה, ממלאים את הטורטיות יחד עם העוף והרוטב וגוללים.', 0]] }),
    'tuna-avocado-toast': D({ type: 'quick', name: 'טוסט טונה ואבוקדו', desc: 'לחם קלוי עם מחית אבוקדו, טונה במים ועגבנייה.', kcal: 498, protein: 46, carbs: 48, fat: 14, prep: 8, tiers: ['saver', 'balanced', 'free'], diet: 'fish', gluten: true, tags: ['טונה', 'דגים', 'אבוקדו', 'עגבניות'], icon: 'bakery_dining',
      ing: [['tuna', 160], ['bread', 80], ['avocado', 0.5], ['tomatoes', 100]],
      steps: [['קולים את הלחם עד שהוא פריך.', 3], ['מועכים את האבוקדו עם מלח ולימון וממרחים על הלחם.', 0], ['מניחים מעל טונה מסוננת ופרוסות עגבנייה ומתבלים בפלפל שחור.', 0]] }),
    'oat-egg-pancakes': D({ type: 'breakfast', name: 'לביבות שיבולת שועל וביצים עם יוגורט', desc: 'לביבות שנטחנות מ-2 ביצים ושיבולת שועל, עם יוגורט חלבון.', kcal: 392, protein: 30, carbs: 32, fat: 15, prep: 12, tiers: ['saver', 'balanced', 'free'], diet: 'veg', dairy: true, gluten: true, tags: ['שיבולת שועל', 'ביצים', 'יוגורט'], icon: 'breakfast_dining',
      ing: [['oats', 40], ['eggs', 2], ['greek-yogurt', 0.5]],
      steps: [['טוחנים שיבולת שועל בבלנדר יחד עם הביצים וקורט קינמון עד לבלילה חלקה.', 0], ['מחממים מחבת עם מעט שמן ויוצקים כפות בלילה. מטגנים 2-3 דקות מכל צד.', 6], ['מגישים עם יוגורט חלבון.', 0]] }),
    'egg-cottage-toast': D({ type: 'breakfast', name: 'טוסט ביצה וקוטג׳ עם עגבנייה', desc: 'פרוסת לחם קלויה עם קוטג׳, ביצה קשה ועגבנייה פרוסה.', kcal: 378, protein: 30, carbs: 22, fat: 18, prep: 10, tiers: ['saver', 'balanced', 'free'], diet: 'veg', dairy: true, gluten: true, tags: ['ביצים', 'גבינה', 'קוטג׳', 'עגבניות'], icon: 'bakery_dining',
      ing: [['eggs', 2], ['bread', 30], ['cottage', 100], ['tomatoes', 100]],
      steps: [['מבשלים את הביצים במים רותחים עד שהן קשות.', 9], ['קולים את הלחם וממרחים קוטג׳.', 0], ['מניחים מעל פרוסות עגבנייה וביצה קשה פרוסה, ומתבלים במלח ופלפל.', 0]] }),
    'tuna-chickpea-ptitim': D({ type: 'backup', name: 'פתיתים עם טונה וחומוס ברוטב עגבניות', desc: 'פתיתים ברוטב עגבניות עם טונה, גרגירי חומוס וזיתים. הכול ממוצרי מזווה.', kcal: 499, protein: 40, carbs: 71, fat: 6, prep: 15, tiers: ['saver', 'balanced', 'free'], diet: 'fish', gluten: true, tags: ['טונה', 'דגים', 'חומוס', 'פתיתים', 'זיתים'], icon: 'ramen_dining',
      ing: [['tuna', 105], ['chickpeas', 80], ['ptitim', 65], ['crushed-tomatoes', 100], ['olives', 15], ['spices', 0]],
      steps: [['מבשלים את הפתיתים במים רותחים עם מלח לפי ההוראות, ומסננים.', 8], ['מחממים בסיר את העגבניות המרוסקות עם תבלינים.', 4], ['מוסיפים טונה מסוננת, חומוס וזיתים, ומערבבים עם הפתיתים.', 3]] }),

    // --- Vegan + gluten-free. Macros are the sum of USDA FoodData Central (SR Legacy) values in NUTRITION below ---
    'palak-tofu': D({ type: 'anchor', name: 'פאלאק טופו הודי עם אורז מלא', desc: 'קוביות טופו צרובות ברוטב תרד, עגבניות, ג׳ינג׳ר ושום בתיבול כורכום וכמון, לצד אורז מלא.', kcal: 631, protein: 57, carbs: 57, fat: 26, prep: 35, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', tags: ['טופו', 'תרד', 'אורז', 'ג׳ינג׳ר'], icon: 'rice_bowl',
      ing: [['tofu', 270], ['rice-brown', 40], ['spinach', 150], ['crushed-tomatoes', 80], ['onion', 40], ['ginger', 5], ['garlic', 0.25], ['spices', 0]],
      steps: [['שוטפים את האורז ומבשלים במים מומלחים עד שהוא רך.', 30], ['חותכים את הטופו לקוביות, מייבשים בנייר וצורבים במחבת עד להזהבה מכל הצדדים.', 8], ['בסיר מאדים בצל, שום וג׳ינג׳ר קצוצים עם כף מים, ומוסיפים כורכום וכמון.', 4], ['מוסיפים עגבניות מרוסקות ותרד, ומבשלים עד שהתרד מצטמק. אפשר לטחון חלק מהרוטב.', 6], ['מוסיפים את הטופו לרוטב, ומחלקים לקופסאות עם האורז.', 0]] }),
    'turkish-lentil-soup': D({ type: 'quick', name: 'מרק עדשים טורקי עם תרד ולימון', desc: 'מרק עדשים כתומות מהיר עם גזר, בצל ותרד, בתיבול כמון ופפריקה וסחיטת לימון.', kcal: 447, protein: 29, carbs: 78, fat: 5, prep: 15, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', tags: ['עדשים', 'תרד', 'גזר', 'לימון'], icon: 'soup_kitchen',
      ing: [['red-lentils', 100], ['spinach', 150], ['carrots', 40], ['onion', 40], ['olive-oil', 2], ['lemons', 0.25], ['spices', 0]],
      steps: [['מטגנים בצל וגזר קצוצים דק בשמן, ומוסיפים כמון ופפריקה.', 3], ['מוסיפים עדשים שטופות ומים (פי 3 מהעדשים), ומבשלים עד שהעדשים מתפרקות.', 12], ['מוסיפים תרד וממשיכים לבשל עד שהוא מצטמק.', 2], ['סוחטים לימון, מתקנים מלח ומגישים.', 0]] }),
    'mexican-tofu-scramble': D({ type: 'breakfast', name: 'מקושקשת טופו מקסיקנית עם שעועית שחורה', desc: 'טופו מפורר בכורכום ופפריקה עם שעועית שחורה, פלפל ועגבנייה, ופרוסות אבוקדו.', kcal: 385, protein: 30, carbs: 32, fat: 19, prep: 10, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', tags: ['טופו', 'שעועית'], icon: 'egg_alt',
      ing: [['tofu', 125], ['black-beans', 100], ['peppers', 75], ['tomatoes', 80], ['avocado', 0.25], ['spices', 0]],
      steps: [['מפוררים את הטופו למחבת חמה ומתבלים בכורכום, כמון, פפריקה ומלח.', 4], ['מוסיפים פלפל ועגבנייה קצוצים ושעועית מסוננת, ומקפיצים.', 4], ['מגישים עם פרוסות אבוקדו.', 0]] }),
    'soy-bolognese': D({ type: 'backup', name: 'פסטה בולונז טבעונית ללא גלוטן', desc: 'חלבון סויה טחון ברוטב עגבניות איטלקי עם אפונה, על פסטה ללא גלוטן. הכול מהמזווה.', kcal: 515, protein: 37, carbs: 93, fat: 3, prep: 15, tiers: ['saver', 'balanced', 'free'], diet: 'vegan', tags: ['סויה', 'עגבניות', 'אפונה'], icon: 'dinner_dining',
      ing: [['soy-flakes', 48], ['gf-pasta', 65], ['crushed-tomatoes', 200], ['frozen-peas', 80], ['spices', 0]],
      steps: [['משרים את חלבון הסויה במים רותחים (פי 2), ומסננים.', 5], ['מבשלים את הפסטה במים מומלחים לפי הוראות האריזה.', 10], ['מחממים עגבניות מרוסקות עם אורגנו ומלח, מוסיפים את הסויה והאפונה ומבשלים.', 8], ['מגישים את הרוטב על הפסטה.', 0]] })
  };

  // ---------- Weekly slots ----------
  // target: macro target the ±5% / ±10% swap rule is measured against.
  // base: default dish per budget tier (the first one that fits the profile is used).
  const SLOTS = {
    anchor1:   { type: 'anchor', label: 'ארוחת עוגן 1', servings: 3, cookDay: 'ראשון', days: 'ראשון — שלישי (צהריים)', target: { kcal: 620, protein: 52 },
                 base: { saver: ['mex-chicken', 'teriyaki-chicken'], balanced: ['mex-chicken', 'thighs-sweetpot'], free: ['salmon-quinoa', 'thighs-sweetpot'] } },
    anchor2:   { type: 'anchor', label: 'ארוחת עוגן 2', servings: 3, cookDay: 'שלישי', days: 'רביעי — שישי (צהריים)', target: { kcal: 680, protein: 48 },
                 base: { saver: ['chicken-ptitim'], balanced: ['beef-meatballs'], free: ['beef-meatballs', 'beef-stirfry'] } },
    quick1:    { type: 'quick', label: 'ארוחה מהירה 1', servings: 3, days: 'ערב • א׳, ג׳, ה׳', target: { kcal: 440, protein: 32 },
                 base: { saver: ['shakshuka'], balanced: ['shakshuka'], free: ['shakshuka'] } },
    quick2:    { type: 'quick', label: 'ארוחה מהירה 2', servings: 3, days: 'ערב • ב׳, ד׳, ו׳', target: { kcal: 490, protein: 42 },
                 base: { saver: ['chicken-tortilla'], balanced: ['chicken-tortilla'], free: ['chicken-tortilla'] } },
    breakfast: { type: 'breakfast', label: 'ארוחת בוקר מהירה', servings: 7, days: 'בוקר • כל יום', target: { kcal: 380, protein: 30 },
                 base: { saver: ['oats-yogurt'], balanced: ['oats-yogurt'], free: ['oats-yogurt'] } },
    backup:    { type: 'backup', label: 'ארוחת גיבוי (מזווה)', servings: 1, days: 'ערב עמוס • שבת', target: { kcal: 510, protein: 38 },
                 base: { saver: ['noodles-tuna'], balanced: ['noodles-tuna'], free: ['noodles-tuna'] } }
  };
  const KCAL_TOL = 0.05, PROTEIN_TOL = 0.10;

  // ---------- Central ingredients ----------
  // Per dish: the ingredients that make the dish what it is (main protein, plus the base it is named after).
  // Disliking one of these removes the dish. Every other ingredient is swapped (SUBSTITUTES) or left out.
  const CORE = {
    'mex-chicken': ['chicken-breast'], 'turkey-shawarma': ['turkey'], 'teriyaki-chicken': ['chicken-breast', 'teriyaki'],
    'thighs-sweetpot': ['chicken-thighs', 'silan'], 'frozen-fish': ['frozen-fish'], 'salmon-quinoa': ['salmon'],
    'tofu-teriyaki': ['tofu', 'teriyaki'], 'lentil-tofu': ['lentils', 'tofu'], 'beef-meatballs': ['ground-beef', 'crushed-tomatoes'],
    'chicken-ptitim': ['chicken-breast', 'crushed-tomatoes'], 'beef-stirfry': ['beef-strips'], 'beef-mushroom': ['beef-strips', 'mushrooms'],
    'entrecote': ['entrecote'], 'lentil-chili': ['lentils', 'tofu', 'crushed-tomatoes'], 'shakshuka': ['eggs', 'tomatoes'],
    'tuna-salad': ['tuna', 'eggs'], 'tofu-shakshuka': ['tofu', 'tomatoes'], 'chicken-tortilla': ['chicken-breast', 'tortillas'],
    'tuna-tortilla': ['tuna', 'tortillas'], 'tofu-wrap': ['tofu', 'tortillas'], 'lentil-tahini-bowl': ['lentils', 'tofu'],
    'chicken-rice-bowl': ['chicken-breast'], 'oats-yogurt': ['oats', 'greek-yogurt'], 'cottage-toast': ['cottage', 'eggs', 'bread'],
    'oats-pb': ['oats', 'soy-milk', 'peanut-butter'], 'eggs-potato': ['eggs'], 'noodles-tuna': ['tuna'], 'lentil-noodles': ['lentils'],
    'tuna-rice': ['tuna'], 'lemon-chicken-tray': ['chicken-breast'], 'herb-salmon': ['salmon'],
    'turkey-meatballs': ['ground-turkey', 'crushed-tomatoes'], 'stuffed-peppers': ['ground-beef', 'peppers'],
    'lentil-pumpkin-soup': ['red-lentils', 'tofu', 'pumpkin'], 'green-shakshuka': ['eggs', 'spinach'], 'baked-tilapia': ['tilapia'],
    'tuna-chickpea-salad': ['tuna'], 'tofu-broccoli-stirfry': ['tofu', 'broccoli'], 'quinoa-egg-bowl': ['eggs', 'cottage'],
    'tahini-chicken-quinoa': ['chicken-breast'], 'stuffed-sweet-potato': ['turkey', 'sweet-potato'],
    'beef-potato-skillet': ['ground-beef'], 'lentil-chicken-feta-salad': ['chicken-breast', 'lentils'], 'salmon-bulgur': ['salmon'],
    'feta-spinach-omelet': ['eggs', 'spinach'], 'tofu-veggie-wrap': ['tofu', 'tortillas'], 'chicken-veggie-wrap': ['chicken-breast', 'tortillas'],
    'tuna-avocado-toast': ['tuna', 'bread', 'avocado'], 'oat-egg-pancakes': ['oats', 'eggs'], 'egg-cottage-toast': ['eggs', 'cottage', 'bread'],
    'tuna-chickpea-ptitim': ['tuna'], 'palak-tofu': ['tofu', 'spinach'], 'turkish-lentil-soup': ['red-lentils'],
    'mexican-tofu-scramble': ['tofu', 'black-beans'], 'soy-bolognese': ['soy-flakes', 'crushed-tomatoes']
  };
  Object.keys(DISHES).forEach(id => { DISHES[id].core = CORE[id] || DISHES[id].ing.map(([p]) => p); });

  // ---------- Substitutions ----------
  // Gluten: ingredient -> gluten-free replacements, first usable one wins. 'pasta' and 'couscous' are listed for
  // future dishes; ptitim and egg noodles count as pasta. Gluten ingredients not listed here (tortillas, teriyaki,
  // oats) have no replacement, so those dishes are dropped under the gluten-free filter.
  const GLUTEN_PRODUCTS = ['pasta', 'ptitim', 'egg-noodles', 'bread', 'couscous', 'bulgur', 'soy-sauce', 'teriyaki', 'tortillas', 'oats'];
  const GLUTEN_SUBSTITUTES = {
    'pasta': ['gf-pasta'], 'ptitim': ['gf-pasta'], 'egg-noodles': ['gf-pasta'], 'bread': ['gf-bread'],
    'couscous': ['rice-basmati', 'quinoa'], 'bulgur': ['rice-basmati', 'quinoa'], 'soy-sauce': ['tamari']
  };
  // Disliked secondary ingredient -> replacements. No entry (or nothing usable) = leave it out.
  const SUBSTITUTES = {
    'peppers': ['zucchini', 'carrots'], 'tomatoes': ['cucumbers'], 'cherry-tomatoes': ['tomatoes', 'peppers'], 'cucumbers': ['peppers', 'carrots'],
    'broccoli': ['green-beans', 'zucchini'], 'zucchini': ['carrots', 'peppers'], 'carrots': ['zucchini'],
    'spinach': ['leafy'], 'leafy': ['spinach'], 'green-beans': ['broccoli'], 'mushrooms': ['zucchini'], 'pumpkin': ['sweet-potato'],
    'sweet-potato': ['potatoes', 'pumpkin'], 'potatoes': ['sweet-potato'], 'sesame-oil': ['olive-oil'], 'feta': ['cottage'], 'cottage': ['feta'],
    'rice-basmati': ['quinoa'], 'rice-brown': ['quinoa'], 'quinoa': ['rice-brown'], 'black-beans': ['chickpeas'], 'chickpeas': ['black-beans'],
    'egg-noodles': ['rice-noodles'], 'rice-noodles': ['egg-noodles'], 'ptitim': ['rice-basmati'], 'bulgur': ['rice-basmati', 'quinoa']
  };

  // ---------- Nutrition (USDA FoodData Central, SR Legacy) ----------
  // [fdcId, kcal, protein, carbs, fat] per 100 g (or 100 ml). GRAMS = weight of one unit for unit-based products.
  const GRAMS = { eggs: 50, avocado: 201, lemons: 58, garlic: 40, leek: 89, herbs: 60 };
  const NUTRITION = {
    'tofu': [172475, 144, 17.3, 2.78, 8.72], 'soy-flakes': [174275, 327, 51.5, 33.9, 1.22], 'gf-pasta': [168899, 357, 7.46, 79.3, 2.08],
    'gf-bread': [174102, 309, 7.25, 49.1, 9.34], 'tamari': [174278, 60, 10.5, 5.57, 0.1], 'bread': [172675, 272, 10.8, 51.9, 2.42],
    'soy-sauce': [174277, 53, 8.14, 4.93, 0.57], 'ptitim': [168927, 371, 13, 74.7, 1.51], 'egg-noodles': [169755, 384, 14.2, 71.3, 4.44],
    'bulgur': [170688, 342, 12.3, 75.9, 1.33], 'rice-basmati': [169756, 365, 7.13, 80, 0.66], 'rice-brown': [169703, 367, 7.54, 76.2, 3.2],
    'rice-noodles': [169742, 364, 5.95, 80.2, 0.56], 'quinoa': [168874, 368, 14.1, 64.2, 6.07], 'red-lentils': [174284, 358, 23.9, 63.1, 2.17],
    'black-beans': [175188, 91, 6.03, 16.6, 0.29], 'chickpeas': [173800, 139, 7.05, 22.5, 2.77], 'crushed-tomatoes': [170501, 32, 1.64, 7.29, 0.28],
    'frozen-peas': [170016, 77, 5.22, 13.6, 0.4], 'tomatoes': [170457, 18, 0.88, 3.89, 0.2], 'cherry-tomatoes': [170457, 18, 0.88, 3.89, 0.2],
    'cucumbers': [168409, 15, 0.65, 3.63, 0.11], 'peppers': [170108, 26, 0.99, 6.03, 0.3], 'onion': [170000, 40, 1.1, 9.34, 0.1],
    'leek': [169246, 61, 1.5, 14.2, 0.3], 'potatoes': [170026, 77, 2.05, 17.5, 0.09], 'sweet-potato': [168482, 86, 1.57, 20.1, 0.05],
    'broccoli': [170379, 34, 2.82, 6.64, 0.37], 'mushrooms': [169251, 22, 3.09, 3.26, 0.34], 'leafy': [169249, 15, 1.36, 2.87, 0.15],
    'spinach': [168462, 23, 2.86, 3.63, 0.39], 'avocado': [171705, 160, 2, 8.53, 14.7], 'banana': [173944, 89, 1.09, 22.8, 0.33],
    'zucchini': [169291, 17, 1.21, 3.11, 0.32], 'carrots': [170393, 41, 0.93, 9.58, 0.24], 'green-beans': [169961, 31, 1.83, 6.97, 0.22],
    'pumpkin': [168448, 26, 1, 6.5, 0.1], 'lemons': [167746, 29, 1.1, 9.32, 0.3], 'herbs': [170416, 36, 2.97, 6.33, 0.79],
    'ginger': [169231, 80, 1.82, 17.8, 0.75], 'garlic': [169230, 149, 6.36, 33.1, 0.5], 'olive-oil': [171413, 884, 0, 0, 100],
    'sesame-oil': [171016, 884, 0, 0, 100], 'sesame': [170150, 573, 17.7, 23.4, 49.7], 'tahini': [170189, 595, 17, 21.2, 53.8],
    'silan': [168191, 277, 1.81, 75, 0.15], 'peanut-butter': [172470, 598, 22.2, 22.3, 51.4], 'olives': [169096, 145, 1.03, 3.84, 15.3],
    'eggs': [171287, 143, 12.6, 0.72, 9.51], 'feta': [173420, 265, 14.2, 3.88, 21.5], 'cottage': [172182, 81, 10.4, 4.76, 2.27]
  };
  // [kcal, protein, carbs, fat] of an ingredient list
  function nutritionOf(ing) {
    return ing.reduce((sum, [pid, q]) => {
      const n = NUTRITION[pid];
      if (!n || !q) return sum;
      const f = q * (GRAMS[pid] || 1) / 100;
      return sum.map((v, i) => v + n[i + 1] * f);
    }, [0, 0, 0, 0]);
  }

  // ---------- Profile filters ----------  // 'כשר' here means ONE thing only: no dish that combines meat/poultry with dairy. The data has a per-dish
  // `diet` (meat/fish/veg/vegan, consistent with the meat products in `ing`) and a `dairy` flag (consistent with
  // the dairy products below), which is enough for that rule. It does NOT cover certification (hechsher),
  // product-level kashrut, kitchen/utensil separation or fish-with-meat customs — never present it as "kosher-certified".
  const DAIRY_PRODUCTS = ['cottage', 'greek-yogurt', 'feta'];
  const hasDairy = (dish) => !!dish.dairy || dish.ing.some(([p]) => DAIRY_PRODUCTS.includes(p));
  // A gluten dish stays eligible only when all of its gluten comes from ingredients that have a replacement.
  function gfSwappable(dish) {
    const g = dish.ing.map(([p]) => p).filter(p => GLUTEN_PRODUCTS.includes(p));
    return g.length > 0 && g.every(p => GLUTEN_SUBSTITUTES[p]);
  }
  function dietOk(dish, restrictions) {
    const r = restrictions || [];
    if (r.includes('כשר') && dish.diet === 'meat' && hasDairy(dish)) return false;
    if (r.includes('טבעוני') && dish.diet !== 'vegan') return false;
    if (r.includes('צמחוני') && !['veg', 'vegan'].includes(dish.diet)) return false;
    if (r.includes('ללא גלוטן') && dish.gluten && !gfSwappable(dish)) return false;
    if (r.includes('ללא לקטוז') && dish.dairy) return false;
    return true;
  }
  // Dislikes match whole ingredient names, never part of a word ("שום" is not "שומשום").
  const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
  const wordStem = (w) => {
    const x = w.replace(/׳/g, '').replace(/[ךםןףץ]/g, c => FINALS[c]).replace(/יי/g, 'י');
    const cut = x.replace(/(ות|ימ|ה|י)$/, '');
    return cut.length >= 2 ? cut : x;
  };
  // A second form covers the construct state ("גבינת" → "גבינה").
  const wordForms = (w) => w.endsWith('ת') ? [wordStem(w), wordStem(w.slice(0, -1) + 'ה')] : [wordStem(w)];
  const sameWord = (a, b) => wordForms(a).some(x => wordForms(b).includes(x));
  const words = (text) => String(text).split(/[^א-ת׳]+/).filter(Boolean);
  const startsWith = (list, part) => part.length <= list.length && part.every((w, i) => sameWord(w, list[i]));
  const contains = (list, part) => list.some((_, i) => startsWith(list.slice(i), part));
  const COMPOUNDS = [['שמן זית', 'זית'], ['תפוח אדמה', 'תפוח'], ['חמאת בוטנים', 'חמאה'], ['פלפל שחור', 'פלפל']];
  // "Dairy" is a food group, not an ingredient name: it follows the dish's dairy products (plant milks are not dairy).
  // Matched on the exact wording, so "חלבה", "חלבון" or "חלב שקדים" are not read as the group.
  const DAIRY_TERM = /^(?:(?:מוצר|מוצרי|מאכלי)\s+)?חלב$|^(?:(?:מוצרים|מאכלים)\s+)?חלבי(?:ים)?$/;
  function matchesDislike(term, name) {
    const t = words(term), n = words(name);
    if (!t.length || !n.length) return false;
    // In these compound names one word alone means a different food (olive oil is not olives).
    for (const [compound, alone] of COMPOUNDS) {
      const c = words(compound), inTerm = contains(t, c), inName = contains(n, c);
      if (!inTerm && inName && t.some(w => sameWord(w, alone))) return false;
      if (inTerm && !inName && n.some(w => sameWord(w, alone))) return false;
    }
    // "עוף" matches "חזה עוף"; "שום טרי" matches "שום" (extra words after the name).
    return contains(n, t) || startsWith(t, n);
  }
  // Category words a user may dislike that are not spelled out in the product names.
  const GROUPS = {
    'דגים': ['salmon', 'frozen-fish', 'tilapia', 'tuna'], 'עוף': ['chicken-breast', 'chicken-thighs'],
    'בקר': ['ground-beef', 'beef-strips', 'entrecote'], 'סויה': ['tofu', 'soy-milk', 'soy-sauce', 'tamari', 'teriyaki', 'soy-flakes'],
    'גבינה': ['cottage', 'feta']
  };
  const isGroup = (term, key) => matchesDislike(term, key);
  // The disliked term that hits this product, or null.
  function termFor(pid, terms) {
    const names = PRODUCTS[pid].name.split(/[,:]/);
    return terms.find(t => (DAIRY_TERM.test(t) && DAIRY_PRODUCTS.includes(pid))
      || Object.keys(GROUPS).some(k => isGroup(t, k) && GROUPS[k].includes(pid))
      || names.some(n => matchesDislike(t, n))) || null;
  }

  // Adapt one dish to a profile: gluten swaps first, then disliked ingredients.
  // Returns { blocked: term|null, ing, swaps: [{from, to, why}], omitted: [{pid, label}] }.
  function adapt(dish, profile) {
    const terms = ((profile && profile.dislikes) || []).map(d => d.trim()).filter(Boolean);
    const glutenFree = ((profile && profile.restrictions) || []).includes('ללא גלוטן');
    const res = { blocked: null, ing: [], swaps: [], omitted: [] };
    const present = dish.ing.map(([p]) => p);
    const usable = (p) => p && !present.includes(p) && !termFor(p, terms)
      && !(glutenFree && GLUTEN_PRODUCTS.includes(p))
      && !(dish.type === 'backup' && PRODUCTS[p].cat !== 'pantry');
    // unit <-> weight conversion so a swap keeps roughly the same quantity
    const amountIn = (from, to, q) => q * (GRAMS[from] || 1) / (GRAMS[to] || 1);

    dish.ing.forEach(([pid, q]) => {
      if (res.blocked) return;
      let now = pid, why = null;
      if (glutenFree && GLUTEN_PRODUCTS.includes(pid)) {
        const options = (GLUTEN_SUBSTITUTES[pid] || []).filter(p => !present.includes(p));
        now = options.find(p => !termFor(p, terms)) || null;
        why = 'gluten';
        if (!now) {
          const term = termFor(options[0], terms);
          // nothing to swap to: a central ingredient blocks the dish, a secondary one is left out
          if (dish.core.includes(pid)) res.blocked = term || 'ללא גלוטן';
          else res.omitted.push({ pid, label: PRODUCTS[pid].name });
          return;
        }
      }
      const hit = termFor(now, terms) || (now === pid ? null : termFor(pid, terms));
      if (hit) {
        if (dish.core.includes(pid)) { res.blocked = hit; return; }
        // the spice kit stays; only the disliked spice is skipped
        if (now === 'spices' && !matchesDislike(hit, 'תבלינים')) { res.ing.push([now, q]); res.omitted.push({ pid: null, label: hit }); return; }
        const sub = (SUBSTITUTES[pid] || []).find(usable);
        if (!sub) { res.omitted.push({ pid, label: PRODUCTS[pid].name }); return; }
        now = sub; why = 'dislike';
      }
      if (now !== pid) res.swaps.push({ from: pid, to: now, why });
      res.ing.push([now, now === pid ? q : amountIn(pid, now, q), now === pid ? undefined : pid]);
    });

    // A disliked dish tag that no ingredient explains (e.g. a cooking style) still removes the dish.
    if (!res.blocked) {
      res.blocked = terms.find(t => !DAIRY_TERM.test(t) && dish.tags.some(tag => matchesDislike(t, tag))
        && !dish.ing.some(([p]) => termFor(p, [t]))) || null;
    }
    return res;
  }
  function dislikeHit(dish, dislikes) { return adapt(dish, { dislikes }).blocked; }

  const swapText = (x) => `${PRODUCTS[x.to].name} במקום ${PRODUCTS[x.from].name}`;
  const omitText = (x) => `בלי ${x.label}`;
  // The dish as this profile will cook it: ingredients, macros, steps and the list of changes.
  function dishFor(id, profile) {
    const d = DISHES[id];
    if (!d) return null;
    const a = adapt(d, profile || {});
    const changes = a.blocked ? [] : a.swaps.map(swapText).concat(a.omitted.map(omitText));
    if (!changes.length) return Object.assign({}, d, { changes, swaps: [], omitted: [] });
    const before = nutritionOf(d.ing), after = nutritionOf(a.ing);
    const out = Object.assign({}, d, { ing: a.ing, changes, swaps: a.swaps, omitted: a.omitted });
    ['kcal', 'protein', 'carbs', 'fat'].forEach((k, i) => { out[k] = Math.max(0, Math.round(d[k] + after[i] - before[i])); });
    if (d.steps) out.steps = adaptSteps(d.steps, out);
    return out;
  }
  const changesNote = (dish) => dish.changes && dish.changes.length ? 'התאמות למנה הזו: ' + dish.changes.join(' · ') + '.' : '';
  // Puts the note first. Bulgur is only soaked, so its steps are rewritten when rice or quinoa replaces it.
  function adaptSteps(steps, dish) {
    const grain = dish.swaps.find(x => x.from === 'bulgur');
    const name = grain && (grain.to === 'quinoa' ? 'קינואה' : 'אורז');
    const out = steps.map(([text, min]) => {
      if (!grain) return [text, min];
      if (/בורגול/.test(text) && /משרים/.test(text)) return [`מבשלים את ה${name} במים מומלחים (פי 2 בערך) עד שהוא רך, ומסננים אם צריך.`, 15];
      return [text.replace(/בורגול( מלא)?/g, name), min];
    });
    return [[changesNote(dish), 0]].concat(out);
  }

  const packsText = (n) => n === 1 ? 'אריזה אחת' : `${n} אריזות`;
  function fitsProfile(dish, profile) {
    return dish.tiers.includes(profile.tier) && dietOk(dish, profile.restrictions) && !adapt(dish, profile).blocked;
  }
  function withinTolerance(dish, slot) {
    const t = SLOTS[slot].target;
    return Math.abs((dish.kcal - t.kcal) / t.kcal) <= KCAL_TOL && Math.abs((dish.protein - t.protein) / t.protein) <= PROTEIN_TOL;
  }
  function slotCandidates(slot, profile) {
    const s = SLOTS[slot];
    return Object.keys(DISHES).filter(id => DISHES[id].type === s.type && withinTolerance(DISHES[id], slot) && fitsProfile(DISHES[id], profile));
  }

  // Resolve the weekly menu: saved swap if still valid → tier base → any fitting dish.
  function buildMenu(profile, overrides) {
    const menu = {};
    Object.keys(SLOTS).forEach(slot => {
      const valid = slotCandidates(slot, profile);
      const chosen = overrides && overrides[slot];
      const bases = SLOTS[slot].base[profile.tier] || [];
      menu[slot] = (chosen && valid.includes(chosen) && chosen)
        || bases.find(id => valid.includes(id))
        || valid[0]
        || null; // nothing fits this profile
    });
    return menu;
  }

  // Swap options for a slot, with deviations vs the slot target.
  // costDiff = the exact change of the cart total if this dish is picked (whole packs, brands, store, people).
  function swapOptions(slot, profile, currentId, menu, cartState) {
    const t = SLOTS[slot].target;
    const week = menu || buildMenu(profile, {});
    const before = buildCart(profile, week, cartState).total;
    return slotCandidates(slot, profile)
      .filter(id => id !== currentId)
      .map(id => {
        const d = dishFor(id, profile);
        return { id, dish: d, kcalDiff: (d.kcal - t.kcal) / t.kcal, proteinDiff: (d.protein - t.protein) / t.protein, costDiff: Math.round((buildCart(profile, Object.assign({}, week, { [slot]: id }), cartState).total - before) * 100) / 100 };
      })
      .sort((a, b) => Math.abs(a.kcalDiff) - Math.abs(b.kcalDiff));
  }

  // ---------- Pricing ----------
  function defaultBrandIndex(productId, tier) {
    // saver → cheapest (private label); balanced → known brand; free → premium meat & fish, known brand elsewhere
    const p = PRODUCTS[productId];
    const n = p.brands.length;
    if (tier === 'saver') return 0;
    if (tier === 'free' && p.group === 'בשר ודגים') return n - 1;
    return Math.min(1, n - 1);
  }
  function brandIndex(productId, tier, cartState) {
    const o = cartState && cartState.brands && cartState.brands[productId];
    return (o !== undefined && PRODUCTS[productId].brands[o]) ? o : defaultBrandIndex(productId, tier);
  }
  function price(productId, idx, store) {
    const p = PRODUCTS[productId];
    const base = p.brands[idx].price;
    return store === 'שופרסל' ? Math.round(base * p.shuf * 10) / 10 : base;
  }
  // Rough per-week cost of one dish slot (pro-rated fresh ingredients) — used for swap deltas.
  function dishCost(dishId, profile) {
    const d = dishFor(dishId, profile);
    return d.ing.reduce((sum, [pid, q]) => {
      const p = PRODUCTS[pid];
      if (p.cat !== 'fresh' || !q) return sum;
      return sum + (q / p.pack) * p.brands[defaultBrandIndex(pid, profile.tier)].price * 3;
    }, 0);
  }
  const sku = (pid, idx) => 'SS-' + pid.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) + '-' + String(idx + 1).padStart(2, '0');

  // ---------- Cart aggregation ----------
  // cartState: { brands: {pid: idx}, removed: [pid], extraPacks: {pid: n}, pantryAdded: [pid], store }
  const TIER_ORDER = ['saver', 'balanced', 'free'];
  const clampPeople = (n) => Math.max(1, Math.min(8, Math.round(Number(n) || 1)));

  // Add one dish to a need map: pid -> { amount, uses: [{slot, dishId, amount, who}] }.
  // `who` is the owner of the meal (used to split the household cart cost); `slot` is a SLOTS key or a free label.
  function addDishNeeds(need, dishId, servings, slot, who, prefs, notes) {
    const d = dishFor(dishId, prefs);
    if (!d) return;
    if (notes && d.changes.length && !notes.some(n => n.dishId === dishId && n.text === d.changes.join(' · '))) {
      notes.push({ dishId, name: d.name, text: d.changes.join(' · '), swaps: d.swaps, omitted: d.omitted });
    }
    d.ing.forEach(([pid, q, from]) => {
      need[pid] = need[pid] || { amount: 0, uses: [] };
      const amount = q * servings;
      need[pid].amount += amount;
      need[pid].uses.push({ slot, dishId, amount, who: who || null, replaces: from || null });
    });
  }
  // One weekly menu (slot -> dishId) eaten by `people` people
  function addMenuNeeds(need, menu, people, who, prefs, notes) {
    Object.entries(menu || {}).forEach(([slot, dishId]) => {
      if (dishId && SLOTS[slot]) addDishNeeds(need, dishId, SLOTS[slot].servings * people, slot, who, prefs, notes);
    });
  }

  // need map -> whole packs, brand choices, prices and totals (shared by the personal and the household cart)
  function finishCart(need, tier, cartState) {
    const state = Object.assign({ brands: {}, removed: [], extraPacks: {}, pantryAdded: [], store: 'רמי לוי' }, cartState || {});
    // Private-label brands are named after the active chain
    const named = (b) => Object.assign({}, b, { name: b.privateLabel ? 'מותג פרטי ' + state.store : b.name });
    const line = (pid) => {
      const p = PRODUCTS[pid];
      const n = need[pid];
      const idx = brandIndex(pid, tier, state);
      const neededPacks = n.amount > 0 ? Math.ceil(n.amount / p.pack - 1e-9) : 1;
      const packs = Math.max(1, neededPacks + (state.extraPacks[pid] || 0));
      const unitPrice = price(pid, idx, state.store);
      return {
        id: pid, product: p, need: n.amount, uses: n.uses, packs, neededPacks,
        brandIdx: idx, brand: named(p.brands[idx]), sku: sku(pid, idx), unitPrice,
        total: Math.round(unitPrice * packs * 100) / 100,
        leftover: Math.max(0, packs * p.pack - n.amount),
        removed: state.removed.includes(pid),
        added: state.pantryAdded.includes(pid),
        alternatives: p.brands.map((b, i) => ({ idx: i, brand: named(b), unitPrice: price(pid, i, state.store), sku: sku(pid, i) }))
      };
    };

    const order = Object.keys(PRODUCTS);
    const fresh = order.filter(pid => need[pid] && PRODUCTS[pid].cat === 'fresh').map(line);
    const pantry = order.filter(pid => need[pid] && PRODUCTS[pid].cat === 'pantry').map(line);
    const inCart = fresh.filter(l => !l.removed).concat(pantry.filter(l => l.added));
    const total = Math.round(inCart.reduce((s, l) => s + l.total, 0) * 100) / 100;

    // Same cart priced at both chains (for the comparison widget)
    const at = (store) => Math.round(inCart.reduce((s, l) => s + price(l.id, l.brandIdx, store) * l.packs, 0) * 100) / 100;
    return {
      fresh, pantry, inCart, total, store: state.store,
      packs: inCart.reduce((s, l) => s + l.packs, 0),
      chains: { 'רמי לוי': at('רמי לוי'), 'שופרסל': at('שופרסל') }
    };
  }

  // Personal cart. profile.people = how many people this account cooks for (amounts scale linearly).
  function buildCart(profile, menu, cartState) {
    const need = {}, notes = [];
    addMenuNeeds(need, menu, clampPeople(profile && profile.people), null, profile, notes);
    const cart = finishCart(need, profile.tier, cartState);
    cart.changes = notes; // swaps and omissions per dish, for the shopping list
    return cart;
  }

  // ---------- Household (several people, one cart) ----------
  // members: [{ id, tier, people, menu }], extraMeals: [{ id, dishId, servings, label }]  (e.g. a date-night dinner)
  // Brand defaults follow the most frugal member's budget profile. `split` = what each person owes, in proportion
  // to how much of every product their own meals use (extra meals are listed under their own id).
  function buildHouseholdCart(members, cartState, extraMeals) {
    const need = {}, notes = [];
    members.forEach(m => addMenuNeeds(need, m.menu, clampPeople(m.people), m.id, m, notes));
    // a shared extra meal follows everyone's restrictions and dislikes
    const shared = { restrictions: members.flatMap(m => m.restrictions || []), dislikes: members.flatMap(m => m.dislikes || []) };
    (extraMeals || []).forEach(x => addDishNeeds(need, x.dishId, x.servings || 2, x.label || 'extra', x.id || 'extra', shared, notes));
    const idx = members.map(m => TIER_ORDER.indexOf(m.tier)).filter(i => i >= 0);
    const tier = TIER_ORDER[idx.length ? Math.min.apply(null, idx) : 1];
    const cart = finishCart(need, tier, cartState);
    const split = {};
    cart.inCart.forEach(l => {
      if (!(l.need > 0)) return;
      l.uses.forEach(u => { const k = u.who || 'extra'; split[k] = (split[k] || 0) + l.total * (u.amount / l.need); });
    });
    Object.keys(split).forEach(k => { split[k] = Math.round(split[k] * 100) / 100; });
    cart.split = split; cart.tier = tier; cart.changes = notes;
    return cart;
  }

  // Special-occasion dinners for two. The household's diets and disliked ingredients are respected; the budget tier is not.
  const DATE_DISHES = ['entrecote', 'salmon-quinoa', 'beef-mushroom', 'thighs-sweetpot'];
  function dateNightOptions(members) {
    return DATE_DISHES.filter(id => DISHES[id] && members.every(m => dietOk(DISHES[id], m.restrictions)) && !adapt(DISHES[id], {
      restrictions: members.flatMap(m => m.restrictions || []), dislikes: members.flatMap(m => m.dislikes || []) }).blocked);
  }
  // Human-readable amount in a product's unit
  function fmtAmount(pid, amount) {
    const u = PRODUCTS[pid].unit;
    if (u === 'unit') return (Math.round(amount * 10) / 10).toLocaleString('he-IL') + ' יח׳';
    if (u === 'ml') return amount >= 1000 ? (amount / 1000).toLocaleString('he-IL', { maximumFractionDigits: 2 }) + ' ל׳' : Math.round(amount) + ' מ״ל';
    return amount >= 1000 ? (amount / 1000).toLocaleString('he-IL', { maximumFractionDigits: 2 }) + ' ק״ג' : Math.round(amount) + ' ג׳';
  }

  // Catalog from the database (assets/catalog.js in the cloud); the definitions above are the offline fallback.
  const catalog = window.ShelfSenseCatalog;
  if (catalog) {
    Object.assign(PRODUCTS, catalog.products);
    Object.assign(DISHES, catalog.dishes);
  }
  const EXTRA_IMG = {
    'turkey-shawarma': 'assets/img/dish-turkey-shawarma.jpg',
    'teriyaki-chicken': 'assets/img/dish-teriyaki-chicken.jpg',
    'beef-mushroom': 'assets/img/dish-beef-mushroom.jpg',
    'entrecote': 'assets/img/dish-entrecote.jpg',
    'tofu-teriyaki': 'assets/img/dish-tofu-teriyaki.jpg',
    'lentil-tofu': 'assets/img/dish-lentil-tofu.jpg',
    'lentil-chili': 'assets/img/dish-lentil-chili.jpg',
    'stuffed-peppers': 'assets/img/dish-stuffed-peppers.jpg',
    'lentil-pumpkin-soup': 'assets/img/dish-lentil-pumpkin-soup.jpg',
    'tahini-chicken-quinoa': 'assets/img/dish-tahini-chicken-quinoa.jpg',
    'lentil-chicken-feta-salad': 'assets/img/dish-lentil-chicken-feta-salad.jpg',
    'salmon-bulgur': 'assets/img/dish-salmon-bulgur.jpg',
    'palak-tofu': 'assets/img/dish-palak-tofu.jpg',
    'thighs-sweetpot': 'assets/img/dish-thighs-sweetpot.jpg',
    'frozen-fish': 'assets/img/dish-frozen-fish.jpg',
    'salmon-quinoa': 'assets/img/dish-salmon-quinoa.jpg',
    'chicken-ptitim': 'assets/img/dish-chicken-ptitim.jpg',
    'beef-stirfry': 'assets/img/dish-beef-stirfry.jpg',
    'lemon-chicken-tray': 'assets/img/dish-lemon-chicken-tray.jpg',
    'herb-salmon': 'assets/img/dish-herb-salmon.jpg',
    'stuffed-sweet-potato': 'assets/img/dish-stuffed-sweet-potato.jpg',
    'beef-potato-skillet': 'assets/img/dish-beef-potato-skillet.jpg',
    'tuna-salad': 'assets/img/dish-tuna-salad.jpg',
    'tofu-shakshuka': 'assets/img/dish-tofu-shakshuka.jpg',
    'tuna-tortilla': 'assets/img/dish-tuna-tortilla.jpg',
    'tofu-wrap': 'assets/img/dish-tofu-wrap.jpg',
    'lentil-tahini-bowl': 'assets/img/dish-lentil-tahini-bowl.jpg',
    'turkey-meatballs': 'assets/img/dish-turkey-meatballs.jpg',
    'chicken-rice-bowl': 'assets/img/dish-chicken-rice-bowl.jpg',
    'green-shakshuka': 'assets/img/dish-green-shakshuka.jpg',
    'tuna-chickpea-salad': 'assets/img/dish-tuna-chickpea-salad.jpg',
    'tofu-broccoli-stirfry': 'assets/img/dish-tofu-broccoli-stirfry.jpg',
    'feta-spinach-omelet': 'assets/img/dish-feta-spinach-omelet.jpg',
    'chicken-veggie-wrap': 'assets/img/dish-chicken-veggie-wrap.jpg',
    'tuna-avocado-toast': 'assets/img/dish-tuna-avocado-toast.jpg',
    'turkish-lentil-soup': 'assets/img/dish-turkish-lentil-soup.jpg',
    'cottage-toast': 'assets/img/dish-cottage-toast.jpg',
    'oats-pb': 'assets/img/dish-oats-pb.jpg',
    'eggs-potato': 'assets/img/dish-eggs-potato.jpg',
    'quinoa-egg-bowl': 'assets/img/dish-quinoa-egg-bowl.jpg'
  };
  Object.keys(EXTRA_IMG).forEach((id) => {
    if (DISHES[id] && !DISHES[id].img) DISHES[id].img = EXTRA_IMG[id];
  });

  window.ShelfSenseData = {
    PRODUCTS, DISHES, SLOTS, KCAL_TOL, PROTEIN_TOL,
    dietOk, dislikeHit, fitsProfile, slotCandidates, buildMenu, swapOptions,
    buildCart, buildHouseholdCart, dateNightOptions, DATE_DISHES, TIER_ORDER, clampPeople,
    dishFor, adapt, changesNote, adaptSteps, nutritionOf, NUTRITION, GLUTEN_PRODUCTS, GLUTEN_SUBSTITUTES, SUBSTITUTES,
    dishCost, fmtAmount, packsText, matchesDislike, sku, defaultBrandIndex, price
  };
})();
