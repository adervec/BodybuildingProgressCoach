// Service worker: app shell + vendored assets offline; data always live.
// ponytail: hand-rolled instead of workbox — 40 lines beats a build plugin.
const CACHE = 'ls-v4'; // v4: JSON (translations, what's new) network-first; v3: base-relative shell

// The app shell's URL, derived from where this worker itself is served: '/' when self-hosted at the
// origin root, '/<repo>/' on GitHub Pages. Absolute '/' would fetch the wrong document there.
const SHELL = new URL('./', self.location.href).pathname;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ls-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Live data only — never serve a stale athlete, analysis or upload response.
  if (url.pathname.startsWith('/api/')) return;

  // Unhashed JSON that changes with each release (locales/<lang>.json, whatsnew.json): network
  // first so an update reaches the reader, the cached copy only when offline.
  if (url.pathname.endsWith('.json')) {
    e.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); }
          return res;
        })
        .catch(() => caches.match(request).then((r) => r || Response.error()))
    );
    return;
  }

  // Navigations: network first, fall back to the cached shell when offline.
  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request)
        .then((res) => {
          caches.open(CACHE).then((c) => c.put(SHELL, res.clone()));
          return res;
        })
        .catch(() => caches.match(SHELL).then((r) => r || Response.error()))
    );
    return;
  }

  // Assets (hashed JS/CSS, fonts, MediaPipe wasm+model, media, thumbs): cache first.
  // ponytail: no eviction — /media grows with uploads. Add an LRU cap if it bites.
  e.respondWith(
    caches.match(request).then((hit) =>
      hit ||
      fetch(request).then((res) => {
        if (res.ok && res.type === 'basic') caches.open(CACHE).then((c) => c.put(request, res.clone()));
        return res;
      })
    )
  );
});
