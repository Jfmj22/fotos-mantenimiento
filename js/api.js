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

// Para subir fotos. OJO: no se puede medir el progreso de envío con
// XMLHttpRequest (upload.onprogress) porque eso obliga al navegador a
// enviar una consulta previa (OPTIONS) que Google Apps Script no responde
// y la subida falla. Por eso se usa fetch y una barra "en curso".
export async function llamarConProgreso(accion, datos, alProgreso) {
  alProgreso(0.15);
  const control = new AbortController();
  const limite = setTimeout(() => control.abort(), 5 * 60 * 1000);
  try {
    if (!SCRIPT_URL) throw new Error('Falta configurar SCRIPT_URL');
    const r = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ accion, pin: obtenerPin(), ...datos }),
      signal: control.signal,
    });
    alProgreso(0.9);
    if (!r.ok) throw new Error('Servidor respondió ' + r.status);
    return revisar(await r.json());
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Tiempo agotado');
    if (err instanceof TypeError) throw new Error('Sin conexión');
    throw err;
  } finally {
    clearTimeout(limite);
  }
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
