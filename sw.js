// 最小 service worker：讓 App 殼可離線開啟。網路優先，抓不到才用快取。Supabase 的 API 不經過這裡。
const CACHE = 'whiteboard-v6';
const SHELL = ['./','index.html','style.css','app.js','config.js','whiteboard/supabase.js','whiteboard/freehand.js','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
