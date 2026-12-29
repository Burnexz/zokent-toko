// Selalu ambil versi terbaru; cache hanya dipakai saat offline.
const CACHE = 'zokent-kasir-v1';
const CDN = ['cdn.tailwindcss.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || (url.origin !== location.origin && !CDN.includes(url.host))) return; // Supabase tidak di-cache
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') {
        const cache = await caches.open(CACHE);
        await cache.put(e.request, res.clone());
      }
      return res;
    } catch (err) {
      const lama = await caches.match(e.request, { ignoreSearch: url.origin === location.origin });
      if (lama) return lama;
      throw err;
    }
  })());
});
