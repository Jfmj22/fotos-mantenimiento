// Service worker: guarda la app para que abra rápido y sin internet.
// Usa primero la copia guardada (abre al instante, con o sin señal) y en
// segundo plano baja lo nuevo SIN la caché HTTP del navegador (así no se
// mezclan archivos viejos y nuevos). Un cambio se ve en la 2.ª apertura.
// ⚠️ Subir el número de CACHE en cada cambio de la app.
const CACHE = 'fotos-mtto-v28';
const ARCHIVOS = [
  './', 'index.html', 'css/estilos.css', 'manifest.json', 'icons/icon-192.png', 'icons/icono.svg',
  'js/app.js', 'js/api.js', 'js/config.js', 'js/pin.js', 'js/util.js', 'js/iconos.js',
  'js/cola.js', 'js/carpetas.js', 'js/carpeta.js', 'js/companero.js', 'js/compartidos.js',
  'js/camara.js', 'js/descargar.js', 'js/periodos.js', 'js/ajustes.js', 'js/db.js', 'js/compresion.js',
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
  // Si hay copia guardada se usa AL INSTANTE (sin esperar a la red: en el
  // túnel la conexión puede quedar "colgada" y la app tardaba ~15 s en abrir
  // sin diseño). En segundo plano se baja la versión nueva y se guarda para la
  // próxima apertura. Sin copia guardada se usa la red.
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((guardada) => {
      const red = fetch(e.request, { cache: 'no-cache' }).then((r) => {
        if (r.ok) {
          const copia = r.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copia));
        }
        return r;
      });
      e.waitUntil(red.catch(() => {}));
      return guardada || red;
    })
  );
});

/* =====================================================================
   SUBIDA DE FOTOS EN SEGUNDO PLANO
   La app guarda cada foto en IndexedDB ("fotos-mtto" / "pendientes") y
   avisa aquí. Este trabajador las sube a Cloudflare sin bloquear la pantalla,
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

// Miniatura de ~360 px (para la grilla), hecha aquí mismo en segundo plano.
async function hacerMini(blob) {
  try {
    const bmp = await createImageBitmap(blob, { resizeWidth: 360, resizeQuality: 'medium' });
    const lienzo = new OffscreenCanvas(bmp.width, bmp.height);
    lienzo.getContext('2d').drawImage(bmp, 0, 0);
    bmp.close && bmp.close();
    return await lienzo.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
  } catch (e) { return null; }
}

async function avisarApp(msg) {
  const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  ventanas.forEach((v) => v.postMessage(msg));
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// Sube una foto al servidor de Cloudflare: la foto va tal cual (sin
// convertir a texto) y luego su miniatura.
async function subirRegistro(r, ajustes) {
  const base = (ajustes && ajustes.url) || r.url;
  const token = (ajustes && ajustes.pin) || r.pin;
  for (let intento = 1; intento <= REINTENTOS; intento++) {
    try {
      avisarApp({ tipo: 'subida', clave: r.clave, estado: 'subiendo' });
      const resp = await fetch(`${base}/subir?ruta=${encodeURIComponent(r.carpeta)}&nombre=${encodeURIComponent(r.nombre)}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': r.tipo || 'image/jpeg' },
        body: r.archivo,
      });
      const j = await resp.json();
      if (!j.ok) throw new Error(j.error || 'Error del servidor');
      if (!j.repetida) {
        const mini = await hacerMini(r.archivo);
        if (mini) {
          try {
            await fetch(`${base}/mini?id=${encodeURIComponent(j.id)}`, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: mini });
          } catch (e) { /* sin miniatura se muestra la foto */ }
        }
      }
      await borrarRegistro(r.clave);
      avisarApp({ tipo: 'subida', clave: r.clave, estado: 'ok', fileId: j.id });
      return;
    } catch (err) {
      const msg = String((err && err.message) || err);
      if (/PIN incorrecto|Demasiados intentos|No se puede subir/.test(msg) || intento === REINTENTOS) {
        r.estado = 'error';
        r.error = /Failed to fetch|NetworkError|Load failed|JSON/.test(msg) ? 'Sin conexión' : msg;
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
  // Si al terminar aún quedan fotos (poca señal), falla a propósito para que
  // Chrome vuelva a intentarlo más tarde.
  if (e.tag === 'subir-fotos') {
    e.waitUntil(reintentarErrores().then(procesarCola).then(async () => {
      if ((await leerTodos()).some((r) => r.clave !== AJUSTES)) throw new Error('Quedan fotos por subir');
    }));
  }
});
