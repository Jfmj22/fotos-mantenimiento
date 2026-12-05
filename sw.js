// Service worker: guarda la app para que abra rápido y sin internet.
// Siempre intenta primero la red SIN la caché HTTP del navegador (así no
// se mezclan archivos viejos y nuevos) y si no hay conexión usa la copia
// guardada. Las llamadas a Google no pasan por aquí.
const CACHE = 'fotos-mtto-v11';
const ARCHIVOS = [
  './', 'index.html', 'css/estilos.css', 'manifest.json', 'icons/icon-192.png', 'icons/icono.svg',
  'js/app.js', 'js/api.js', 'js/config.js', 'js/pin.js', 'js/util.js', 'js/iconos.js',
  'js/cola.js', 'js/carpetas.js', 'js/carpeta.js', 'js/companero.js', 'js/compartidos.js',
  'js/camara.js', 'js/descargar.js', 'js/periodos.js', 'js/ajustes.js', 'js/db.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'fm-compartidos').map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Fotos compartidas desde WhatsApp o la Galería (Web Share Target).
async function recibirCompartidas(request) {
  const datos = await request.formData();
  const fotos = datos.getAll('fotos').filter((f) => f && f.size);
  const cache = await caches.open('fm-compartidos');
  await Promise.all(fotos.map((f, i) => cache.put(
    new Request(`compartido/${Date.now()}_${i}`),
    new Response(f, { headers: { 'Content-Type': f.type || 'image/jpeg', 'X-Nombre': encodeURIComponent(f.name || `foto_${i}.jpg`) } })
  )));
  return Response.redirect('./', 303);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/compartir')) {
    e.respondWith(recibirCompartidas(e.request));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((r) => {
        if (r.ok) {
          const copia = r.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copia));
        }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
