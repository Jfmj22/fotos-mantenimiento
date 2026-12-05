// Comunicación con el script de Google.
// Se envía como text/plain para evitar el bloqueo CORS del navegador.
import { SCRIPT_URL } from './config.js';
import { obtenerPin } from './pin.js';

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

export async function llamar(accion, datos = {}, pin = obtenerPin()) {
  if (!SCRIPT_URL) throw new Error('Falta configurar SCRIPT_URL en js/config.js');
  const r = await fetch(SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ accion, pin, ...datos }),
  });
  if (!r.ok) throw new Error('Servidor respondió ' + r.status);
  return revisar(await r.json());
}

// Igual que llamar(), pero con progreso de envío (para fotos grandes).
export function llamarConProgreso(accion, datos, alProgreso) {
  return new Promise((resolve, reject) => {
    if (!SCRIPT_URL) return reject(new Error('Falta configurar SCRIPT_URL'));
    const xhr = new XMLHttpRequest();
    xhr.open('POST', SCRIPT_URL);
    xhr.setRequestHeader('Content-Type', 'text/plain;charset=utf-8');
    xhr.timeout = 5 * 60 * 1000;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) alProgreso(e.loaded / e.total); };
    xhr.onload = () => {
      try { resolve(revisar(JSON.parse(xhr.responseText))); }
      catch (err) { reject(err instanceof SyntaxError ? new Error('Respuesta inválida') : err); }
    };
    xhr.onerror = () => reject(new Error('Sin conexión'));
    xhr.ontimeout = () => reject(new Error('Tiempo agotado'));
    xhr.send(JSON.stringify({ accion, pin: obtenerPin(), ...datos }));
  });
}

// Convierte un archivo a base64 (sin el prefijo "data:...").
export function aBase64(archivo) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(String(lector.result).split(',')[1]);
    lector.onerror = () => reject(new Error('No se pudo leer la foto'));
    lector.readAsDataURL(archivo);
  });
}

export function deBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
