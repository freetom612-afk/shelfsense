# Builds the redesigned copies (*-v2.html) from the original pages.
# The originals are never changed. A copy differs only in: link targets, the redesign
# style/script tags and a body class. Page scripts and data stay the same.
# Run again after an original page changes:  pwsh scripts/build-v2-pages.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$utf8 = [Text.UTF8Encoding]::new($false)
$pages = 'index','dashboard','cart','recipe','cook','onboarding','household','account','accessibility','low-calorie-recipes','short','reel'

foreach ($page in $pages) {
  $html = [IO.File]::ReadAllText((Join-Path $root "$page.html"))

  # Links between redesigned pages. Sign-in has no redesigned copy.
  $map = @{}; foreach ($p in $pages) { $map[$p] = "$p-v2" }
  $map['dashboard'] = 'plan-v2'; $map['cart'] = 'list-v2'
  $map[$page] = "$page-v2"
  $names = ($map.Keys | Sort-Object Length -Descending | ForEach-Object { [regex]::Escape($_) }) -join '|'
  $html = [regex]::Replace($html, "(?<![\w-])($names)\.html", { param($m) $map[$m.Groups[1].Value] + '.html' })

  # The accessibility statement is public; the sign-in guard only exempts the original file name.
  if ($page -eq 'accessibility') { $html = $html.Replace('<script src="assets/auth.js"></script>', '') }

  # No promises we cannot back up (the file is saved with a BOM so the Hebrew stays intact).
  if ($page -eq 'index') { $html = $html.Replace('חוסך זמן ומבטיח שתמיד יהיה לכם אוכל מוכן ומדויק.', 'ומאפשר לבשל פעם אחת לכמה ימים.') }

  if ($page -eq 'index') {
    $html = $html.Replace('המהפכה של ShelfSense', 'הדרך של ShelfSense')
    $html = $html -replace 'כל מסך תוכנן ברמת דיוק עילאית לפי ה-Design System של ShelfSense:', 'בכל מסך:'
  }

  # Claims without backing (QA). Each pair is old text, new text.
  $claims = @{
    'index' = @(
      @('תזונה מדויקת • סל חכם', 'תפריט שבועי • סל חכם'),
      @('תזונה מדויקת ומאקרו.', 'תפריט לפי מאקרו.'),
      @('±5% דיוק קלורי ומאקרו', 'בהחלפת מנה: ±5% קלוריות, ±10% חלבון'),
      @('כפתור "החלף מנה (±5%)" ששומר אוטומטית על ערכי המאקרו', 'כפתור "החלף מנה" ששומר על ±5% קלוריות ו-±10% חלבון'),
      @('מארז ירקות מדויק', 'מארז ירקות'),
      # app screenshots in the mockup: copies with the word removed
      @('assets/screen20.png', 'assets/screen20-v2.png'),
      @('assets/screen14.png', 'assets/screen14-v2.png'),
      @('assets/screen.png', 'assets/screen-v2.png'))
    'low-calorie-recipes' = @(,@('תזונה מדויקת • סל חכם', 'תפריט שבועי • סל חכם'))
    'dashboard' = @(@('אחריות דיוק תזונתי ShelfSense', 'כללי ההחלפה ב-ShelfSense'), @('תזונה מדויקת • סל חכם', 'תפריט שבועי • סל חכם'))
    'cart' = @(,@('תזונה מדויקת • סל חכם', 'תפריט שבועי • סל חכם'))
    'onboarding' = @(@('סל קניות מדויק', 'סל קניות לפי התפריט'), @('תזונה מדויקת • סל חכם', 'תפריט שבועי • סל חכם'))
    'recipe' = @(@('רשימת מצרכים מדויקת', 'רשימת מצרכים'), @('בדיוק כמו ברגע הבישול', 'כמו ברגע הבישול'),
      @('הערכים התזונתיים כאן מדויקים למנה זו.', 'הערכים התזונתיים כאן הם למנה זו.'),
      # Stray "$" before the step timer badge and step title (same fix as the live site)
      @('$${min ? ', '${min ? '), @('>$${t}</h3>', '>${t}</h3>'))
    'reel' = @(
      @('ערכים תזונתיים מדויקים למנה אחת', 'ערכים תזונתיים למנה אחת'),
      @('מדויק ליעד חיטוב', 'למנה אחת'),
      @('>14.8K</span>', '>אהבתי</span>'),
      @('>324</span>', '>תגובות</span>'))
  }
  foreach ($c in $claims[$page]) {
    if (-not $html.Contains($c[0])) { throw "claim text not found in $page : $($c[0])" }
    $html = $html.Replace($c[0], $c[1])
  }

  # Brand colors for the Tailwind pages
  $html = $html.Replace('<script src="assets/theme.js"></script>', '<script src="assets/theme.js"></script><script src="assets/redesign-theme.js"></script>')

  $head = "<link rel=`"stylesheet`" href=`"assets/redesign-pages.css`">`n</head>"
  $html = ([regex]'</head>').Replace($html, { $head }, 1)

  $cls = "v2 v2-$page"
  if ($page -eq 'onboarding') { $cls += ' ss-orna-onboarding' }
  if ($page -in 'dashboard','cart') { $cls += ' ss-orna-right' }
  $html = ([regex]'<body\b([^>]*)>').Replace($html, {
    param($m)
    $a = $m.Groups[1].Value
    if ($a -match 'class="') { '<body' + ($a -replace 'class="', "class=`"$cls ") + '>' } else { "<body class=`"$cls`"$a>" }
  }, 1)

  $i = $html.LastIndexOf('</body>')
  if ($i -lt 0) { throw "no </body> in $page" }
  $html = $html.Insert($i, "<script src=`"assets/redesign-links.js`"></script>`n")

  [IO.File]::WriteAllText((Join-Path $root "$page-v2.html"), $html, $utf8)
  "built $page-v2.html"
}
