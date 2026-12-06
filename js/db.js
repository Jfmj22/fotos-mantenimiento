// Guarda en el celular (IndexedDB) las fotos que faltan por subir, para
// que no se pierdan si Android cierra la app o se minimiza.
const NOMBRE_BD = 'fotos-mtto';
const TABLA = 'pendientes';
let bd = null;

function abrir() {
  if (bd) return bd;
  bd = new Promise((resolve, reject) => {
    const req = indexedDB.open(NOMBRE_BD, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(TABLA, { keyPath: 'clave' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return bd;
}

async function tabla(modo) {
  return (await abrir()).transaction(TABLA, modo).objectStore(TABLA);
}

const esperar = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

// registro: { clave, carpeta, nombre, tipo, archivo (Blob), creado }
// Devuelve false si no se pudo guardar en el celular (p. ej. sin espacio).
export async function guardarPendiente(registro) {
  try { await esperar((await tabla('readwrite')).put(registro)); return true; } catch { return false; }
}

export async function borrarPendiente(clave) {
  try { await esperar((await tabla('readwrite')).delete(clave)); } catch { }
}

export async function leerPendientes() {
  try {
    const todos = await esperar((await tabla('readonly')).getAll());
    return todos.filter((r) => r.clave !== AJUSTES);   // '__ajustes' es del trabajador
  } catch { return []; }
}

// PIN y URL vigentes para el trabajador de fondo (por si cambias el PIN
// mientras hay fotos pendientes).
export const AJUSTES = '__ajustes';
export async function guardarAjustesSubida(pin, url) {
  try { await esperar((await tabla('readwrite')).put({ clave: AJUSTES, pin, url })); } catch { }
}
