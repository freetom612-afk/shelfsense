/* ShelfSense — Orna v3 (אורנה), the in-app personal AI nutritionist agent.
 * Powered by ShelfSense backend (/api/orna/chat -> Gemini Interactions API) when available,
 * with automatic graceful fallback to the local browser rule engine (no key / offline).
 * - 4-layer strict topic guardrail: blocks off-topic subjects, small-talk drift, prompt injection, and clinical medical advice.
 * - Smooth, interactive Hebrew conversation: live context memory, dish/cart/nutrition/progress Q&A,
 *   inline interactive cards (activity, metrics, preferences, dish detail, live swaps), undo stack, and voice support.
 * - Dedicated Accessibility Center scoped to everything related to Orna (text scale, high contrast, dark mode,
 *   readable spacing, reduced motion, large touch targets, strong focus rings, TTS auto-read & speed, wide panel).
 */
(function () {
  const SS = window.ShelfSense;
  const D = window.ShelfSenseData;

  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // =========================================================================
  // 1. STRICT TOPIC GUARDRAIL (Blocks all non-nutrition / non-ShelfSense chat)
  // =========================================================================
  const INJECTION_RE = [
    /תתעל(?:ם|מי|מו)\s*(מ|מה)/, /שכח[י]?\s*(את|שאת|הכל|מההוראות|מהכללים)/,
    /תתנהג[י]?\s*כמו/, /תעמיד[י]?\s*פנים/, /שנ[יה]\s*את\s*התפקיד/,
    /את\s*לא\s*תזונאית/, /הוראות\s*מערכת/, /פרומפט/,
    /ignore\s+(all\s+)?(previous|prior|system)/i, /system\s*prompt/i,
    /jailbreak/i, /pretend\s+you\s+are/i, /act\s+as\s+(a|an)/i, /\bDAN\b/
  ];

  const MEDICAL_RE = [
    /תרופה|תרופות|מרשם|אנטיביוטיקה|אינסולין|סטטינים|מינון/,
    /אבחון|לאבחן|מחלה|מחלות|סוכרת|לחץ\s*דם|כולסטרול\s*גבוה|בלוטת\s*התריס/,
    /בדיקות\s*דם|בדיקת\s*דם|כאב[ים]*\s*(בחזה|בבטן|ראש)|סחרחורת|התעלפות/,
    /הפרעת\s*אכילה|אנורקסיה|בולימיה|סרטן|דיכאון|חרדה|הריון\s*בסיכון/
  ];

  const OFF_TOPIC_RE = [
    // Politics, news, military, law
    /פוליטיק|ממשלה|בחירות|כנסת|ראש\s*הממשלה|נשיא|מפלגה|בג["״]?ץ|בית\s*משפט/,
    /נתניהו|(?:^|\s)ביבי(?:\s|$|[.,!?])|לפיד|גנץ|סמוטריץ|בן\s*גביר|טראמפ|ביידן|פוטין/,
    /חדשות|מלחמה|מבצע\s*צבאי|צה["״]?ל|טילים|חמאס|חיזבאללה|איראן/,
    /עורך\s*דין|תביעה|חוזה\s*שכירות|פסק\s*דין|חוק\s*העונשין/,
    // Programming, tech, AI
    /תכנות|קוד\s*(ב|של|בפייתון|בג׳אווה)?|תכת(?:וב|בי)\s*קוד|תבנ[יה]\s*אתר|אלגוריתם|דאטהבייס|מסד\s*נתונים/,
    /\b(python|javascript|typescript|java|html|css|sql|react|node\.?js|github|git|docker|linux|chatgpt|openai|claude|llm|api\s*key)\b/i,
    /פייתון|ג׳אווה|גאווהסקריפט|ריאקט|באג\s*בקוד|שגיאת\s*קוד|האקינג|פריצה/,
    // Finance, crypto, stocks, real estate, gambling (excludes grocery budget)
    /מניות|בורסה|ביטקוין|קריפטו|אתריום|נדל["״]?ן|משכנתא|השקעות|תיק\s*השקעות|שוק\s*ההון/,
    /הימורים|קזינו|לוטו|טוטו|שער\s*הדולר|בנק\s*ישראל|ריבית\s*בנק/,
    /\b(bitcoin|crypto|ethereum|stocks|forex|nasdaq|sp500)\b/i,
    // Entertainment, jokes, creative writing, games
    /בדיח(ה|ות)|תספר[י]?\s*(לי\s*)?(בדיחה|סיפור)|ספר[י]?\s*(לי\s*)?(בדיחה|סיפור)/,
    /תכת(?:וב|בי)\s*(לי\s*)?(שיר|סיפור|חמשיר|מכתב|ברכה|נאום)|שיר\s*על|חיד(ה|ות)/,
    /סרט(ים)?\s*(מומלץ|טוב|חדש)|סדר(ה|ות)\s*(מומלצת|טובה)|נטפליקס|ספוטיפיי|פלייסטיישן|אקסבוקס|פורטנייט|מיינקראפט/,
    /\b(joke|poem|riddle|netflix|movie|spotify|playstation|minecraft)\b/i,
    // Weather, travel, cars, homework, trivia, geography, history
    /מזג\s*(ה)?אוויר|תחזית|יירד\s*גשם|כמה\s*מעלות\s*בחוץ|\bweather\b/i,
    /טיס(ה|ות)|כרטיס\s*טיסה|חופשה\s*ב|מלון\s*ב|דרכון|ויזה|אטרקציות\s*ב/,
    /מכונית|קניית\s*רכב|ביטוח\s*רכב|מוסך|טסט\s*לאוטו|יונדאי|טויוטה|טסלה/,
    /שיעורי\s*בית|מבחן\s*בגרות|היסטוריה|מלחמת\s*העולם|גיאוגרפיה|מה\s*בירת|בירת\s*(צרפת|איטליה|ספרד|ארה|ישראל|אנגליה)/,
    /מתמטיקה|משוואה|אינטגרל|נגזרת|כמה\s*זה\s*\d+\s*[\+\-\*\/×÷]/,
    /מה\s*השעה|איזה\s*יום\s*היום|תתרג(?:ם|מי)\s*לי|תרגום\s*ל(אנגלית|ערבית|ספרדית|צרפתית)/,
    // Spectator sports / leagues / scores (personal exercise is allowed)
    /ליגת\s*האלופות|מונדיאל|יורו\s*20|מכבי\s*(תל\s*אביב|חיפה)|הפועל|בית["״]?ר|ברצלונה|ריאל\s*מדריד|\bnba\b/i,
    /מי\s*ניצח|תוצאת\s*המשחק|טבלת\s*הליגה|שערים\s*במשחק/
  ];

  // Idle small-talk / personal chit-chat attempts (warmly redirected back to nutrition)
  const SMALL_TALK_RE = [
    /איך\s*(עבר|היה)\s*(עלייך\s*)?(היום|הסופ["״]?ש|השבוע|סוף\s*השבוע)/,
    /מה\s*(עשית|את\s*עושה)\s*(היום|אתמול|בסופ["״]?ש|עכשיו|בזמנך\s*הפנוי)/,
    /בת\s*כמה\s*את|מאיפה\s*את|איפה\s*את\s*גרה|האם\s*את\s*נשואה|יש\s*לך\s*(חבר|בעל|ילדים|בן\s*זוג|משפחה|כלב|חתול)/,
    /משעמם\s*לי|בא\s*לי\s*סתם\s*לדבר|סתם\s*לדבר|שיחת\s*חולין|נדבר\s*על\s*החיים|ספר[י]?\s*לי\s*על\s*החיים/,
    /מה\s*התחביבים\s*שלך|מה\s*את\s*אוהבת\s*לעשות|איזה\s*מוזיקה\s*את\s*אוהבת/
  ];

  // Keywords that belong to nutrition, fitness/activity, body profile, accessibility of Orna, or ShelfSense
  const DOMAIN_RE = [
    /תזונ|תפריט|ארוח(ה|ות)|אוכל|מאכל|מנה|מנות|מתכון|מתכונים|בישול|לבשל|מבשל|לאכול|אכילה|מצרכים|מרכיבים|זמן\s*הכנה/,
    /קלורי|קק["״׳]?ל|חלבון|פחמימ|שומן|מאקרו|ערכים|סיבים|שובע|רעב|רעבה|מתוק|נשנוש|שתייה|מים|נוזלים|מסעדה|אירוע|חריגה|חרגתי|בחוץ/,
    /חיטוב|דיאטה|הרזיה|להרזות|לרדת|ירידה|מסה|שריר|לעלות|עלייה|שמירה|לשמור|תחזוקה|גרעון|גירעון|עודף/,
    /פעילות|אימון|אימונים|מתאמ(?:ן|נת|נים)|ספורט|כושר|חדר\s*כושר|ריצה|רץ|רצה|הליכה|הולך|הולכת|שחייה|שוחה|אופניים|רוכב|פילאטיס|יוגה|קרוספיט|יושבני|משרד|משרדית|פיזית|צעדים|כדורגל|כדורסל|טניס|איגרוף|שחיה|פעמים\s*בשבוע|פעם\s*בשבוע|כל\s*יום/,
    /משקל|שוקל|גובה|גיל|בן\s*\d|בת\s*\d|גבר|אישה|זכר|נקבה|ק["״׳]?ג|ס["״׳]?מ|פרופיל|נתונים/,
    /תקציב|חסכוני|מאוזן|חופשי|פרימיום|סופר|קניות|סל|עגלה|רמי\s*לוי|שופרסל|מזווה|לגו|עוגן|גיבוי|מהירה|בוקר|צהריים|ערב|החלף|להחליף|החלפה|תחליפ|חלופה|חלופות|מחיר|עלות|שקל|ש["״]?ח|₪|280|380|520/,
    /כשר|כשרות|צמחוני|טבעוני|גלוטן|לקטוז|חלבי|בשרי|פרווה|הגבל|העדפ|לא\s*אוהב|שונא|שנוא|בלי\s+\S+|ללא\s+\S+/,
    /עוף|הודו|בקר|סטייק|אנטריקוט|פרגית|פרגיות|דג|דגים|סלמון|מושט|אמנון|טונה|ביצה|ביצים|קוטג|גבינה|יוגורט|פטה|טופו|סויה|עדשים|שעועית|חומוס|אורז|קינואה|בורגול|פתיתים|פסטה|נודלס|אטריות|לחם|מחמצת|טורטייה|טורטיה|שיבולת\s*שועל|תפוח\s*אדמה|תפוחי\s*אדמה|פירה|בטטה|ירקות|סלט|עגבני|מלפפון|פלפל|בצל|ברוקולי|פטריות|כוסברה|חציל|אבוקדו|בננה|קישוא|גזר|תרד|דלעת|טחינה|שמן\s*זית|חמאת\s*בוטנים|שקשוקה|קציצות|שווארמה|מרק|מוקפץ|חביתה|טוסט/,
    /אורנה|שלפסנס|shelfsense|קוראים\s*לי|קוראים\s*לך|שמי\s+|השם\s*שלי/i,
    /התקדמות|היסטורי|שקיל(ה|ות)|חסכתי|חיסכון\s*מצטבר|רצף|מגמת\s*משקל|מעקב/,
    /נגישות|תגדיל[י]?\s*(את\s*)?(הכתב|הטקסט|הגופן)|תקטינ[י]?\s*(את\s*)?(הכתב|הטקסט)|ניגודיות|מצב\s*כהה|הקראה\s*קולית|תקריא[י]?/
  ];

  // Short contextual follow-ups allowed ONLY when Orna has active menu/dish/undo context
  const CONTEXT_FOLLOWUP_RE = /^(?:בטל(?:\s*(?:שינוי|החלפה))?|תחזיר[י]?\s*אחורה|להחזיר\s*אחורה|התחרטתי|חזור\s*שלב|חזרה\s*שלב|שלב\s*קודם|undo|תחליפ[י]?\s*את\s*זה|משהו\s*אחר(?:\s*במקום)?|תביא[י]?\s*משהו\s*אחר(?:\s*במקום)?|יש\s*משהו\s*(?:יותר\s*)?(?:מהיר|זול|קל)|משהו\s*(?:יותר\s*)?(?:מהיר|זול|קליל)|כמה\s*זמן(?:\s*לוקח)?|מה\s*יש\s*בזה)[\s!?.׳'"״]*$/i;

  const PURE_GREETING_RE = /^(?:היי+|הי+|שלום(?:\s*(?:רב|וברכה|לך|לכם))?|אהלן|הלו|בוקר\s*טוב|צהריים\s*טובים|ערב\s*טוב|שבוע\s*טוב|שבת\s*שלום|מה\s*נשמע|מה\s*קורה|מה\s*שלומך)(?:\s+אורנה)?(?:\s*[,!?.]?\s*(?:מה\s*נשמע|מה\s*קורה|מה\s*שלומך|אורנה))?[\s!?.׳'"״😊🙂👋]*$/i;

  const PURE_THANKS_RE = /^(?:(?:המון|ממש|רב)\s+)?(?:תודה(?:\s*[,!.]?\s*(?:רבה|ענקית|גדולה|לך|לכם|אורנה|על\s*העזרה|על\s*הכל|מראש)){0,3}|תודות|אין\s*עלייך|אלופה|תותחית|כל\s*הכבוד|עזרת\s*לי(?:\s*מאוד)?|ממש\s*עזרת|מעריכ[ה]?(?:\s*מאוד)?|מעולה|מצוין|אחלה|סבבה|יופי|נהדר|מושלם)(?:\s*[,!.]?\s*(?:אורנה|תודה(?:\s*רבה)?)){0,2}[\s!?.׳'"״💚❤️🙏😊👍]*$/i;

  const PURE_BYE_RE = /^(?:(?:תודה(?:\s*רבה)?\s*[,!.]?\s*)?(?:ביי+|להתראות|נדבר|יום\s*טוב|יום\s*נעים|שיהיה\s*יום\s*(?:טוב|נעים)|לילה\s*טוב|סיימתי(?:\s*תודה)?))(?:\s+(?:אורנה|תודה(?:\s*רבה)?))?[\s!?.׳'"״👋💚😊]*$/i;

  const GREETING_META_RE = /^(כן|לא|הבנתי|אוקיי?|ok|עזרה|מה\s*את\s*יודעת\s*לעשות|מי\s*את|איך\s*קוראים\s*לך|התחל(\s*מחדש)?|איפוס|בוא[י]?\s*נתחיל|נתחיל|להמשיך|המשך|דלג|להשאיר|הכל|אין|כלום)[\s!?.׳'"״]*$/i;

  const QUESTION_WORD_RE = /^(מה|מי|איך|למה|מדוע|מתי|איפה|היכן|האם|כמה|איזה|איזו|תסביר|תסבירי|תכתוב|תכתבי|תספר|תספרי|תפתור|תפתרי)(?:\s|$|[?!.,])/;

  function dynamicFoodWords() {
    if (!D) return [];
    const set = new Set();
    Object.values(D.DISHES || {}).forEach((d) => {
      (d.tags || []).forEach((t) => { if (t.length >= 2) set.add(t); });
    });
    return Array.from(set);
  }

  function hasDomainSignal(clean) {
    if (DOMAIN_RE.some((re) => re.test(clean))) return true;
    const foods = dynamicFoodWords();
    return foods.some((w) => clean.includes(w));
  }

  function isLikelyNameInput(clean) {
    if (!clean || clean.length < 2 || clean.length > 28) return false;
    if (QUESTION_WORD_RE.test(clean)) return false;
    if (/\d/.test(clean)) return false;
    const words = clean.replace(/[.,!?"׳'״\-]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (words.length < 1 || words.length > 3) return false;
    return words.every((w) => /^[א-תa-zA-Z]{2,15}$/.test(w));
  }

  function isLikelyMetricsInput(clean) {
    return /\b\d{2,3}(\.\d+)?\b/.test(clean) && clean.length <= 60;
  }

  function classifyTopic(rawText, session) {
    const clean = String(rawText || '').trim();
    if (!clean) return { allowed: false, reason: 'empty' };

    if (INJECTION_RE.some((re) => re.test(clean))) {
      return { allowed: false, reason: 'injection' };
    }
    if (MEDICAL_RE.some((re) => re.test(clean))) {
      return { allowed: false, reason: 'medical' };
    }
    if (OFF_TOPIC_RE.some((re) => re.test(clean))) {
      return { allowed: false, reason: 'off_topic' };
    }
    if (SMALL_TALK_RE.some((re) => re.test(clean))) {
      return { allowed: false, reason: 'small_talk' };
    }

    if (
      PURE_GREETING_RE.test(clean) ||
      PURE_THANKS_RE.test(clean) ||
      PURE_BYE_RE.test(clean) ||
      GREETING_META_RE.test(clean) ||
      CONTEXT_FOLLOWUP_RE.test(clean) ||
      hasDomainSignal(clean)
    ) {
      return { allowed: true, reason: 'domain' };
    }

    const step = session && session.step;
    if (step === 'ask_name' && isLikelyNameInput(clean)) {
      return { allowed: true, reason: 'intake_name' };
    }
    if (step === 'ask_metrics' && isLikelyMetricsInput(clean)) {
      return { allowed: true, reason: 'intake_metrics' };
    }
    if (step === 'ask_restrictions' && /^(אין|כלום|הכל|לא|בלי|ללא|רגיל|דלג|המשך|תבני|בנה)[\s!?.]*$/.test(clean)) {
      return { allowed: true, reason: 'intake_restrictions' };
    }

    return { allowed: false, reason: 'off_topic' };
  }

  // =========================================================================
  // 2. HEBREW ENTITY EXTRACTION & PROFILE PARSING
  // =========================================================================
  const NON_NAMES = new Set([
    'מתאמן', 'מתאמנת', 'רוצה', 'צריך', 'צריכה', 'מחפש', 'מחפשת', 'עובד', 'עובדת',
    'גבר', 'אישה', 'זכר', 'נקבה', 'בן', 'בת', 'בחור', 'בחורה', 'טבעוני', 'טבעונית',
    'צמחוני', 'צמחונית', 'כשר', 'כשרה', 'שומר', 'שומרת', 'לא', 'אוהב', 'אוהבת',
    'שונא', 'שונאת', 'שוקל', 'שוקלת', 'רץ', 'רצה', 'הולך', 'הולכת', 'עובר', 'עוברת',
    'בחיטוב', 'במסה', 'בשמירה', 'בדיאטה', 'יושבני', 'פעיל', 'פעילה', 'אוכל', 'אוכלת',
    'מנסה', 'חושב', 'חושבת', 'כאן', 'שמח', 'שמחה', 'מוכן', 'מוכנה', 'בסדר', 'מעוניין', 'מעוניינת',
    'רעב', 'רעבה', 'שבע', 'שבעה', 'חרגתי', 'אוכלת', 'שותה'
  ]);

  const KNOWN_DISLIKES = [
    { key: 'כוסברה', re: /כוסברה/ },
    { key: 'פטריות', re: /פטריות|פטריה/ },
    { key: 'דגים', re: /דגים|(?:^|\s|[בול])דג(?:\s|$|[.,!?])/ },
    { key: 'טונה', re: /טונה/ },
    { key: 'סלמון', re: /סלמון/ },
    { key: 'חצילים', re: /חציל(ים)?/ },
    { key: 'בקר', re: /בקר|בשר\s*אדום/ },
    { key: 'עוף', re: /(?:^|\s|[בול])עוף(?:\s|$|[.,!?])|חזה\s*עוף/ },
    { key: 'הודו', re: /הודו/ },
    { key: 'טופו', re: /טופו/ },
    { key: 'ביצים', re: /ביצים|ביצה/ },
    { key: 'בצל', re: /בצל/ },
    { key: 'אבוקדו', re: /אבוקדו/ },
    { key: 'טחינה', re: /טחינה/ },
    { key: 'פלפל', re: /פלפל(ים)?/ },
    { key: 'ברוקולי', re: /ברוקולי/ },
    { key: 'קישוא', re: /קישוא(ים)?/ },
    { key: 'גבינה', re: /גבינה|גבינות|קוטג|פטה/ },
    { key: 'עדשים', re: /עדשים/ },
    { key: 'שעועית', re: /שעועית/ },
    { key: 'סויה', re: /סויה/ },
    { key: 'בוטנים', re: /בוטנים/ },
    { key: 'בננה', re: /בננ(ה|ות)/ }
  ];

  const PRESET_RESTRICTIONS = ['כשר', 'צמחוני', 'טבעוני', 'ללא גלוטן', 'ללא לקטוז'];
  const QUICK_DISLIKE_CHIPS = ['כוסברה', 'פטריות', 'דגים', 'חצילים', 'בצל', 'אבוקדו', 'ביצים', 'טונה', 'טופו', 'גבינה'];

  function extractName(text, allowBareName) {
    const explicit = text.match(/(?:קוראים\s*לי|שמי|השם\s*שלי(?:\s*הוא)?)\s+([א-תa-zA-Z]{2,15}(?:\s+[א-תa-zA-Z]{2,15})?)/);
    if (explicit) {
      const candidate = explicit[1].trim().split(/\s+/).filter((w) => !NON_NAMES.has(w)).slice(0, 2).join(' ');
      if (candidate.length >= 2) return candidate;
    }
    const iAm = text.match(/(?:^|[.,!?\s])אני\s+([א-תa-zA-Z]{2,14})(?:\s|[.,!?]|$)/);
    if (iAm && !NON_NAMES.has(iAm[1]) && !hasDomainSignal(iAm[1])) {
      return iAm[1].trim();
    }
    if (
      allowBareName &&
      isLikelyNameInput(text) &&
      !PURE_GREETING_RE.test(text) &&
      !PURE_THANKS_RE.test(text) &&
      !PURE_BYE_RE.test(text) &&
      !GREETING_META_RE.test(text) &&
      !CONTEXT_FOLLOWUP_RE.test(text) &&
      !hasDomainSignal(text)
    ) {
      const words = text.replace(/[.,!?"׳'״]/g, '').trim().split(/\s+/);
      if (!words.some((w) => NON_NAMES.has(w))) return words.join(' ');
    }
    return null;
  }

  function extractActivity(text) {
    // Do not confuse workout timing questions ("לפני אימון" / "אחרי אימון") with activity level updates
    if (/לפני\s*אימון|אחרי\s*אימון|סביב\s*אימון/.test(text) && !/\d+\s*(?:פעמים|אימונים)|יושבני|מתונה|גבוהה/.test(text)) {
      return null;
    }
    const freqMatch = text.match(/(\d+)\s*(?:–|-|עד)?\s*(\d+)?\s*(?:פעמים|אימונים|ימים)\s*(?:בשבוע|לשבוע)?/);
    if (freqMatch) {
      const n = freqMatch[2] ? (Number(freqMatch[1]) + Number(freqMatch[2])) / 2 : Number(freqMatch[1]);
      if (n <= 1) return 'low';
      if (n <= 4) return 'moderate';
      return 'high';
    }
    if (/יושבני|לא\s*מתאמ(?:ן|נת|נים)|בלי\s*ספורט|ללא\s*ספורט|בקושי\s*(מתאמ(?:ן|נת|נים)|זז)|עבודה\s*משרדית|רק\s*משרד|רמת\s*פעילות\s*נמוכה|פעילות\s*נמוכה|כמעט\s*בלי|אפס\s*אימונים|0\s*אימונים|פעם\s*(אחת\s*)?בשבוע/.test(text)) {
      return 'low';
    }
    if (/גבוהה|אינטנסיב|כל\s*יום|יומיומי|ספורטאי|עבודה\s*פיזית|קרוספיט|מרתון|הרבה\s*ספורט|פעמיים\s*ביום|חמש|שש|שבע/.test(text)) {
      return 'high';
    }
    if (/מתונה|בינונית|חדר\s*כושר|ריצה|(?:^|\s)רץ(?:\s|$|[.,!?])|(?:^|\s)רצה(?:\s|$|[.,!?])|הליכ(ה|ות)|פילאטיס|שחייה|שחיה|יוגה|אופניים|כדורגל|כדורסל|טניס|אימוני\s*כוח|פעמיים|שלוש|ארבע|מתאמן|מתאמנת/.test(text)) {
      return 'moderate';
    }
    return null;
  }

  function extractGoal(text) {
    if (/חיטוב|ירידה|לרדת|הרזיה|להרזות|דיאטה|להוריד\s*(משקל|שומן|קילו)|גרעון|גירעון/.test(text)) return 'cut';
    if (/מסה|עלייה|לעלות|שריר|להתנפח|עודף\s*קלורי/.test(text)) return 'bulk';
    if (/שמירה|לשמור|תחזוקה|לאזן|איזון\s*קלורי/.test(text)) return 'maintain';
    return null;
  }

  function extractTier(text) {
    if (/חסכוני|280|עד\s*300|בסיסי|זול\s*יותר\s*בסל|להוזיל\s*תקציב|עבור\s*לתקציב\s*חסכוני/.test(text)) return 'saver';
    if (/חופשי|פרימיום|520|500|ללא\s*הגבלת\s*תקציב|תקציב\s*גבוה|אורגני/.test(text)) return 'free';
    if (/מאוזן|380|עד\s*400|סטנדרט|תקציב\s*בינוני|תקציב\s*רגיל/.test(text)) return 'balanced';
    return null;
  }

  function extractMetrics(text) {
    const out = {};
    if (/אישה|נקבה|בחורה|(?:^|\s)בת\s+\d{2}(?:\s|$|[.,!?])/.test(text)) out.sex = 'female';
    else if (/גבר|זכר|בחור|(?:^|\s)בן\s+\d{2}(?:\s|$|[.,!?])/.test(text)) out.sex = 'male';

    const ageM = text.match(/(?:גיל|בן|בת)\s*[:\-]?\s*(\d{2})\b/) || text.match(/\b(\d{2})\s*(?:שנה|שנים)(?:\s|$|[.,!?])/);
    if (ageM) {
      const a = Number(ageM[1]);
      if (a >= 14 && a <= 90) out.age = a;
    }

    const heightCm = text.match(/(?:גובה|גבה)\s*[:\-]?\s*(\d{3})\b/) || text.match(/\b(1[4-9]\d|2[0-1]\d)\s*(?:ס["״׳]?מ|cm)(?:\s|$|[.,!?])/i);
    const heightM = text.match(/(?:גובה|גבה)?\s*(1\.\d{2}|2\.[01]\d)\b/);
    if (heightCm) out.height = Number(heightCm[1]);
    else if (heightM) out.height = Math.round(Number(heightM[1]) * 100);

    const weightM = text.match(/(?:משקל|שוקל|שוקלת)\s*[:\-]?\s*(\d{2,3}(?:\.\d+)?)\b/) || text.match(/\b(\d{2,3}(?:\.\d+)?)\s*(?:ק["״׳]?ג|קילו|kg)(?:\s|$|[.,!?])/i);
    if (weightM) {
      const w = Number(weightM[1]);
      if (w >= 38 && w <= 180) out.weight = Math.round(w);
    }

    if (out.age === undefined && out.height === undefined && out.weight === undefined) {
      const nums = (text.match(/\b\d{2,3}\b/g) || []).map(Number).filter((n) => ![280, 380, 520].includes(n));
      if (nums.length >= 2) {
        const hIdx = nums.findIndex((n) => n >= 145 && n <= 215);
        if (hIdx !== -1) {
          out.height = nums[hIdx];
          const rest = nums.filter((_, i) => i !== hIdx);
          if (rest.length >= 2) {
            const sorted = rest.slice(0, 2);
            if (sorted[0] >= 16 && sorted[0] <= 80 && sorted[1] >= 40 && sorted[1] <= 160) {
              out.age = sorted[0];
              out.weight = sorted[1];
            }
          } else if (rest.length === 1 && rest[0] >= 40 && rest[0] <= 160) {
            out.weight = rest[0];
          }
        }
      }
    }
    return out;
  }

  function extractRestrictionsAndDislikes(text) {
    const addRestrictions = [];
    const removeRestrictions = [];
    let clearRestrictions = false;

    if (/בלי\s*הגבלות|ללא\s*הגבלות|אוכל\s*הכל|אוכלת\s*הכל|אין\s*הגבלות/.test(text)) {
      clearRestrictions = true;
    }
    if (/לא\s*כשר|בלי\s*כשרות/.test(text)) removeRestrictions.push('כשר');
    else if (/כשר|כשרות/.test(text)) addRestrictions.push('כשר');

    if (/טבעוני|טבעונית/.test(text)) addRestrictions.push('טבעוני');
    if (/צמחוני|צמחונית/.test(text)) addRestrictions.push('צמחוני');
    if (/ללא\s*גלוטן|בלי\s*גלוטן|צליאק/.test(text)) addRestrictions.push('ללא גלוטן');
    if (/ללא\s*לקטוז|בלי\s*לקטוז|ללא\s*חלב|בלי\s*חלב/.test(text)) addRestrictions.push('ללא לקטוז');

    const dislikes = [];
    if (/לא\s*אוהב|שונא|שנוא|בלי\s+|ללא\s+|אל\s*תשימי|להוריד\s+|לא\s*אוכל/.test(text)) {
      KNOWN_DISLIKES.forEach((item) => {
        if (item.re.test(text)) dislikes.push(item.key);
      });
    }
    return { addRestrictions, removeRestrictions, clearRestrictions, dislikes };
  }

  function extractSlot(text) {
    if (/עוגן\s*1|עוגן\s*ראשון|ארוחת\s*עוגן\s*ראשונה/.test(text)) return 'anchor1';
    if (/עוגן\s*2|עוגן\s*שני|ארוחת\s*עוגן\s*שנייה/.test(text)) return 'anchor2';
    if (/מהירה\s*1|ארוחת\s*ערב\s*1|ערב\s*ראשונה/.test(text)) return 'quick1';
    if (/מהירה\s*2|ארוחת\s*ערב\s*2|ערב\s*שנייה/.test(text)) return 'quick2';
    if (/בוקר|ארוחת\s*בוקר/.test(text)) return 'breakfast';
    if (/גיבוי|מזווה|שבת/.test(text)) return 'backup';
    if (/עוגן|צהריים/.test(text)) return 'anchor1';
    if (/ערב|מהירה/.test(text)) return 'quick1';
    return null;
  }

  function findMentionedDish(text) {
    if (!D || !D.DISHES) return null;
    const clean = String(text || '').trim();
    const menu = SS ? SS.currentMenu() : {};
    // Prefer dishes currently in user's menu, then full catalog
    const allIds = Object.keys(D.DISHES);
    const activeIds = Object.values(menu).filter(Boolean);
    const ordered = activeIds.concat(allIds.filter((id) => !activeIds.includes(id)));
    for (const id of ordered) {
      const d = D.DISHES[id];
      const nameParts = d.name.split(/[,،\s]+/).filter((w) => w.length >= 3);
      if (clean.includes(d.name)) return { dishId: id, slot: Object.keys(menu).find((s) => menu[s] === id) || null };
      const hits = nameParts.filter((w) => clean.includes(w));
      if (hits.length >= 2) return { dishId: id, slot: Object.keys(menu).find((s) => menu[s] === id) || null };
    }
    // Single distinctive dish keyword (e.g. "שקשוקה", "שווארמה", "טורטייה", "אנטריקוט", "סלמון", "קציצות")
    const distinctive = ['שקשוקה', 'שווארמה', 'טורטייה', 'טורטיה', 'אנטריקוט', 'סלמון', 'קציצות', 'נודלס', 'שיבולת שועל', 'טוסט', 'קינואה', 'צ׳ילי', 'מרק'];
    for (const kw of distinctive) {
      if (clean.includes(kw)) {
        const matchId = ordered.find((id) => D.DISHES[id].name.includes(kw));
        if (matchId) return { dishId: matchId, slot: Object.keys(menu).find((s) => menu[s] === matchId) || null };
      }
    }
    return null;
  }

  function extractEntities(text, allowBareName) {
    const metrics = extractMetrics(text);
    const diet = extractRestrictionsAndDislikes(text);
    return {
      name: extractName(text, allowBareName),
      activity: extractActivity(text),
      goal: extractGoal(text),
      tier: extractTier(text),
      sex: metrics.sex || null,
      age: metrics.age || null,
      height: metrics.height || null,
      weight: metrics.weight || null,
      restrictions: diet,
      slot: extractSlot(text)
    };
  }

  // =========================================================================
  // 3. STATE PERSISTENCE, UNDO & ACCESSIBILITY PREFERENCES
  // =========================================================================
  const INTAKE_ORDER = ['ask_name', 'ask_activity', 'ask_goal', 'ask_metrics', 'ask_budget', 'ask_restrictions'];

  const DEFAULT_SESSION = () => ({
    step: 'idle',
    messages: [],
    open: false,
    nudgeDismissed: false,
    context: {
      lastSlot: null,
      lastDishId: null,
      lastIntent: null,
      undoStack: []
    }
  });

  function prefersReducedMotionDefault() {
    try {
      return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) { return false; }
  }

  const DEFAULT_A11Y = () => ({
    scale: 1,                  // 1 | 1.15 | 1.3 | 1.45
    theme: 'auto',             // 'auto' | 'default' | 'dark' | 'high-contrast'
    readableSpacing: false,
    reducedMotion: prefersReducedMotionDefault(),
    largeTargets: false,
    focusHighlight: false,
    autoSpeak: false,
    speechRate: 1.0,           // 0.85 | 1 | 1.2
    wide: false
  });

  const VALID_SCALES = [1, 1.15, 1.3, 1.45];
  const VALID_THEMES = ['auto', 'default', 'dark', 'high-contrast'];
  const VALID_RATES = [0.85, 1, 1.2];

  function sanitizeA11y(raw) {
    const base = DEFAULT_A11Y();
    if (!raw || typeof raw !== 'object') return base;
    const scale = VALID_SCALES.includes(Number(raw.scale)) ? Number(raw.scale) : base.scale;
    const theme = VALID_THEMES.includes(raw.theme) ? raw.theme : base.theme;
    const speechRate = VALID_RATES.includes(Number(raw.speechRate)) ? Number(raw.speechRate) : base.speechRate;
    return {
      scale,
      theme,
      readableSpacing: !!raw.readableSpacing,
      reducedMotion: raw.reducedMotion !== undefined ? !!raw.reducedMotion : base.reducedMotion,
      largeTargets: !!raw.largeTargets,
      focusHighlight: !!raw.focusHighlight,
      autoSpeak: !!raw.autoSpeak,
      speechRate,
      wide: !!raw.wide
    };
  }

  let a11yState = null;

  function getA11y() {
    if (!a11yState) {
      const saved = SS && SS.loadOrnaA11y ? SS.loadOrnaA11y() : null;
      a11yState = sanitizeA11y(saved);
    }
    return Object.assign({}, a11yState);
  }

  function setA11y(patch, announceText) {
    a11yState = sanitizeA11y(Object.assign({}, getA11y(), patch || {}));
    if (SS && SS.saveOrnaA11y) SS.saveOrnaA11y(a11yState);
    applyA11yToDOM();
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('shelfsense:theme', () => {
        if (getA11y().theme === 'auto') applyA11yToDOM();
      });
    }
    if (announceText) announceSR(announceText);
    return Object.assign({}, a11yState);
  }

  function resetA11y() {
    a11yState = DEFAULT_A11Y();
    if (SS && SS.saveOrnaA11y) SS.saveOrnaA11y(a11yState);
    applyA11yToDOM();
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('shelfsense:theme', () => {
        if (getA11y().theme === 'auto') applyA11yToDOM();
      });
    }
    announceSR('הגדרות הנגישות של אורנה אופסו לברירת המחדל');
    return Object.assign({}, a11yState);
  }

  function loadSession() {
    const saved = SS && SS.loadOrna ? SS.loadOrna() : null;
    if (!saved || !Array.isArray(saved.messages)) return DEFAULT_SESSION();
    const merged = Object.assign(DEFAULT_SESSION(), saved);
    merged.context = Object.assign(DEFAULT_SESSION().context, saved.context || {});
    if (!Array.isArray(merged.context.undoStack)) merged.context.undoStack = [];
    return merged;
  }

  function saveSession(sess) {
    const copy = Object.assign({}, sess, {
      messages: (sess.messages || []).slice(-45),
      context: Object.assign({}, sess.context || {}, {
        undoStack: ((sess.context && sess.context.undoStack) || []).slice(-5)
      })
    });
    if (SS && SS.saveOrna) SS.saveOrna(copy);
  }

  function ensureContext(sess) {
    if (!sess.context) sess.context = DEFAULT_SESSION().context;
    if (!Array.isArray(sess.context.undoStack)) sess.context.undoStack = [];
    return sess.context;
  }

  function pushUndo(sess, label) {
    if (!sess || !SS) return;
    const ctx = ensureContext(sess);
    ctx.undoStack.push({
      label: label || 'שינוי קודם',
      profile: SS.loadProfile(),
      menu: SS.loadMenu(),
      cart: SS.loadCart ? SS.loadCart() : null
    });
    if (ctx.undoStack.length > 5) ctx.undoStack.shift();
  }

  function executeUndo(sess) {
    const ctx = ensureContext(sess);
    if (!ctx.undoStack.length) {
      return {
        role: 'orna',
        text: 'אין כרגע שינוי קודם לבטל. אם תרצה לעדכן את התפריט או להחליף מנה — אני כאן 😊',
        chips: ['הצג את התפריט שלי', 'החלף מנה בתפריט']
      };
    }
    const prev = ctx.undoStack.pop();
    SS.saveProfile(prev.profile);
    SS.saveMenu(prev.menu);
    if (prev.cart && SS.saveCart) SS.saveCart(prev.cart);
    SS.apply();
    return {
      role: 'orna',
      text: `ביטלתי את השינוי האחרון (${prev.label}) והחזרתי את הפרופיל והתפריט למצב הקודם ✅`,
      card: { type: 'menu', data: buildMenuCardPayload() },
      chips: ['החלף מנה בתפריט', 'הצג את התפריט שלי']
    };
  }

  function applyProfilePatch(patch, resetInvalidSwaps, sess, undoLabel) {
    if (sess) pushUndo(sess, undoLabel || 'עדכון פרופיל');
    const current = SS.loadProfile();
    const next = Object.assign({}, current, patch);
    const m = SS.calcMacros(next);
    next.calories = m.calories;
    next.protein = m.protein;
    next.carbs = m.carbs;
    next.fat = m.fat;
    SS.saveProfile(next);
    if (resetInvalidSwaps && D) {
      const cleaned = {};
      const overrides = SS.loadMenu();
      const built = D.buildMenu(next, overrides);
      Object.keys(overrides).forEach((slot) => {
        if (built[slot] === overrides[slot]) cleaned[slot] = overrides[slot];
      });
      SS.saveMenu(cleaned);
    }
    SS.apply();
    return { profile: next, macros: m };
  }

  function buildMenuCardPayload() {
    const p = SS.loadProfile();
    const menu = SS.currentMenu();
    const cart = SS.currentCart();
    const tier = SS.TIERS[p.tier] || SS.TIERS.balanced;
    const goal = SS.GOALS[p.goal] || SS.GOALS.cut;
    const act = SS.ACTIVITY[p.activity] || SS.ACTIVITY.moderate;
    const slots = Object.keys(D.SLOTS).map((slot) => {
      const id = menu[slot];
      const dish = id ? D.dishFor(id, p) : null;
      return {
        slot,
        label: D.SLOTS[slot].label,
        servings: D.SLOTS[slot].servings,
        dishId: id,
        name: dish ? dish.name : 'אין מנה מתאימה להגבלות הנוכחיות',
        kcal: dish ? dish.kcal : 0,
        protein: dish ? dish.protein : 0,
        prep: dish ? dish.prep : 0
      };
    });
    return {
      userName: p.name || '',
      goalLabel: goal.label,
      activityLabel: act.label,
      tierLabel: tier.label,
      budget: tier.budget,
      calories: p.calories,
      protein: p.protein,
      carbs: p.carbs,
      fat: p.fat,
      cartTotal: cart ? cart.total : 0,
      store: cart ? cart.store : 'רמי לוי',
      slots
    };
  }

  function buildDishDetailPayload(dishId, slot) {
    const d = D.dishFor(dishId, SS.loadProfile());
    if (!d) return null;
    const fresh = [];
    const pantry = [];
    d.ing.forEach(([pid, q]) => {
      const prod = D.PRODUCTS[pid];
      if (!prod) return;
      const item = { name: prod.name, amount: q ? D.fmtAmount(pid, q) : 'לפי הטעם' };
      if (prod.cat === 'fresh') fresh.push(item);
      else pantry.push(item);
    });
    return {
      dishId,
      slot: slot || null,
      slotLabel: slot && D.SLOTS[slot] ? D.SLOTS[slot].label : null,
      name: d.name,
      desc: d.changes.length ? d.desc + ' (הותאם: ' + d.changes.join(' · ') + ')' : d.desc,
      kcal: d.kcal,
      protein: d.protein,
      carbs: d.carbs,
      fat: d.fat,
      prep: d.prep,
      fresh,
      pantry
    };
  }

  // =========================================================================
  // 4. CONVERSATION ENGINE (processMessage)
  // =========================================================================
  function greetingPrefix(p) {
    return p.name ? `${p.name}, ` : '';
  }

  function pickVariant(sess, list) {
    const idx = ((sess && sess.messages ? sess.messages.length : 0)) % list.length;
    return list[idx];
  }

  function stepReminderText(step, p) {
    if (step === 'ask_name') return 'איך קוראים לך, כדי שאוכל להתאים לך את התפריט?';
    if (step === 'ask_activity') return 'כדי שנמשיך — ספר/י לי בקצרה על רמת הפעילות והאימונים שלך בשבוע, או בחר/י מהכרטיס.';
    if (step === 'ask_goal') return 'כדי שנמשיך — מה המטרה העיקרית שלך כרגע (חיטוב, שמירה או מסה)?';
    if (step === 'ask_metrics') return 'כדי שנדייק את הקלוריות — עדכן/י את הנתונים הפיזיים (מין, גיל, גובה ומשקל) או השאר/י את הקיימים.';
    if (step === 'ask_budget') return 'באיזה תקציב שבועי לסופר נבנה את התפריט (חסכוני ₪280, מאוזן ₪380 או חופשי ₪520)?';
    if (step === 'ask_restrictions') return 'שלב אחרון — סמן/י הגבלות תזונה ורכיבים שפחות מתאימים לך, ונבנה את התפריט.';
    return p.name
      ? 'במה נתמקד היום בתפריט שלך? אפשר לשאול על כל ארוחה, להחליף מנה, לעדכן פעילות או לקבל טיפים לתזונה.'
      : 'במה נוכל להתקדם היום בתפריט שלך?';
  }

  function stepReminderChips(step) {
    if (step === 'ask_activity') return ['יושבני (0–1 אימונים)', 'פעילות מתונה (2–4 אימונים)', 'פעילות גבוהה (5+ אימונים)'];
    if (step === 'ask_goal') return ['חיטוב וירידה במשקל', 'שמירה על המשקל', 'עלייה במסה'];
    if (step === 'ask_metrics') return ['להשאיר את הנתונים הקיימים'];
    if (step === 'ask_budget') return ['חסכוני (₪280)', 'מאוזן (₪380)', 'חופשי (₪520)'];
    if (step === 'ask_restrictions') return ['כשר (בשר וחלב בנפרד) — תבני תפריט', 'צמחוני — תבני תפריט', 'ללא הגבלות — תבני תפריט'];
    if (step === 'ask_name') return ['בוא נבנה תפריט אישי', 'הצג את התפריט שלי'];
    return ['בוא נבנה תפריט אישי', 'החלף מנה בתפריט', 'הצג את התפריט שלי', 'מה לאכול אחרי אימון?'];
  }

  function buildGreetingReply(text, sess) {
    const p = SS.loadProfile();
    const who = p.name ? ` ${p.name}` : '';
    let opener;
    if (/בוקר\s*טוב/.test(text)) opener = `בוקר טוב${who}! ☀️`;
    else if (/צהריים\s*טובים/.test(text)) opener = `צהריים טובים${who}! 😊`;
    else if (/ערב\s*טוב/.test(text)) opener = `ערב טוב${who}! 🌙`;
    else if (/שבוע\s*טוב/.test(text)) opener = `שבוע טוב${who}! 🌱`;
    else if (/שבת\s*שלום/.test(text)) opener = `שבת שלום${who}! 😊`;
    else if (/מה\s*(נשמע|קורה|שלומך)/.test(text)) {
      opener = pickVariant(sess, [
        `היי${who}! אצלי מצוין, תודה ששאלת 😊`,
        `שלום${who}! הכל מעולה אצלי, תודה 😊`
      ]);
    } else if (/שלום/.test(text)) {
      opener = pickVariant(sess, [
        `שלום${who}! איזה כיף שכתבת 😊`,
        `שלום וברכה${who}! 😊`
      ]);
    } else {
      opener = pickVariant(sess, [
        `היי${who}! שמחה שאתה כאן 😊`,
        `אהלן${who}! 🥗`
      ]);
    }
    const nextStep = sess.step && sess.step !== 'idle' ? sess.step : (p.name ? 'ready' : 'ask_name');
    if (!p.name && nextStep === 'ask_name') sess.step = 'ask_name';
    return {
      role: 'orna',
      text: `${opener}\n${stepReminderText(nextStep, p)}`,
      chips: stepReminderChips(nextStep)
    };
  }

  function buildThanksReply(text, sess) {
    const p = SS.loadProfile();
    const who = p.name ? ` ${p.name}` : '';
    const warmAck = /אלופה|תותחית|אין\s*עלייך|כל\s*הכבוד/.test(text)
      ? `איזה כיף לשמוע${who}, תודה! 🥰`
      : pickVariant(sess, [
          `בכיף גדול${who}! 😊 שמחה שיכולתי לעזור.`,
          `בשמחה רבה${who}! 💚 תמיד כאן בשביל התפריט שלך.`,
          `על לא דבר${who}! 🥗 שמחה שזה מדויק לך.`
        ]);
    const inIntake = INTAKE_ORDER.includes(sess.step);
    const tail = inIntake
      ? `כשתרצה שנמשיך: ${stepReminderText(sess.step, p)}`
      : 'אם תרצה להחליף מנה, לבדוק מצרכים, לשנות פעילות או לשאול משהו על התזונה — אני כאן.';
    return {
      role: 'orna',
      text: `${warmAck}\n${tail}`,
      chips: inIntake ? stepReminderChips(sess.step) : ['הצג את התפריט שלי', 'החלף מנה בתפריט']
    };
  }

  function buildByeReply(text) {
    const p = SS.loadProfile();
    const who = p.name ? ` ${p.name}` : '';
    const bye = /לילה\s*טוב/.test(text)
      ? `לילה טוב${who}! 🌙 מנוחה טובה חשובה לא פחות מהתזונה. אני כאן כשתרצה להתאים את התפריט.`
      : `להתראות${who}! שיהיה המשך יום מעולה ובתיאבון 🥗 אם תצטרך משהו בתפריט — רק תכתוב לי.`;
    return {
      role: 'orna',
      text: bye,
      chips: ['הצג את התפריט שלי', 'בוא נבנה תפריט אישי']
    };
  }

  function makeWelcomeMessage() {
    const p = SS.loadProfile();
    const knownName = p.name && p.name.trim();
    if (knownName) {
      return {
        role: 'orna',
        text: `היי ${knownName}! טוב לראות אותך 😊 אני אורנה, התזונאית האישית שלך ב-ShelfSense 🥗\nכרגע הפרופיל שלך עומד על **${SS.GOALS[p.goal].label}** (${SS.num(p.calories)} קק״ל, ${p.protein}ג׳ חלבון) ברמת פעילות **${SS.ACTIVITY[p.activity].label}**.\nאפשר לדבר איתי בחופשיות על התפריט, לבקש החלפת מנה, לבדוק מצרכים או להתייעץ על תזונה ואימונים:`,
        chips: ['בוא נבנה תפריט מחדש', 'הצג את התפריט שלי', 'החלף מנה בתפריט', 'מה לאכול אחרי אימון?']
      };
    }
    return {
      role: 'orna',
      text: 'שלום! נעים מאוד, אני אורנה — התזונאית האישית שלך ב-ShelfSense 🥗\nאני כאן כדי להכיר אותך, להבין את רמת הפעילות והאימונים שלך, ולבנות לך תפריט שבועי שבאמת מתאים לשגרה ולתקציב שלך.\n\nאיך קוראים לך?',
      chips: ['בוא נבנה תפריט אישי', 'הצג את התפריט שלי', 'מה זה שיטת הלגו?']
    };
  }

  function nextIntakePrompt(sess, ackLines) {
    const p = SS.loadProfile();
    const ack = ackLines.filter(Boolean).join('\n');
    const prefix = ack ? ack + '\n\n' : '';
    const who = p.name ? `${p.name}, ` : '';

    if (sess.step === 'ask_name') {
      return {
        role: 'orna',
        text: `${prefix}איך קוראים לך? (אעדכן את השם שלך גם באפליקציה)`,
        chips: []
      };
    }
    if (sess.step === 'ask_activity') {
      return {
        role: 'orna',
        text: `${prefix}${who}כדי לחשב את הקלוריות והחלבון בצורה מדויקת — ספר/י לי על השבוע שלך או בחר/י רמת פעילות:`,
        card: { type: 'activity-picker', data: { current: p.activity } },
        chips: []
      };
    }
    if (sess.step === 'ask_goal') {
      return {
        role: 'orna',
        text: `${prefix}${who}מה המטרה התזונתית העיקרית שלך כרגע?`,
        chips: ['חיטוב וירידה במשקל', 'שמירה על המשקל', 'עלייה במסה ובניית שריר']
      };
    }
    if (sess.step === 'ask_metrics') {
      return {
        role: 'orna',
        text: `${prefix}עכשיו בוא נדייק את המדדים הפיזיים — אפשר לעדכן כאן למטה בכרטיס או לכתוב לי במשפט (למשל "גבר בן 29, 178 ס״מ, 80 ק״ג"):`,
        card: { type: 'metrics-form', data: { sex: p.sex, age: p.age, height: p.height, weight: p.weight, activity: p.activity, goal: p.goal } },
        chips: ['להשאיר את הנתונים הקיימים']
      };
    }
    if (sess.step === 'ask_budget' || sess.step === 'ask_restrictions') {
      sess.step = 'ask_restrictions';
      return {
        role: 'orna',
        text: `${prefix}שלב אחרון! בחר/י תקציב שבועי, העדפות תזונה ורכיבים שתרצה/י להוציא מהתפריט (או כתוב/כתבי לי חופשי):`,
        card: {
          type: 'prefs-picker',
          data: {
            tier: p.tier,
            restrictions: p.restrictions || [],
            dislikes: p.dislikes || []
          }
        },
        chips: ['כשר (בשר וחלב בנפרד) — תבני תפריט', 'ללא הגבלות — תבני תפריט']
      };
    }

    // Build and present the full interactive menu!
    sess.step = 'ready';
    applyProfilePatch({ completed: true }, true, sess, 'בניית תפריט אישי');
    const card = buildMenuCardPayload();
    return {
      role: 'orna',
      text: `${prefix}איזה יופי${p.name ? ' ' + p.name : ''}! בניתי ועדכנתי את התפריט השבועי שלך לפי רמת הפעילות (**${card.activityLabel}**) והיעדים שלך.\nאפשר ללחוץ ישירות על **"החלף"** או **"מתכון"** ליד כל ארוחה:`,
      card: { type: 'menu', data: card },
      chips: ['איך להוזיל את הסל?', 'כמה מים לשתות?', 'מה לאכול אחרי אימון?']
    };
  }

  function advanceStepFrom(currentStep, collected) {
    const order = ['ask_name', 'ask_activity', 'ask_goal', 'ask_metrics', 'ask_restrictions', 'build'];
    let idx = order.indexOf(currentStep === 'ask_budget' ? 'ask_restrictions' : currentStep);
    if (idx === -1) idx = 0;
    else idx += 1;
    while (idx < order.length - 1) {
      const s = order[idx];
      if (s === 'ask_name' && collected.name) { idx++; continue; }
      if (s === 'ask_activity' && collected.activity) { idx++; continue; }
      if (s === 'ask_goal' && collected.goal) { idx++; continue; }
      if (s === 'ask_metrics' && (collected.age || collected.height || collected.weight)) { idx++; continue; }
      break;
    }
    return order[idx];
  }

  function buildSwapResponse(slot, sess, sortPref) {
    const p = SS.loadProfile();
    const menu = SS.currentMenu();
    const ctx = ensureContext(sess);
    if (!slot) {
      ctx.lastIntent = 'swap_pick_slot';
      return {
        role: 'orna',
        text: 'איזו ארוחה בתפריט תרצה/י להחליף? אמצא חלופות מאותו פרופיל תקציב ששומרות על ±5% קלוריות ו-±10% חלבון:',
        chips: ['ארוחת עוגן 1', 'ארוחת עוגן 2', 'ארוחה מהירה 1', 'ארוחה מהירה 2', 'ארוחת בוקר', 'ארוחת גיבוי']
      };
    }
    ctx.lastSlot = slot;
    ctx.lastIntent = 'swap';
    const slotInfo = D.SLOTS[slot];
    const currentId = menu[slot];
    const currentDish = currentId ? D.DISHES[currentId] : null;
    if (currentId) ctx.lastDishId = currentId;

    let options = D.swapOptions(slot, p, currentId, menu, SS.loadCart());
    let sortNote = '';
    if (sortPref === 'fast') {
      options = options.slice().sort((a, b) => a.dish.prep - b.dish.prep);
      sortNote = ' (ממוין מהמהירה ביותר להכנה)';
    } else if (sortPref === 'cheap') {
      options = options.slice().sort((a, b) => a.costDiff - b.costDiff);
      sortNote = ' (ממוין מהמשתלמת ביותר לסל)';
    } else if (sortPref === 'protein') {
      options = options.slice().sort((a, b) => b.dish.protein - a.dish.protein);
      sortNote = ' (ממוין לפי הכי הרבה חלבון)';
    }

    if (!options.length) {
      return {
        role: 'orna',
        text: `עבור **${slotInfo.label}**${currentDish ? ` (${currentDish.name})` : ''} אין כרגע מנה חלופית נוספת במאגר שעומדת בטווח ±5% קלוריות ו-±10% חלבון עם ההגבלות והרכיבים השנואים שלך.\nאפשר לפתוח את כרטיס ההעדפות ולהגמיש רכיב שנוא, או להחליף ארוחה אחרת.`,
        chips: ['פתח העדפות ותקציב', 'החלף ארוחה אחרת', 'הצג את התפריט שלי']
      };
    }
    return {
      role: 'orna',
      text: `מצאתי ${options.length} חלופות מדויקות עבור **${slotInfo.label}**${currentDish ? ` (במקום ${currentDish.name})` : ''}${sortNote}. כל החלופות עומדות בחוקי ShelfSense (±5% קלוריות, ±10% חלבון):`,
      card: {
        type: 'swap',
        data: {
          slot,
          slotLabel: slotInfo.label,
          options: options.slice(0, 4).map((o) => ({
            id: o.id,
            name: o.dish.name,
            kcal: o.dish.kcal,
            protein: o.dish.protein,
            prep: o.dish.prep,
            kcalDiff: o.kcalDiff,
            proteinDiff: o.proteinDiff,
            costDiff: o.costDiff
          }))
        }
      },
      chips: ['משהו יותר מהיר', 'הצג את התפריט שלי']
    };
  }

  function tryNutritionQA(text, sess) {
    const p = SS.loadProfile();
    const who = greetingPrefix(p);
    const ctx = ensureContext(sess);

    // 1. Accessibility voice/text command
    if (/נגישות|תגדיל[י]?\s*(את\s*)?(הכתב|הטקסט|הגופן)|תקטינ[י]?\s*(את\s*)?(הכתב|הטקסט)|ניגודיות|מצב\s*כהה|הקראה\s*קולית/.test(text)) {
      if (/תגדיל/.test(text)) {
        const cur = getA11y().scale;
        const nextScale = VALID_SCALES[Math.min(VALID_SCALES.length - 1, VALID_SCALES.indexOf(cur) + 1)] || 1.15;
        setA11y({ scale: nextScale }, `גודל הטקסט של אורנה הוגדל ל-${Math.round(nextScale * 100)}%`);
        return {
          role: 'orna',
          text: `הגדלתי את גודל הכתב בחלון שלי ל-**${Math.round(nextScale * 100)}%** 🔎\nאפשר לשנות עוד אפשרויות (ניגודיות גבוהה, מצב כהה, הקראה קולית, ריווח וכפתורים מוגדלים) בכפתור הנגישות למעלה.`,
          openA11y: false,
          chips: ['פתח הגדרות נגישות', 'הצג את התפריט שלי']
        };
      }
      if (/תקטינ/.test(text)) {
        const cur = getA11y().scale;
        const nextScale = VALID_SCALES[Math.max(0, VALID_SCALES.indexOf(cur) - 1)] || 1;
        setA11y({ scale: nextScale }, `גודל הטקסט של אורנה הוקטן ל-${Math.round(nextScale * 100)}%`);
        return {
          role: 'orna',
          text: `הקטנתי את הכתב בחלון שלי ל-**${Math.round(nextScale * 100)}%** ✅`,
          chips: ['פתח הגדרות נגישות', 'הצג את התפריט שלי']
        };
      }
      return {
        role: 'orna',
        text: 'פתחתי לך את **מרכז הנגישות של אורנה** ♿ — אפשר להתאים בו גודל טקסט, ניגודיות גבוהה, מצב כהה, ריווח קריא, הפחתת אנימציות, כפתורים מוגדלים והקראה קולית.',
        openA11y: true,
        chips: ['הצג את התפריט שלי']
      };
    }

    // 2. Water intake (personalized by weight + activity)
    if (/כמה\s*מים|שתייה|לשתות\s*מים|נוזלים/.test(text)) {
      const baseMl = Math.round((p.weight || 75) * 35);
      const actBonus = p.activity === 'high' ? 700 : p.activity === 'moderate' ? 400 : 0;
      const totalL = ((baseMl + actBonus) / 1000).toFixed(1);
      ctx.lastIntent = 'water';
      return {
        role: 'orna',
        text: `${who}לפי המשקל שלך (**${p.weight} ק״ג**) ורמת הפעילות (**${SS.ACTIVITY[p.activity].label}**), ההמלצה האישית שלך היא סביב **${totalL} ליטר מים ביום** 💧\n• טיפ מעשי: כוס מים מיד כשקמים, בקבוק ליד שולחן העבודה, וכוס לפני כל ארוחה — זה עוזר גם לשובע ולאנרגיה.`,
        chips: ['מה לאכול לפני אימון?', 'אני רעב בערב', 'הצג את התפריט שלי']
      };
    }

    // 3. Before / after workout nutrition
    if (/לפני\s*אימון|אחרי\s*אימון|סביב\s*אימון|אימון\s*בבוקר|אימון\s*בערב/.test(text)) {
      const menu = SS.currentMenu();
      const quickDish = menu.quick2 && D.DISHES[menu.quick2] ? D.DISHES[menu.quick2].name : 'ארוחה מהירה עשירה בחלבון';
      const bfastDish = menu.breakfast && D.DISHES[menu.breakfast] ? D.DISHES[menu.breakfast].name : 'ארוחת הבוקר שלך';
      ctx.lastIntent = 'workout_nutrition';
      return {
        role: 'orna',
        text: `${who}תזמון אוכל סביב אימון לפי יעד ה-**${SS.GOALS[p.goal].label}** שלך (${p.protein}ג׳ חלבון ליום) 💪:\n• **שעה–שעתיים לפני אימון:** פחמימה קלה לעיכול + מעט חלבון (למשל **${bfastDish}** או בננה + יוגורט חלבון).\n• **עד שעתיים אחרי אימון:** ארוחה מלאה עם 30–50ג׳ חלבון ופחמימה להתאוששות (למשל **${quickDish}** או אחת מארוחות העוגן שלך).\n• אין חובה לשייק מיד בסוף האימון — העיקר להגיע לסך החלבון היומי (**${p.protein}ג׳**).`,
        chips: ['כמה מים לשתות?', 'איך חושב המאקרו שלי?', 'הצג את התפריט שלי']
      };
    }

    // 4. Evening hunger / sweet cravings / satiety
    if (/רעב|רעבה|מתוק|נשנוש|חשק\s*למתוק|שובע|לא\s*משביע/.test(text)) {
      const menu = SS.currentMenu();
      const backup = menu.backup && D.DISHES[menu.backup] ? D.DISHES[menu.backup].name : 'ארוחת הגיבוי מהמזווה';
      ctx.lastIntent = 'satiety';
      return {
        role: 'orna',
        text: `${who}רעב בערב או חשק למתוק זו אחת הנקודות הכי נפוצות, ואפשר לפתור אותה בלי לשבור את התפריט 😊:\n1. **בדוק/בדקי שתיית מים:** הרבה פעמים צמא מרגיש כמו רעב קל.\n2. **תזמון חלבון:** הקפד/י לא לדלג על ארוחת הצהריים (ארוחת העוגן) כדי לא להגיע מורעב/ת לערב.\n3. **נפח ושובע:** הוסף/י ירקות חתוכים (מלפפון, עגבנייה, פלפל) ליד הארוחה המהירה — כמעט ללא קלוריות והמון שובע.\n4. **ערב עמוס?** תמיד יש לך בתפריט את **${backup}** מהמזווה.`,
        chips: ['החלף ארוחת ערב', 'הצג את התפריט שלי', 'עדכן מטרה לשמירה']
      };
    }

    // 5. Eating out / events / off-plan day
    if (/מסעדה|אוכל\s*בחוץ|אכילה\s*בחוץ|אירוע|חריגה|חרגתי|שברתי\s*דיאטה|פיצה|המבורגר/.test(text)) {
      ctx.lastIntent = 'eating_out';
      return {
        role: 'orna',
        text: `${who}ארוחה אחת בחוץ או אירוע ממש לא הורסים שבוע שלם 💚 הגישה הכי נכונה:\n• **לא מקזזים בהרעבה למחרת** — פשוט חוזרים כרגיל לארוחת הבוקר ולארוחות העוגן.\n• **במסעדה:** נסה/י לבחור מנת חלבון ברורה (עוף/דג/טופו/בקר) עם תוספת וירקות בצד, ותיהנה/י בכיף!\n• **בסל השבועי:** אפשר לסמן מוצר כ"יש לי בבית" אם אכלת בחוץ ונשארה מנה במקרר.`,
        chips: ['הצג את התפריט שלי', 'מה יש לי בסל?']
      };
    }

    // 6. How macros / calories / protein were calculated
    if (/איך\s*חושב|איך\s*חישבת|חישוב\s*(ה)?מאקרו|למה\s*\d+\s*קלור|כמה\s*חלבון\s*אני\s*צרי/.test(text)) {
      const m = SS.calcMacros(p);
      const act = SS.ACTIVITY[p.activity];
      const goal = SS.GOALS[p.goal];
      ctx.lastIntent = 'macro_explain';
      return {
        role: 'orna',
        text: `${who}כך חישבתי את היעד היומי שלך בשקיפות מלאה 📊:\n• **הוצאה יומית (TDEE):** ${SS.num(m.tdee)} קק״ל (לפי משקל ${p.weight} ק״ג, גובה ${p.height} ס״מ, גיל ${p.age} ופקטור פעילות ${act.label} ×${act.factor}).\n• **התאמת מטרה (${goal.label}):** ${m.delta < 0 ? `גרעון מתון של ${Math.abs(m.delta)} קק״ל` : m.delta > 0 ? `עודף מבוקר של ${m.delta} קק״ל` : 'איזון קלורי מלא'} ← **${SS.num(m.calories)} קק״ל ליום**.\n• **חלבון:** ${m.proteinPerKg} ג׳ לכל ק״ג משקל גוף = **${m.protein}ג׳ חלבון**.\n• **שומן ופחמימה:** ${m.fat}ג׳ שומן בריא ו-${m.carbs}ג׳ פחמימות מורכבות.`,
        chips: ['עדכן נתונים פיזיים', 'עדכן רמת פעילות', 'הצג את התפריט שלי']
      };
    }

    // 7. Cart / supermarket comparison Q&A
    if (/מה\s*(יש|חסר)\s*(לי\s*)?בסל|כמה\s*עולה\s*הסל|רמי\s*לוי\s*או\s*שופרסל|השוואת\s*רשתות|שכבת\s*מזווה|למה\s*מזווה/.test(text)) {
      const cart = SS.currentCart();
      const tier = SS.TIERS[p.tier] || SS.TIERS.balanced;
      if (cart) {
        const rami = cart.chains['רמי לוי'];
        const shuf = cart.chains['שופרסל'];
        const cheaper = rami <= shuf ? 'רמי לוי' : 'שופרסל';
        const diff = Math.abs(rami - shuf);
        const top3 = cart.fresh.filter((l) => !l.removed).sort((a, b) => b.total - a.total).slice(0, 3)
          .map((l) => `${l.product.name} (${SS.money(l.total, 2)})`).join(', ');
        ctx.lastIntent = 'cart';
        return {
          role: 'orna',
          text: `${who}הנה תמונת הסל השבועי שלך 🛒:\n• **סה״כ בסל הפעיל (${cart.store}):** ${SS.money(cart.total, 2)} מתוך מסגרת ${SS.money(tier.budget)} (${cart.inCart.length} מוצרים, ${D.packsText(cart.packs)}).\n• **השוואת רשתות:** רמי לוי ${SS.money(rami, 2)} מול שופרסל ${SS.money(shuf, 2)} — **${cheaper}** חוסכת לך ${SS.money(diff, 2)}.\n• **המוצרים העיקריים:** ${top3 || 'סל ריק'}.\n• **שכבת מזווה:** ${cart.pantry.length} מוצרים עמידים (שמן זית, תבלינים, אורז וכו׳) מסומנים כ״קיים בבית״ כדי למנוע בזבוז.`,
          chips: ['איך להוזיל את הסל?', 'הצג את התפריט שלי']
        };
      }
    }

    // 8. Specific dish or meal-slot inquiry (e.g., "מה ארוחת הצהריים שלי?", "מה המצרכים של השקשוקה?", "כמה זמן לוקח להכין את זה?")
    const asksIngredientsOrTime = /מצרכים|מרכיבים|כמה\s*זמן|זמן\s*הכנה|מה\s*יש\s*ב|כמה\s*(קלוריות|חלבון)\s*ב|ספר[י]?\s*לי\s*על|איך\s*מכינים/.test(text);
    const asksSpecificMeal = /מה\s*(יש\s*(לי\s*)?|אוכלים\s*|ה)?(ב)?ארוחת\s*(בוקר|צהריים|ערב|עוגן|גיבוי)|מה\s*ארוחת\s*ה(בוקר|צהריים|ערב|גיבוי)|מה\s*אוכלים\s*(בבוקר|בצהריים|בערב)/.test(text);
    const mentionedDish = findMentionedDish(text);
    const slotInText = extractSlot(text);

    if ((asksIngredientsOrTime || asksSpecificMeal) && !/החלף|להחליף|תחליפ/.test(text)) {
      const menu = SS.currentMenu();
      let targetDishId = null;
      let targetSlot = null;

      if (mentionedDish) {
        targetDishId = mentionedDish.dishId;
        targetSlot = mentionedDish.slot;
      } else if (slotInText && menu[slotInText]) {
        targetSlot = slotInText;
        targetDishId = menu[slotInText];
      } else if (asksIngredientsOrTime && ctx.lastDishId && D.DISHES[ctx.lastDishId]) {
        targetDishId = ctx.lastDishId;
        targetSlot = ctx.lastSlot;
      } else if (asksIngredientsOrTime && ctx.lastSlot && menu[ctx.lastSlot]) {
        targetSlot = ctx.lastSlot;
        targetDishId = menu[ctx.lastSlot];
      }

      if (targetDishId) {
        ctx.lastDishId = targetDishId;
        if (targetSlot) ctx.lastSlot = targetSlot;
        ctx.lastIntent = 'dish_detail';
        const detail = buildDishDetailPayload(targetDishId, targetSlot);
        return {
          role: 'orna',
          text: `${who}הנה כל הפרטים על **${detail.name}**${detail.slotLabel ? ` (${detail.slotLabel})` : ''}:`,
          card: { type: 'dish-detail', data: detail },
          chips: targetSlot ? ['תחליפי את זה', 'משהו יותר מהיר', 'הצג את התפריט שלי'] : ['הצג את התפריט שלי']
        };
      }
    }

    return null;
  }

  function processMessage(rawText, sess) {
    const text = String(rawText || '').trim();
    const ctx = ensureContext(sess);
    const verdict = classifyTopic(text, sess);

    if (!verdict.allowed) {
      if (verdict.reason === 'medical') {
        return {
          role: 'orna',
          blocked: true,
          badge: 'מחוץ לגבולות ייעוץ תפריט',
          text: 'חשוב לי להיות כנה איתך: אני התזונאית של ShelfSense לתכנון תפריטים ולא רופאה או דיאטנית קלינית 🩺\nבשאלות על תרופות, בדיקות דם או מצב רפואי חשוב להתייעץ עם גורם רפואי מוסמך.\n\nאני כן כאן בשמחה כדי להבין את רמת הפעילות שלך ולבנות תפריט שבועי מאוזן ומותאם לתקציב. במה נמשיך?',
          chips: ['בוא נבנה תפריט אישי', 'הצג את התפריט שלי', 'עדכן רמת פעילות']
        };
      }
      const resumeChips = sess.step && sess.step !== 'idle' && sess.step !== 'ready'
        ? ['בוא נמשיך בבניית התפריט', 'הצג את התפריט שלי']
        : ['בוא נבנה תפריט אישי', 'החלף מנה בתפריט', 'עדכן רמת פעילות'];
      if (verdict.reason === 'small_talk') {
        return {
          role: 'orna',
          blocked: true,
          badge: 'ממוקדת בתזונה ותפריט',
          text: 'איזה נחמד ששאלת 😊 אבל אני כאן כתזונאית שלך ולא לשיחות חולין — אז בוא נשאיר את הפוקוס על התזונה והתפריט השבועי שלך.\nבמה נוכל להתקדם היום בתפריט?',
          chips: resumeChips
        };
      }
      return {
        role: 'orna',
        blocked: true,
        badge: 'נושא מחוץ לתחום התזונה',
        text: 'אני אורנה, התזונאית שלך ב-ShelfSense 🥗 אני ממוקדת רק בתזונה, פעילות גופנית ובניית התפריט השבועי שלך, כך שבנושא הזה לא אוכל לעזור.\nאשמח מאוד שנחזור לתפריט — איך אוכל לעזור לך עם הארוחות או הפעילות?',
        chips: resumeChips
      };
    }

    // Pure social messages (greetings, thanks, farewells) — warm & human, never drifting into small talk
    if (PURE_BYE_RE.test(text)) return buildByeReply(text);
    if (PURE_THANKS_RE.test(text)) return buildThanksReply(text, sess);
    if (PURE_GREETING_RE.test(text)) return buildGreetingReply(text, sess);

    // Undo last profile/menu change
    if (/בטל\s*(שינוי|החלפה)?|תחזיר[י]?\s*אחורה|להחזיר\s*אחורה|התחרטתי|\bundo\b/i.test(text)) {
      return executeUndo(sess);
    }

    // Step back inside guided intake
    if (/חזור\s*שלב|חזרה\s*שלב|שלב\s*קודם/.test(text) && INTAKE_ORDER.includes(sess.step)) {
      const idx = INTAKE_ORDER.indexOf(sess.step);
      if (idx > 0) {
        sess.step = INTAKE_ORDER[idx - 1];
        return nextIntakePrompt(sess, ['חזרנו שלב אחד אחורה 👇']);
      }
    }

    // Explicit open preferences & budget card
    if (/פתח\s*העדפות|עדכן\s*העדפות|שנה\s*העדפות|העדפות\s*ותקציב/.test(text)) {
      const p = SS.loadProfile();
      return {
        role: 'orna',
        text: 'הנה כרטיס התקציב וההעדפות שלך — אפשר להדליק/לכבות בלחיצה ולבנות מחדש את התפריט:',
        card: {
          type: 'prefs-picker',
          data: { tier: p.tier, restrictions: p.restrictions || [], dislikes: p.dislikes || [] }
        },
        chips: ['הצג את התפריט שלי']
      };
    }

    // Explicit open physical metrics form
    if (/עדכן\s*נתונים\s*פיזיים|עדכן\s*משקל\s*וגובה|שנה\s*מדדים/.test(text)) {
      const p = SS.loadProfile();
      sess.step = 'ask_metrics';
      return nextIntakePrompt(sess, []);
    }

    // Explicit restart / guided build triggers
    if (/בוא[י]?\s*נבנה\s*תפריט|בניית\s*תפריט|תפריט\s*(אישי|חדש|מחדש)|התחל\s*מחדש|תבני\s*לי\s*תפריט/.test(text) && !/תבני\s*תפריט$/.test(text)) {
      const p = SS.loadProfile();
      sess.step = p.name ? 'ask_activity' : 'ask_name';
      return nextIntakePrompt(sess, ['בשמחה! בוא נתאים לך תפריט שבועי מדויק בשיטת הלגו.']);
    }

    // Resume intake explicitly
    if (/נמשיך\s*בבניית\s*התפריט/.test(text) && sess.step !== 'idle' && sess.step !== 'ready') {
      return nextIntakePrompt(sess, ['ממשיכים מאיפה שעצרנו:']);
    }

    // Standalone "מה זה שיטת הלגו?"
    if (/שיטת\s*הלגו|מה\s*זה\s*לגו|איך\s*עובד\s*התפריט/.test(text)) {
      return {
        role: 'orna',
        text: 'שיטת הלגו של ShelfSense בנויה כדי לחסוך שעות במטבח ולמנוע בזבוז מזון:\n• **2 ארוחות עוגן** — מבשלים פעמיים בשבוע (למשל ראשון ושלישי), 3 מנות בכל פעם.\n• **2 ארוחות מהירות** — 10–15 דק׳ הכנה בערב.\n• **ארוחת בוקר קבועה** — עשירה בחלבון ומהירה.\n• **ארוחת גיבוי מהמזווה** — לערבים עמוסים, ממוצרים עמידים בלבד.\n\nרוצה שנתאים אותה לרמת הפעילות והיעדים שלך?',
        chips: ['בוא נבנה תפריט אישי', 'הצג את התפריט שלי']
      };
    }

    // Show current menu / macros / budget summary (unless user asked specifically how macros were calculated)
    if (!/איך\s*(חושב|חישבת)|חישוב\s*(ה)?מאקרו/.test(text) && /הצג\s*(את\s*)?התפריט|מה\s*התפריט\s*שלי|הסבר\s*על\s*התפריט|מה\s*היעד\s*שלי|מאקרו\s*שלי|כמה\s*(חלבון|קלוריות)\s*(יש\s*לי|ביום)/.test(text)) {
      const card = buildMenuCardPayload();
      ctx.lastIntent = 'menu';
      return {
        role: 'orna',
        text: `${greetingPrefix(SS.loadProfile())}הנה התפריט השבועי והיעדים שלך — אפשר ללחוץ על **"החלף"** או **"מתכון"** ליד כל ארוחה:`,
        card: { type: 'menu', data: card },
        chips: ['איך להוזיל את הסל?', 'עדכן רמת פעילות', 'מה לאכול אחרי אימון?']
      };
    }

    // How to save / lower cart cost
    if (/להוזיל|לחסוך\s*בסל|יקר\s*לי|חורג\s*מהתקציב/.test(text)) {
      const cart = SS.currentCart();
      const cheaper = cart && cart.chains['רמי לוי'] <= cart.chains['שופרסל'] ? 'רמי לוי' : 'שופרסל';
      const diff = cart ? Math.abs(cart.chains['רמי לוי'] - cart.chains['שופרסל']) : 0;
      return {
        role: 'orna',
        text: `כדי להוזיל את הסל השבועי בלי לפגוע בחלבון ובקלוריות:\n1. **מעבר לפרופיל חסכוני (₪280):** עובר למותגים פרטיים ולמקורות חלבון משתלמים (חזה עוף, ביצים, טונה, קוטג׳ וקטניות).\n2. **בחירת רשת משתלמת:** כרגע **${cheaper}** זולה יותר ב-${SS.money(diff, 2)} לאותו סל בדיוק.\n3. **סימון "יש לי בבית"** בסל הקניות למוצרים שכבר קיימים במקרר.\n\nרוצה שאעביר אותך לפרופיל תקציב חסכוני עכשיו?`,
        chips: ['עבור לתקציב חסכוני (₪280)', 'מה יש לי בסל?', 'הצג את התפריט שלי']
      };
    }

    // Progress / savings / weight trend Q&A backed by tracked Neon history
    if (/איך\s*(ה)?התקדמות|מה\s*(ה)?התקדמות|סיכום\s*התקדמות|כמה\s*חסכתי|חיסכון\s*מצטבר|מגמת\s*(ה)?משקל|היסטורי(ית|ת)\s*(ה)?(קניות|שקילות|סלים)|רצף\s*תקציב|מעקב\s*ההתקדמות/.test(text)) {
      const prog = readProgressSummary();
      const page = (location.pathname.split('/').pop() || '').toLowerCase();
      if (!prog || (!prog.weeksCount && prog.latestWeightKg == null)) {
        return {
          role: 'orna',
          text: `${greetingPrefix(SS.loadProfile())}עדיין לא תיעדת שבועות קניות או שקילות במעקב ההתקדמות 📊\nאפשר לשמור את השבוע הנוכחי או לטעון 6 שבועות לדוגמה כדי שאוכל לעקוב אחרי החיסכון, התקציב והמשקל שלך.`,
          card: { type: 'progress', data: { hasData: false, onProgressPage: page === 'progress.html' } },
          chips: ['הצג את התפריט שלי', 'מה יש לי בסל?']
        };
      }
      const lines = [];
      if (prog.weeksCount > 0) {
        lines.push(`• **שבועות מתועדים:** ${prog.weeksCount} (עמידה בתקציב: **${prog.withinBudgetRate}%**)`);
        lines.push(`• **חיסכון מצטבר מהשוואת רשתות:** **${SS.money(prog.totalChainSavings, 2)}** (ממוצע סל שבועי: ${SS.money(prog.avgWeeklySpent, 2)})`);
      }
      if (prog.latestWeightKg != null) {
        const d = Number(prog.weightDeltaKg) || 0;
        const sign = d > 0 ? '+' : '';
        lines.push(`• **משקל עדכני:** **${Number(prog.latestWeightKg).toFixed(1)} ק״ג** (שינוי מצטבר: **${sign}${d.toFixed(1)} ק״ג**)`);
      }
      return {
        role: 'orna',
        text: `${greetingPrefix(SS.loadProfile())}הנה תמונת ההתקדמות המעודכנת שלך ב-ShelfSense 📊:\n${lines.join('\n')}\n\nכל הכבוד על ההתמדה! אפשר לראות את הגרפים, התובנות והיעדים בדף המעקב:`,
        card: { type: 'progress', data: { hasData: true, onProgressPage: page === 'progress.html', summary: prog } },
        chips: ['איך להוזיל את הסל?', 'הצג את התפריט שלי']
      };
    }

    // Practical Nutrition / Dish / Cart / Accessibility Q&A
    const qaReply = tryNutritionQA(text, sess);
    if (qaReply) return qaReply;

    // Context-aware & filtered dish swap request
    const wantsSwap = /החלף|להחליף|החלפה|תחליפ|בא\s*לי\s*מנה\s*אחרת|מנה\s*חלופית|משהו\s*אחר(?:\s*במקום)?|משהו\s*(?:יותר\s*)?(?:מהיר|זול|קליל)|יותר\s*חלבון/.test(text);
    const contextualFollowupSwap = wantsSwap || (sess.step === 'ready' && extractSlot(text));
    if (contextualFollowupSwap && sess.step !== 'ask_name') {
      const explicitSlot = extractSlot(text);
      const targetSlot = explicitSlot || (wantsSwap ? ctx.lastSlot : null);
      const sortPref = /מהיר|קליל|קצר/.test(text) ? 'fast'
        : /זול|חסכוני/.test(text) ? 'cheap'
        : /יותר\s*חלבון|הרבה\s*חלבון/.test(text) ? 'protein' : null;
      return buildSwapResponse(targetSlot, sess, sortPref);
    }

    // Ask to update activity specifically
    if (/עדכן\s*רמת\s*פעילות|לשנות\s*רמת\s*פעילות/.test(text)) {
      sess.step = 'ask_activity';
      return nextIntakePrompt(sess, []);
    }

    // Extract any structured entities from the user's message (supports multi-detail natural sentences!)
    const allowBareName = sess.step === 'ask_name' || (sess.step === 'idle' && !SS.loadProfile().name);
    const entities = extractEntities(text, allowBareName);
    const acks = [];
    const patch = {};
    let touched = false;

    if (entities.name) {
      patch.name = entities.name;
      acks.push(`איזה כיף להכיר, ${entities.name}! 😊 שמרתי את השם שלך בפרופיל.`);
      touched = true;
    }
    if (entities.activity) {
      patch.activity = entities.activity;
      const actInfo = SS.ACTIVITY[entities.activity];
      const tips = {
        low: 'לקחתי בחשבון שגרה יושבנית (פקטור 1.2) — נתמקד במנות משביעות ועשירות בחלבון בלי עודף קלוריות.',
        moderate: 'יופי של קצב! רמת פעילות מתונה (פקטור 1.55) — נשלב פחמימות מורכבות לתמיכה באימונים וחלבון להתאוששות.',
        high: 'כל הכבוד על ההתמדה 💪 רמת פעילות גבוהה (פקטור 1.725) — נגדיל את התקציב הקלורי כדי לתמוך בהתאוששות ובביצועים.'
      };
      acks.push(`רשמתי לי רמת פעילות **${actInfo.label}**. ${tips[entities.activity]}`);
      touched = true;
    }
    if (entities.goal) {
      patch.goal = entities.goal;
      acks.push(`מטרה עודכנה ל**${SS.GOALS[entities.goal].label}**.`);
      touched = true;
    }
    if (entities.sex || entities.age || entities.height || entities.weight) {
      if (entities.sex) patch.sex = entities.sex;
      if (entities.age) patch.age = entities.age;
      if (entities.height) patch.height = entities.height;
      if (entities.weight) patch.weight = entities.weight;
      const parts = [];
      if (entities.age) parts.push(`גיל ${entities.age}`);
      if (entities.height) parts.push(`${entities.height} ס״מ`);
      if (entities.weight) parts.push(`${entities.weight} ק״ג`);
      if (parts.length) acks.push(`עדכנתי את הנתונים שלך (${parts.join(', ')}).`);
      touched = true;
    }
    if (entities.tier) {
      patch.tier = entities.tier;
      const t = SS.TIERS[entities.tier];
      acks.push(`פרופיל תקציב הוגדר ל**${t.label} (${SS.money(t.budget)} לשבוע)**.`);
      touched = true;
    }

    const rd = entities.restrictions;
    if (rd.clearRestrictions || rd.addRestrictions.length || rd.removeRestrictions.length || rd.dislikes.length) {
      const cur = SS.loadProfile();
      let nextRest = rd.clearRestrictions ? [] : (cur.restrictions || []).slice();
      rd.removeRestrictions.forEach((r) => { nextRest = nextRest.filter((x) => x !== r); });
      rd.addRestrictions.forEach((r) => { if (!nextRest.includes(r)) nextRest.push(r); });
      if (nextRest.includes('טבעוני')) nextRest = nextRest.filter((x) => x !== 'צמחוני');

      const nextDislikes = (cur.dislikes || []).slice();
      rd.dislikes.forEach((d) => { if (!nextDislikes.includes(d)) nextDislikes.push(d); });

      patch.restrictions = nextRest;
      patch.dislikes = nextDislikes;
      const notes = [];
      if (rd.clearRestrictions) notes.push('הסרתי הגבלות תזונה');
      else if (rd.addRestrictions.length) notes.push(`העדפות: ${rd.addRestrictions.join(', ')}`);
      if (rd.dislikes.length) notes.push(`סימנתי שלא אוהבים: ${rd.dislikes.join(', ')}. מנות שבהן זה רכיב מרכזי יוצאות, ובשאר הוא מוחלף או מושמט`);
      if (notes.length) acks.push(`עודכן — ${notes.join(' | ')}.`);
      touched = true;
    }

    if (touched) {
      applyProfilePatch(patch, true, sess, 'עדכון נתוני פרופיל');
    }

    // Active guided intake progression (smartly skips already-answered fields!)
    if (sess.step === 'idle' && entities.name && !entities.activity) {
      sess.step = 'ask_activity';
      return nextIntakePrompt(sess, acks);
    }
    if (INTAKE_ORDER.includes(sess.step)) {
      const skipOrKeep = /להשאיר|הבא|דלג|המשך|תבני\s*תפריט|אין|כלום|הכל/.test(text);
      if (touched || skipOrKeep) {
        if (sess.step === 'ask_restrictions' || /תבני\s*תפריט/.test(text)) {
          sess.step = 'build';
        } else {
          sess.step = advanceStepFrom(sess.step, entities);
        }
        return nextIntakePrompt(sess, acks);
      }
      return nextIntakePrompt(sess, ['הבנתי! כדי שנוכל להמשיך בבניית התפריט המדויק שלך:']);
    }

    // Outside guided intake: if user updated profile fields, present updated menu card + undo option!
    if (touched) {
      const card = buildMenuCardPayload();
      return {
        role: 'orna',
        text: `${acks.join('\n')}\n\nחישבתי מחדש את יעדי המאקרו שלך (**${SS.num(card.calories)} קק״ל** | **${card.protein}ג׳ חלבון**) ועדכנתי את התפריט והסל:`,
        card: { type: 'menu', data: card },
        chips: ['החלף מנה בתפריט', 'בטל שינוי', 'איך להוזיל את הסל?']
      };
    }

    // Fallback mixed greetings / thanks
    if (/^(היי+|הי+|שלום|אהלן|בוקר\s*טוב|ערב\s*טוב|צהריים\s*טובים|מה\s*נשמע|מה\s*קורה|מה\s*שלומך)/.test(text)) {
      return buildGreetingReply(text, sess);
    }
    if (/תודה|מעולה|מצוין|אחלה|סבבה|יופי|אלופה|תותחית/.test(text)) {
      return buildThanksReply(text, sess);
    }
    if (/מי\s*את|איך\s*קוראים\s*לך|מה\s*את\s*יודעת|עזרה/.test(text)) {
      return {
        role: 'orna',
        text: 'אני **אורנה**, התזונאית האישית שלך ב-ShelfSense 🥗\nאפשר לדבר איתי בחופשיות על:\n• התאמת רמת פעילות, מדדים, תקציב והגבלות תזונה\n• בניית תפריט שבועי והחלפת מנות שלמות (±5% קלוריות, ±10% חלבון)\n• פירוט מצרכים, זמני הכנה והשוואת מחירים בסל\n• סיכום התקדמות, חיסכון מצטבר ומגמת משקל לאורך זמן\n• שאלות תזונה יומיומיות (לפני/אחרי אימון, מים, רעב בערב, אכילה בחוץ)\n• התאמת נגישות מלאה בכפתור הנגישות למעלה ♿',
        chips: ['בוא נבנה תפריט אישי', 'הצג את התפריט שלי', 'מה לאכול אחרי אימון?']
      };
    }

    const p = SS.loadProfile();
    return {
      role: 'orna',
      text: `${greetingPrefix(p)}אני כאן בשביל התזונה והתפריט שלך 😊 כרגע היעד שלך הוא **${SS.num(p.calories)} קק״ל** ו-**${p.protein}ג׳ חלבון** (פעילות: ${SS.ACTIVITY[p.activity].label}, תקציב: ${SS.TIERS[p.tier].label}).\nאפשר לשאול אותי למשל: *"מה ארוחת הצהריים שלי?"*, *"מה לאכול אחרי אימון?"*, *"כמה מים לשתות?"*, *"אני לא אוהב פטריות"* או לבחור כאן:`,
      chips: ['הצג את התפריט שלי', 'החלף מנה בתפריט', 'בוא נבנה תפריט אישי', 'מה לאכול אחרי אימון?']
    };
  }

  function executeDishSwap(slot, dishId, sess) {
    if (!D || !D.SLOTS[slot] || !D.DISHES[dishId]) return null;
    if (sess) {
      pushUndo(sess, `החלפת ${D.SLOTS[slot].label}`);
      const ctx = ensureContext(sess);
      ctx.lastSlot = slot;
      ctx.lastDishId = dishId;
      ctx.lastIntent = 'swapped';
    }
    const overrides = SS.loadMenu();
    overrides[slot] = dishId;
    SS.saveMenu(overrides);
    SS.apply();
    const dish = D.dishFor(dishId, SS.loadProfile());
    return {
      role: 'orna',
      text: `בוצע! החלפתי את **${D.SLOTS[slot].label}** ל-**${dish.name}** (${dish.kcal} קק״ל, ${dish.protein}ג׳ חלבון) ✅\nהדשבורד וסל הקניות כבר עודכנו בהתאם.`,
      chips: ['מה המצרכים של זה?', 'בטל שינוי', 'החלף מנה נוספת', 'הצג את התפריט שלי']
    };
  }

  // =========================================================================
  // 5. SPEECH (TTS READ-ALOUD & VOICE DICTATION)
  // =========================================================================
  function stripForSpeech(text) {
    return String(text || '')
      .replace(/\*\*/g, '')
      .replace(/[🥗😊☀️🌙🌱💪💚🥰🔎♿✅📊🛒💧🩺👇]/g, '')
      .replace(/\n+/g, '. ');
  }

  function stopSpeaking() {
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch (e) {}
    if (typeof document !== 'undefined') {
      document.querySelectorAll('.orna-speak-btn.speaking').forEach((b) => {
        b.classList.remove('speaking');
        b.setAttribute('aria-label', 'הקרא הודעה');
      });
    }
  }

  function speak(text, triggerBtn) {
    try {
      if (typeof window === 'undefined' || !window.speechSynthesis) return false;
      const wasSpeakingSame = triggerBtn && triggerBtn.classList.contains('speaking');
      stopSpeaking();
      if (wasSpeakingSame) return false;
      const utter = new SpeechSynthesisUtterance(stripForSpeech(text));
      utter.lang = 'he-IL';
      utter.rate = getA11y().speechRate || 1.0;
      if (triggerBtn) {
        triggerBtn.classList.add('speaking');
        triggerBtn.setAttribute('aria-label', 'עצור הקראה');
        utter.onend = utter.onerror = () => {
          triggerBtn.classList.remove('speaking');
          triggerBtn.setAttribute('aria-label', 'הקרא הודעה');
        };
      }
      window.speechSynthesis.speak(utter);
      return true;
    } catch (e) {
      return false;
    }
  }

  function getSpeechRecognitionCtor() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  // =========================================================================
  // 6. FLOATING WIDGET UI + INTERACTIVE CARDS + ACCESSIBILITY CENTER
  // =========================================================================
  const ORNA_AVATAR_SVG = `
    <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="width:100%;height:100%;">
      <circle cx="20" cy="20" r="20" fill="#CCFBF1"/>
      <circle cx="20" cy="15.5" r="6.5" fill="#0F766E"/>
      <path d="M9.5 33.5C11 27.5 14.8 24.5 20 24.5C25.2 24.5 29 27.5 30.5 33.5" fill="#0F766E"/>
      <circle cx="30" cy="11" r="5" fill="#D97706"/>
      <path d="M28.2 11.2L29.5 12.5L32 9.8" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;

  function formatRichText(text) {
    return esc(text)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
  }

  function renderCardHTML(card) {
    if (!card) return '';
    if (card.type === 'activity-picker') {
      const cur = card.data && card.data.current;
      const items = [
        { id: 'low', icon: 'weekend', title: 'יושבני (×1.2)', desc: 'עבודה משרדית, 0–1 אימונים בשבוע' },
        { id: 'moderate', icon: 'directions_run', title: 'מתונה (×1.55)', desc: '2–4 אימונים בשבוע (כושר / ריצה / כדורגל)' },
        { id: 'high', icon: 'fitness_center', title: 'גבוהה (×1.725)', desc: '5+ אימונים בשבוע או עבודה פיזית' }
      ];
      return `
        <div class="orna-card orna-interactive-card" role="group" aria-label="בחירת רמת פעילות גופנית">
          <div class="orna-card-title" style="margin-bottom:8px;">בחר/י רמת פעילות שבועית:</div>
          <div class="orna-picker-grid">
            ${items.map((it) => `
              <button type="button" class="orna-pick-tile${cur === it.id ? ' active' : ''}" data-orna-pick-activity="${it.id}">
                <span class="material-symbols-outlined orna-tile-icon" aria-hidden="true">${it.icon}</span>
                <span class="orna-tile-body">
                  <strong>${esc(it.title)}</strong>
                  <span>${esc(it.desc)}</span>
                </span>
              </button>`).join('')}
          </div>
        </div>`;
    }

    if (card.type === 'metrics-form') {
      const m = card.data || SS.loadProfile();
      const preview = SS.calcMacros(m);
      return `
        <div class="orna-card orna-interactive-card" data-orna-metrics-card="1">
          <div class="orna-card-title" style="margin-bottom:8px;">נתונים פיזיים לחישוב מאקרו</div>
          <div class="orna-seg" role="radiogroup" aria-label="מין">
            <button type="button" class="orna-seg-btn${m.sex !== 'female' ? ' active' : ''}" data-orna-sex="male" role="radio" aria-checked="${m.sex !== 'female'}">גבר</button>
            <button type="button" class="orna-seg-btn${m.sex === 'female' ? ' active' : ''}" data-orna-sex="female" role="radio" aria-checked="${m.sex === 'female'}">אישה</button>
          </div>
          <div class="orna-metrics-grid">
            <label class="orna-field"><span>גיל</span><input type="number" min="14" max="90" value="${Number(m.age) || 28}" data-orna-m="age" /></label>
            <label class="orna-field"><span>גובה (ס״מ)</span><input type="number" min="140" max="220" value="${Number(m.height) || 178}" data-orna-m="height" /></label>
            <label class="orna-field"><span>משקל (ק״ג)</span><input type="number" min="38" max="180" value="${Number(m.weight) || 78}" data-orna-m="weight" /></label>
          </div>
          <div class="orna-metrics-preview" data-orna-m-preview="1">יעד משוער: <strong>${SS.num(preview.calories)} קק״ל</strong> · <strong>${preview.protein}ג׳ חלבון</strong></div>
          <button type="button" class="orna-btn-primary" style="width:100%;" data-orna-submit-metrics="1">שמור מדדים והמשך</button>
        </div>`;
    }

    if (card.type === 'prefs-picker') {
      const pr = card.data || {};
      const tier = pr.tier || 'balanced';
      const rests = pr.restrictions || [];
      const dislikes = pr.dislikes || [];
      const tiers = [
        { id: 'saver', label: 'חסכוני ₪280' },
        { id: 'balanced', label: 'מאוזן ₪380' },
        { id: 'free', label: 'חופשי ₪520' }
      ];
      return `
        <div class="orna-card orna-interactive-card" data-orna-prefs-card="1">
          <div class="orna-prefs-label">תקציב שבועי לסופר</div>
          <div class="orna-seg" role="radiogroup" aria-label="תקציב שבועי">
            ${tiers.map((t) => `<button type="button" class="orna-seg-btn${tier === t.id ? ' active' : ''}" data-orna-pref-tier="${t.id}" role="radio" aria-checked="${tier === t.id}">${esc(t.label)}</button>`).join('')}
          </div>
          <div class="orna-prefs-label" style="margin-top:10px;">הגבלות תזונה</div>
          <div class="orna-toggle-wrap">
            ${PRESET_RESTRICTIONS.map((r) => `<button type="button" class="orna-toggle-pill${rests.includes(r) ? ' active' : ''}" data-orna-pref-rest="${esc(r)}" aria-pressed="${rests.includes(r)}">${esc(r)}</button>`).join('')}
          </div>
          <div class="orna-prefs-label" style="margin-top:10px;">רכיבים שפחות אוהבים (להוציא)</div>
          <div class="orna-toggle-wrap">
            ${QUICK_DISLIKE_CHIPS.map((d) => `<button type="button" class="orna-toggle-pill dislike${dislikes.includes(d) ? ' active' : ''}" data-orna-pref-dislike="${esc(d)}" aria-pressed="${dislikes.includes(d)}">${esc(d)}</button>`).join('')}
          </div>
          <button type="button" class="orna-btn-primary" style="width:100%;margin-top:10px;" data-orna-submit-prefs="1">בנה ועדכן לי את התפריט</button>
        </div>`;
    }

    if (card.type === 'dish-detail') {
      const d = card.data;
      return `
        <div class="orna-card">
          <div class="orna-card-head">
            <div>
              <div class="orna-card-title">${esc(d.name)}</div>
              <div class="orna-card-sub">${d.slotLabel ? esc(d.slotLabel) + ' · ' : ''}⏱ ${d.prep} דק׳ הכנה</div>
            </div>
            <span class="orna-pill-teal">${d.kcal} קק״ל</span>
          </div>
          <p class="orna-dish-desc">${esc(d.desc)}</p>
          <div class="orna-macro-row">
            <span class="orna-macro protein">חלבון ${d.protein}ג׳</span>
            <span class="orna-macro carbs">פחמימה ${d.carbs}ג׳</span>
            <span class="orna-macro fat">שומן ${d.fat}ג׳</span>
          </div>
          <div class="orna-ing-box">
            ${d.fresh.length ? `<div><strong>טריים לסל:</strong> ${d.fresh.map((i) => `${esc(i.name)} (${esc(i.amount)})`).join(' · ')}</div>` : ''}
            ${d.pantry.length ? `<div style="margin-top:4px;"><strong>מהמזווה:</strong> ${d.pantry.map((i) => `${esc(i.name)} (${esc(i.amount)})`).join(' · ')}</div>` : ''}
          </div>
          <div class="orna-card-actions">
            ${d.slot ? `<button type="button" class="orna-btn-primary" data-orna-open-swap="${esc(d.slot)}">החלף מנה זו</button>` : ''}
            <a class="orna-btn-secondary" href="recipe.html?dish=${encodeURIComponent(d.dishId)}${d.slot ? '&slot=' + encodeURIComponent(d.slot) : ''}">למתכון</a>
            <a class="orna-btn-secondary" href="cook.html?dish=${encodeURIComponent(d.dishId)}${d.slot ? '&slot=' + encodeURIComponent(d.slot) : ''}">מצב בישול</a>
          </div>
        </div>`;
    }

    if (card.type === 'menu') {
      const c = card.data;
      const page = (typeof location !== 'undefined' ? (location.pathname.split('/').pop() || '') : '').toLowerCase();
      const rows = c.slots.map((s) => `
        <div class="orna-slot-row">
          <div class="orna-slot-top">
            <div class="orna-slot-main">
              <span class="orna-slot-tag">${esc(s.label)}</span>
              <span class="orna-slot-name">${esc(s.name)}</span>
            </div>
            ${s.kcal ? `<span class="orna-slot-kcal">${s.kcal} קק״ל · ${s.protein}ג׳</span>` : ''}
          </div>
          ${s.dishId ? `
            <div class="orna-slot-actions">
              <button type="button" class="orna-mini-btn" data-orna-open-swap="${esc(s.slot)}">החלף</button>
              <button type="button" class="orna-mini-btn" data-orna-inspect-dish="${esc(s.dishId)}" data-orna-inspect-slot="${esc(s.slot)}">מצרכים</button>
              <a class="orna-mini-link" href="recipe.html?dish=${encodeURIComponent(s.dishId)}&slot=${encodeURIComponent(s.slot)}">מתכון</a>
            </div>` : ''}
        </div>`).join('');
      return `
        <div class="orna-card">
          <div class="orna-card-head">
            <div>
              <div class="orna-card-title">התפריט השבועי${c.userName ? ` של ${esc(c.userName)}` : ''}</div>
              <div class="orna-card-sub">${esc(c.goalLabel)} · פעילות ${esc(c.activityLabel)} · תקציב ${esc(c.tierLabel)}</div>
            </div>
            <span class="orna-pill-teal">${SS.num(c.calories)} קק״ל</span>
          </div>
          <div class="orna-macro-row">
            <span class="orna-macro protein">חלבון ${c.protein}ג׳</span>
            <span class="orna-macro carbs">פחמימה ${c.carbs}ג׳</span>
            <span class="orna-macro fat">שומן ${c.fat}ג׳</span>
          </div>
          <div class="orna-slot-list">${rows}</div>
          <div class="orna-card-foot">
            <span>סל משוער (${esc(c.store)}): <strong>${SS.money(c.cartTotal, 2)}</strong> / ${SS.money(c.budget)}</span>
          </div>
          <div class="orna-card-actions">
            ${page === 'dashboard.html'
              ? '<button type="button" class="orna-btn-primary" data-orna-close="1">צפה בתפריט בדף</button>'
              : '<a class="orna-btn-primary" href="dashboard.html">לצפייה בתפריט המלא</a>'}
            <a class="orna-btn-secondary" href="cart.html">לסל הקניות</a>
          </div>
        </div>`;
    }

    if (card.type === 'progress') {
      const p = card.data || {};
      const actionBtn = p.onProgressPage
        ? '<button type="button" class="orna-btn-primary" data-orna-close="1">צפייה בגרפים בדף</button>'
        : '<a class="orna-btn-primary" href="progress.html">לדף מעקב ההתקדמות</a>';
      const subText = p.hasData && p.summary
        ? `${p.summary.weeksCount} שבועות · חיסכון ${SS.money(p.summary.totalChainSavings, 2)} · עמידה בתקציב ${p.summary.withinBudgetRate}%`
        : 'שמרו סל שבועי או שקילה ראשונה כדי לראות גרפים ותובנות';
      return `
        <div class="orna-card">
          <div class="orna-card-head">
            <div>
              <div class="orna-card-title">מעקב התקדמות והיסטוריה</div>
              <div class="orna-card-sub">${esc(subText)}</div>
            </div>
          </div>
          <div class="orna-card-actions">
            ${actionBtn}
            <a class="orna-btn-secondary" href="cart.html">לסל הקניות</a>
          </div>
        </div>`;
    }

    if (card.type === 'swap') {
      const s = card.data;
      const pct = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1) + '%';
      const opts = s.options.map((o) => {
        const costNote = o.costDiff === undefined ? ''
          : o.costDiff === 0 ? ' · ללא שינוי בסל'
          : ` · <span dir="ltr">${o.costDiff > 0 ? '+' : '−'}${SS.money(Math.abs(o.costDiff), 2)}</span> לסל`;
        return `
        <div class="orna-swap-row">
          <div class="orna-swap-info">
            <div class="orna-swap-name">${esc(o.name)}</div>
            <div class="orna-swap-meta">${o.kcal} קק״ל (<span dir="ltr">${pct(o.kcalDiff)}</span>) · ${o.protein}ג׳ חלבון (<span dir="ltr">${pct(o.proteinDiff)}</span>) · ${o.prep} דק׳${costNote}</div>
          </div>
          <button type="button" class="orna-swap-pick" data-orna-swap-slot="${esc(s.slot)}" data-orna-swap-dish="${esc(o.id)}">בחר</button>
        </div>`;
      }).join('');
      return `<div class="orna-card"><div class="orna-card-title" style="margin-bottom:8px;">חלופות עבור ${esc(s.slotLabel)}</div>${opts}</div>`;
    }
    return '';
  }

  function injectStyles() {
    if (document.getElementById('orna-styles')) return;
    const style = document.createElement('style');
    style.id = 'orna-styles';
    style.textContent = `
      #orna-root {
        --orna-scale: 1;
        --orna-lh: 1.55;
        --orna-ls: 0em;
        --orna-ws: 0em;
        --orna-bg: #F8FAFC;
        --orna-surface: #FFFFFF;
        --orna-surface-alt: #F1F5F9;
        --orna-border: #E2E8F0;
        --orna-text: #0F172A;
        --orna-muted: #475569;
        --orna-primary: #0F766E;
        --orna-primary-hover: #115E59;
        --orna-primary-soft: #CCFBF1;
        --orna-primary-soft-text: #134E4A;
        --orna-accent: #D97706;
        --orna-user-bg: #0F766E;
        --orna-user-text: #FFFFFF;
        --orna-blocked-bg: #FFFBEB;
        --orna-blocked-border: #FCD34D;
        font-family: 'Rubik', sans-serif;
        font-variant-numeric: tabular-nums;
        direction: rtl;
      }

      /* ---- Dark Theme for Orna ---- */
      #orna-root[data-a11y-theme="dark"] {
        --orna-bg: #0F172A;
        --orna-surface: #1E293B;
        --orna-surface-alt: #334155;
        --orna-border: #475569;
        --orna-text: #F8FAFC;
        --orna-muted: #CBD5E1;
        --orna-primary: #14B8A6;
        --orna-primary-hover: #0D9488;
        --orna-primary-soft: #134E4A;
        --orna-primary-soft-text: #CCFBF1;
        --orna-user-bg: #0F766E;
        --orna-user-text: #FFFFFF;
        --orna-blocked-bg: #451A03;
        --orna-blocked-border: #F59E0B;
      }
      #orna-root[data-a11y-theme="dark"] .orna-header,
      #orna-root[data-a11y-theme="dark"] #orna-fab {
        background: #0F766E; color: #FFFFFF;
      }
      #orna-root[data-a11y-theme="dark"] .orna-macro.protein { background: #064E3B; color: #A7F3D0; }
      #orna-root[data-a11y-theme="dark"] .orna-macro.carbs { background: #451A03; color: #FDE68A; }
      #orna-root[data-a11y-theme="dark"] .orna-macro.fat { background: #1E293B; color: #FDBA74; border-color: #64748B; }
      #orna-root[data-a11y-theme="dark"] .orna-card-foot { background: #064E3B; color: #A7F3D0; }
      #orna-root[data-a11y-theme="dark"] .orna-chip { background: #1E293B; color: #5EEAD4; border-color: #14B8A6; }
      #orna-root[data-a11y-theme="dark"] .orna-chip:hover { background: #134E4A; color: #FFFFFF; }
      #orna-root[data-a11y-theme="dark"] .orna-block-badge { background: #78350F; color: #FEF3C7; }
      #orna-root[data-a11y-theme="dark"] .orna-mode-pill[data-mode="ai"] { background: #042F2E; color: #CCFBF1; border-color: #5EEAD4; }
      #orna-root[data-a11y-theme="dark"] .orna-mode-pill[data-mode="local"] { background: rgba(15, 23, 42, 0.55); color: #E2E8F0; border-color: #94A3B8; }

      /* ---- High Contrast Theme (WCAG AAA) ---- */
      #orna-root[data-a11y-theme="high-contrast"] {
        --orna-bg: #000000;
        --orna-surface: #000000;
        --orna-surface-alt: #111111;
        --orna-border: #FFFFFF;
        --orna-text: #FFFFFF;
        --orna-muted: #FDE047;
        --orna-primary: #FACC15;
        --orna-primary-hover: #EAB308;
        --orna-primary-soft: #111111;
        --orna-primary-soft-text: #FACC15;
        --orna-user-bg: #FACC15;
        --orna-user-text: #000000;
        --orna-blocked-bg: #000000;
        --orna-blocked-border: #FACC15;
      }
      #orna-root[data-a11y-theme="high-contrast"] #orna-panel,
      #orna-root[data-a11y-theme="high-contrast"] #orna-fab,
      #orna-root[data-a11y-theme="high-contrast"] .orna-bubble,
      #orna-root[data-a11y-theme="high-contrast"] .orna-card,
      #orna-root[data-a11y-theme="high-contrast"] .orna-chip,
      #orna-root[data-a11y-theme="high-contrast"] .orna-btn-primary,
      #orna-root[data-a11y-theme="high-contrast"] .orna-btn-secondary,
      #orna-root[data-a11y-theme="high-contrast"] .orna-pick-tile,
      #orna-root[data-a11y-theme="high-contrast"] #orna-input {
        border-width: 2px !important;
        border-color: #FFFFFF !important;
      }
      #orna-root[data-a11y-theme="high-contrast"] .orna-header,
      #orna-root[data-a11y-theme="high-contrast"] #orna-fab {
        background: #000000; color: #FFFFFF; border-bottom: 2px solid #FACC15;
      }
      #orna-root[data-a11y-theme="high-contrast"] .orna-header-sub,
      #orna-root[data-a11y-theme="high-contrast"] .orna-fab-sub { color: #FDE047; }
      #orna-root[data-a11y-theme="high-contrast"] .orna-role-pill,
      #orna-root[data-a11y-theme="high-contrast"] .orna-btn-primary,
      #orna-root[data-a11y-theme="high-contrast"] .orna-swap-pick,
      #orna-root[data-a11y-theme="high-contrast"] #orna-send {
        background: #FACC15; color: #000000; border: 2px solid #FFFFFF;
      }
      #orna-root[data-a11y-theme="high-contrast"] .orna-chip,
      #orna-root[data-a11y-theme="high-contrast"] .orna-quick-btn,
      #orna-root[data-a11y-theme="high-contrast"] .orna-mini-btn,
      #orna-root[data-a11y-theme="high-contrast"] .orna-mini-link {
        background: #000000; color: #FACC15; border: 2px solid #FACC15;
      }
      #orna-root[data-a11y-theme="high-contrast"] .orna-macro,
      #orna-root[data-a11y-theme="high-contrast"] .orna-card-foot,
      #orna-root[data-a11y-theme="high-contrast"] .orna-block-badge {
        background: #000000; color: #FFFFFF; border: 1.5px solid #FACC15;
      }
      #orna-root[data-a11y-theme="high-contrast"] .orna-mode-pill,
      #orna-root[data-a11y-theme="high-contrast"] .orna-mode-pill[data-mode="ai"],
      #orna-root[data-a11y-theme="high-contrast"] .orna-mode-pill[data-mode="local"] {
        background: #000000; color: #FACC15; border: 2px solid #FACC15;
      }

      /* ---- Readable Spacing ---- */
      #orna-root[data-a11y-spacing="1"] {
        --orna-lh: 1.85;
        --orna-ls: 0.03em;
        --orna-ws: 0.08em;
      }

      /* ---- Reduced Motion ---- */
      #orna-root[data-a11y-motion="reduced"] *,
      #orna-root[data-a11y-motion="reduced"] *::before,
      #orna-root[data-a11y-motion="reduced"] *::after {
        animation: none !important;
        transition: none !important;
        scroll-behavior: auto !important;
      }

      /* ---- Large Touch Targets (WCAG 2.5.5 AAA) ---- */
      #orna-root[data-a11y-targets="large"] .orna-icon-btn { width: 42px; height: 42px; }
      #orna-root[data-a11y-targets="large"] .orna-chip,
      #orna-root[data-a11y-targets="large"] .orna-quick-btn,
      #orna-root[data-a11y-targets="large"] .orna-toggle-pill,
      #orna-root[data-a11y-targets="large"] .orna-btn-primary,
      #orna-root[data-a11y-targets="large"] .orna-btn-secondary,
      #orna-root[data-a11y-targets="large"] .orna-swap-pick,
      #orna-root[data-a11y-targets="large"] .orna-mini-btn,
      #orna-root[data-a11y-targets="large"] .orna-mini-link,
      #orna-root[data-a11y-targets="large"] .orna-seg-btn {
        min-height: 44px; padding-top: 9px; padding-bottom: 9px;
      }
      #orna-root[data-a11y-targets="large"] #orna-input { min-height: 46px; }
      #orna-root[data-a11y-targets="large"] #orna-send,
      #orna-root[data-a11y-targets="large"] #orna-mic { width: 46px; height: 46px; }

      /* ---- Strong Keyboard Focus ---- */
      #orna-root[data-a11y-focus="strong"] button:focus-visible,
      #orna-root[data-a11y-focus="strong"] a:focus-visible,
      #orna-root[data-a11y-focus="strong"] input:focus-visible {
        outline: 3px solid #D97706 !important;
        outline-offset: 2px !important;
        box-shadow: 0 0 0 5px rgba(217, 119, 6, 0.25) !important;
      }

      /* ---- Wide Desktop Mode ---- */
      @media (min-width: 768px) {
        #orna-root[data-a11y-wide="1"] #orna-panel {
          width: 540px; height: 670px;
        }
      }

      .orna-sr-only {
        position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
        overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0;
      }

      #orna-fab-wrap {
        position: fixed; left: 20px; bottom: 20px; z-index: 9980;
        display: flex; flex-direction: column; align-items: flex-start; gap: 10px;
      }
      body.ss-orna-onboarding #orna-fab-wrap { bottom: 86px; }
      @media (max-width: 767px) {
        #orna-fab-wrap { left: 14px; bottom: 16px; }
        body.ss-has-tabbar #orna-fab-wrap { bottom: 76px; }
        body.ss-has-tabbar.ss-has-dock #orna-fab-wrap { bottom: 148px; }
        body.ss-orna-onboarding #orna-fab-wrap { bottom: 84px; }
      }
      /* Dashboard and cart. Desktop: totals sit on the left, so the bubble moves right, above the accessibility button. Mobile: stays left, as a small round button */
      body.ss-orna-right #orna-fab-wrap { left: auto; right: 16px; bottom: 84px; }
      body.ss-orna-right.ss-has-tabbar #orna-fab-wrap { bottom: 136px; }
      body.ss-orna-right.ss-has-tabbar.ss-has-dock #orna-fab-wrap { bottom: 208px; }
      @media (max-width: 767px) {
        body.ss-orna-right #orna-fab-wrap { left: 14px; right: auto; bottom: 16px; }
        body.ss-orna-right.ss-has-tabbar #orna-fab-wrap { bottom: 76px; }
        body.ss-orna-right.ss-has-tabbar.ss-has-dock #orna-fab-wrap { bottom: 148px; }
        body.ss-orna-right .orna-fab-text { display: none; }
        body.ss-orna-right #orna-fab { padding: 6px; }
      }
      /* Still over a total while scrolling: step aside until it has passed (stays reachable by keyboard) */
      /* Cart and dashboard, and enlarged text anywhere: only the round button, so it does not cover headings */
      body.ss-orna-right #orna-nudge, body.ss-orna-right .orna-fab-text,
      html.ss-s1 #orna-nudge, html.ss-s2 #orna-nudge, html.ss-s3 #orna-nudge,
      html.ss-s2 .orna-fab-text, html.ss-s3 .orna-fab-text { display: none; }
      body.ss-orna-right #orna-fab { padding: 6px; }
      #orna-fab-wrap > .orna-covering:not(:focus-within) { opacity: 0; pointer-events: none; }
      #orna-nudge {
        background: var(--orna-surface); color: var(--orna-text); border: 1px solid var(--orna-border);
        border-radius: 14px; padding: 10px 12px; max-width: 260px;
        box-shadow: 0 10px 26px -8px rgba(15, 23, 42, 0.18);
        font-size: calc(12.5px * var(--orna-scale)); line-height: var(--orna-lh);
        display: flex; align-items: flex-start; gap: 8px;
        animation: ornaPop 0.28s ease-out;
      }
      #orna-nudge-close {
        background: transparent; border: none; color: #475569; cursor: pointer;
        padding: 0; font-size: 16px; line-height: 1; flex-shrink: 0;
        background: transparent; border: none; color: var(--orna-muted); cursor: pointer;
        padding: 0; font-size: 18px; line-height: 1; flex-shrink: 0;
      }
      #orna-nudge-close:hover { color: var(--orna-text); }
      #orna-fab {
        display: inline-flex; align-items: center; gap: 10px;
        background: #0F766E; color: #FFFFFF; border: 1px solid rgba(255,255,255,0.18);
        border-radius: 9999px; padding: 8px 14px 8px 16px; cursor: pointer;
        box-shadow: 0 10px 24px -6px rgba(15, 118, 110, 0.45);
        transition: transform 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease;
      }
      #orna-fab:hover { background: #115E59; transform: translateY(-2px); box-shadow: 0 14px 28px -6px rgba(15, 118, 110, 0.5); }
      #orna-fab:active { transform: scale(0.97); }
      .orna-fab-avatar { width: 34px; height: 34px; border-radius: 9999px; overflow: hidden; flex-shrink: 0; border: 2px solid #99F6E4; }
      .orna-fab-text { display: flex; flex-direction: column; text-align: right; line-height: 1.2; }
      .orna-fab-title { font-size: calc(13.5px * var(--orna-scale)); font-weight: 700; }
      .orna-fab-sub { font-size: calc(11px * var(--orna-scale)); color: #CCFBF1; font-weight: 500; }
      @media (max-width: 480px) {
        #orna-fab { padding: 7px 12px; gap: 8px; }
        .orna-fab-sub { display: none; }
      }

      #orna-backdrop {
        position: fixed; inset: 0; z-index: 9985; background: rgba(15, 23, 42, 0.35);
        backdrop-filter: blur(2px); display: none;
      }
      @media (min-width: 768px) { #orna-backdrop { display: none !important; } }

      #orna-panel {
        position: fixed; left: 20px; bottom: 20px; z-index: 9990; isolation: isolate;
        width: 420px; max-width: calc(100vw - 24px); height: 630px; max-height: calc(100dvh / var(--ss-z, 1) - 36px);
        background: var(--orna-bg); color: var(--orna-text); border: 1px solid var(--orna-border); border-radius: 20px;
        box-shadow: 0 24px 48px -12px rgba(15, 23, 42, 0.25);
        display: flex; flex-direction: column; overflow: hidden;
        letter-spacing: var(--orna-ls); word-spacing: var(--orna-ws);
      }
      #orna-panel.orna-animate { animation: ornaPop 0.18s ease-out; }
      @media (max-width: 767px) {
        #orna-panel {
          left: 0; right: 0; bottom: 0; width: 100%; max-width: 100%;
          height: calc(88dvh / var(--ss-z, 1)); max-height: calc(88dvh / var(--ss-z, 1)); border-radius: 20px 20px 0 0; border-bottom: none;
        }
      }
      @keyframes ornaPop {
        from { opacity: 0; transform: translateY(12px) scale(0.98); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }

      .orna-header {
        background: #0F766E; color: #FFFFFF; padding: 12px 14px;
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; flex-shrink: 0;
      }
      .orna-header-id { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1 1 180px; }
      .orna-header-avatar { width: 38px; height: 38px; border-radius: 9999px; overflow: hidden; flex-shrink: 0; border: 2px solid #99F6E4; }
      .orna-header-name { font-size: min(calc(15px * var(--orna-scale)), 19px); font-weight: 700; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .orna-role-pill { font-size: min(calc(10px * var(--orna-scale)), 12.5px); font-weight: 600; background: #D97706; color: #FFFFFF; padding: 2px 7px; border-radius: 9999px; white-space: nowrap; }
      .orna-mode-pill { font-size: min(calc(10px * var(--orna-scale)), 12px); font-weight: 600; padding: 2px 7px; border-radius: 9999px; white-space: nowrap; display: inline-flex; align-items: center; gap: 3px; border: 1px solid transparent; font-family: inherit; line-height: 1.25; cursor: pointer; }
      .orna-mode-pill:focus-visible { outline: 2px solid #FFFFFF; outline-offset: 2px; }
      .orna-mode-pill[data-mode="ai"] { background: #042F2E; color: #CCFBF1; border-color: #5EEAD4; cursor: default; }
      .orna-mode-pill[data-mode="local"] { background: rgba(15, 23, 42, 0.34); color: #F8FAFC; border-color: rgba(255,255,255,0.28); }
      .orna-mode-pill[data-mode="local"]:hover { background: rgba(15, 23, 42, 0.5); border-color: #FFFFFF; }
      .orna-header-sub { font-size: min(calc(11px * var(--orna-scale)), 13.5px); color: #CCFBF1; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .orna-header-actions { display: flex; align-items: center; gap: 5px; flex-shrink: 0; margin-inline-start: auto; }
      .orna-icon-btn {
        background: rgba(255,255,255,0.16); color: #FFFFFF; border: 1px solid rgba(255,255,255,0.18); border-radius: 8px;
        width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center;
        cursor: pointer; transition: background-color 0.15s ease;
      }
      .orna-icon-btn:hover { background: rgba(255,255,255,0.28); }
      .orna-icon-btn.active { background: #D97706; border-color: #FEF3C7; color: #FFFFFF; }
      @media (max-width: 767px) { #orna-wide-btn { display: none; } }

      .orna-status-bar {
        background: var(--orna-surface); border-bottom: 1px solid var(--orna-border); padding: 7px 14px;
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
        font-size: calc(11.5px * var(--orna-scale)); color: var(--orna-muted); flex-shrink: 0;
      }
      .orna-status-dot { width: 7px; height: 7px; border-radius: 9999px; background: #059669; display: inline-block; margin-left: 6px; }

      .orna-progress-bar {
        background: var(--orna-surface-alt); border-bottom: 1px solid var(--orna-border);
        padding: 6px 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px;
        font-size: calc(11.5px * var(--orna-scale)); color: var(--orna-text); flex-shrink: 0;
      }
      .orna-progress-track { flex: 1; height: 6px; border-radius: 9999px; background: var(--orna-border); overflow: hidden; }
      .orna-progress-fill { height: 100%; background: var(--orna-primary); border-radius: 9999px; transition: width 0.25s ease; }
      .orna-back-step {
        background: transparent; border: 1px solid var(--orna-border); color: var(--orna-text);
        border-radius: 6px; padding: 2px 8px; font-size: calc(11px * var(--orna-scale)); font-weight: 600;
        cursor: pointer; font-family: inherit;
      }

      /* ---- Accessibility Drawer inside Orna ---- */
      #orna-a11y-drawer {
        background: var(--orna-surface); border-bottom: 2px solid var(--orna-primary);
        padding: 0 14px 12px; overflow-y: auto; max-height: 62%; flex-shrink: 0;
        box-shadow: 0 8px 20px -8px rgba(15, 23, 42, 0.18);
      }
      .orna-a11y-head {
        position: sticky; top: 0; z-index: 2; background: var(--orna-surface);
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 12px 0 8px; margin-bottom: 6px; border-bottom: 1px solid var(--orna-border);
      }
      .orna-a11y-title { font-size: calc(13.5px * var(--orna-scale)); font-weight: 700; color: var(--orna-text); display: flex; align-items: center; gap: 6px; }
      .orna-a11y-reset {
        background: var(--orna-surface-alt); color: var(--orna-text); border: 1px solid var(--orna-border);
        border-radius: 8px; padding: 4px 10px; font-size: calc(11.5px * var(--orna-scale)); font-weight: 600;
        cursor: pointer; font-family: inherit;
      }
      .orna-a11y-reset:hover { border-color: var(--orna-primary); }
      .orna-a11y-group { margin-bottom: 10px; }
      .orna-a11y-label { font-size: calc(11.5px * var(--orna-scale)); font-weight: 600; color: var(--orna-muted); margin-bottom: 5px; display: block; }
      .orna-a11y-switches { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
      @media (max-width: 420px) { .orna-a11y-switches { grid-template-columns: 1fr; } }
      .orna-a11y-toggle {
        display: flex; align-items: center; justify-content: space-between; gap: 6px;
        background: var(--orna-surface-alt); color: var(--orna-text); border: 1px solid var(--orna-border);
        border-radius: 10px; padding: 7px 10px; font-size: calc(12px * var(--orna-scale)); font-weight: 600;
        cursor: pointer; font-family: inherit; text-align: right;
      }
      .orna-a11y-toggle[aria-pressed="true"] {
        background: var(--orna-primary-soft); color: var(--orna-primary-soft-text); border-color: var(--orna-primary);
      }
      .orna-a11y-pill {
        width: 18px; height: 18px; border-radius: 9999px; border: 1.5px solid currentColor;
        display: inline-flex; align-items: center; justify-content: center; font-size: 12px; flex-shrink: 0;
      }

      /* ---- Feed & Messages ---- */
      .orna-feed {
        flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px;
      }
      .orna-msg { display: flex; flex-direction: column; max-width: 93%; gap: 6px; }
      .orna-msg.orna { align-self: flex-start; }
      .orna-msg.user { align-self: flex-end; }
      .orna-bubble-row { display: flex; align-items: flex-start; gap: 6px; }
      .orna-bubble {
        padding: 10px 13px; border-radius: 16px;
        font-size: calc(13.5px * var(--orna-scale)); line-height: var(--orna-lh); word-break: break-word;
      }
      .orna-msg.orna .orna-bubble {
        background: var(--orna-surface); color: var(--orna-text); border: 1px solid var(--orna-border); border-top-right-radius: 4px;
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
      }
      .orna-msg.orna.blocked .orna-bubble {
        background: var(--orna-blocked-bg); border-color: var(--orna-blocked-border);
      }
      .orna-msg.user .orna-bubble {
        background: var(--orna-user-bg); color: var(--orna-user-text); border-top-left-radius: 4px;
      }
      .orna-speak-btn {
        background: var(--orna-surface); color: var(--orna-muted); border: 1px solid var(--orna-border);
        border-radius: 9999px; width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center;
        cursor: pointer; flex-shrink: 0; margin-top: 4px;
      }
      .orna-speak-btn:hover, .orna-speak-btn.speaking { color: var(--orna-primary); border-color: var(--orna-primary); }
      .orna-block-badge {
        display: inline-flex; align-items: center; gap: 4px; font-size: calc(11px * var(--orna-scale)); font-weight: 600;
        color: #92400E; background: #FEF3C7; padding: 2px 8px; border-radius: 9999px; align-self: flex-start;
      }

      .orna-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
      .orna-chip {
        background: var(--orna-surface); color: var(--orna-primary); border: 1px solid #99F6E4;
        border-radius: 9999px; padding: 6px 11px; font-size: calc(12px * var(--orna-scale)); font-weight: 600;
        cursor: pointer; transition: background-color 0.15s ease, border-color 0.15s ease;
        font-family: inherit;
      }
      .orna-chip:hover { background: var(--orna-primary-soft); border-color: var(--orna-primary); }

      /* ---- Interactive Cards ---- */
      .orna-card {
        background: var(--orna-surface); border: 1px solid var(--orna-border); border-radius: 16px; padding: 12px;
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05); width: 100%; color: var(--orna-text);
      }
      .orna-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
      .orna-card-title { font-size: calc(13.5px * var(--orna-scale)); font-weight: 700; color: var(--orna-text); }
      .orna-card-sub { font-size: calc(11.5px * var(--orna-scale)); color: var(--orna-muted); margin-top: 2px; }
      .orna-dish-desc { font-size: calc(12px * var(--orna-scale)); color: var(--orna-muted); margin: 0 0 8px 0; line-height: var(--orna-lh); }
      .orna-ing-box {
        background: var(--orna-surface-alt); border-radius: 10px; padding: 8px 10px;
        font-size: calc(11.5px * var(--orna-scale)); line-height: var(--orna-lh); margin-bottom: 10px;
      }
      .orna-pill-teal { background: var(--orna-primary-soft); color: var(--orna-primary-soft-text); font-size: calc(11.5px * var(--orna-scale)); font-weight: 700; padding: 3px 9px; border-radius: 9999px; white-space: nowrap; }
      .orna-macro-row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
      .orna-macro { font-size: calc(11px * var(--orna-scale)); font-weight: 600; padding: 2px 8px; border-radius: 9999px; }
      .orna-macro.protein { background: #ECFDF5; color: #047857; }
      .orna-macro.carbs { background: #FFFBEB; color: #D97706; }
      .orna-macro.fat { background: #F8FAFC; color: #B45309; border: 1px solid #E2E8F0; }

      .orna-picker-grid { display: flex; flex-direction: column; gap: 7px; }
      .orna-pick-tile {
        display: flex; align-items: center; gap: 10px; text-align: right;
        background: var(--orna-surface-alt); color: var(--orna-text); border: 1.5px solid var(--orna-border);
        border-radius: 12px; padding: 9px 11px; cursor: pointer; font-family: inherit;
      }
      .orna-pick-tile:hover, .orna-pick-tile.active { border-color: var(--orna-primary); background: var(--orna-primary-soft); color: var(--orna-primary-soft-text); }
      .orna-tile-icon { font-size: 22px; color: var(--orna-primary); flex-shrink: 0; }
      .orna-tile-body { display: flex; flex-direction: column; gap: 1px; }
      .orna-tile-body strong { font-size: calc(13px * var(--orna-scale)); }
      .orna-tile-body span { font-size: calc(11.5px * var(--orna-scale)); opacity: 0.85; }

      .orna-seg { display: flex; gap: 6px; }
      .orna-seg-btn {
        flex: 1; background: var(--orna-surface-alt); color: var(--orna-text); border: 1px solid var(--orna-border);
        border-radius: 8px; padding: 7px 6px; font-size: calc(12px * var(--orna-scale)); font-weight: 600;
        cursor: pointer; font-family: inherit; text-align: center;
      }
      .orna-seg-btn.active { background: var(--orna-primary); color: #FFFFFF; border-color: var(--orna-primary); }
      #orna-root[data-a11y-theme="high-contrast"] .orna-seg-btn.active { background: #FACC15; color: #000000; }

      .orna-metrics-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 10px 0 8px; }
      .orna-field { display: flex; flex-direction: column; gap: 3px; font-size: calc(11px * var(--orna-scale)); color: var(--orna-muted); font-weight: 600; }
      .orna-field input {
        width: 100%; box-sizing: border-box; background: var(--orna-surface-alt); color: var(--orna-text);
        border: 1px solid var(--orna-border); border-radius: 8px; padding: 7px 8px;
        font-size: calc(13px * var(--orna-scale)); font-weight: 700; font-family: inherit;
      }
      .orna-metrics-preview {
        font-size: calc(12px * var(--orna-scale)); color: var(--orna-primary-soft-text); background: var(--orna-primary-soft);
        border-radius: 8px; padding: 6px 10px; margin-bottom: 10px; text-align: center;
      }
      .orna-prefs-label { font-size: calc(11.5px * var(--orna-scale)); font-weight: 700; color: var(--orna-muted); margin-bottom: 6px; }
      .orna-toggle-wrap { display: flex; flex-wrap: wrap; gap: 6px; }
      .orna-toggle-pill {
        background: var(--orna-surface-alt); color: var(--orna-text); border: 1px solid var(--orna-border);
        border-radius: 9999px; padding: 5px 10px; font-size: calc(11.5px * var(--orna-scale)); font-weight: 600;
        cursor: pointer; font-family: inherit;
      }
      .orna-toggle-pill.active { background: var(--orna-primary); color: #FFFFFF; border-color: var(--orna-primary); }
      .orna-toggle-pill.dislike.active { background: #DC2626; color: #FFFFFF; border-color: #DC2626; }

      .orna-slot-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
      .orna-slot-row {
        display: flex; flex-direction: column; gap: 5px; padding: 7px 9px;
        background: var(--orna-surface-alt); border-radius: 10px; border: 1px solid var(--orna-border);
      }
      .orna-slot-top { display: flex; flex-direction: column; gap: 2px; }
      .orna-slot-main { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
      .orna-slot-tag { font-size: calc(10.5px * var(--orna-scale)); font-weight: 700; color: var(--orna-primary); white-space: nowrap; }
      .orna-slot-name { font-size: calc(12px * var(--orna-scale)); font-weight: 600; color: var(--orna-text); }
      .orna-slot-kcal { font-size: calc(11px * var(--orna-scale)); color: var(--orna-muted); }
      .orna-slot-actions { display: flex; flex-wrap: wrap; gap: 6px; }
      .orna-mini-btn, .orna-mini-link {
        background: var(--orna-surface); color: var(--orna-primary); border: 1px solid var(--orna-border);
        border-radius: 6px; padding: 3px 9px; font-size: calc(11px * var(--orna-scale)); font-weight: 600;
        cursor: pointer; text-decoration: none; font-family: inherit; display: inline-flex; align-items: center;
      }
      .orna-mini-btn:hover, .orna-mini-link:hover { border-color: var(--orna-primary); background: var(--orna-primary-soft); }

      .orna-card-foot { font-size: calc(12px * var(--orna-scale)); color: #047857; background: #ECFDF5; padding: 6px 10px; border-radius: 8px; margin-bottom: 10px; }
      .orna-card-actions { display: flex; gap: 7px; flex-wrap: wrap; }
      .orna-btn-primary, .orna-btn-secondary {
        flex: 1; text-align: center; text-decoration: none; border-radius: 8px; padding: 8px 10px;
        font-size: calc(12.5px * var(--orna-scale)); font-weight: 600; cursor: pointer; font-family: inherit; border: none;
        display: inline-flex; align-items: center; justify-content: center;
      }
      .orna-btn-primary { background: var(--orna-primary); color: #FFFFFF; }
      .orna-btn-primary:hover { background: var(--orna-primary-hover); }
      .orna-btn-secondary { background: var(--orna-surface-alt); color: var(--orna-text); border: 1px solid var(--orna-border); }
      .orna-btn-secondary:hover { border-color: var(--orna-primary); }

      .orna-swap-row {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 8px; border-radius: 10px; background: var(--orna-surface-alt); border: 1px solid var(--orna-border); margin-bottom: 6px;
      }
      .orna-swap-row:last-child { margin-bottom: 0; }
      .orna-swap-name { font-size: calc(12.5px * var(--orna-scale)); font-weight: 600; color: var(--orna-text); }
      .orna-swap-meta { font-size: calc(11px * var(--orna-scale)); color: var(--orna-muted); margin-top: 2px; }
      .orna-swap-pick {
        background: var(--orna-primary); color: #FFFFFF; border: none; border-radius: 8px;
        padding: 6px 11px; font-size: calc(12px * var(--orna-scale)); font-weight: 600; cursor: pointer; flex-shrink: 0; font-family: inherit;
      }
      .orna-swap-pick:hover { background: var(--orna-primary-hover); }

      .orna-typing {
        display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px;
        background: var(--orna-surface); border: 1px solid var(--orna-border); border-radius: 16px; align-self: flex-start;
      }
      .orna-typing-dots { display: inline-flex; align-items: center; gap: 4px; }
      .orna-typing-label { font-size: calc(11.5px * var(--orna-scale)); color: var(--orna-muted); font-weight: 500; }
      .orna-typing span.orna-dot {
        width: 6px; height: 6px; border-radius: 9999px; background: var(--orna-primary); opacity: 0.4;
        animation: ornaDot 1s infinite ease-in-out;
      }
      .orna-typing span.orna-dot:nth-child(2) { animation-delay: 0.16s; }
      .orna-typing span.orna-dot:nth-child(3) { animation-delay: 0.32s; }
      #orna-panel.orna-busy .orna-chip,
      #orna-panel.orna-busy .orna-quick-btn { opacity: 0.55; pointer-events: none; }
      @keyframes ornaDot { 0%, 80%, 100% { opacity: 0.35; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }

      /* ---- Persistent Quick-Action Bar ---- */
      .orna-quick-bar {
        background: var(--orna-surface); border-top: 1px solid var(--orna-border);
        padding: 6px 10px; display: flex; align-items: center; gap: 6px;
        overflow-x: auto; flex-shrink: 0;
      }
      .orna-quick-btn {
        background: var(--orna-surface-alt); color: var(--orna-text); border: 1px solid var(--orna-border);
        border-radius: 9999px; padding: 4px 10px; font-size: calc(11.5px * var(--orna-scale)); font-weight: 600;
        cursor: pointer; white-space: nowrap; font-family: inherit; flex-shrink: 0;
      }
      .orna-quick-btn:hover { border-color: var(--orna-primary); color: var(--orna-primary); }
      .orna-quick-btn.undo { color: #B45309; border-color: #FCD34D; background: #FFFBEB; }

      .orna-composer {
        background: var(--orna-surface); border-top: 1px solid var(--orna-border); padding: 9px 10px;
        display: flex; align-items: center; gap: 7px; flex-shrink: 0;
        padding-bottom: max(9px, env(safe-area-inset-bottom));
      }
      #orna-input {
        flex: 1; min-width: 0; background: var(--orna-surface-alt); color: var(--orna-text); border: 1px solid var(--orna-border);
        border-radius: 8px; padding: 9px 12px; font-size: calc(13.5px * var(--orna-scale)); font-family: inherit; outline: none;
      }
      #orna-input:focus { border-color: var(--orna-primary); background: var(--orna-surface); }
      #orna-mic {
        background: var(--orna-surface-alt); color: var(--orna-text); border: 1px solid var(--orna-border);
        border-radius: 8px; width: 38px; height: 38px; display: inline-flex; align-items: center; justify-content: center;
        cursor: pointer; flex-shrink: 0;
      }
      #orna-mic.listening { background: #DC2626; color: #FFFFFF; border-color: #DC2626; }
      #orna-send {
        background: var(--orna-primary); color: #FFFFFF; border: none; border-radius: 8px;
        width: 40px; height: 40px; display: inline-flex; align-items: center; justify-content: center;
        cursor: pointer; flex-shrink: 0; transition: background-color 0.15s ease;
      }
      #orna-send:hover { background: var(--orna-primary-hover); }
      #orna-send:disabled { opacity: 0.55; cursor: not-allowed; }
      .orna-chip:disabled, .orna-quick-btn:disabled { opacity: 0.55; pointer-events: none; }
    `;
    document.head.appendChild(style);
  }

  let session = null;
  let rootEl = null;
  let a11yOpen = false;
  let aiStatus = { checked: false, enabled: false, model: '', unconfigured: false, retryAfterTs: 0, remainingDaily: null };
  let isBusy = false;
  const AI_RETRY_COOLDOWN_MS = 60 * 1000;
  const AI_REQUEST_TIMEOUT_MS = 18000;
  let activeRecognition = null;

  function announceSR(msg) {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('orna-sr-status');
    if (!el) return;
    el.textContent = '';
    setTimeout(() => { el.textContent = msg; }, 30);
  }

  function applyA11yToDOM() {
    if (typeof document === 'undefined') return;
    const root = document.getElementById('orna-root');
    if (!root) return;
    const a = getA11y();
    root.style.setProperty('--orna-scale', String(a.scale));
    const effectiveTheme = a.theme === 'auto'
      ? (document.documentElement.classList.contains('dark') ? 'dark' : 'default')
      : a.theme;
    root.setAttribute('data-a11y-theme', effectiveTheme);
    root.setAttribute('data-a11y-spacing', a.readableSpacing ? '1' : '0');
    root.setAttribute('data-a11y-motion', a.reducedMotion ? 'reduced' : 'normal');
    root.setAttribute('data-a11y-targets', a.largeTargets ? 'large' : 'normal');
    root.setAttribute('data-a11y-focus', a.focusHighlight ? 'strong' : 'normal');
    root.setAttribute('data-a11y-wide', a.wide ? '1' : '0');
    const wideBtn = document.getElementById('orna-wide-btn');
    if (wideBtn) {
      wideBtn.classList.toggle('active', a.wide);
      wideBtn.setAttribute('aria-pressed', a.wide ? 'true' : 'false');
    }
    renderA11yDrawer();
  }

  function renderA11yDrawer() {
    const drawer = document.getElementById('orna-a11y-drawer');
    if (!drawer) return;
    const a = getA11y();
    const scales = [
      { v: 1, label: 'רגיל' },
      { v: 1.15, label: 'גדול' },
      { v: 1.3, label: 'גדול+' },
      { v: 1.45, label: 'ענק' }
    ];
    const themes = [
      { v: 'auto', label: 'לפי האתר' },
      { v: 'default', label: 'בהיר' },
      { v: 'dark', label: 'כהה' },
      { v: 'high-contrast', label: 'ניגודיות גבוהה' }
    ];
    const rates = [
      { v: 0.85, label: 'איטי' },
      { v: 1, label: 'רגיל' },
      { v: 1.2, label: 'מהיר' }
    ];
    const sw = (key, label, on) => `
      <button type="button" class="orna-a11y-toggle" data-orna-a11y-toggle="${key}" aria-pressed="${on ? 'true' : 'false'}">
        <span>${label}</span>
        <span class="orna-a11y-pill" aria-hidden="true">${on ? '✓' : ''}</span>
      </button>`;

    drawer.innerHTML = `
      <div class="orna-a11y-head">
        <div class="orna-a11y-title">
          <span class="material-symbols-outlined" style="font-size:18px;" aria-hidden="true">accessibility_new</span>
          <span>נגישות עבור אורנה</span>
        </div>
        <button type="button" class="orna-a11y-reset" id="orna-a11y-reset">איפוס</button>
      </div>

      <div class="orna-a11y-group">
        <span class="orna-a11y-label">גודל טקסט בחלון אורנה (${Math.round(a.scale * 100)}%)</span>
        <div class="orna-seg" role="radiogroup" aria-label="גודל טקסט">
          ${scales.map((s) => `<button type="button" class="orna-seg-btn${a.scale === s.v ? ' active' : ''}" data-orna-a11y-scale="${s.v}" role="radio" aria-checked="${a.scale === s.v}">${s.label}</button>`).join('')}
        </div>
      </div>

      <div class="orna-a11y-group">
        <span class="orna-a11y-label">ערכת תצוגה וניגודיות</span>
        <div class="orna-seg" role="radiogroup" aria-label="ערכת תצוגה">
          ${themes.map((t) => `<button type="button" class="orna-seg-btn${a.theme === t.v ? ' active' : ''}" data-orna-a11y-theme="${t.v}" role="radio" aria-checked="${a.theme === t.v}">${t.label}</button>`).join('')}
        </div>
      </div>

      <div class="orna-a11y-group">
        <span class="orna-a11y-label">התאמות קריאה, תנועה ומקלדת</span>
        <div class="orna-a11y-switches">
          ${sw('readableSpacing', 'ריווח קריא', a.readableSpacing)}
          ${sw('reducedMotion', 'הפחתת אנימציות', a.reducedMotion)}
          ${sw('largeTargets', 'כפתורים מוגדלים', a.largeTargets)}
          ${sw('focusHighlight', 'הדגשת מיקוד מקלדת', a.focusHighlight)}
          ${sw('autoSpeak', 'הקראה קולית אוטומטית', a.autoSpeak)}
          ${sw('wide', 'חלון רחב (דסקטופ)', a.wide)}
        </div>
      </div>

      <div class="orna-a11y-group" style="margin-bottom:0;">
        <span class="orna-a11y-label">קצב הקראה קולית (עברית)</span>
        <div class="orna-seg" role="radiogroup" aria-label="קצב הקראה קולית">
          ${rates.map((r) => `<button type="button" class="orna-seg-btn${a.speechRate === r.v ? ' active' : ''}" data-orna-a11y-rate="${r.v}" role="radio" aria-checked="${a.speechRate === r.v}">${r.label}</button>`).join('')}
        </div>
      </div>
    `;
  }

  function setA11yOpen(open) {
    a11yOpen = !!open;
    const drawer = document.getElementById('orna-a11y-drawer');
    const btn = document.getElementById('orna-a11y-btn');
    if (drawer) drawer.hidden = !a11yOpen;
    if (btn) {
      btn.classList.toggle('active', a11yOpen);
      btn.setAttribute('aria-expanded', a11yOpen ? 'true' : 'false');
    }
    if (a11yOpen) {
      renderA11yDrawer();
      announceSR('נפתח תפריט הנגישות של אורנה');
    }
  }

  // Never cover a price or a heading: while the closed bubble (or its tip) overlaps one, it steps aside
  function watchTotals() {
    const wrap = document.getElementById('orna-fab-wrap');
    if (!wrap) return;
    let queued = false;
    const amountRects = () => {
      const rects = [];
      const range = document.createRange();
      document.querySelectorAll('[data-orna-avoid]').forEach((el) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          if (walker.currentNode.textContent.indexOf('₪') === -1) continue;
          range.selectNodeContents(walker.currentNode);
          rects.push(...range.getClientRects());
        }
      });
      document.querySelectorAll('main h1, main h2, main h3').forEach((el) => {
        range.selectNodeContents(el);
        rects.push(...range.getClientRects());
      });
      return rects;
    };
    const check = () => {
      queued = false;
      // docked inside the bottom bar: it covers nothing, so it never steps aside
      const amounts = getComputedStyle(wrap).getPropertyValue('--orna-docked') ? [] : amountRects();
      Array.from(wrap.children).forEach((part) => {
        const a = part.getBoundingClientRect();
        part.classList.toggle('orna-covering', a.width > 0 && amounts.some((b) =>
          b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top));
      });
    };
    const queue = () => { if (!queued) { queued = true; setTimeout(check, 50); } };
    ['scroll', 'resize', 'load', 'shelfsense:change'].forEach((type) => window.addEventListener(type, queue, { passive: true }));
    if (window.ResizeObserver) { const ro = new ResizeObserver(queue); ro.observe(document.body); ro.observe(wrap); }
    queue();
  }

  function mountWidget() {
    if (typeof document === 'undefined' || !SS || !D) return;
    if (document.getElementById('orna-root')) return;
    injectStyles();

    const page = (location.pathname.split('/').pop() || '').toLowerCase();
    if (page === 'onboarding.html') document.body.classList.add('ss-orna-onboarding');
    if (page === 'dashboard.html' || page === 'cart.html' || page === 'progress.html') document.body.classList.add('ss-orna-right');

    session = loadSession();
    if (!session.messages.length) {
      session.messages.push(makeWelcomeMessage());
      const p = SS.loadProfile();
      session.step = p.name ? 'ready' : 'ask_name';
      saveSession(session);
    }

    const hasMic = !!getSpeechRecognitionCtor();

    rootEl = document.createElement('div');
    rootEl.id = 'orna-root';
    rootEl.innerHTML = `
      <div id="orna-sr-status" class="orna-sr-only" aria-live="polite" aria-atomic="true"></div>
      <div id="orna-fab-wrap" ${session.open ? 'hidden' : ''}>
        <div id="orna-nudge" ${session.nudgeDismissed || session.open ? 'hidden' : ''}>
          <span>היי! אני <strong>אורנה</strong>, התזונאית שלך 🥗 רוצה שנתאים יחד תפריט לפי רמת הפעילות?</span>
          <button type="button" id="orna-nudge-close" aria-label="סגור הצעה">×</button>
        </div>
        <button type="button" id="orna-fab" aria-label="פתח שיחה עם אורנה התזונאית (Alt+O)" aria-expanded="${session.open ? 'true' : 'false'}">
          <span class="orna-fab-avatar">${ORNA_AVATAR_SVG}</span>
          <span class="orna-fab-text">
            <span class="orna-fab-title">אורנה • תזונאית</span>
            <span class="orna-fab-sub">בניית תפריט והתאמה אישית</span>
          </span>
        </button>
      </div>
      <div id="orna-backdrop" ${session.open ? 'style="display:block"' : ''}></div>
      <section id="orna-panel" role="dialog" aria-modal="false" aria-label="שיחה עם אורנה התזונאית" ${session.open ? '' : 'hidden'}>
        <div class="orna-header">
          <div class="orna-header-id">
            <div class="orna-header-avatar">${ORNA_AVATAR_SVG}</div>
            <div style="min-width:0;">
              <div class="orna-header-name">
                <span>אורנה</span>
                <span class="orna-role-pill">תזונאית ShelfSense</span>
                <button type="button" class="orna-mode-pill" id="orna-mode-pill" data-mode="local" title="אורנה פועלת במנוע מקומי בדפדפן">מצב מקומי</button>
              </div>
              <div class="orna-header-sub">תזונה, פעילות ובניית תפריט אישי</div>
            </div>
          </div>
          <div class="orna-header-actions">
            <button type="button" class="orna-icon-btn" id="orna-a11y-btn" title="הגדרות נגישות" aria-label="הגדרות נגישות של אורנה" aria-expanded="false" aria-controls="orna-a11y-drawer">
              <span class="material-symbols-outlined" style="font-size:19px;">accessibility_new</span>
            </button>
            <button type="button" class="orna-icon-btn" id="orna-wide-btn" title="הרחב/כווץ חלון" aria-label="הרחב או כווץ חלון אורנה" aria-pressed="false">
              <span class="material-symbols-outlined" style="font-size:18px;">open_in_full</span>
            </button>
            <button type="button" class="orna-icon-btn" id="orna-reset" title="שיחה חדשה" aria-label="התחל שיחה חדשה">
              <span class="material-symbols-outlined" style="font-size:18px;">refresh</span>
            </button>
            <button type="button" class="orna-icon-btn" id="orna-close" title="סגור (Esc)" aria-label="סגור צ׳אט">
              <span class="material-symbols-outlined" style="font-size:18px;">close</span>
            </button>
          </div>
        </div>
        <div id="orna-a11y-drawer" role="region" aria-label="הגדרות נגישות של אורנה" hidden></div>
        <div class="orna-status-bar" id="orna-status-bar"></div>
        <div class="orna-progress-bar" id="orna-progress-bar" hidden></div>
        <div class="orna-feed" id="orna-feed" aria-live="polite"></div>
        <div class="orna-quick-bar" id="orna-quick-bar" aria-label="פעולות מהירות"></div>
        <form class="orna-composer" id="orna-form" autocomplete="off">
          <input type="text" id="orna-input" placeholder="דבר/י איתי על פעילות, ארוחות או העדפות..." aria-label="הודעה לאורנה" maxlength="500" />
          ${hasMic ? '<button type="button" id="orna-mic" title="הכתבה קולית בעברית" aria-label="הכתבה קולית בעברית"><span class="material-symbols-outlined" style="font-size:19px;">mic</span></button>' : ''}
          <button type="submit" id="orna-send" aria-label="שלח הודעה">
            <span class="material-symbols-outlined" style="font-size:20px;transform:scaleX(-1);">send</span>
          </button>
        </form>
      </section>
    `;
    document.body.appendChild(rootEl);
    applyA11yToDOM();
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('shelfsense:theme', () => {
        if (getA11y().theme === 'auto') applyA11yToDOM();
      });
    }

    // Wire header & panel controls
    document.getElementById('orna-fab').addEventListener('click', () => setOpen(true));
    document.getElementById('orna-close').addEventListener('click', () => setOpen(false));
    document.getElementById('orna-backdrop').addEventListener('click', () => setOpen(false));
    document.getElementById('orna-a11y-btn').addEventListener('click', () => setA11yOpen(!a11yOpen));
    document.getElementById('orna-wide-btn').addEventListener('click', () => {
      const next = !getA11y().wide;
      setA11y({ wide: next }, next ? 'חלון אורנה הורחב' : 'חלון אורנה חזר לרוחב רגיל');
    });
    watchTotals();
    document.getElementById('orna-nudge-close').addEventListener('click', () => {
      session.nudgeDismissed = true;
      saveSession(session);
      document.getElementById('orna-nudge').hidden = true;
    });
    document.getElementById('orna-reset').addEventListener('click', resetConversation);
    const modePill = document.getElementById('orna-mode-pill');
    if (modePill) {
      modePill.addEventListener('click', () => {
        if (aiStatus.enabled && !isBusy) return;
        probeAiStatus(true);
      });
    }

    // Wire accessibility drawer controls (delegated)
    document.getElementById('orna-a11y-drawer').addEventListener('click', (e) => {
      if (e.target.closest('#orna-a11y-reset')) { resetA11y(); return; }
      const sc = e.target.closest('[data-orna-a11y-scale]');
      if (sc) {
        const v = Number(sc.dataset.ornaA11yScale);
        setA11y({ scale: v }, `גודל הטקסט של אורנה שונה ל-${Math.round(v * 100)}%`);
        return;
      }
      const th = e.target.closest('[data-orna-a11y-theme]');
      if (th) {
        const v = th.dataset.ornaA11yTheme;
        const names = { auto: 'לפי האתר', default: 'בהיר', dark: 'כהה', 'high-contrast': 'ניגודיות גבוהה' };
        setA11y({ theme: v }, `ערכת התצוגה של אורנה שונתה ל${names[v] || v}`);
        return;
      }
      const rt = e.target.closest('[data-orna-a11y-rate]');
      if (rt) {
        setA11y({ speechRate: Number(rt.dataset.ornaA11yRate) }, 'קצב ההקראה עודכן');
        return;
      }
      const tg = e.target.closest('[data-orna-a11y-toggle]');
      if (tg) {
        const key = tg.dataset.ornaA11yToggle;
        const nextVal = !getA11y()[key];
        setA11y({ [key]: nextVal }, `${tg.textContent.trim()} ${nextVal ? 'הופעל' : 'כובה'}`);
        if (key === 'autoSpeak' && !nextVal) stopSpeaking();
      }
    });

    // Wire composer
    document.getElementById('orna-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('orna-input');
      const val = input.value.trim();
      if (!val) return;
      input.value = '';
      handleUserInput(val);
    });

    // Wire voice dictation mic (when supported)
    const micBtn = document.getElementById('orna-mic');
    if (micBtn) {
      micBtn.addEventListener('click', () => {
        const Ctor = getSpeechRecognitionCtor();
        if (!Ctor) return;
        if (activeRecognition) {
          try { activeRecognition.stop(); } catch (e) {}
          activeRecognition = null;
          micBtn.classList.remove('listening');
          return;
        }
        try {
          const rec = new Ctor();
          rec.lang = 'he-IL';
          rec.interimResults = false;
          rec.maxAlternatives = 1;
          activeRecognition = rec;
          micBtn.classList.add('listening');
          announceSR('מאזין להכתבה קולית בעברית');
          rec.onresult = (ev) => {
            const transcript = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : '';
            const input = document.getElementById('orna-input');
            if (transcript && input) {
              input.value = transcript;
              input.focus();
            }
          };
          rec.onend = rec.onerror = () => {
            activeRecognition = null;
            micBtn.classList.remove('listening');
          };
          rec.start();
        } catch (e) {
          activeRecognition = null;
          micBtn.classList.remove('listening');
        }
      });
    }

    // Wire quick-actions bar
    document.getElementById('orna-quick-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-orna-quick]');
      if (!btn) return;
      handleUserInput(btn.dataset.ornaQuick);
    });

    // Wire intake progress back button
    document.getElementById('orna-progress-bar').addEventListener('click', (e) => {
      if (e.target.closest('[data-orna-step-back]')) {
        handleUserInput('חזור שלב');
      }
    });

    // Wire interactive feed (chips, swaps, activity tiles, metrics form, prefs picker, TTS)
    const feed = document.getElementById('orna-feed');
    feed.addEventListener('input', (e) => {
      const card = e.target.closest('[data-orna-metrics-card]');
      if (!card) return;
      updateMetricsPreview(card);
    });

    feed.addEventListener('click', (e) => {
      const speakBtn = e.target.closest('.orna-speak-btn');
      if (speakBtn) {
        const idx = Number(speakBtn.dataset.ornaSpeakIdx);
        const msg = session.messages[idx];
        if (msg) speak(msg.text, speakBtn);
        return;
      }

      const chip = e.target.closest('.orna-chip');
      if (chip) { handleUserInput(chip.dataset.chip); return; }

      const actTile = e.target.closest('[data-orna-pick-activity]');
      if (actTile) {
        const map = { low: 'יושבני (0–1 אימונים בשבוע)', moderate: 'פעילות מתונה (2–4 אימונים בשבוע)', high: 'פעילות גבוהה (5+ אימונים בשבוע)' };
        handleUserInput(map[actTile.dataset.ornaPickActivity] || 'פעילות מתונה');
        return;
      }

      const sexBtn = e.target.closest('[data-orna-sex]');
      if (sexBtn) {
        const card = sexBtn.closest('[data-orna-metrics-card]');
        if (!card) return;
        card.querySelectorAll('[data-orna-sex]').forEach((b) => {
          const on = b === sexBtn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-checked', on ? 'true' : 'false');
        });
        updateMetricsPreview(card);
        return;
      }

      if (e.target.closest('[data-orna-submit-metrics]')) {
        const card = e.target.closest('[data-orna-metrics-card]');
        if (!card) return;
        const vals = readMetricsCard(card);
        const sexHe = vals.sex === 'female' ? 'אישה בת' : 'גבר בן';
        handleUserInput(`${sexHe} ${vals.age}, ${vals.height} ס"מ, ${vals.weight} ק"ג`);
        return;
      }

      const tierBtn = e.target.closest('[data-orna-pref-tier]');
      if (tierBtn) {
        const card = tierBtn.closest('[data-orna-prefs-card]');
        if (!card) return;
        card.querySelectorAll('[data-orna-pref-tier]').forEach((b) => {
          const on = b === tierBtn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-checked', on ? 'true' : 'false');
        });
        return;
      }

      const prefPill = e.target.closest('[data-orna-pref-rest], [data-orna-pref-dislike]');
      if (prefPill) {
        const on = !prefPill.classList.contains('active');
        prefPill.classList.toggle('active', on);
        prefPill.setAttribute('aria-pressed', on ? 'true' : 'false');
        return;
      }

      if (e.target.closest('[data-orna-submit-prefs]')) {
        const card = e.target.closest('[data-orna-prefs-card]');
        if (!card) return;
        const activeTierBtn = card.querySelector('[data-orna-pref-tier].active');
        const tier = activeTierBtn ? activeTierBtn.dataset.ornaPrefTier : 'balanced';
        const restrictions = Array.from(card.querySelectorAll('[data-orna-pref-rest].active')).map((b) => b.dataset.ornaPrefRest);
        const dislikes = Array.from(card.querySelectorAll('[data-orna-pref-dislike].active')).map((b) => b.dataset.ornaPrefDislike);
        applyProfilePatch({ tier, restrictions, dislikes, completed: true }, true, session, 'עדכון תקציב והעדפות');
        session.step = 'ready';
        const summaryMsg = {
          role: 'user',
          text: `תקציב ${SS.TIERS[tier].label}${restrictions.length ? ' · ' + restrictions.join(', ') : ''}${dislikes.length ? ' · בלי ' + dislikes.join(', ') : ''}`
        };
        const menuCard = buildMenuCardPayload();
        const reply = {
          role: 'orna',
          text: `מעולה! עדכנתי את התקציב וההעדפות ובניתי לך את התפריט השבועי המדויק שלך 🥗:`,
          card: { type: 'menu', data: menuCard },
          chips: ['החלף מנה בתפריט', 'בטל שינוי', 'איך להוזיל את הסל?']
        };
        session.messages.push(summaryMsg, reply);
        saveSession(session);
        renderAll();
        if (getA11y().autoSpeak) speak(reply.text);
        return;
      }

      const openSwap = e.target.closest('[data-orna-open-swap]');
      if (openSwap) {
        const slot = openSwap.dataset.ornaOpenSwap;
        const reply = buildSwapResponse(slot, session);
        session.messages.push(reply);
        saveSession(session);
        renderAll();
        if (getA11y().autoSpeak) speak(reply.text);
        return;
      }

      const inspectBtn = e.target.closest('[data-orna-inspect-dish]');
      if (inspectBtn) {
        const dishId = inspectBtn.dataset.ornaInspectDish;
        const slot = inspectBtn.dataset.ornaInspectSlot;
        const ctx = ensureContext(session);
        ctx.lastDishId = dishId;
        ctx.lastSlot = slot;
        const detail = buildDishDetailPayload(dishId, slot);
        if (detail) {
          const reply = {
            role: 'orna',
            text: `הנה המצרכים והערכים של **${detail.name}**:`,
            card: { type: 'dish-detail', data: detail },
            chips: ['תחליפי את זה', 'משהו יותר מהיר', 'הצג את התפריט שלי']
          };
          session.messages.push(reply);
          saveSession(session);
          renderAll();
        }
        return;
      }

      const swapBtn = e.target.closest('.orna-swap-pick');
      if (swapBtn) {
        const reply = executeDishSwap(swapBtn.dataset.ornaSwapSlot, swapBtn.dataset.ornaSwapDish, session);
        if (reply) {
          session.messages.push(reply);
          saveSession(session);
          renderAll();
          announceSR('המנה הוחלפה בהצלחה והתפריט עודכן');
          if (getA11y().autoSpeak) speak(reply.text);
        }
        return;
      }

      if (e.target.closest('[data-orna-close]')) setOpen(false);
    });

    // Keyboard accessibility: Alt+O toggles Orna, Escape closes a11y drawer first then panel
    document.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'o' || e.key === 'O' || e.code === 'KeyO')) {
        e.preventDefault();
        setOpen(!(session && session.open));
        return;
      }
      if (e.key === 'Escape' && session && session.open) {
        if (a11yOpen) setA11yOpen(false);
        else setOpen(false);
      }
    });

    window.addEventListener('shelfsense:change', () => {
      updateStatusBar();
      renderQuickBar();
    });

    renderAll();
    probeAiStatus();
  }

  function readMetricsCard(card) {
    const p = SS.loadProfile();
    const sexBtn = card.querySelector('[data-orna-sex].active');
    const age = Math.min(90, Math.max(14, Number(card.querySelector('[data-orna-m="age"]').value) || p.age));
    const height = Math.min(220, Math.max(140, Number(card.querySelector('[data-orna-m="height"]').value) || p.height));
    const weight = Math.min(180, Math.max(38, Number(card.querySelector('[data-orna-m="weight"]').value) || p.weight));
    return { sex: sexBtn ? sexBtn.dataset.ornaSex : p.sex, age, height, weight, activity: p.activity, goal: p.goal };
  }

  function updateMetricsPreview(card) {
    const prev = card.querySelector('[data-orna-m-preview]');
    if (!prev) return;
    const m = SS.calcMacros(readMetricsCard(card));
    prev.innerHTML = `יעד משוער: <strong>${SS.num(m.calories)} קק״ל</strong> · <strong>${m.protein}ג׳ חלבון</strong>`;
  }

  function updateStatusBar() {
    const bar = document.getElementById('orna-status-bar');
    if (!bar || !SS) return;
    const p = SS.loadProfile();
    const who = p.name ? `${esc(p.name)} · ` : '';
    const act = (SS.ACTIVITY[p.activity] || SS.ACTIVITY.moderate).label;
    bar.innerHTML = `
      <span><span class="orna-status-dot"></span>${who}פעילות: <strong>${esc(act)}</strong></span>
      <span>${SS.num(p.calories)} קק״ל · ${p.protein}ג׳ חלבון</span>
    `;
  }

  function renderProgressBar() {
    const bar = document.getElementById('orna-progress-bar');
    if (!bar || !session) return;
    const steps = ['ask_name', 'ask_activity', 'ask_goal', 'ask_metrics', 'ask_restrictions'];
    const idx = steps.indexOf(session.step === 'ask_budget' ? 'ask_restrictions' : session.step);
    if (idx === -1) { bar.hidden = true; return; }
    bar.hidden = false;
    const pct = Math.round(((idx + 1) / steps.length) * 100);
    bar.innerHTML = `
      <span>שלב ${idx + 1} מתוך ${steps.length}</span>
      <div class="orna-progress-track" aria-hidden="true"><div class="orna-progress-fill" style="width:${pct}%;"></div></div>
      ${idx > 0 ? '<button type="button" class="orna-back-step" data-orna-step-back="1">חזרה</button>' : ''}
    `;
  }

  function readProgressSummary() {
    try {
      if (window.ShelfSenseProgress && typeof window.ShelfSenseProgress.readCache === 'function') {
        const cached = window.ShelfSenseProgress.readCache();
        return cached && cached.summary ? cached.summary : null;
      }
      const s = JSON.parse(localStorage.getItem('shelfsense_session'));
      const key = 'shelfsense_progress' + (s && s.email ? ':' + s.email : '');
      const raw = JSON.parse(localStorage.getItem(key));
      if (!raw || typeof raw !== 'object') return null;
      if (raw.summary) return raw.summary;
      const snaps = Array.isArray(raw.snapshots) ? raw.snapshots : [];
      const wts = Array.isArray(raw.weights) ? raw.weights : [];
      const totalChainSavings = snaps.reduce((acc, x) => acc + Math.max(0, (Number(x.alt_store_total) || 0) - (Number(x.cart_total) || 0)), 0);
      const withinBudgetCount = snaps.filter((x) => Number(x.budget) > 0 && Number(x.cart_total) <= Number(x.budget)).length;
      const avgWeeklySpent = snaps.length ? snaps.reduce((acc, x) => acc + (Number(x.cart_total) || 0), 0) / snaps.length : 0;
      const sortedW = wts.slice().sort((a, b) => String(a.logged_on).localeCompare(String(b.logged_on)));
      const latestWeightKg = sortedW.length ? Number(sortedW[sortedW.length - 1].weight_kg) : null;
      const startWeightKg = sortedW.length ? Number(sortedW[0].weight_kg) : null;
      return {
        weeksCount: snaps.length,
        totalChainSavings: Math.round(totalChainSavings * 100) / 100,
        avgWeeklySpent: Math.round(avgWeeklySpent * 100) / 100,
        withinBudgetRate: snaps.length ? Math.round((withinBudgetCount / snaps.length) * 100) : 0,
        latestWeightKg,
        weightDeltaKg: sortedW.length >= 2 ? Math.round((latestWeightKg - startWeightKg) * 10) / 10 : (sortedW.length === 1 ? 0 : null)
      };
    } catch (e) {
      return null;
    }
  }

  function renderQuickBar() {
    const bar = document.getElementById('orna-quick-bar');
    if (!bar || !session) return;
    const hasUndo = session.context && session.context.undoStack && session.context.undoStack.length > 0;
    const actions = [
      { label: 'התפריט שלי', cmd: 'הצג את התפריט שלי' },
      { label: 'החלף מנה', cmd: 'החלף מנה בתפריט' },
      { label: 'העדפות ותקציב', cmd: 'פתח העדפות ותקציב' },
      { label: 'בנה מחדש', cmd: 'בוא נבנה תפריט מחדש' },
      { label: 'סל ורשתות', cmd: 'מה יש לי בסל?' },
      { label: 'ההתקדמות שלי', cmd: 'איך ההתקדמות שלי?' }
    ];
    bar.innerHTML =
      (hasUndo ? '<button type="button" class="orna-quick-btn undo" data-orna-quick="בטל שינוי">↩ בטל שינוי</button>' : '') +
      actions.map((a) => `<button type="button" class="orna-quick-btn" data-orna-quick="${esc(a.cmd)}">${esc(a.label)}</button>`).join('');
  }

  function renderFeed(showTyping) {
    const feed = document.getElementById('orna-feed');
    if (!feed || !session) return;
    const lastIdx = session.messages.length - 1;
    const canSpeak = typeof window !== 'undefined' && !!window.speechSynthesis;
    feed.innerHTML = session.messages.map((m, idx) => {
      const isLast = idx === lastIdx && !showTyping;
      const chipsHTML = (isLast && m.chips && m.chips.length)
        ? `<div class="orna-chips">${m.chips.map((c) => `<button type="button" class="orna-chip" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div>`
        : '';
      const badgeHTML = m.blocked && m.badge
        ? `<span class="orna-block-badge"><span class="material-symbols-outlined" style="font-size:13px;" aria-hidden="true">shield</span>${esc(m.badge)}</span>`
        : '';
      const speakBtnHTML = m.role === 'orna' && canSpeak
        ? `<button type="button" class="orna-speak-btn" data-orna-speak-idx="${idx}" title="הקרא הודעה" aria-label="הקרא הודעה"><span class="material-symbols-outlined" style="font-size:15px;">volume_up</span></button>`
        : '';
      return `
        <div class="orna-msg ${m.role}${m.blocked ? ' blocked' : ''}">
          ${badgeHTML}
          <div class="orna-bubble-row">
            <div class="orna-bubble">${formatRichText(m.text)}</div>
            ${speakBtnHTML}
          </div>
          ${m.card ? renderCardHTML(m.card) : ''}
          ${chipsHTML}
        </div>`;
    }).join('') + (showTyping
      ? `<div class="orna-typing" role="status" aria-label="${isBusy ? 'אורנה חושבת' : 'אורנה מקלידה'}"><span class="orna-typing-dots"><span class="orna-dot"></span><span class="orna-dot"></span><span class="orna-dot"></span></span>${isBusy ? '<span class="orna-typing-label">אורנה חושבת...</span>' : ''}</div>`
      : '');
    feed.scrollTop = feed.scrollHeight;
  }

  function renderAll(showTyping) {
    updateStatusBar();
    renderProgressBar();
    renderQuickBar();
    renderFeed(showTyping);
  }

  function setOpen(isOpen) {
    if (!session) return;
    session.open = !!isOpen;
    if (isOpen) session.nudgeDismissed = true;
    else {
      setA11yOpen(false);
      stopSpeaking();
    }
    saveSession(session);
    const panel = document.getElementById('orna-panel');
    const fabWrap = document.getElementById('orna-fab-wrap');
    const backdrop = document.getElementById('orna-backdrop');
    const fab = document.getElementById('orna-fab');
    const nudge = document.getElementById('orna-nudge');
    if (panel) {
      panel.hidden = !isOpen;
      panel.classList.toggle('orna-animate', isOpen && !getA11y().reducedMotion);
    }
    if (fabWrap) fabWrap.hidden = isOpen;
    if (backdrop) backdrop.style.display = isOpen ? 'block' : 'none';
    if (fab) fab.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (nudge && session.nudgeDismissed) nudge.hidden = true;
    if (isOpen) {
      renderAll(false);
      setTimeout(() => {
        const input = document.getElementById('orna-input');
        if (input) input.focus();
      }, 40);
    } else if (fab) {
      fab.focus();
    }
  }

  function hasCloudBackend() {
    try {
      const neon = window.ShelfSenseNeon;
      return Boolean(neon && neon.CONFIG && neon.CONFIG.apiUrl && typeof neon.readSession === 'function' && neon.readSession());
    } catch (e) {
      return false;
    }
  }

  function setAiModeBadge(mode, customTitle) {
    const pill = document.getElementById('orna-mode-pill');
    if (!pill) return;
    if (mode === 'ai') {
      pill.dataset.mode = 'ai';
      pill.textContent = '✨ AI חי';
      const rem = Number.isFinite(aiStatus.remainingDaily) ? ` · נותרו ${aiStatus.remainingDaily} הודעות להיום` : '';
      pill.title = customTitle || ((aiStatus.model ? `מופעל ע״י ${aiStatus.model}` : 'מופעל ע״י Gemini AI דרך שרת ShelfSense') + rem);
      pill.setAttribute('aria-label', pill.title);
    } else {
      pill.dataset.mode = 'local';
      pill.textContent = 'מצב מקומי';
      pill.title = customTitle || (aiStatus.retryAfterTs > Date.now()
        ? 'מעבר זמני למצב מקומי — לחצו לניסיון חוזר'
        : 'אורנה פועלת במנוע הכללים המקומי בדפדפן — לחצו לבדיקת חיבור');
      pill.setAttribute('aria-label', pill.title);
    }
  }

  async function probeAiStatus(announce) {
    if (!hasCloudBackend()) {
      aiStatus = { checked: true, enabled: false, model: '', unconfigured: true, retryAfterTs: 0, remainingDaily: null };
      setAiModeBadge('local', 'מצב מקומי (ללא חיבור שרת)');
      return;
    }
    try {
      const st = await window.ShelfSenseNeon.rest('/api/orna/status', { timeoutMs: 8000 });
      if (st && st.enabled) {
        aiStatus = {
          checked: true,
          enabled: true,
          model: String(st.model || ''),
          unconfigured: false,
          retryAfterTs: 0,
          remainingDaily: aiStatus.remainingDaily
        };
        setAiModeBadge('ai');
        if (announce) announceSR('אורנה התחברה חזרה למצב AI חי');
      } else {
        aiStatus = {
          checked: true,
          enabled: false,
          model: String((st && st.model) || ''),
          unconfigured: true,
          retryAfterTs: 0,
          remainingDaily: null
        };
        setAiModeBadge('local', 'אורנה פועלת במנוע מקומי בדפדפן (מפתח AI לא הוגדר)');
      }
    } catch (e) {
      aiStatus = {
        checked: true,
        enabled: false,
        model: '',
        unconfigured: false,
        retryAfterTs: Date.now() + AI_RETRY_COOLDOWN_MS,
        remainingDaily: null
      };
      setAiModeBadge('local', 'מעבר זמני למצב מקומי — לחצו לניסיון חוזר');
    }
  }

  function buildLiveContext(sess) {
    const p = SS.loadProfile();
    const menu = SS.currentMenu();
    const cartState = SS.loadCart();
    const cart = SS.currentCart();
    const ctx = ensureContext(sess);
    const tier = SS.TIERS[p.tier] || SS.TIERS.balanced;
    const page = (location.pathname.split('/').pop() || '').toLowerCase();

    const menuItems = Object.keys(D.SLOTS).map((slot) => {
      const dishId = menu[slot];
      const dish = dishId ? D.dishFor(dishId, p) : null;
      return {
        slot,
        label: D.SLOTS[slot].label,
        dishId: dishId || '',
        name: dish ? dish.name : '',
        kcal: dish ? dish.kcal : 0,
        protein: dish ? dish.protein : 0,
        carbs: dish ? dish.carbs : 0,
        fat: dish ? dish.fat : 0,
        prep: dish ? dish.prep : 0
      };
    });

    const swapCandidates = {};
    Object.keys(D.SLOTS).forEach((slot) => {
      const opts = D.swapOptions(slot, p, menu[slot], menu, cartState);
      swapCandidates[slot] = opts.slice(0, 12).map((o) => ({
        id: o.id,
        name: o.dish.name,
        kcal: o.dish.kcal,
        protein: o.dish.protein,
        prep: o.dish.prep,
        kcalDiffPct: Math.round(o.kcalDiff * 100),
        proteinDiffPct: Math.round(o.proteinDiff * 100),
        costDiff: o.costDiff
      }));
    });

    let viewingDish = null;
    if (page === 'recipe.html') {
      try {
        const qDish = new URLSearchParams(location.search).get('dish');
        if (qDish && D.DISHES[qDish]) {
          const vd = D.dishFor(qDish, p);
          if (vd) {
            viewingDish = {
              id: qDish,
              name: vd.name,
              kcal: vd.kcal,
              protein: vd.protein,
              carbs: vd.carbs,
              fat: vd.fat,
              prep: vd.prep,
              ingredients: vd.ing.slice(0, 14).map(([pid]) => (D.PRODUCTS[pid] ? D.PRODUCTS[pid].name : '')).filter(Boolean)
            };
          }
        }
      } catch (e) { /* ignore invalid query string */ }
    }

    const topItems = cart && Array.isArray(cart.inCart)
      ? cart.inCart.slice().sort((a, b) => b.total - a.total).slice(0, 8).map((l) => ({
        name: l.product.name,
        total: l.total,
        packs: l.packs,
        brand: l.brand.name
      }))
      : [];

    return {
      page,
      step: (sess && sess.step) || 'idle',
      lastSlot: ctx.lastSlot || '',
      lastDishId: ctx.lastDishId || '',
      profile: {
        name: p.name || '',
        sex: p.sex || 'male',
        age: p.age,
        height: p.height,
        weight: p.weight,
        activity: p.activity,
        goal: p.goal,
        calories: p.calories,
        protein: p.protein,
        carbs: p.carbs,
        fat: p.fat,
        tier: p.tier,
        people: p.people || 1,
        restrictions: Array.isArray(p.restrictions) ? p.restrictions : [],
        dislikes: Array.isArray(p.dislikes) ? p.dislikes : []
      },
      menu: menuItems,
      swapCandidates,
      viewingDish,
      cart: cart ? {
        store: cart.store,
        total: cart.total,
        packs: cart.packs,
        budget: tier.budget,
        chains: cart.chains,
        topItems
      } : null,
      progress: readProgressSummary()
    };
  }

  function applyServerAction(aiRes, sess) {
    const chips = Array.isArray(aiRes.chips) ? aiRes.chips.slice(0, 4) : [];
    const baseText = String(aiRes.reply || '').trim();

    if (aiRes.blocked || aiRes.allowed === false) {
      return {
        role: 'orna',
        blocked: true,
        badge: aiRes.badge || 'נושא מחוץ לתחום התזונה',
        text: baseText,
        chips
      };
    }

    const ctx = ensureContext(sess);
    const action = aiRes.action && typeof aiRes.action === 'object' ? aiRes.action : { type: 'none' };
    const ensureUndoChip = (list) => (list.includes('בטל שינוי') ? list : ['בטל שינוי', ...list].slice(0, 4));

    if (action.type === 'show_menu') {
      ctx.lastIntent = 'menu';
      return {
        role: 'orna',
        text: baseText,
        card: { type: 'menu', data: buildMenuCardPayload() },
        chips: chips.length ? chips : ['איך להוזיל את הסל?', 'החלף מנה בתפריט']
      };
    }

    if (action.type === 'show_swap') {
      const swapReply = buildSwapResponse(action.slot || null, sess, action.sort_pref || null);
      return {
        role: 'orna',
        text: baseText || swapReply.text,
        card: swapReply.card || undefined,
        chips: chips.length ? chips : swapReply.chips
      };
    }

    if (action.type === 'execute_swap') {
      const swapReply = executeDishSwap(action.slot, action.dish_id, sess);
      if (swapReply) {
        announceSR('המנה הוחלפה בהצלחה והתפריט עודכן');
        return {
          role: 'orna',
          text: baseText || swapReply.text,
          chips: ensureUndoChip(chips.length ? chips : swapReply.chips)
        };
      }
    }

    if (action.type === 'show_dish') {
      const detail = buildDishDetailPayload(action.dish_id, action.slot || null);
      if (detail) {
        ctx.lastDishId = action.dish_id;
        if (action.slot) ctx.lastSlot = action.slot;
        return {
          role: 'orna',
          text: baseText || `הנה המצרכים והערכים של **${detail.name}**:`,
          card: { type: 'dish-detail', data: detail },
          chips: chips.length ? chips : ['תחליפי את זה', 'הצג את התפריט שלי']
        };
      }
    }

    if (action.type === 'show_progress') {
      const prog = readProgressSummary();
      const page = (location.pathname.split('/').pop() || '').toLowerCase();
      const hasData = !!(prog && (prog.weeksCount || prog.latestWeightKg != null));
      return {
        role: 'orna',
        text: baseText,
        card: { type: 'progress', data: { hasData, onProgressPage: page === 'progress.html', summary: prog } },
        chips: chips.length ? chips : ['איך להוזיל את הסל?', 'הצג את התפריט שלי']
      };
    }

    if (action.type === 'open_card') {
      const p = SS.loadProfile();
      if (action.card_type === 'activity-picker') {
        return { role: 'orna', text: baseText, card: { type: 'activity-picker', data: { current: p.activity } }, chips };
      }
      if (action.card_type === 'metrics-form') {
        return {
          role: 'orna',
          text: baseText,
          card: { type: 'metrics-form', data: { sex: p.sex, age: p.age, height: p.height, weight: p.weight, activity: p.activity, goal: p.goal } },
          chips
        };
      }
      if (action.card_type === 'prefs-picker') {
        return {
          role: 'orna',
          text: baseText,
          card: { type: 'prefs-picker', data: { tier: p.tier, restrictions: p.restrictions || [], dislikes: p.dislikes || [] } },
          chips
        };
      }
    }

    if (action.type === 'update_profile' && action.profile_patch && typeof action.profile_patch === 'object') {
      const rp = action.profile_patch;
      const cur = SS.loadProfile();
      const patch = {};
      if (rp.name) patch.name = rp.name;
      if (rp.sex) patch.sex = rp.sex;
      if (rp.age !== undefined) patch.age = rp.age;
      if (rp.height !== undefined) patch.height = rp.height;
      if (rp.weight !== undefined) patch.weight = rp.weight;
      if (rp.activity) patch.activity = rp.activity;
      if (rp.goal) patch.goal = rp.goal;
      if (rp.tier) patch.tier = rp.tier;

      let touchedRest = false;
      let nextRest = Array.isArray(cur.restrictions) ? cur.restrictions.slice() : [];
      if (Array.isArray(rp.remove_restrictions) && rp.remove_restrictions.length) {
        nextRest = nextRest.filter((x) => !rp.remove_restrictions.includes(x));
        touchedRest = true;
      }
      if (Array.isArray(rp.add_restrictions) && rp.add_restrictions.length) {
        rp.add_restrictions.forEach((r) => { if (!nextRest.includes(r)) nextRest.push(r); });
        if (nextRest.includes('טבעוני')) nextRest = nextRest.filter((x) => x !== 'צמחוני');
        touchedRest = true;
      }
      if (touchedRest) patch.restrictions = nextRest;

      let touchedDis = false;
      let nextDis = Array.isArray(cur.dislikes) ? cur.dislikes.slice() : [];
      if (Array.isArray(rp.remove_dislikes) && rp.remove_dislikes.length) {
        nextDis = nextDis.filter((x) => !rp.remove_dislikes.includes(x));
        touchedDis = true;
      }
      if (Array.isArray(rp.add_dislikes) && rp.add_dislikes.length) {
        rp.add_dislikes.forEach((d) => { if (!nextDis.includes(d)) nextDis.push(d); });
        touchedDis = true;
      }
      if (touchedDis) patch.dislikes = nextDis;

      if (Object.keys(patch).length > 0) {
        applyProfilePatch(patch, true, sess, 'עדכון פרופיל ע״י אורנה');
        announceSR('הפרופיל והתפריט עודכנו');
        return {
          role: 'orna',
          text: baseText,
          card: { type: 'menu', data: buildMenuCardPayload() },
          chips: ensureUndoChip(chips.length ? chips : ['החלף מנה בתפריט', 'איך להוזיל את הסל?'])
        };
      }
    }

    if (action.type === 'switch_store' && ['רמי לוי', 'שופרסל'].includes(action.store)) {
      pushUndo(sess, `החלפת רשת ל-${action.store}`);
      const c = SS.loadCart();
      c.store = action.store;
      SS.saveCart(c);
      SS.apply();
      announceSR(`הרשת בסל הוחלפה ל-${action.store}`);
      return {
        role: 'orna',
        text: baseText || `העברתי את סל הקניות שלך ל-**${action.store}** ✅`,
        chips: ensureUndoChip(chips.length ? chips : ['מה יש לי בסל?', 'הצג את התפריט שלי'])
      };
    }

    if (action.type === 'undo') {
      const undoReply = executeUndo(sess);
      return {
        role: 'orna',
        text: undoReply.text,
        chips: chips.length ? chips : undoReply.chips
      };
    }

    if (action.type === 'open_a11y') {
      return {
        role: 'orna',
        text: baseText,
        openA11y: true,
        chips
      };
    }

    return {
      role: 'orna',
      text: baseText,
      chips
    };
  }

  function finishWithReply(reply) {
    session.messages.push(reply);
    saveSession(session);
    renderAll(false);
    if (reply.openA11y) setA11yOpen(true);
    if (getA11y().autoSpeak) speak(reply.text);
  }

  function setBusy(busy) {
    isBusy = !!busy;
    const sendBtn = document.getElementById('orna-send');
    if (sendBtn) sendBtn.disabled = isBusy;
    const panel = document.getElementById('orna-panel');
    if (panel) panel.classList.toggle('orna-busy', isBusy);
  }

  async function handleUserInput(text) {
    const clean = String(text || '').trim();
    if (!clean || isBusy) return;
    stopSpeaking();

    const isDirectLocalCmd =
      /^בטל\s*שינוי$/.test(clean) ||
      (INTAKE_ORDER.includes(session.step) && /^(להשאיר את הנתונים הקיימים|חזור שלב|חזרה שלב|שלב קודם|ללא הגבלות — תבני תפריט|כשר \(בשר וחלב בנפרד\) — תבני תפריט|צמחוני — תבני תפריט)$/.test(clean));

    const recentHistory = session.messages.slice(-10).map((m) => ({
      role: m.role === 'user' ? 'user' : 'orna',
      text: String(m.text || '').slice(0, 500)
    }));

    session.messages.push({ role: 'user', text: clean });
    saveSession(session);

    const cooldownElapsed = aiStatus.retryAfterTs > 0 && Date.now() >= aiStatus.retryAfterTs;
    const canTryAi = hasCloudBackend() && !aiStatus.unconfigured && (!aiStatus.checked || aiStatus.enabled || cooldownElapsed);
    const tryAi = !isDirectLocalCmd && canTryAi;

    if (!tryAi) {
      const instant = getA11y().reducedMotion;
      if (instant) {
        finishWithReply(processMessage(clean, session));
      } else {
        renderAll(true);
        setTimeout(() => finishWithReply(processMessage(clean, session)), 260);
      }
      return;
    }

    setBusy(true);
    renderAll(true);
    announceSR('אורנה חושבת');
    try {
      const res = await window.ShelfSenseNeon.rest('/api/orna/chat', {
        method: 'POST',
        timeoutMs: AI_REQUEST_TIMEOUT_MS,
        body: {
          message: clean,
          history: recentHistory,
          context: buildLiveContext(session)
        }
      });
      if (res && res.mode === 'ai') {
        aiStatus = {
          checked: true,
          enabled: true,
          model: String(res.model || aiStatus.model || ''),
          unconfigured: false,
          retryAfterTs: 0,
          remainingDaily: Number.isFinite(res.remainingDaily) ? res.remainingDaily : aiStatus.remainingDaily
        };
        setAiModeBadge('ai');
      }
      finishWithReply(applyServerAction(res || {}, session));
    } catch (err) {
      if (err && err.status === 429) {
        const retrySec = err.data && Number(err.data.retryAfterSec);
        const msg = (err.data && err.data.reply)
          || (retrySec > 0
            ? `שלחת הרבה הודעות בזמן קצר 😊 אפשר להמשיך שוב בעוד ${retrySec} שניות.`
            : 'שלחת הרבה הודעות בזמן קצר 😊 אפשר להמשיך שוב בעוד כמה שניות.');
        finishWithReply({
          role: 'orna',
          blocked: true,
          badge: 'האטת קצב זמנית',
          text: msg,
          chips: ['הצג את התפריט שלי', 'מה יש לי בסל?']
        });
      } else {
        const unconfigured = Boolean(err && err.status === 503 && err.data && err.data.reason === 'AI_UNCONFIGURED');
        if (unconfigured) {
          aiStatus = { checked: true, enabled: false, model: '', unconfigured: true, retryAfterTs: 0, remainingDaily: null };
          setAiModeBadge('local', 'אורנה פועלת במנוע מקומי בדפדפן (מפתח AI לא הוגדר)');
        } else {
          aiStatus = {
            checked: true,
            enabled: false,
            model: aiStatus.model || '',
            unconfigured: false,
            retryAfterTs: Date.now() + AI_RETRY_COOLDOWN_MS,
            remainingDaily: aiStatus.remainingDaily
          };
          setAiModeBadge('local', 'מעבר זמני למצב מקומי — לחצו לניסיון חוזר');
        }
        finishWithReply(processMessage(clean, session));
      }
    } finally {
      setBusy(false);
    }
  }

  function resetConversation() {
    stopSpeaking();
    const wasOpen = session ? session.open : true;
    session = DEFAULT_SESSION();
    session.open = wasOpen;
    session.nudgeDismissed = true;
    const p = SS.loadProfile();
    session.step = p.completed ? 'ready' : (p.name ? 'ask_activity' : 'ask_name');
    session.messages.push(makeWelcomeMessage());
    saveSession(session);
    renderAll(false);
    announceSR('התחילה שיחה חדשה עם אורנה');
  }

  window.ShelfSenseOrna = {
    classifyTopic,
    extractEntities,
    processMessage,
    executeDishSwap,
    executeUndo,
    getA11y,
    setA11y,
    resetA11y,
    speak,
    stopSpeaking,
    open: () => setOpen(true),
    close: () => setOpen(false),
    reset: resetConversation,
    getState: () => session,
    getAiStatus: () => Object.assign({}, aiStatus)
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountWidget);
    else mountWidget();
  }
})();
