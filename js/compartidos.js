// Fotos compartidas desde WhatsApp / Galería (Web Share Target).
// El service worker (sw.js) las deja en esta caché; aquí se recogen.
const CACHE_COMPARTIDOS = 'fm-compartidos';

export async function tomarCompartidos() {
  if (!('caches' in window) || !(await caches.has(CACHE_COMPARTIDOS))) return [];
  const cache = await caches.open(CACHE_COMPARTIDOS);
  const archivos = [];
  for (const req of await cache.keys()) {
    const r = await cache.match(req);
    const blob = await r.blob();
    const nombre = decodeURIComponent(r.headers.get('X-Nombre') || 'foto.jpg');
    archivos.push(new File([blob], nombre, { type: blob.type || 'image/jpeg' }));
  }
  return archivos;
}

// Se borran solo cuando ya se pusieron en la cola (o el usuario canceló),
// así no se pierden si la app se recarga antes de escoger la carpeta.
export async function borrarCompartidos() {
  try { await caches.delete(CACHE_COMPARTIDOS); } catch { }
}
