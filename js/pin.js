// Guarda la sesión (el token que entrega el servidor al entrar con el PIN)
// y el rol ('admin' o 'companero'): en localStorage si el usuario marcó
// "Recordar", o solo mientras la pestaña esté abierta. El PIN en sí no se guarda.
const CLAVE = 'fm_pin';
const CLAVE_ROL = 'fm_rol';

function leer(store, clave) {
  try { return store.getItem(clave); } catch { return null; }
}

export function obtenerPin() {
  return leer(sessionStorage, CLAVE) || leer(localStorage, CLAVE) || '';
}

export function obtenerRol() {
  return leer(sessionStorage, CLAVE_ROL) || leer(localStorage, CLAVE_ROL) || 'admin';
}

export function pinRecordado() {
  return !!leer(localStorage, CLAVE);
}

export function guardarPin(pin, recordar, rol = obtenerRol()) {
  try {
    sessionStorage.setItem(CLAVE, pin);
    sessionStorage.setItem(CLAVE_ROL, rol);
    if (recordar) { localStorage.setItem(CLAVE, pin); localStorage.setItem(CLAVE_ROL, rol); }
    else { localStorage.removeItem(CLAVE); localStorage.removeItem(CLAVE_ROL); }
  } catch { /* almacenamiento no disponible */ }
}

// ----- Entrar SIN internet -----
// Al entrar con internet se guarda en el equipo una "huella" del PIN (no el PIN)
// junto con la sesión. Sin internet se compara el PIN escrito con esa huella.
const CLAVE_OFFLINE = 'fm_offline';

async function huella(pin, sal) {
  const datos = new TextEncoder().encode(`${sal}:${pin}`);
  const h = await crypto.subtle.digest('SHA-256', datos);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function leerOffline() {
  try { return JSON.parse(localStorage.getItem(CLAVE_OFFLINE)) || {}; } catch { return {}; }
}

export async function guardarAcceso(pin, token, rol) {
  try {
    const sal = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const todo = leerOffline();
    todo[rol] = { sal, huella: await huella(pin, sal), token };
    localStorage.setItem(CLAVE_OFFLINE, JSON.stringify(todo));
  } catch { /* sin almacenamiento o sin crypto: no habrá entrada sin internet */ }
}

// Devuelve { token, rol } si el PIN coincide con el último que entró con internet.
export async function verificarAcceso(pin) {
  try {
    const todo = leerOffline();
    for (const rol of Object.keys(todo)) {
      const a = todo[rol];
      if (a && a.huella === await huella(pin, a.sal)) return { token: a.token, rol };
    }
  } catch { }
  return null;
}

export function borrarPin() {
  try {
    [sessionStorage, localStorage].forEach((s) => { s.removeItem(CLAVE); s.removeItem(CLAVE_ROL); });
  } catch { }
}
