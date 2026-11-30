// Service Worker: התראות קופצות + התקנה כאפליקציה
const CACHE = 'hb-v1';
const SHELL = ['/', '/style.css', '/app.js', '/icon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// קבצי המעטפת: קודם רשת, ואם אין – מהמטמון. ה-API תמיד מהרשת.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api') || url.pathname.startsWith('/socket.io')) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok && SHELL.includes(url.pathname)) caches.open(CACHE).then((c) => c.put(e.request, res.clone()));
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('/'))));
});

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { title: 'העובדים בקשר', body: e.data && e.data.text() }; }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const focused = wins.find((w) => w.focused && w.visibilityState === 'visible');
    // אם האפליקציה פתוחה מול העיניים – מציגים הודעה בתוך האפליקציה במקום התראה כפולה
    if (focused && !data.important) { focused.postMessage({ type: 'push', data }); return; }
    await self.registration.showNotification(data.title || 'העובדים בקשר', {
      body: data.body || '', tag: data.tag, icon: '/icon-192.png', badge: '/icon-192.png', lang: 'he', dir: 'rtl',
      requireInteraction: !!data.important, data: { url: data.url || '/' },
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === location.origin) { await w.focus(); w.postMessage({ type: 'navigate', url }); return; }
    }
    await self.clients.openWindow(url);
  })());
});
