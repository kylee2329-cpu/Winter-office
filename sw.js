/* Pochua Winter Office frame: service worker.
   Same path/scope as the previous Winter Studio worker (./sw.js, scope ./),
   so already-installed frames upgrade in place. The new VERSION removes every
   old cache, including winter-studio-v1..v7 and pochua-greenhouse-v1..v14.
   v15: the winter-office renewal — ten 4:3 pieces (four cartoons, four line
   drawings, two motion clips) with a 1.2 s crossfade, a 4:3 stage, and the
   17-track bossa/jazz/city-pop playlist with its CC BY 4.0 credit line.
   v16: the eleven 츄아 (Chua) clips join the set (21 pieces). The service
   worker still never intercepts the .mp4 files (byte ranges), so a new clip
   is simply fetched from GitHub Pages when the slideshow preloads it.
   v17: the six vertical clips move from a 9:16 card to a 4:5 card (about
   1.4x larger character) — same clip files, css/js only, so every precached
   entry keeps working and the old v16 cache is dropped on activate.
   Retains v12/v13: iPad mini 2 / iOS 12 fixes (whole-picture view, touch taps,
   old-WebKit CSS) and the 17:30 Seoul close with the dimmed sleep curtain.
   css/js are revisioned in index.html (?v=15), so a frame that relaunches
   after the deploy can never mix a fresh index.html with a stale script from
   the HTTP cache.
   - navigation (index.html): network first, cached copy offline
   - js/* and css/*: network first, cached fallback offline (also matches the
     unrevisioned URLs an old v11 index.html asks for)
   - other app-shell files: cache first (versioned cache)
   - audio/video and Range requests: never intercepted (MP3 21 MB, MP4 4:3 cuts)
   - cross-origin (api.met.no weather, api.bigdatacloud.net region name,
     incompetech music): never intercepted or cached here; weather.js keeps its
     own per-place localStorage cache and honours MET's Expires header.
   Old Safari (iOS 12): no navigation preload, and a redirected response is
   never cached as index.html (Safari refuses redirected navigation replies).
*/
const VERSION = 'pochua-greenhouse-v17';
const REV = '17';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css?v=' + REV,
  './effects.js?v=' + REV,
  './js/gallery.js?v=' + REV,
  './js/audio.js?v=' + REV,
  './js/weather.js?v=' + REV,
  './js/app.js?v=' + REV,
  './assets/images/wo/cartoon_01.jpg',
  './assets/images/wo/lineart_01.jpg',
  './assets/chua/posters/chua_01_winter_cocoa.jpg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      // add one by one so a single missing file never blocks the install
      .then((cache) => Promise.all(SHELL.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

// builds up to v15 have no update prompt or an older prompt: a frame still
// showing one of them is reloaded once onto v17 where the browser allows it
// (WindowClient.navigate; iOS 12 lacks it, so there the next app relaunch
// picks v17 up)
const NO_UPDATE_UI = /^(winter-studio-v\d+|pochua-greenhouse-v([1-9]|1[0-1]))$/;
self.addEventListener('activate', (event) => {
  let fromOld = false;
  const done = caches.keys()
    .then((keys) => { fromOld = keys.some((k) => NO_UPDATE_UI.test(k)); return Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))); })
    .then(() => self.clients.claim());
  event.waitUntil(done);
  // NOT inside waitUntil: the reload's own fetch event waits for activation to
  // finish, so awaiting navigate() here would deadlock the page
  done.then(() => new Promise((r) => setTimeout(r, 50))).then(() => reloadOldFrames(fromOld)).catch(() => {});
});
function reloadOldFrames(fromOld) {
  if (!fromOld || !self.clients || !self.clients.matchAll) return undefined;
  return self.clients.matchAll({ type: 'window' }).then((list) => Promise.all(list.map((c) => {
    if (typeof c.navigate !== 'function') return undefined;
    return c.navigate(c.url).catch(() => {});
  })));
}

self.addEventListener('message', (event) => {
  const d = event.data || {};
  if (d.type === 'version' && event.source && event.source.postMessage) event.source.postMessage({ type: 'version', version: VERSION });
  if (d.type === 'skipWaiting') self.skipWaiting();
});

function putCopy(req, res) {
  if (res && res.ok && res.type === 'basic' && !res.redirected) {
    const copy = res.clone();
    caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (/\.(mp4|webm|mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i.test(url.pathname)) return;
  if (req.headers.get('range')) return;

  if (req.mode === 'navigate') {
    // bypass the HTTP cache (GitHub Pages max-age=600) so a relaunch right
    // after a deploy gets the new index.html; a redirected reply is never
    // handed to a navigation (old Safari rejects it): fall back to the plain request
    const fresh = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((res) => (res.redirected || !res.ok ? fetch(req) : res))
      .catch(() => fetch(req));
    event.respondWith(
      fresh
        .then((res) => {
          if (res.ok && !res.redirected) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {}); }
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  if (/\/(js|css)\//.test(url.pathname) || /\/effects\.js$/.test(url.pathname) || /\.webmanifest$/.test(url.pathname)) {
    event.respondWith(
      // no-cache = revalidate past the HTTP cache (304 when unchanged)
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => putCopy(req, res))
        .catch(() => caches.match(req).then((hit) => hit || caches.match(req, { ignoreSearch: true }))
          .then((hit) => hit || new Response('', { status: 504 })))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => putCopy(req, res)))
  );
});
