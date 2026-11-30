/* Pochua lake greenhouse office frame: service worker.
   Same path/scope as the previous Winter Studio worker (./sw.js, scope ./),
   so already-installed frames upgrade in place. The new VERSION removes every
   old cache, including winter-studio-v1..v7 and pochua-greenhouse-v1..v10.
   v11: location weather. The new js/weather.js deletes the v10 Gwanggyo
   localStorage forecast, so a default (송파) screen never shows it.
   - app shell: cache first (versioned)
   - js/* and css/*: network first, cached fallback offline
   - audio/video and Range requests: never intercepted
   - cross-origin (api.met.no weather, api.bigdatacloud.net region name):
     never intercepted or cached here; weather.js keeps its own per-place
     localStorage cache and honours MET's Expires header.
*/
const VERSION = 'pochua-greenhouse-v11';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './assets/greenhouse.webp',
  './assets/greenhouse-1280.webp',
  './assets/greenhouse.jpg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png',
  './effects.js',
  './js/audio.js',
  './js/weather.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      // add one by one so a single missing file never blocks the install
      .then((cache) => Promise.all(SHELL.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function putCopy(req, res) {
  if (res && res.ok && res.type === 'basic') {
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
    event.respondWith(
      fetch(req)
        .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {}); } return res; })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  if (/\/(js|css)\//.test(url.pathname) || /\/effects\.js$/.test(url.pathname) || /\.webmanifest$/.test(url.pathname)) {
    event.respondWith(
      fetch(req).then((res) => putCopy(req, res))
        .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || new Response('', { status: 504 })))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => putCopy(req, res)))
  );
});
