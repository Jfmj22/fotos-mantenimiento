// Service worker: guarda la app para que abra rápido.
// Primero intenta la red (para recibir actualizaciones) y si no hay
// conexión usa la copia guardada. Las llamadas a Google no se guardan.
const CACHE = 'fotos-mtto-v1';
const ARCHIVOS = [
  './', 'index.html', 'css/estilos.css', 'manifest.json',
  'js/app.js', 'js/api.js', 'js/config.js', 'js/pin.js', 'js/util.js',
  'js/subir.js', 'js/descargar.js', 'icons/icon-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        const copia = r.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copia));
        return r;
      })
      .catch(() => caches.match(e.request))
  );
});
