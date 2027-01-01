const CACHE = 'air-canvas-f2255d7ba7ac';
const FILES = ["./","index.html","assets/hand-landmarker.worker-BdRxZ4OI.js","assets/index-BVpjGkXc.js","assets/index-Btutx-_I.css","models/hand_landmarker.task","models/wasm/vision_wasm_module_internal.js","models/wasm/vision_wasm_module_internal.wasm"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (e.request.mode === 'navigate') return e.respondWith(fetch(e.request).catch(() => caches.match('./')));
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(hit => hit || fetch(e.request)));
});
