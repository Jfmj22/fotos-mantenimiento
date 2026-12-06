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

export function borrarPin() {
  try {
    [sessionStorage, localStorage].forEach((s) => { s.removeItem(CLAVE); s.removeItem(CLAVE_ROL); });
  } catch { }
}
