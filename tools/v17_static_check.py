#!/usr/bin/env python3
"""Static port of tests/ipad_compat.test.mjs for the v17 deploy (node is not
installed in this workspace). Run from the repo root:

    python3 tools/v17_static_check.py

Covers the checks that gate the deploy:
  1) ES2018+ syntax / builtins in the six shipped scripts (Safari 12)
  2) CSS: no inset / min|max|clamp / dvh / aspect-ratio / flex gap, env fallback
  3) release consistency: build v17 in index/app/sw, six ?v=17 refs, sw precache
  4) the 21-piece set and the v17 4:5 card (calc(90% * 0.6), cover, six foci)
  5) every slide src/poster file exists, parentheses balance, esprima parse
"""
import json
import os
import re
import sys

import esprima

fails = []
total = [0]


def ok(cond, name):
    total[0] += 1
    if not cond:
        fails.append(name)


def read(p):
    with open(p, encoding='utf-8') as fh:
        return fh.read().replace('\r\n', '\n')


def strip_js(src):
    src = re.sub(r'/\*[\s\S]*?\*/', '', src)
    return re.sub(r"(^|[^:'\"\\])//[^\n]*", r'\1', src)


FORBIDDEN = [
    (r'\?\.(?=[A-Za-z_$\[(])', 'optional chaining ?.'),
    (r'\?\?', 'nullish ??'),
    (r'(\|\||&&|\?\?)=', 'logical assignment'),
    (r'\(\?<[=!]', 'regex lookbehind'),
    (r'\b\d+_\d+\b', 'numeric separator'),
    (r'\.at\(\s*-?\d', 'Array.prototype.at'),
    (r'Object\.fromEntries|(?<!clients)\.matchAll\(|Promise\.allSettled|Promise\.any\('
     r'|globalThis|\.replaceAll\(|structuredClone|Object\.hasOwn\(', 'post-2018 builtin'),
    (r'\bstatic\s*\{|^\s*#[A-Za-z_]\w*\s*[=;]', 'class static block / private field'),
    (r'\bimport\s*\(', 'dynamic import'),
]
FILES = ['js/app.js', 'js/gallery.js', 'js/weather.js', 'js/audio.js', 'effects.js', 'sw.js']
for f in FILES:
    s = strip_js(read(f))
    for rx, what in FORBIDDEN:
        ok(not re.search(rx, s, re.M), '%s: no %s' % (f, what))

# ---------- CSS ----------
css = read('css/style.css')
css_nc = re.sub(r'/\*[\s\S]*?\*/', '', css)
ok(not re.search(r'(^|[;{\s])inset\s*:', css_nc, re.M), 'css: no inset')
ok(not re.search(r'\b(min|max|clamp)\(', css_nc), 'css: no min()/max()/clamp()')
ok(not re.search(r'\b\d*\.?\d+(dvh|dvw|svh|lvh|svw|lvw)\b', css_nc), 'css: no dynamic viewport units')
ok(':focus-visible' not in css_nc, 'css: no :focus-visible')
ok(not re.search(r'aspect-ratio\s*:', css_nc), 'css: no aspect-ratio')
for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', css_nc):
    sel, body = m.group(1), m.group(2)
    if re.search(r'(^|;|\s)gap\s*:', body):
        ok('display: grid' in body.replace('display:grid', 'display: grid'),
           'css: flex gap in %s' % sel.strip())
        ok('grid-gap' in body, 'css: gap without grid-gap in %s' % sel.strip())
    decls = [d.strip() for d in body.split(';') if d.strip()]
    for i, d in enumerate(decls):
        if 'env(' not in d:
            continue
        prop = d.split(':')[0].strip()
        ok(any(p.split(':')[0].strip() == prop and 'env(' not in p for p in decls[:i]),
           'css: env() fallback for %s %s' % (sel.strip(), prop))

# ---------- release consistency ----------
html = read('index.html')
sw = read('sw.js')
app = read('js/app.js')
gal = read('js/gallery.js')
BUILD = re.search(r"const BUILD = '(v\d+)'", app).group(1)
REV = re.search(r"const REV = '(\d+)'", sw).group(1)
ok(BUILD == 'v17', 'app.js BUILD v17 (got %s)' % BUILD)
ok("const VERSION = 'pochua-greenhouse-v17'" in sw and REV == '17', 'sw.js VERSION/REV v17')
ok('name="pochua-build" content="%s"' % BUILD in html, 'index build meta matches app.js')
refs = [m.group(1) for m in re.finditer(r'(?:src|href)="((?:js/|css/|effects\.js)[^"]*)"', html)]
ok(len(refs) == 6, 'index has 6 revisioned refs (got %d: %s)' % (len(refs), refs))
ok(all(r.endswith('?v=' + REV) for r in refs), 'index refs use ?v=' + REV)
for r in refs:
    ok("'./" + r.replace('?v=' + REV, "?v=' + REV") in sw, 'sw precaches ' + r)
ok('id="gallery"' in html, 'index has #gallery')
ok('id="musicCreditLine"' in html, 'index has the credit slot')
credit = 'Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0'
ok(credit in read('js/audio.js'), 'audio.js keeps the exact CC BY 4.0 sentence')
ok(re.search(r"setActive', !s\)", app) is not None, 'app stops the gallery on sleep')
ok(re.search(r'const OPEN_FROM = \(9 \* 60 \+ 30\) \* 60000;', app) is not None, 'schedule 09:30')
ok(re.search(r'OfficeWeather\.start\(\)', app) is not None, 'weather start kept')

# ---------- the 21 pieces + the v17 4:5 card ----------
ids = re.findall(r"\{ id: '([^']+)', type: '([^']+)'", gal)
ok(len(ids) == 21, 'gallery: 21 pieces (got %d)' % len(ids))
by_type = {}
for _, ty in ids:
    by_type[ty] = by_type.get(ty, 0) + 1
ok(by_type == {'image': 8, 'motion': 2, 'clip': 5, 'card': 6},
   'gallery: 8 images / 2 motion / 5 clips / 6 cards (%s)' % by_type)


def kind(i):
    return 'card' if i.startswith('chua-v') else ('clip' if i.startswith('chua') else i.split('-')[0])


same = [ids[i][0] for i in range(1, len(ids)) if kind(ids[i][0]) == kind(ids[i - 1][0])]
ok(not same, 'gallery: no kind plays twice in a row (%s)' % same)
for name in ['chua_01_winter_cocoa', 'chua_02_lip_essence_pop', 'chua_03_snowman_play',
             'chua_04_citypop_groove', 'chua_05_goodnight_pocket']:
    ok("'%s.mp4'" % name in gal, 'gallery: 16:9 clip ' + name)
for k in range(1, 7):
    ok(re.search(r"'v0%d_[a-z0-9_]+\.mp4'" % k, gal) is not None, 'gallery: vertical card 0%d' % k)
for attr in ['muted', 'autoplay', 'playsinline', 'loop']:
    ok("v.setAttribute('%s', '')" % attr in gal, 'gallery: video %s attribute' % attr)
ok('v.muted = true' in gal, 'gallery: video muted property')

card_rule = (re.search(r'\.chua-card\s*\{[^}]*\}', css_nc) or [None])
card_rule = card_rule.group(0) if card_rule and card_rule.group(0) else ''
ok('width: calc(90% * 0.6)' in card_rule and '-webkit-calc(90% * 0.6)' in card_rule,
   'css: 4:5 card width calc(90% * 0.6) with the -webkit- prefix')
ok('height: 90%' in card_rule, 'css: 4:5 card height 90% of the stage')
ok('0.421875' not in css_nc, 'css: the v16 9:16 width is gone')
frame_rule = re.search(r'#gallery \.slide \.chua-frame video[^{]*\{[^}]*\}', css_nc)
ok(frame_rule is not None and 'object-fit: cover' in frame_rule.group(0),
   'css: a vertical clip fills its card (object-fit: cover)')
ok('#FAF5E8' in css_nc, 'css: the card wall stays #FAF5E8')
clip_rule = re.search(r'#gallery \.slide\.clip video[^{]*\{[^}]*\}', css_nc)
ok(clip_rule is not None and 'object-fit: contain' in clip_rule.group(0),
   'css: 16:9 clips are still drawn whole')

cards = re.findall(r"\{ id: '(chua-v0\d)', type: 'card', focus: (\d+)", gal)
ok(len(cards) == 6, 'gallery: six cards carry a focus (got %d)' % len(cards))
ok(all(0 <= int(f) <= 100 for _, f in cards), 'gallery: every focus is 0-100')
ok('v.style.objectPosition = focusPos' in gal, 'gallery: focus applied as object-position')
ok("'50% ' + (typeof s.focus === 'number'" in gal, 'gallery: object-position centred horizontally')
ok("g.style.objectFit = 'cover'" in gal and 'g.style.objectPosition = focusPos' in gal,
   'gallery: the poster fallback gets the same 4:5 crop')
ok('var mine = ++gen;' in gal and 'if (painted || mine !== gen) return;' in gal,
   'gallery: a stale paint never reveals (no empty layer when next() runs twice in one crossfade)')
ok('prev !== paintLayer) prev.innerHTML' in gal and 'paintLayer = back;' in gal and 'paintLayer = null;' in gal,
   'gallery: a layer being painted is never emptied by the crossfade timer')

# ---------- files named by the slides exist ----------
missing = []
tracked = set()
try:
    import subprocess
    tracked = set(subprocess.check_output(['git', 'ls-files'], text=True).splitlines())
except Exception:                                              # noqa: BLE001
    pass


def present(p):
    return os.path.exists(p) or p in tracked


for m in re.finditer(r"(?:src|poster): (\w+) \+ '([^']+)'", gal):
    base = {'IMG': 'assets/images/wo/', 'MO': 'assets/motion/wo/',
            'CH': 'assets/chua/', 'CHV': 'assets/chua/vertical/',
            'CHP': 'assets/chua/posters/'}[m.group(1)]
    p = base + m.group(2)
    if not present(p):
        missing.append(p)
for m in re.finditer(r"gif: (\w+) \+ '([^']+)'", gal):
    base = {'MO': 'assets/motion/wo/'}[m.group(1)]
    p = base + m.group(2)
    if not present(p):
        missing.append(p)
ok(not missing, 'slide files missing: ' + ', '.join(sorted(set(missing))))
for r in refs:
    ok(present(r.split('?')[0]), 'index ref exists: ' + r)

# ---------- syntax ----------
for f in FILES:
    s = strip_js(read(f))
    for a, b in [('{', '}'), ('(', ')'), ('[', ']')]:
        ok(s.count(a) == s.count(b), '%s: unbalanced %s%s (%d vs %d)' % (f, a, b, s.count(a), s.count(b)))
for f in FILES + ['effects.js']:
    try:
        esprima.parseScript(read(f))
        ok(True, 'parse ' + f)
    except Exception as exc:                                  # noqa: BLE001
        ok(False, 'parse %s: %s' % (f, exc))

print(json.dumps({'checks': total[0], 'count': len(fails), 'failed': fails[:40]}, ensure_ascii=False, indent=1))
print('%d checks, %d failed' % (total[0], len(fails)))
sys.exit(1 if fails else 0)
