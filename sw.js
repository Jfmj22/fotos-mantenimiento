// Service worker: guarda la app para que abra rápido y sin internet.
// Siempre intenta primero la red SIN la caché HTTP del navegador (así no
// se mezclan archivos viejos y nuevos) y si no hay conexión usa la copia
// guardada. Las llamadas a Google no pasan por aquí.
const CACHE = 'fotos-mtto-v19';
const ARCHIVOS = [
  './', 'index.html', 'css/estilos.css', 'manifest.json', 'icons/icon-192.png', 'icons/icono.svg',
  'js/app.js', 'js/api.js', 'js/config.js', 'js/pin.js', 'js/util.js', 'js/iconos.js',
  'js/cola.js', 'js/carpetas.js', 'js/carpeta.js', 'js/companero.js', 'js/compartidos.js',
  'js/camara.js', 'js/descargar.js', 'js/periodos.js', 'js/ajustes.js', 'js/db.js', 'js/miniaturas.js', 'js/compresion.js',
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
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'fm-compartidos' && k !== 'fm-miniaturas').map((k) => caches.delete(k))))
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

/* =====================================================================
   SUBIDA DE FOTOS EN SEGUNDO PLANO
   La app guarda cada foto en IndexedDB ("fotos-mtto" / "pendientes") y
   avisa aquí. Este trabajador las sube a Google sin bloquear la pantalla,
   sigue un rato aunque se minimice la app y, con Background Sync, Chrome
   lo despierta cuando hay internet aunque la app esté cerrada.
   ===================================================================== */
const BD = 'fotos-mtto';
const TABLA = 'pendientes';
const AJUSTES = '__ajustes';
const SIMULTANEAS = 2;
const REINTENTOS = 3;

function abrirBD() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLA, { keyPath: 'clave' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function bd(modo, accion) {
  const db = await abrirBD();
  return new Promise((res, rej) => {
    const tx = db.transaction(TABLA, modo);
    const req = accion(tx.objectStore(TABLA));
    tx.oncomplete = () => res(req && req.result);
    tx.onerror = () => rej(tx.error);
  });
}

const leerTodos = () => bd('readonly', (t) => t.getAll());
const borrarRegistro = (k) => bd('readwrite', (t) => t.delete(k));
const guardarRegistro = (r) => bd('readwrite', (t) => t.put(r));

// Base64 por pedazos (btoa no aguanta cadenas gigantes de una vez).
async function aBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function avisarApp(msg) {
  const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  ventanas.forEach((v) => v.postMessage(msg));
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function subirRegistro(r, ajustes) {
  for (let intento = 1; intento <= REINTENTOS; intento++) {
    try {
      avisarApp({ tipo: 'subida', clave: r.clave, estado: 'subiendo' });
      const datos = await aBase64(r.archivo);
      const resp = await fetch((ajustes && ajustes.url) || r.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          accion: 'subir', pin: (ajustes && ajustes.pin) || r.pin,
          carpeta: r.carpeta, nombre: r.nombre, tipo: r.tipo || 'image/jpeg', tamano: r.archivo.size, datos,
        }),
      });
      const j = await resp.json();
      if (!j.ok) throw new Error(j.error || 'Error del servidor');
      await borrarRegistro(r.clave);
      avisarApp({ tipo: 'subida', clave: r.clave, estado: 'ok', fileId: j.id });
      return;
    } catch (err) {
      const msg = String((err && err.message) || err);
      if (/PIN incorrecto|Demasiados intentos/.test(msg) || intento === REINTENTOS) {
        r.estado = 'error';
        r.error = /Failed to fetch|NetworkError|Load failed/.test(msg) ? 'Sin conexión' : msg;
        await guardarRegistro(r);
        avisarApp({ tipo: 'subida', clave: r.clave, estado: 'error', error: r.error });
        return;
      }
      await pausa(2000 * intento);
    }
  }
}

async function correrCola() {
  for (;;) {
    const todos = await leerTodos();
    const ajustes = todos.find((r) => r.clave === AJUSTES);
    const pendientes = todos.filter((r) => r.clave !== AJUSTES && r.estado !== 'error');
    if (!pendientes.length) return;
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(SIMULTANEAS, pendientes.length) }, async () => {
      while (i < pendientes.length) await subirRegistro(pendientes[i++], ajustes);
    }));
  }
}

// Una sola cola a la vez, aunque lleguen varios avisos.
let enCurso = null;
function procesarCola() {
  if (!enCurso) enCurso = correrCola().catch(() => {}).finally(() => { enCurso = null; });
  return enCurso;
}

async function reintentarErrores() {
  const todos = await leerTodos();
  await Promise.all(todos.filter((r) => r.estado === 'error').map((r) => { r.estado = 'espera'; r.error = ''; return guardarRegistro(r); }));
}

self.addEventListener('message', (e) => {
  const tipo = e.data && e.data.tipo;
  if (tipo === 'procesar') e.waitUntil(procesarCola());
  if (tipo === 'reintentar') e.waitUntil(reintentarErrores().then(procesarCola));
});

// Background Sync: Chrome despierta al trabajador cuando hay internet,
// aunque la app esté cerrada.
self.addEventListener('sync', (e) => {
  if (e.tag === 'subir-fotos') e.waitUntil(reintentarErrores().then(procesarCola));
});
