/**
 * Fotos Mantenimiento — servidor (Google Apps Script)
 * Guarda las fotos en tu Google Drive y las entrega a la app con PIN.
 *
 * Instalación: ver docs/instalacion.md
 * Autor: Jhon Faver Mendoza Javela
 */

// PIN que se usa la primera vez (luego lo cambias desde la app).
const PIN_INICIAL = '1234';

// Nombre de la carpeta principal en tu Drive.
const CARPETA_RAIZ = 'Fotos Mantenimiento';

// Intentos fallidos de PIN antes de bloquear, y minutos de bloqueo.
const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 10;

// Acciones permitidas con el PIN de compañeros.
const SOLO_COMPANEROS = ['ping', 'subir'];

const props = PropertiesService.getScriptProperties();

/* ---------- Entrada ---------- */

function doGet() {
  return json_({ ok: true, app: 'fotos-mantenimiento', version: 2 });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    const rol = verificarPin_(req.pin);
    const acciones = {
      ping: () => ({ rol }),
      subir: subir_,
      carpetas: listarCarpetas_,
      archivos: listarArchivos_,
      miniatura: miniatura_,
      miniaturas: miniaturas_,
      crearCarpeta: crearCarpeta_,
      descargar: descargar_,
      cambiarPin: cambiarPin_,
      pinCompaneros: pinCompaneros_,
    };
    const fn = acciones[req.accion];
    if (!fn) throw new Error('Acción desconocida');
    // Con el PIN de compañeros solo se puede subir.
    if (rol === 'companero' && !SOLO_COMPANEROS.includes(req.accion)) {
      throw new Error('Sin permiso para esta acción');
    }
    return json_(Object.assign({ ok: true }, fn(req)));
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

/* ---------- PIN ---------- */

function verificarPin_(pin) {
  const cache = CacheService.getScriptCache();
  const fallos = Number(cache.get('fallos') || 0);
  if (fallos >= MAX_INTENTOS) {
    throw new Error('Demasiados intentos. Espera ' + MINUTOS_BLOQUEO + ' minutos.');
  }
  const dado = String(pin || '');
  const admin = props.getProperty('PIN') || PIN_INICIAL;
  const companeros = props.getProperty('PIN_COMPANEROS');
  let rol = null;
  if (dado === admin) rol = 'admin';
  else if (companeros && dado === companeros) rol = 'companero';
  if (!rol) {
    cache.put('fallos', String(fallos + 1), MINUTOS_BLOQUEO * 60);
    throw new Error('PIN incorrecto');
  }
  cache.remove('fallos');
  return rol;
}

function validarPinNuevo_(nuevo) {
  if (!/^\d{4,8}$/.test(nuevo)) throw new Error('El PIN debe tener de 4 a 8 números');
}

function cambiarPin_(req) {
  const nuevo = String(req.nuevoPin || '');
  validarPinNuevo_(nuevo);
  if (nuevo === props.getProperty('PIN_COMPANEROS')) throw new Error('Debe ser distinto al PIN de compañeros');
  props.setProperty('PIN', nuevo);
  return {};
}

// Crea, cambia o desactiva (si llega vacío) el PIN de compañeros.
function pinCompaneros_(req) {
  const nuevo = String(req.nuevoPin || '');
  if (!nuevo) {
    props.deleteProperty('PIN_COMPANEROS');
    return { activo: false };
  }
  validarPinNuevo_(nuevo);
  if (nuevo === (props.getProperty('PIN') || PIN_INICIAL)) throw new Error('Debe ser distinto a tu PIN');
  props.setProperty('PIN_COMPANEROS', nuevo);
  return { activo: true };
}

/* ---------- Carpetas ---------- */

function raiz_() {
  const id = props.getProperty('RAIZ_ID');
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) { /* se borró: se crea de nuevo */ }
  }
  const it = DriveApp.getRootFolder().getFoldersByName(CARPETA_RAIZ);
  const carpeta = it.hasNext() ? it.next() : DriveApp.createFolder(CARPETA_RAIZ);
  props.setProperty('RAIZ_ID', carpeta.getId());
  return carpeta;
}

// Busca o crea la carpeta del grupo. El candado evita carpetas
// duplicadas cuando llegan varias fotos al mismo tiempo.
function carpetaGrupo_(nombre) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const raiz = raiz_();
    const it = raiz.getFoldersByName(nombre);
    return it.hasNext() ? it.next() : raiz.createFolder(nombre);
  } finally {
    lock.releaseLock();
  }
}

function limpiarNombre_(s) {
  return String(s || '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);
}

/* ---------- Acciones ---------- */

function subir_(req) {
  const carpetaNombre = limpiarNombre_(req.carpeta);
  const archivoNombre = limpiarNombre_(req.nombre) || ('foto_' + Date.now() + '.jpg');
  if (!carpetaNombre) throw new Error('Falta el nombre de la carpeta');
  if (!req.datos) throw new Error('No llegó la foto');

  const carpeta = carpetaGrupo_(carpetaNombre);

  // Si la foto ya está (mismo nombre y tamaño), no se repite: así los
  // reintentos no crean copias.
  const existentes = carpeta.getFilesByName(archivoNombre);
  while (existentes.hasNext()) {
    const f = existentes.next();
    if (f.getSize() === Number(req.tamano)) return { id: f.getId(), repetida: true };
  }

  const bytes = Utilities.base64Decode(req.datos);
  const blob = Utilities.newBlob(bytes, req.tipo || 'image/jpeg', archivoNombre);
  const archivo = carpeta.createFile(blob);
  return { id: archivo.getId(), carpetaId: carpeta.getId() };
}

function crearCarpeta_(req) {
  const nombre = limpiarNombre_(req.nombre);
  if (!nombre) throw new Error('Falta el nombre de la carpeta');
  const c = carpetaGrupo_(nombre);
  return { id: c.getId(), nombre: c.getName(), fecha: c.getDateCreated().getTime() };
}

function listarCarpetas_() {
  const it = raiz_().getFolders();
  const lista = [];
  while (it.hasNext()) {
    const f = it.next();
    lista.push({ id: f.getId(), nombre: f.getName(), fecha: f.getDateCreated().getTime() });
  }
  lista.sort((a, b) => b.fecha - a.fecha);
  return { carpetas: lista };
}

// Solo se permite leer carpetas y fotos que estén dentro de la carpeta
// principal (nunca el resto de tu Drive).
function dentroDeRaiz_(item) {
  const raizId = raiz_().getId();
  const padres = item.getParents();
  while (padres.hasNext()) {
    const p = padres.next();
    if (p.getId() === raizId) return true;
    const abuelos = p.getParents();
    while (abuelos.hasNext()) if (abuelos.next().getId() === raizId) return true;
  }
  throw new Error('Sin acceso a ese elemento');
}

function listarArchivos_(req) {
  const carpeta = DriveApp.getFolderById(req.carpetaId);
  dentroDeRaiz_(carpeta);
  const it = carpeta.getFiles();
  const lista = [];
  while (it.hasNext()) {
    const f = it.next();
    lista.push({ id: f.getId(), nombre: f.getName(), tamano: f.getSize(), tipo: f.getMimeType() });
  }
  lista.sort((a, b) => a.nombre.localeCompare(b.nombre));
  return { nombre: carpeta.getName(), archivos: lista };
}

function miniatura_(req) {
  const f = DriveApp.getFileById(req.id);
  dentroDeRaiz_(f);
  let blob = null;
  try { blob = f.getThumbnail(); } catch (e) { /* aún no generada */ }
  return { datos: blob ? Utilities.base64Encode(blob.getBytes()) : null };
}

// Varias miniaturas en una sola llamada (mucho más rápido que una por una).
function miniaturas_(req) {
  const ids = (req.ids || []).slice(0, 30);
  const out = {};
  ids.forEach((id) => {
    try {
      const f = DriveApp.getFileById(id);
      dentroDeRaiz_(f);
      const blob = f.getThumbnail();
      out[id] = blob ? Utilities.base64Encode(blob.getBytes()) : null;
    } catch (e) { out[id] = null; }
  });
  return { miniaturas: out };
}

function descargar_(req) {
  const f = DriveApp.getFileById(req.id);
  dentroDeRaiz_(f);
  return {
    nombre: f.getName(),
    tipo: f.getMimeType(),
    datos: Utilities.base64Encode(f.getBlob().getBytes()),
  };
}

/* ---------- Utilidades ---------- */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Ejecuta esta función una vez desde el editor para dar permisos y
// crear la carpeta principal en tu Drive.
function instalar() {
  const r = raiz_();
  Logger.log('Carpeta lista: ' + r.getName() + ' (' + r.getUrl() + ')');
}
