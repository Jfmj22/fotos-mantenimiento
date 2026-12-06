// Cola de subida. Las fotos se guardan en el celular (IndexedDB) y las sube
// el service worker (sw.js) en SEGUNDO PLANO: la pantalla queda fluida y la
// subida sigue aunque se minimice la app; si Android la cierra, Chrome la
// retoma con "Background Sync" cuando hay internet.
// Si no hay service worker (raro), se sube desde la página como respaldo.
import { subirFoto } from './api.js';
import { API_URL, SUBIDAS_SIMULTANEAS, REINTENTOS } from './config.js';
import { enParalelo, aviso } from './util.js';
import { obtenerPin } from './pin.js';
import { guardarPendiente, borrarPendiente, leerPendientes, guardarAjustesSubida } from './db.js';
import { comprimir, calidadGuardada } from './compresion.js';

// item: { id, clave, archivo, nombre, carpeta, estado, error, url, mini, fileId }
//   url = foto completa (visor), mini = miniatura liviana (grilla)
let items = [];
let activo = false;
let siguienteId = 1;
const oyentes = new Set();

export function suscribir(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }
let avisoPendiente = false;
function avisar() {
  // Agrupa avisos seguidos en un solo repintado.
  if (avisoPendiente) return;
  avisoPendiente = true;
  requestAnimationFrame(() => { avisoPendiente = false; oyentes.forEach((fn) => fn()); manejarPantalla(); });
}

export function esFoto(archivo) {
  return archivo.type ? archivo.type.startsWith('image/') : /\.(jpe?g|png|heic|heif|webp)$/i.test(archivo.name);
}

function nombreCamara(ext = 'jpg') {
  const d = new Date();
  const p = (n, k = 2) => String(n).padStart(k, '0');
  return `foto_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}_${p(d.getMilliseconds(), 3)}.${ext}`;
}

/* ---------- Miniaturas livianas ---------- */

// Reduce la foto a ~360 px para la grilla (decodificar 100 fotos de 12 MP
// a tamaño completo es lo que pone lenta la pantalla).
const colaMinis = [];
let haciendoMinis = false;
async function hacerMinis() {
  if (haciendoMinis) return;
  haciendoMinis = true;
  while (colaMinis.length) {
    const it = colaMinis.shift();
    try {
      const bmp = await createImageBitmap(it.archivo, { resizeWidth: 360, resizeQuality: 'low' });
      const lienzo = document.createElement('canvas');
      lienzo.width = bmp.width; lienzo.height = bmp.height;
      lienzo.getContext('2d').drawImage(bmp, 0, 0);
      bmp.close?.();
      const blob = await new Promise((r) => lienzo.toBlob(r, 'image/jpeg', 0.7));
      it.miniBlob = blob;
      it.mini = URL.createObjectURL(blob);
    } catch { it.mini = it.url; }
    avisar();
  }
  haciendoMinis = false;
}

function nuevoItem(datos) {
  const item = { id: siguienteId++, error: '', fileId: null, mini: '', ...datos };
  item.url = URL.createObjectURL(item.archivo);
  items.push(item);
  colaMinis.push(item);
  hacerMinis();
  return item;
}

/* ---------- Agregar ---------- */

// Agrega fotos a la cola de una carpeta y empieza a subir. Devuelve cuántas agregó.
// original: true = subir sin comprimir (botón HD de la cámara). Si no se
// indica, se usa lo escogido en Ajustes (por defecto, comprimidas).
// yaSubidas (opcional): Set con los nombres que ya están en esa carpeta en
// Drive; esas se omiten (así, al volver a escoger las mismas fotos, solo se
// suben las que faltan). alOmitir(n) avisa cuántas se omitieron.
export function agregarFotos(archivos, carpeta, { deCamara = false, original, yaSubidas = null, alOmitir = null } = {}) {
  // Pide al navegador que no borre las fotos pendientes si falta espacio.
  try { navigator.storage?.persist?.(); } catch { }
  const sinComprimir = original ?? (calidadGuardada() === 'original');
  let omitidas = 0;
  const nuevos = [];
  for (const archivo of archivos) {
    if (!esFoto(archivo)) continue;
    let nombre = archivo.name || 'foto.jpg';
    // La cámara del celular suele llamar todas las fotos "image.jpg".
    if (deCamara || /^image\.\w+$/i.test(nombre)) {
      nombre = nombreCamara((nombre.split('.').pop() || 'jpg').toLowerCase());
    }
    if (items.some((c) => c.carpeta === carpeta && c.nombre === nombre && c.archivo.size === archivo.size)) { omitidas++; continue; }
    // Comprimidas se guardan como .jpg: se compara también con ese nombre.
    if (yaSubidas && (yaSubidas.has(nombre) || yaSubidas.has(nombre.replace(/\.\w+$/, '') + '.jpg'))) { omitidas++; continue; }
    nuevos.push(nuevoItem({
      clave: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      archivo, nombre, carpeta, estado: 'espera',
    }));
  }
  alOmitir?.(omitidas);
  if (!nuevos.length) return 0;
  avisar();
  nuevos.forEach((c) => { c.sinComprimir = sinComprimir; colaPreparar.push(c); });
  preparar();
  return nuevos.length;
}

// Una por una: comprime (si toca), guarda en el celular y avisa al
// trabajador de fondo. Así no se llena la memoria con 100 fotos a la vez.
const colaPreparar = [];
let preparando = false;
async function preparar() {
  if (preparando) return;
  preparando = true;
  while (colaPreparar.length) {
    const c = colaPreparar.shift();
    if (!c.sinComprimir) {
      const comprimido = await comprimir(c.archivo);
      if (comprimido !== c.archivo) {
        URL.revokeObjectURL(c.url);
        c.archivo = comprimido;
        c.url = URL.createObjectURL(comprimido);
        c.nombre = c.nombre.replace(/\.\w+$/, '') + '.jpg';
      }
    }
    const guardada = await guardarPendiente({
      clave: c.clave, carpeta: c.carpeta, nombre: c.nombre, tipo: c.archivo.type, archivo: c.archivo,
      estado: 'espera', pin: obtenerPin(), url: API_URL, creado: Date.now(),
    });
    if (!guardada) aviso('⚠️ No hay espacio en el celular: esta foto no queda guardada si se cierra la app. Libera espacio.', 8000);
    c.listo = true;
    pedirSubida();
  }
  preparando = false;
}

export function itemsDe(carpeta) { return items.filter((c) => c.carpeta === carpeta); }

export function resumen(carpeta) {
  const lista = itemsDe(carpeta);
  return {
    total: lista.length,
    ok: lista.filter((c) => c.estado === 'ok').length,
    error: lista.filter((c) => c.estado === 'error').length,
    sinRed: lista.filter((c) => c.estado === 'error' && c.error === 'Sin conexión').length,
    pendientes: lista.filter((c) => c.estado === 'espera' || c.estado === 'subiendo').length,
  };
}

export function hayPendientes() {
  return items.some((c) => c.estado === 'espera' || c.estado === 'subiendo');
}

/* ---------- Subida en segundo plano (service worker) ---------- */

function trabajador() {
  return ('serviceWorker' in navigator && navigator.serviceWorker.controller) || null;
}

async function pedirSubida() {
  const sw = trabajador();
  if (!sw) return procesarAqui();
  await guardarAjustesSubida(obtenerPin(), API_URL);
  sw.postMessage({ tipo: 'procesar' });
  // Si Android cierra la app, Chrome despierta al trabajador cuando haya internet.
  try { await (await navigator.serviceWorker.ready).sync?.register('subir-fotos'); } catch { /* sin Background Sync */ }
}

// Mensajes del trabajador: { tipo: 'subida', clave, estado, fileId, error }
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    const m = e.data;
    if (m?.tipo !== 'subida') return;
    const c = items.find((x) => x.clave === m.clave);
    if (!c || c.estado === 'ok') return;
    c.estado = m.estado;
    c.error = m.error || '';
    if (m.fileId) c.fileId = m.fileId;
    avisar();
  });
}

// Mientras haya pendientes, se le recuerda al trabajador cada 20 s
// (el navegador lo puede pausar si pasa mucho tiempo).
setInterval(() => { if (hayPendientes() && !document.hidden) pedirSubida(); }, 20000);

export function reintentar(carpeta) {
  itemsDe(carpeta).forEach((c) => { if (c.estado === 'error') { c.estado = 'espera'; c.error = ''; } });
  avisar();
  const sw = trabajador();
  if (sw) sw.postMessage({ tipo: 'reintentar' });
  else procesarAqui();
}

// Mantiene la pantalla encendida mientras haya fotos subiendo y la app esté abierta.
let bloqueo = null;
async function manejarPantalla() {
  try {
    if (hayPendientes() && !bloqueo && !document.hidden) bloqueo = await navigator.wakeLock?.request('screen');
    if (!hayPendientes() && bloqueo) { await bloqueo.release(); bloqueo = null; }
  } catch { bloqueo = null; }
}

/* ---------- Respaldo: subir desde la página ---------- */

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function subirUna(c) {
  for (let intento = 1; intento <= REINTENTOS; intento++) {
    try {
      c.estado = 'subiendo'; c.error = '';
      avisar();
      const r = await subirFoto({ carpeta: c.carpeta, nombre: c.nombre, archivo: c.archivo, mini: c.miniBlob });
      c.estado = 'ok'; c.fileId = r.id;
      borrarPendiente(c.clave);
      avisar();
      return;
    } catch (err) {
      c.error = err.message;
      if (/PIN incorrecto|Demasiados intentos/.test(err.message) || intento === REINTENTOS) break;
      await esperar(2000 * intento);
    }
  }
  c.estado = 'error';
  avisar();
}

async function procesarAqui() {
  if (activo) return;
  activo = true;
  let pendientes;
  while ((pendientes = items.filter((c) => c.estado === 'espera' && c.listo)).length) {
    await enParalelo(pendientes, SUBIDAS_SIMULTANEAS, subirUna);
  }
  activo = false;
  avisar();
}

/* ---------- Al abrir la app ---------- */

// Muestra las fotos que siguen pendientes (guardadas en el celular) y pide
// que se suban. Las que el trabajador ya subió con la app cerrada ya no están.
export async function restaurarPendientes() {
  const guardadas = await leerPendientes();
  let n = 0;
  for (const g of guardadas) {
    if (items.some((c) => c.clave === g.clave)) continue;
    const archivo = g.archivo instanceof File ? g.archivo : new File([g.archivo], g.nombre, { type: g.tipo || 'image/jpeg' });
    nuevoItem({ clave: g.clave, archivo, nombre: g.nombre, carpeta: g.carpeta, estado: g.estado === 'error' ? 'error' : 'espera', error: g.error || '', listo: true });
    n++;
  }
  if (n) { avisar(); pedirSubida(); }
  return n;
}

// Al volver a la app o recuperar internet: reintenta lo que falló.
function reanudar() {
  if (!items.length) return;
  items.forEach((c) => { if (c.estado === 'error') { c.estado = 'espera'; c.error = ''; } });
  avisar();
  const sw = trabajador();
  if (sw) sw.postMessage({ tipo: 'reintentar' });
  else procesarAqui();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) reanudar(); });
window.addEventListener('online', reanudar);

// Solo si se sube desde la página (sin trabajador) hay que avisar antes de cerrar.
window.addEventListener('beforeunload', (e) => {
  if (!trabajador() && hayPendientes()) { e.preventDefault(); e.returnValue = ''; }
});
