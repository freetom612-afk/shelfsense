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
