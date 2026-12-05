// Guarda el PIN: en localStorage si el usuario marcó "Recordar",
// o solo mientras la pestaña esté abierta (sessionStorage).
const CLAVE = 'fm_pin';

function leer(store) {
  try { return store.getItem(CLAVE); } catch { return null; }
}

export function obtenerPin() {
  return leer(sessionStorage) || leer(localStorage) || '';
}

export function guardarPin(pin, recordar) {
  try {
    sessionStorage.setItem(CLAVE, pin);
    if (recordar) localStorage.setItem(CLAVE, pin);
    else localStorage.removeItem(CLAVE);
  } catch { /* almacenamiento no disponible */ }
}

export function borrarPin() {
  try { sessionStorage.removeItem(CLAVE); localStorage.removeItem(CLAVE); } catch { }
}
