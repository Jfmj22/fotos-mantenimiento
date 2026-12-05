// Cola de subida: las fotos se suben solas apenas se agregan, cada una a
// su carpeta. Las vistas se suscriben para mostrar el avance.
import { llamarConProgreso, aBase64 } from './api.js';
import { SUBIDAS_SIMULTANEAS, REINTENTOS } from './config.js';
import { enParalelo } from './util.js';
import { guardarPendiente, borrarPendiente, leerPendientes } from './db.js';

let items = [];   // { id, clave, archivo, nombre, carpeta, estado, error, url, fileId }
let activo = false;
let siguienteId = 1;
const oyentes = new Set();

export function suscribir(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }
function avisar() { oyentes.forEach((fn) => fn()); }

export function esFoto(archivo) {
  return archivo.type ? archivo.type.startsWith('image/') : /\.(jpe?g|png|heic|heif|webp)$/i.test(archivo.name);
}

function nombreCamara(ext = 'jpg') {
  const d = new Date();
  const p = (n, k = 2) => String(n).padStart(k, '0');
  return `foto_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}_${p(d.getMilliseconds(), 3)}.${ext}`;
}

// Agrega fotos a la cola de una carpeta y empieza a subir. Devuelve cuántas agregó.
export function agregarFotos(archivos, carpeta, { deCamara = false } = {}) {
  let n = 0;
  for (const archivo of archivos) {
    if (!esFoto(archivo)) continue;
    let nombre = archivo.name || 'foto.jpg';
    // La cámara del celular suele llamar todas las fotos "image.jpg".
    if (deCamara || /^image\.\w+$/i.test(nombre)) {
      nombre = nombreCamara((nombre.split('.').pop() || 'jpg').toLowerCase());
    }
    if (items.some((c) => c.carpeta === carpeta && c.nombre === nombre && c.archivo.size === archivo.size)) continue;
    const item = {
      id: siguienteId++, clave: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      archivo, nombre, carpeta, estado: 'espera', error: '', url: URL.createObjectURL(archivo), fileId: null,
    };
    items.push(item);
    // Se guarda en el celular hasta que termine de subir.
    guardarPendiente({ clave: item.clave, carpeta, nombre, tipo: archivo.type, archivo, creado: Date.now() });
    n++;
  }
  if (n) { avisar(); procesar(); }
  return n;
}

export function itemsDe(carpeta) { return items.filter((c) => c.carpeta === carpeta); }

export function resumen(carpeta) {
  const lista = itemsDe(carpeta);
  return {
    total: lista.length,
    ok: lista.filter((c) => c.estado === 'ok').length,
    error: lista.filter((c) => c.estado === 'error').length,
    pendientes: lista.filter((c) => c.estado === 'espera' || c.estado === 'subiendo').length,
  };
}

export function reintentar(carpeta) {
  itemsDe(carpeta).forEach((c) => { if (c.estado === 'error') { c.estado = 'espera'; c.error = ''; } });
  avisar();
  procesar();
}

export function hayPendientes() {
  return items.some((c) => c.estado === 'espera' || c.estado === 'subiendo');
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function subirUna(c) {
  for (let intento = 1; intento <= REINTENTOS; intento++) {
    try {
      c.estado = 'subiendo'; c.error = '';
      avisar();
      const datos = await aBase64(c.archivo);
      const r = await llamarConProgreso('subir', {
        carpeta: c.carpeta, nombre: c.nombre, tipo: c.archivo.type || 'image/jpeg', tamano: c.archivo.size, datos,
      }, () => {});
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

async function procesar() {
  if (activo) return;
  activo = true;
  let bloqueo = null;   // evita que la pantalla se apague mientras sube
  try { bloqueo = await navigator.wakeLock?.request('screen'); } catch { }
  let pendientes;
  while ((pendientes = items.filter((c) => c.estado === 'espera')).length) {
    await enParalelo(pendientes, SUBIDAS_SIMULTANEAS, subirUna);
  }
  try { await bloqueo?.release(); } catch { }
  activo = false;
  avisar();
}

// Al abrir la app: retoma las fotos que quedaron sin subir (por ejemplo
// si Android cerró la app). Devuelve cuántas retomó.
export async function restaurarPendientes() {
  const guardadas = await leerPendientes();
  let n = 0;
  for (const g of guardadas) {
    if (items.some((c) => c.clave === g.clave)) continue;
    const archivo = g.archivo instanceof File ? g.archivo : new File([g.archivo], g.nombre, { type: g.tipo || 'image/jpeg' });
    items.push({
      id: siguienteId++, clave: g.clave, archivo, nombre: g.nombre, carpeta: g.carpeta,
      estado: 'espera', error: '', url: URL.createObjectURL(archivo), fileId: null,
    });
    n++;
  }
  if (n) { avisar(); procesar(); }
  return n;
}

// Al volver a la app o recuperar internet: reintenta lo que falló.
function reanudar() {
  let hay = false;
  items.forEach((c) => { if (c.estado === 'error') { c.estado = 'espera'; c.error = ''; hay = true; } });
  if (hay) avisar();
  procesar();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) reanudar(); });
window.addEventListener('online', reanudar);

window.addEventListener('beforeunload', (e) => {
  if (hayPendientes()) { e.preventDefault(); e.returnValue = ''; }
});
