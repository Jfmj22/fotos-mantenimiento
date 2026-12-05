// Cola de subida: las fotos se suben solas apenas se agregan, cada una a
// su carpeta. Las vistas se suscriben para mostrar el avance.
import { llamarConProgreso, aBase64 } from './api.js';
import { SUBIDAS_SIMULTANEAS, REINTENTOS } from './config.js';
import { enParalelo } from './util.js';

let items = [];   // { id, archivo, nombre, carpeta, estado, error, url, fileId }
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
    items.push({
      id: siguienteId++, archivo, nombre, carpeta,
      estado: 'espera', error: '', url: URL.createObjectURL(archivo), fileId: null,
    });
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

window.addEventListener('beforeunload', (e) => {
  if (hayPendientes()) { e.preventDefault(); e.returnValue = ''; }
});
