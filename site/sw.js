/* Arjuna PCM Simulation — offline cache.
   Caches the shell (HTML/CSS/JS) so the playground works again on a
   patchy rural connection. No data is cached; progress stays in localStorage. */
const CACHE = 'arjuna-v7';
const FILES = ['index.html', 'styles.css', 'app.js'];
// The Godot 3D lab (godot-lab-web/, ~38 MB of .wasm) is deliberately NOT
// cached: it would fill the offline cache on a low-storage phone. It loads
// fresh from the network when the 3D sim is opened.
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (e.request.url.indexOf('godot-lab-web/') !== -1) return; // never cache the Godot export
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match('index.html')))
  );
});
