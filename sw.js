const SHELL_CACHE = 'quran-shell-v2';
const BASE_PATH = '/APP_reader';

const CORE_SHELL_URLS = [
  `${BASE_PATH}/`,
  `${BASE_PATH}/index.html`,
  `${BASE_PATH}/favicon.ico`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(CORE_SHELL_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    self.skipWaiting()
      .then(() =>
        caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((key) => key !== SHELL_CACHE)
                .map((key) => caches.delete(key))
            )
          )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept external requests (e.g., everyayah.com MP3s)
  if (url.origin !== self.location.origin) return;

  const isNavigation = request.mode === 'navigate';
  const isCodeBundle =
    url.pathname.includes('/_expo/') ||
    /\.(?:html|js|css)(?:\?.*)?$/i.test(url.pathname);

  // Network-first for HTML navigation and JS/CSS bundles so new deploys appear immediately
  if (isNavigation || isCodeBundle) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches
              .open(SHELL_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches.open(SHELL_CACHE).then((cache) => {
            if (isNavigation) {
              return (
                cache.match(request) ||
                cache.match(`${BASE_PATH}/index.html`) ||
                cache.match(`${BASE_PATH}/`)
              );
            }
            return cache.match(request);
          })
        )
    );
    return;
  }

  // Static fonts (.ttf), icons, and images: cache-first
  event.respondWith(
    caches.open(SHELL_CACHE).then((cache) =>
      cache.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        });
      })
    )
  );
});
