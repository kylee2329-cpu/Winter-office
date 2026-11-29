/* Winter Studio — service worker
   The app shell is cached so the frame opens instantly.
   The audio playlist (MP3, byte ranges) is always passed straight
   through to the network: caching it would fight the browser's own
   Range handling and eat bandwidth on every update.
*/
const VERSION = 'winter-studio-v4';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/studio.jpg',
  './assets/window-mask.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './js/scene.js',
  './js/music.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL).catch(() => {}))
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

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // never intercept video or audio: byte-range playback must hit the network
  if (/\.(mp4|webm|mp3|m4a|ogg|oga|opus)$/i.test(url.pathname)) return;
  if (req.headers.get('range')) return;

  // navigations: network first, fall back to the cached shell
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // code: always try the network first (a new js/music.js shows up on the next
  // load even without a cache-version bump), fall back to the cached copy offline
  if (/\/js\//.test(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || new Response('', { status: 504 })))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
