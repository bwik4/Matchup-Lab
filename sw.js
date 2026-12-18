// Service worker: lets the site install as an app and open offline.
// Always tries the network first so you see the newest data, and falls back
// to the last saved copy when there's no connection.
const CACHE = 'matchup-lab-v96';
const CORE = ['./', './index.html', './editor.js', './tools.js', './views.js', './bets.js', './paper.js', './combine.js', './league.js', './nflleague.js', './notes.js', './studio.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.hostname === 'api.github.com') return; // Edit mode's publish calls: never cache
  if (url.pathname.includes('/softspot/')) return; // SoftSpot preview is its own site: never serve Matchup Lab's copies
  if (url.pathname.includes('/lift/')) return; // the old lifting page moved out: never serve a saved copy
  // cache-busting query strings shouldn't create endless copies
  const key = url.origin === location.origin ? url.origin + url.pathname : e.request.url;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
        return res;
      })
      .catch(() => caches.match(key).then((hit) => hit || caches.match('./index.html')))
  );
});
