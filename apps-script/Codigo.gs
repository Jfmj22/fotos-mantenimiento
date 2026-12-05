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
const SOLO_COMPANEROS = ['ping', 'subir', 'leerConfig'];

// Carpeta donde quedan las subidas de los compañeros (para revisarlas y
// moverlas a la carpeta correcta).
const CARPETA_COMPANEROS = 'Subidas de compañeros';

const props = PropertiesService.getScriptProperties();

/* ---------- Entrada ---------- */

function doGet() {
  return json_({ ok: true, app: 'fotos-mantenimiento', version: 7 });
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
      editarCarpeta: editarCarpeta_,
      descargar: descargar_,
      cambiarPin: cambiarPin_,
      pinCompaneros: pinCompaneros_,
      moverArchivos: moverArchivos_,
      eliminarArchivos: eliminarArchivos_,
      leerConfig: leerConfig_,
      guardarConfig: guardarConfig_,
    };
    const fn = acciones[req.accion];
    if (!fn) throw new Error('Acción desconocida');
    // Lo que suben los compañeros siempre va a su carpeta aparte.
    if (rol === 'companero' && req.accion === 'subir') {
      req.carpeta = CARPETA_COMPANEROS + '/' + String(req.carpeta || '').split('/').pop();
    }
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

// Busca o crea la carpeta de una ruta "Periodo/Sector" dentro de la
// carpeta principal. El candado evita carpetas duplicadas cuando llegan
// varias fotos al mismo tiempo.
function carpetaRuta_(ruta) {
  const partes = String(ruta || '').split('/').map(limpiarNombre_).filter(String);
  if (!partes.length) throw new Error('Falta el nombre de la carpeta');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    let actual = raiz_();
    partes.forEach((p) => {
      const it = actual.getFoldersByName(p);
      actual = it.hasNext() ? it.next() : actual.createFolder(p);
    });
    return { carpeta: actual, ruta: partes.join('/') };
  } finally {
    lock.releaseLock();
  }
}

// Periodos: carpetas "AAAA-MM · Tipo" dentro de la principal.
const ES_PERIODO = /^\d{4}-\d{2} · /;

function limpiarNombre_(s) {
  return String(s || '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);
}

/* ---------- Acciones ---------- */

function subir_(req) {
  const archivoNombre = limpiarNombre_(req.nombre) || ('foto_' + Date.now() + '.jpg');
  if (!req.datos) throw new Error('No llegó la foto');

  const carpeta = carpetaRuta_(req.carpeta).carpeta;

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
  const r = carpetaRuta_(req.nombre);
  return { id: r.carpeta.getId(), nombre: r.ruta, fecha: r.carpeta.getDateCreated().getTime() };
}

// Cambia el nombre (fecha + sector) de una carpeta y, si se indica, la
// pasa a otro periodo (por ejemplo desde "Subidas de compañeros").
function editarCarpeta_(req) {
  const c = DriveApp.getFolderById(req.carpetaId);
  dentroDeRaiz_(c);
  const nombre = limpiarNombre_(req.nombre);
  if (!nombre) throw new Error('Falta el nombre de la carpeta');
  let destino = null;
  if (req.periodo) destino = carpetaRuta_(req.periodo).carpeta;
  const padres = c.getParents();
  const padre = padres.hasNext() ? padres.next() : null;
  const enDestino = destino ? destino : padre;
  // No dejar dos carpetas con el mismo nombre en el mismo periodo.
  if (enDestino) {
    const it = enDestino.getFoldersByName(nombre);
    while (it.hasNext()) if (it.next().getId() !== c.getId()) throw new Error('Ya existe una carpeta con ese nombre en ese periodo');
  }
  c.setName(nombre);
  if (destino && (!padre || padre.getId() !== destino.getId())) c.moveTo(destino);
  return { id: c.getId(), nombre: rutaDe_(c) };
}

// Devuelve los periodos y todas las carpetas de trabajo. El "nombre" de
// cada carpeta es su ruta: "2026-12 · Alturas/2026-12-05 Galería 3".
// Las carpetas sueltas (de antes de los periodos) quedan sin periodo.
function listarCarpetas_() {
  const periodos = [];
  const lista = [];
  const it = raiz_().getFolders();
  while (it.hasNext()) {
    const f = it.next();
    const nombre = f.getName();
    if (ES_PERIODO.test(nombre) || nombre === CARPETA_COMPANEROS) {
      periodos.push({ id: f.getId(), nombre });
      const hijas = f.getFolders();
      while (hijas.hasNext()) {
        const h = hijas.next();
        lista.push({ id: h.getId(), nombre: nombre + '/' + h.getName(), periodo: nombre, fecha: h.getDateCreated().getTime() });
      }
    } else {
      lista.push({ id: f.getId(), nombre, periodo: '', fecha: f.getDateCreated().getTime() });
    }
  }
  lista.sort((a, b) => b.nombre.split('/').pop().localeCompare(a.nombre.split('/').pop()) || b.fecha - a.fecha);
  periodos.sort((a, b) => b.nombre.localeCompare(a.nombre));
  return { periodos, carpetas: lista };
}

// Solo se permite leer carpetas y fotos que estén dentro de la carpeta
// principal (nunca el resto de tu Drive).
function dentroDeRaiz_(item) {
  const raizId = raiz_().getId();
  let nivel = [item];
  for (let i = 0; i < 4 && nivel.length; i++) {
    const siguiente = [];
    for (const x of nivel) {
      const padres = x.getParents();
      while (padres.hasNext()) {
        const p = padres.next();
        if (p.getId() === raizId) return true;
        siguiente.push(p);
      }
    }
    nivel = siguiente;
  }
  throw new Error('Sin acceso a ese elemento');
}

// Ruta "Periodo/Carpeta" de una carpeta (o solo su nombre si está suelta).
function rutaDe_(carpeta) {
  const raizId = raiz_().getId();
  const padres = carpeta.getParents();
  if (padres.hasNext()) {
    const p = padres.next();
    if (p.getId() !== raizId) return p.getName() + '/' + carpeta.getName();
  }
  return carpeta.getName();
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
  return { nombre: rutaDe_(carpeta), archivos: lista };
}

function miniatura_(req) {
  const f = DriveApp.getFileById(req.id);
  dentroDeRaiz_(f);
  let blob = null;
  try { blob = f.getThumbnail(); } catch (e) { /* aún no generada */ }
  return { datos: blob ? Utilities.base64Encode(blob.getBytes()) : null };
}

// Varias miniaturas en una sola llamada. Rápido: pide a Google las
// miniaturas que ya tiene listas, todas en paralelo (UrlFetchApp.fetchAll).
// Si eso falla, usa el método lento (getThumbnail, una por una).
function miniaturas_(req) {
  const ids = (req.ids || []).slice(0, 40);
  const out = {};
  let carpetaOk = false;
  if (req.carpetaId) {
    try { dentroDeRaiz_(DriveApp.getFolderById(req.carpetaId)); carpetaOk = true; } catch (e) { /* se revisa una por una */ }
  }
  try {
    const h = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
    const metas = UrlFetchApp.fetchAll(ids.map((id) => ({
      url: 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?fields=thumbnailLink,parents',
      headers: h, muteHttpExceptions: true,
    })));
    const pedidos = [];
    const orden = [];
    metas.forEach((r, i) => {
      if (r.getResponseCode() !== 200) return;
      const m = JSON.parse(r.getContentText());
      // Solo fotos de la carpeta pedida (que está dentro de la principal).
      if (!carpetaOk || (m.parents || []).indexOf(req.carpetaId) < 0) return;
      if (!m.thumbnailLink) return;
      pedidos.push({ url: m.thumbnailLink.replace(/=s\d+$/, '=s320'), headers: h, muteHttpExceptions: true });
      orden.push(ids[i]);
    });
    UrlFetchApp.fetchAll(pedidos).forEach((r, k) => {
      if (r.getResponseCode() === 200) out[orden[k]] = Utilities.base64Encode(r.getContent());
    });
  } catch (e) { /* sin permiso para UrlFetch: método lento abajo */ }

  ids.forEach((id) => {
    if (out[id]) return;
    try {
      const f = DriveApp.getFileById(id);
      dentroDeRaiz_(f);
      const blob = f.getThumbnail();
      out[id] = blob ? Utilities.base64Encode(blob.getBytes()) : null;
    } catch (e) { out[id] = null; }
  });
  return { miniaturas: out };
}

// Mueve fotos a otra carpeta (ruta "Periodo/Carpeta"; se crea si no existe).
function moverArchivos_(req) {
  const destino = carpetaRuta_(req.destino).carpeta;
  let movidas = 0;
  (req.ids || []).forEach((id) => {
    const f = DriveApp.getFileById(id);
    dentroDeRaiz_(f);
    f.moveTo(destino);
    movidas++;
  });
  return { movidas, destinoId: destino.getId() };
}

// Manda fotos a la papelera de Google Drive (se pueden recuperar 30 días).
function eliminarArchivos_(req) {
  let borradas = 0;
  (req.ids || []).forEach((id) => {
    const f = DriveApp.getFileById(id);
    dentroDeRaiz_(f);
    f.setTrashed(true);
    borradas++;
  });
  return { borradas };
}

// Ajustes compartidos entre equipos (botones de equipos de la cámara).
function leerConfig_() {
  const txt = props.getProperty('CONFIG');
  return { config: txt ? JSON.parse(txt) : null };
}

function guardarConfig_(req) {
  const txt = JSON.stringify(req.config || {});
  if (txt.length > 8000) throw new Error('Configuración demasiado grande');
  props.setProperty('CONFIG', txt);
  return {};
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
