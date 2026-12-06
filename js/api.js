// Comunicación con el servidor en Cloudflare (Worker + R2).
// Al entrar con el PIN, el servidor entrega un "token" (válido 30 días) que
// se guarda en el equipo y va en cada pedido. Las fotos se suben y bajan
// tal cual (sin convertir a texto), por eso es mucho más rápido que Drive.
import { API_URL } from './config.js';
import { obtenerPin as obtenerToken } from './pin.js';

export class ErrorPin extends Error {}

function revisar(resp) {
  if (!resp || !resp.ok) {
    const msg = (resp && resp.error) || 'Error desconocido';
    if (/PIN incorrecto|Demasiados intentos/.test(msg)) {
      // Avisa a la app para que pida el PIN otra vez.
      window.dispatchEvent(new CustomEvent('pin-invalido', { detail: msg }));
      throw new ErrorPin(msg);
    }
    throw new Error(msg);
  }
  return resp;
}

async function pedir(url, opciones) {
  let r;
  try { r = await fetch(url, opciones); } catch { throw new Error('Sin conexión'); }
  let datos;
  try { datos = await r.json(); } catch { throw new Error('Servidor respondió ' + r.status); }
  return revisar(datos);
}

// Acciones JSON. pin: solo para entrar (acción "ping").
export function llamar(accion, datos = {}, pin) {
  const token = obtenerToken();
  return pedir(`${API_URL}/api`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && pin === undefined ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ accion, ...(pin !== undefined ? { pin } : {}), ...datos }),
  });
}

// Sube una foto (y su miniatura) desde la página (respaldo si no hay
// service worker; lo normal es que suba sw.js en segundo plano).
export async function subirFoto({ carpeta, nombre, archivo, mini }) {
  const token = obtenerToken();
  const r = await pedir(`${API_URL}/subir?ruta=${encodeURIComponent(carpeta)}&nombre=${encodeURIComponent(nombre)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': archivo.type || 'image/jpeg' },
    body: archivo,
  });
  if (mini && !r.repetida) {
    try {
      await pedir(`${API_URL}/mini?id=${encodeURIComponent(r.id)}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: mini });
    } catch { /* sin miniatura se muestra la foto */ }
  }
  return r;
}

// Direcciones para ver una foto o su miniatura (con el token).
export const urlFoto = (id, descargar = false) =>
  `${API_URL}/foto?id=${encodeURIComponent(id)}&t=${encodeURIComponent(obtenerToken())}${descargar ? '&descargar=1' : ''}`;
export const urlMini = (id) => `${API_URL}/mini?id=${encodeURIComponent(id)}&t=${encodeURIComponent(obtenerToken())}`;

export async function bajarFoto(id) {
  let r;
  try { r = await fetch(urlFoto(id)); } catch { throw new Error('Sin conexión'); }
  if (!r.ok || (r.headers.get('Content-Type') || '').includes('json')) {
    let msg = 'No se pudo descargar';
    try { msg = (await r.json()).error || msg; } catch { }
    throw new Error(msg);
  }
  return r.blob();
}
