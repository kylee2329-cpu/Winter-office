// v15 iPad mini 2 (iOS 12, Safari 12) QA, no dependencies:
//   node tests/ipad_compat.test.mjs
// 1) layout math (computeLayout from js/app.js): the frame is a 4:3 picture
//    frame — every screen shows the whole piece, the clock/weather box stays
//    inside the picture and never leaves the viewport, and the electric
//    livery (blurred #bg margins) only ever appears outside the picture.
// 2) tap policy (decideTap): one tap shows, next tap hides, synthetic click
//    after a touch is ignored, sleep stays asleep.
// 3) static old-WebKit checks: css has no inset/min()/max()/clamp()/dvh/flex
//    gap/aspect-ratio; js has no syntax newer than Safari 12 and no
//    pointer-only events.
// 4) release consistency: build v17 in index/app/sw, revisioned css/js
//    (effects.js + gallery.js + audio.js + weather.js + app.js).
// 5) service worker v17 in a fake worker scope (old caches dropped, routing).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('  FAIL', name); } };

// ---------- extract pure functions from app.js ----------
const app = read('js/app.js');
const grab = (re) => { const m = app.match(re); if (!m) throw new Error('extract failed ' + re); return m[0]; };
const { computeLayout, decideTap, GHOST_MS } = new Function([
  grab(/const GHOST_MS[^\n]*\n/),
  grab(/function computeLayout\(w, h, pref\) \{[\s\S]*?\n  \}\n/),
  grab(/function decideTap\(s\) \{[\s\S]*?\n  \}\n/),
  'return { computeLayout, decideTap, GHOST_MS };'
].join(''))();

// design-space boxes on the 1920x1440 (4:3) picture
const ART = { x0: 0, y0: 0, x1: 1920, y1: 1440 };            // the whole piece must be visible
const CLOCK_DESIGN = { right: 1815, top: 104 };                // clock anchored top-right

// screen rect of a design box
const toScreen = (L, b) => ({ x0: L.offX + b.x0 * L.u, y0: L.offY + b.y0 * L.u, x1: L.offX + b.x1 * L.u, y1: L.offY + b.y1 * L.u });
const inside = (L, r) => r.x0 >= -0.5 && r.y0 >= -0.5 && r.x1 <= L.w + 0.5 && r.y1 <= L.h + 0.5;
// rough clock box in screen px (time + weather line + sub line)
function clockBox(L) {
  const h = L.clockFs * 0.92 + 16 * L.u + L.wxFs * 1.15 + 6 * L.u + L.subFs * 1.2;
  const right = L.offX + L.sw - L.clockR;           // #clock is inside the stage
  const top = L.offY + L.clockT;
  return { x0: right - Math.min(L.clockMaxW, 22 * L.wxFs), x1: right, y0: top, y1: top + h };
}

const SCREENS = [
  ['iPad mini 2 landscape, home-screen app', 1024, 768],
  ['iPad mini 2 Safari, address bar', 1024, 704],
  ['iPad mini 2 Safari, address + tab bar', 1024, 672],
  ['iPad mini 2 Safari, address + tab + bookmarks bar', 1024, 640],
  ['iPad Air 4:3 (shorter by 20px status bar)', 1024, 748],
  ['iPad Pro 12.9 landscape', 1366, 1024],
  ['iPad Pro 11 landscape', 1194, 834],
  ['3:2 laptop', 1440, 960],
  ['16:10 tablet/laptop', 1280, 800],
  ['16:10 with Safari bars', 1920, 1130],
  ['16:9 frame screen', 1920, 1080],
  ['21:9 ultrawide', 2560, 1080],
  ['portrait iPad', 768, 1024]
];
for (const [name, w, h] of SCREENS) {
  for (const pref of ['cover', 'contain', null]) {
    const L = computeLayout(w, h, pref);
    const tag = `${name} ${w}x${h} pref=${pref}`;
    ok(L.forced === true && L.mode === 'contain', `${tag}: always whole picture`);
    ok(L.sw <= w + 0.01 && L.sh <= h + 0.01, `${tag}: stage fits the screen (sw=${L.sw.toFixed(1)} sh=${L.sh.toFixed(1)})`);
    ok(Math.abs(L.sw / L.sh - 4 / 3) < 0.001, `${tag}: stage is 4:3`);
    ok(Math.abs(L.sw - w) < 0.01 || Math.abs(L.sh - h) < 0.01, `${tag}: touches the screen edge`);
    ok(L.offX >= -0.01 && L.offY >= -0.01, `${tag}: no negative margin`);
    ok(inside(L, toScreen(L, ART)), `${tag}: the whole piece is on screen`);
    ok(inside(L, clockBox(L)), `${tag}: clock/weather box inside the picture`);
    ok(clockBox(L).x1 <= L.offX + L.sw + 0.5 && clockBox(L).y1 <= L.offY + L.sh + 0.5, `${tag}: clock stays inside the art`);
  }
}
{ // the numbers spelled out
  const L = computeLayout(1024, 768, 'cover');
  ok(L.sw === 1024 && L.sh === 768 && L.offX === 0 && L.offY === 0, '1024x768 (iPad mini 2): the piece fills the screen 1024x768');
  ok(Math.abs(L.clockFs - 176 * 1024 / 1920) < 0.01 && L.clockFs >= 44, '1024x768: clock 94px');
  ok(L.wxFs >= 17 && L.subFs >= 12, '1024x768: weather text minimum sizes');
  const T = computeLayout(1024, 672, 'cover');
  ok(T.sw === 896 && T.sh === 672 && Math.abs(T.offX - 64) < 0.01, '1024x672 (Safari bars): 896x672 picture, 64px side margins');
  const W = computeLayout(1920, 1080, 'cover');
  ok(W.sw === 1440 && W.sh === 1080 && W.offX === 240, '1920x1080: 1440x1080 picture, 240px side margins');
  const P = computeLayout(768, 1024, null);
  ok(P.sw === 768 && P.sh === 576 && P.offY === 224, 'portrait 768x1024: 768x576 picture, 224px top/bottom margins');
  ok(computeLayout(1024, 768, 'cover').forced === true, 'a saved v11 cover preference no longer crops the art');
}
{ // the saved v11 fit choice is kept for reference but never crops the art
  for (const pref of ['cover', 'contain', null, 'bogus']) {
    const C = computeLayout(1920, 1080, pref);
    ok(C.forced === true && C.mode === 'contain' && C.sw === 1440, 'pref ' + pref + ' cannot crop the art');
    ok(C.pref === (pref || null), 'pref ' + pref + ' is only recorded');
  }
  const W = computeLayout(2560, 1080, 'cover');                       // 21:9: margins are blurred #bg
  ok(W.sw === 1440 && W.sh === 1080 && Math.abs(W.offX - 560) < 0.01, '21:9: 1440x1080 picture, 560px side margins');
  ok(inside(W, clockBox(W)), 'widest screen: clock inside the picture');
}
{ // portrait (clock sizes for the portrait CSS)
  const P = computeLayout(768, 1024, 'cover');
  ok(P.forced && P.mode === 'contain' && P.sw === 768, 'portrait 768x1024 whole picture');
  ok(P.pClockFs === Math.min(0.24 * 768, 0.16 * 1024) && P.pWxFs >= 15 && P.pWxFs <= 30 && P.pSubFs >= 11 && P.pSubFs <= 18, 'portrait clamp() replacements');
}

// ---------- tap policy ----------
{
  const base = { type: 'touch', sinceTouchMs: 1e9, target: 'background', sleeping: false, uiVisible: false, overlayOpen: false };
  const T = (o) => decideTap(Object.assign({}, base, o));
  ok(T({}) === 'show', 'tap on stage/canvas/margin shows controls');
  ok(T({ uiVisible: true }) === 'hide', 'second tap hides');
  ok(T({ type: 'click', sinceTouchMs: 30 }) === 'ignore', 'synthetic click right after touch ignored');
  ok(T({ type: 'click', sinceTouchMs: GHOST_MS - 1, uiVisible: true }) === 'ignore', 'late synthetic click ignored');
  ok(T({ type: 'click', sinceTouchMs: GHOST_MS + 1 }) === 'show', 'mouse click (no touch) shows');
  ok(T({ type: 'click', sinceTouchMs: 1e9, uiVisible: true }) === 'hide', 'mouse click hides');
  ok(T({ target: 'control', uiVisible: true }) === 'keep', 'touch on a HUD button keeps controls (button click runs)');
  ok(T({ sleeping: true }) === 'unlock' && T({ sleeping: true, uiVisible: true }) === 'unlock', 'sleep: tap never wakes, only pre-unlocks audio');
  ok(T({ sleeping: true, target: 'control' }) === 'ignore', 'sleep: controls inert');
  ok(T({ overlayOpen: true, uiVisible: true }) === 'close', 'tap outside open panel closes it');
  // sequence like iOS 12: touchend(+preventDefault) then maybe a ghost click
  let ui = false, lastTouch = -1e9, t = 0, toggles = 0;
  const run = (type) => {
    const a = decideTap(Object.assign({}, base, { type, sinceTouchMs: t - lastTouch, uiVisible: ui }));
    if (type === 'touch') lastTouch = t;
    if (a === 'show') { ui = true; toggles++; } else if (a === 'hide') { ui = false; toggles++; }
    return a;
  };
  t = 0; run('touch'); t = 10; run('click');                 // one physical tap
  ok(ui === true && toggles === 1, 'one tap = one show (no double toggle)');
  t = 2000; run('touch'); t = 2010; run('click');
  ok(ui === false && toggles === 2, 're-tap = hide');
}

// ---------- static checks: CSS ----------
const css = read('css/style.css');
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
ok(!/(^|[;{\s])inset\s*:/m.test(cssNoComments), 'css: no inset (Safari < 14.1)');
ok(!/\b(min|max|clamp)\(/.test(cssNoComments), 'css: no min()/max()/clamp()');
ok(!/\b\d*\.?\d+(dvh|dvw|svh|lvh|svw|lvw)\b/.test(cssNoComments), 'css: no dynamic viewport units');
ok(!/:focus-visible/.test(cssNoComments), 'css: no :focus-visible selectors (would drop the whole rule)');
ok(!/aspect-ratio\s*:/.test(cssNoComments), 'css: no aspect-ratio');
{ // `gap` only on grid containers (Safari 12 supports grid gap, not flex gap), with grid-gap
  const rules = [...cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  let bad = [];
  for (const [, sel, bodyTxt] of rules) {
    if (/(^|;|\s)gap\s*:/.test(bodyTxt) && !/display\s*:\s*grid/.test(bodyTxt)) bad.push(sel.trim());
    if (/(^|;|\s)gap\s*:/.test(bodyTxt) && !/grid-gap\s*:/.test(bodyTxt)) bad.push(sel.trim() + ' (no grid-gap)');
  }
  ok(bad.length === 0, 'css: no flex gap ' + bad.join(', '));
  // env() always has a plain fallback declaration before it
  let envBad = [];
  for (const [, sel, bodyTxt] of rules) {
    const decls = bodyTxt.split(';').map((d) => d.trim()).filter(Boolean);
    decls.forEach((d, i) => {
      if (!/env\(/.test(d)) return;
      const prop = d.split(':')[0].trim();
      if (!decls.slice(0, i).some((p) => p.split(':')[0].trim() === prop && !/env\(/.test(p))) envBad.push(sel.trim() + ' ' + prop);
    });
  }
  ok(envBad.length === 0, 'css: env() has a fallback ' + envBad.join(', '));
}
ok(/#bg\s*\{[^}]*greenhouse\.jpg/.test(cssNoComments), 'css: margin backdrop has a JPEG (no WebP on iOS 12)');
ok(/body\.kbd #hud:focus-within/.test(cssNoComments) && !/[^y]\s#hud:focus-within/.test(cssNoComments.replace(/body\.kbd #hud:focus-within/g, '')), 'css: focus-within only pins the HUD for keyboard users');

// ---------- static checks: JS syntax/API newer than Safari 12 ----------
function stripJs(src) {
  // drop comments and string/regex-free noise well enough for token scans
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
}
const files = ['js/app.js', 'js/gallery.js', 'js/weather.js', 'js/audio.js', 'effects.js', 'sw.js'];
const FORBIDDEN = [
  [/\?\.(?=[A-Za-z_$[(])/, 'optional chaining ?.'],
  [/\?\?/, 'nullish ??'],
  [/(\|\||&&|\?\?)=/, 'logical assignment'],
  [/\(\?<[=!]/, 'regex lookbehind (SyntaxError in Safari 12 kills the file)'],
  [/\b\d+_\d+\b/, 'numeric separator'],
  [/\.at\(\s*-?\d/, 'Array.prototype.at'],
  [/Object\.fromEntries|(?<!clients)\.matchAll\(|Promise\.allSettled|Promise\.any\(|globalThis|\.replaceAll\(|structuredClone|Object\.hasOwn\(/, 'post-2018 builtin'],
  [/\bstatic\s*\{|^\s+#[A-Za-z_]\w*\s*[=;]/m, 'class static block / private field'],
  [/\bimport\s*\(/, 'dynamic import']
];
for (const f of files) {
  const s = stripJs(read(f));
  for (const [re, what] of FORBIDDEN) ok(!re.test(s), `${f}: no ${what}`);
}
{
  const s = stripJs(app);
  ok(!/['"]pointer(down|up|move|cancel)['"]/.test(s) && !/\bPointerEvent\b/.test(s), 'app.js: no pointer-only events (iOS 12 has none)');
  ok(/addEventListener\('touchend'/.test(s) && /passive: false/.test(s), 'app.js: touchend handler (non-passive, can cancel ghost click)');
  ok(/if \(e\.detail > 0 && Date\.now\(\) - lastBgTouchEnd < GHOST_MS\) \{ e\.stopPropagation\(\)/.test(s) && /\}, true\);/.test(s), 'app.js: capture-phase ghost-click guard');
  ok(/innerHeight/.test(s), 'app.js: layout uses the visible viewport height (Safari toolbars)');
  ok(/orientationchange/.test(s), 'app.js: re-measures after rotation');
  ok(/'\.lbl'/.test(s) && /locked/.test(s), 'app.js: fit button shows the locked state');
  ok(!/new Event\('resize'\)\);/.test(s.replace(/try \{ ev = new Event\('resize'\);/, '')), 'app.js: resize event has an old-WebKit fallback');
}

// ---------- release consistency ----------
const html = read('index.html');
const sw = read('sw.js');
const BUILD = (app.match(/const BUILD = '(v\d+)'/) || [])[1];
const REV = (sw.match(/const REV = '(\d+)'/) || [])[1];
ok(BUILD === 'v17', 'app.js BUILD v17');
ok(/const VERSION = 'pochua-greenhouse-v17'/.test(sw) && REV === '17', 'sw.js VERSION/REV v17');
ok(new RegExp(`<meta name="pochua-build" content="${BUILD}">`).test(html), 'index.html build meta matches app.js');
const refs = [...html.matchAll(/(?:src|href)="((?:js\/|css\/|effects\.js)[^"]*)"/g)].map((m) => m[1]);
ok(refs.length === 6 && refs.every((r) => r.endsWith('?v=' + REV)), 'index.html css/js revisioned ?v=' + REV + ' (' + refs.join(' ') + ')');
ok(refs.some((r) => /js\/gallery\.js/.test(r)), 'index.html loads the art slideshow (js/gallery.js)');
for (const r of refs) ok(sw.includes("'./" + r.replace('?v=' + REV, "?v=' + REV")), 'sw precaches ' + r);
ok(/id="notice"/.test(html), 'index.html has the notice slot');
{ // v16/v17: the eleven 츄아 clips (5 × 16:9 fill + 6 × 4:5 card) join the ten v15 pieces
  const gal = read('js/gallery.js');
  const ids = [...gal.matchAll(/\{ id: '([^']+)', type: '([^']+)'/g)].map((m) => [m[1], m[2]]);
  ok(ids.length === 21, 'gallery: 21 pieces (' + ids.length + ')');
  const byType = {};
  for (const [, ty] of ids) byType[ty] = (byType[ty] || 0) + 1;
  ok(byType.image === 8 && byType.motion === 2 && byType.clip === 5 && byType.card === 6,
    'gallery: 8 images, 2 4:3 motion, 5 16:9 clips, 6 vertical cards (' + JSON.stringify(byType) + ')');
  let same = [];
  const kind = (id) => id.indexOf('chua-v') === 0 ? 'card' : id.indexOf('chua') === 0 ? 'clip' : id.split('-')[0];
  for (let i = 1; i < ids.length; i++) if (kind(ids[i][0]) === kind(ids[i - 1][0])) same.push(ids[i][0]);
  ok(same.length === 0, 'gallery: no kind plays twice in a row ' + same.join(','));
  for (const s of ['chua_01_winter_cocoa', 'chua_02_lip_essence_pop', 'chua_03_snowman_play', 'chua_04_citypop_groove', 'chua_05_goodnight_pocket']) {
    ok(gal.includes("'" + s + ".mp4'"), 'gallery: 16:9 clip ' + s);
  }
  for (let k = 1; k <= 6; k++) ok(new RegExp("'v0" + k + "_[a-z0-9_]+\\.mp4'").test(gal), 'gallery: vertical card 0' + k);
  ok(/v\.setAttribute\('muted', ''\)/.test(gal) && /v\.setAttribute\('autoplay', ''\)/.test(gal) &&
     /v\.setAttribute\('playsinline', ''\)/.test(gal) && /v\.setAttribute\('loop', ''\)/.test(gal) && /v\.muted = true/.test(gal),
    'gallery: every clip is muted autoplay loop playsinline');
  ok(/\.chua-card\s*\{/.test(cssNoComments) && /#FAF5E8/.test(cssNoComments), 'css: vertical clips sit in a #FAF5E8 card');
  ok(/#gallery \.slide\.clip video[^{]*\{[^}]*object-fit: contain/.test(cssNoComments), 'css: 16:9 clips are drawn whole on the cream wall');
  // v17: the card is 4:5 (90% * 0.6 of the 4:3 stage width = 54% of it), up
  // from v16's 9:16 (90% * 0.421875) — the character reads 0.8/0.5625 = 1.42x
  const cardRule = (cssNoComments.match(/\.chua-card\s*\{[^}]*\}/) || [''])[0];
  ok(/width:\s*calc\(90% \* 0\.6\)/.test(cardRule) && /-webkit-calc\(90% \* 0\.6\)/.test(cardRule),
    'css: 4:5 card width = calc(90% * 0.6) (with the old-WebKit prefix)');
  ok(/height:\s*90%/.test(cardRule), 'css: 4:5 card height stays 90% of the stage');
  ok(!/0\.421875/.test(cssNoComments), 'css: the v16 9:16 card width is gone');
  ok(/object-fit: cover/.test((cssNoComments.match(/#gallery \.slide \.chua-frame video[^{]*\{[^}]*\}/) || [''])[0]),
    'css: a vertical clip fills its card (object-fit: cover)');
  // every card slide carries a focus so cover only trims the pale band
  const cards = [...gal.matchAll(/\{ id: '(chua-v0\d)', type: 'card', focus: (\d+)/g)].map((m) => [m[1], Number(m[2])]);
  ok(cards.length === 6, 'gallery: all six vertical cards carry a focus (' + cards.length + ')');
  ok(cards.every(([, f]) => f >= 0 && f <= 100), 'gallery: each focus is a 0-100 object-position value');
  ok(/v\.style\.objectPosition = focusPos/.test(gal) && /'50% ' \+ \(typeof s\.focus === 'number'/.test(gal),
    'gallery: the focus is applied as object-position (centre horizontally)');
  ok(/g\.style\.objectFit = 'cover'/.test(gal) && /g\.style\.objectPosition = focusPos/.test(gal),
    'gallery: a card poster fallback gets the same 4:5 crop');
  ok(/var mine = \+\+gen;/.test(gal) && /if \(painted \|\| mine !== gen\) return;/.test(gal),
    'gallery: a stale paint never reveals (next() twice inside one crossfade leaves no empty layer)');
  ok(/prev !== paintLayer\) prev\.innerHTML/.test(gal) && /paintLayer = back;/.test(gal) && /paintLayer = null;/.test(gal),
    'gallery: a layer a pending paint is filling is never emptied by the crossfade timer');
}
{ // the art, the credits and the schedule are wired in
  ok(/id="gallery"/.test(html) && /assets\/images\/wo\/cartoon_01\.jpg/.test(html), 'index.html has the slideshow stage + first piece');
  ok(/id="musicCreditLine"/.test(html) && /id="musicCredits"/.test(html), 'index.html has the ⓘ music credit line slot');
  ok(/Kevin MacLeod \(incompetech\.com\) — Licensed under Creative Commons: By Attribution 4\.0/.test(read('js/audio.js')), 'audio.js carries the CC BY 4.0 credit sentence word for word');
}
{ // v11 behaviour kept: weather/location + schedule + music untouched
  ok(/const OPEN_FROM = \(9 \* 60 \+ 30\) \* 60000;/.test(app) && /const OPEN_TO = \(17 \* 60 \+ 30\) \* 60000;/.test(app), 'schedule 09:30-17:30');
  ok(/OfficeWeather\.start\(\)/.test(app) && /setOfficeOpen', !s\)/.test(app), 'weather start + music schedule kept');
  ok(/setActive', !s\)/.test(app), 'sleep mode stops the art rotation too');
}

// ---------- service worker in a fake worker scope ----------
async function swSim() {
  const listeners = {};
  const store = new Map();               // cacheName -> Map(url -> body)
  const norm = (u) => new URL(typeof u === 'string' ? u : u.url, 'https://kylee2329-cpu.github.io/Winter-office/sw.js').href;
  const strip = (u) => u.split('?')[0];
  const mkCache = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name);
    return {
      add: (req) => net(req).then((r) => { if (!r.ok) throw new Error('bad'); m.set(norm(req), r); }),
      put: (req, res) => { m.set(norm(req), res); return Promise.resolve(); }
    };
  };
  let online = true, fetched = [];
  const net = (req) => {
    const u = norm(req); fetched.push(u);
    if (!online) return Promise.reject(new TypeError('offline'));
    const r = { ok: true, status: 200, type: 'basic', redirected: false, url: u, body: 'NET ' + u, clone() { return Object.assign({}, this); } };
    return Promise.resolve(r);
  };
  const caches = {
    open: (n) => Promise.resolve(mkCache(n)),
    keys: () => Promise.resolve([...store.keys()]),
    delete: (n) => Promise.resolve(store.delete(n)),
    match: (req, o) => {
      const u = norm(req);
      for (const m of store.values()) {
        if (m.has(u)) return Promise.resolve(m.get(u));
        if (o && o.ignoreSearch) for (const [k, v] of m) if (strip(k) === strip(u)) return Promise.resolve(v);
      }
      return Promise.resolve(undefined);
    }
  };
  const self = {
    location: new URL('https://kylee2329-cpu.github.io/Winter-office/sw.js'),
    addEventListener: (n, f) => { listeners[n] = f; },
    skipWaiting: () => { self.skipped = true; return Promise.resolve(); },
    clients: {
      claim: () => { self.claimed = true; return Promise.resolve(); },
      matchAll: () => Promise.resolve([{ url: 'https://kylee2329-cpu.github.io/Winter-office/', navigate: (u) => { self.navigated = u; return Promise.resolve(); } }])
    }
  };
  class Req { constructor(u, o) { this.url = norm(u); this.cache = o && o.cache; this.method = 'GET'; this.mode = (o && o.mode) || 'cors'; this.headers = { get: () => null }; } }
  class Res { constructor(b, o) { this.body = b; this.status = (o && o.status) || 200; this.ok = this.status < 300; } }
  new Function('self', 'caches', 'fetch', 'Request', 'Response', 'URL', sw)(self, caches, net, Req, Res, URL);
  // an old v11 install + winter studio cache are present
  store.set('pochua-greenhouse-v11', new Map([[norm('./js/app.js'), { body: 'OLD v11 app' }]]));
  store.set('winter-studio-v7', new Map());
  let wait;
  listeners.install({ waitUntil: (p) => { wait = p; } }); await wait;
  ok(self.skipped, 'sw: skipWaiting on install');
  ok(store.get('pochua-greenhouse-v17').has(norm('./js/app.js?v=17')), 'sw: precached revisioned app.js');
  listeners.activate({ waitUntil: (p) => { wait = p; } }); await wait; await new Promise((r) => setTimeout(r, 120));
  ok(self.claimed && [...store.keys()].join() === 'pochua-greenhouse-v17', 'sw: v11 + winter-studio caches deleted, clients claimed');
  ok(self.navigated === 'https://kylee2329-cpu.github.io/Winter-office/', 'sw: a v11 frame (no update UI) is reloaded onto v17 where navigate() exists');
  store.set('pochua-greenhouse-v12', new Map());
  self.navigated = null; listeners.activate({ waitUntil: (p) => { wait = p; } }); await wait; await new Promise((r) => setTimeout(r, 120));
  ok(self.navigated === null && !store.has('pochua-greenhouse-v12'), 'sw: later activations (v12 and newer prompt themselves) never force a reload');
  ok(!/waitUntil\([^)]*navigate/.test(sw) && /done\.then\([\s\S]*reloadOldFrames/.test(sw), 'sw: navigate() runs after activation (no activate/fetch deadlock)');
  const fire = (u, mode, hdrRange) => {
    let resp = null;
    const req = new Req(u, { mode }); if (hdrRange) req.headers = { get: (k) => k === 'range' ? 'bytes=0-' : null };
    listeners.fetch({ request: req, respondWith: (p) => { resp = p; } });
    return resp;
  };
  ok(fire('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=1&lon=2') === null, 'sw: weather API not intercepted');
  ok(fire('./assets/audio/01_citypop_night_drive.mp3') === null, 'sw: audio not intercepted');
  ok(fire('./assets/motion/wo/cartoon_motion_01_43.mp4') === null, 'sw: motion clips not intercepted (byte ranges)');
  fetched = []; const nav = await fire('./', 'navigate');
  ok(nav && /NET/.test(nav.body) && fetched.length === 1, 'sw: navigation network-first');
  ok(/cache: 'no-cache'/.test(sw), 'sw: navigation/js/css bypass the HTTP cache (relaunch right after deploy)');
  online = false;
  const navOff = await fire('./', 'navigate');
  ok(navOff && navOff.body, 'sw: navigation offline -> cached index');
  const jsOld = await fire('./js/app.js');          // an old v11 index.html asks without ?v=
  ok(jsOld && /app\.js\?v=17/.test(jsOld.url || jsOld.body), 'sw: unrevisioned js offline -> v17 copy (ignoreSearch)');
  online = true;
}
await swSim();

console.log(`  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
