// Service worker : met l'app en cache pour qu'elle s'ouvre hors-ligne
// depuis l'écran d'accueil de l'iPhone.
const CACHE = 'nocta-v19';
const SHELL = [
  './', 'index.html', 'manifest.json', 'css/app.css',
  'js/app.js', 'js/util.js', 'js/thresholds.js', 'js/estimate.js', 'js/demo.js',
  'js/stats.js', 'js/storage.js', 'js/charts.js', 'js/native.js',
  'js/views/onboarding.js', 'js/views/today.js', 'js/views/filters.js', 'js/views/screen.js', 'js/filters.js', 'js/theme.js', 'js/views/calendar.js',
  'js/views/stats.js', 'js/views/widgets.js', 'js/views/settings.js', 'js/views/editor.js', 'js/views/night.js', 'js/sheet-swipe.js', 'js/i18n.js', 'js/lang/en.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Réseau d'abord (pour recevoir les mises à jour), cache en secours.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
