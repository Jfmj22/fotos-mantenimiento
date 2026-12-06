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

// Papelera de la app: las fotos eliminadas van a "Papelera/<ruta original>"
// y se borran solas después de estos días.
const CARPETA_PAPELERA = 'Papelera';
const DIAS_PAPELERA = 30;

const props = PropertiesService.getScriptProperties();

/* ---------- Entrada ---------- */

function doGet() {
  return json_({ ok: true, app: 'fotos-mantenimiento', version: 8 });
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
      restaurarArchivos: restaurarArchivos_,
      eliminarDefinitivo: eliminarDefinitivo_,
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
  try { purgarPapelera_(); } catch (e) { /* no detiene el listado */ }
  const periodos = [];
  const lista = [];
  const it = raiz_().getFolders();
  while (it.hasNext()) {
    const f = it.next();
    const nombre = f.getName();
    if (nombre === CARPETA_PAPELERA) {
      // Papelera/Periodo/Carpeta  (o Papelera/CarpetaSuelta)
      const nivel1 = f.getFolders();
      while (nivel1.hasNext()) {
        const a = nivel1.next();
        if (ES_PERIODO.test(a.getName()) || a.getName() === CARPETA_COMPANEROS) {
          const nivel2 = a.getFolders();
          while (nivel2.hasNext()) {
            const b = nivel2.next();
            lista.push({ id: b.getId(), nombre: CARPETA_PAPELERA + '/' + a.getName() + '/' + b.getName(), periodo: CARPETA_PAPELERA, fecha: b.getDateCreated().getTime() });
          }
        } else {
          lista.push({ id: a.getId(), nombre: CARPETA_PAPELERA + '/' + a.getName(), periodo: CARPETA_PAPELERA, fecha: a.getDateCreated().getTime() });
        }
      }
      continue;
    }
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
  const ruta = rutaPapelera_(carpeta);
  return { nombre: ruta.indexOf(CARPETA_PAPELERA + '/') === 0 ? ruta : rutaDe_(carpeta), archivos: lista };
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

// Revisa que la foto esté en la carpeta indicada (rápido: una sola consulta
// por foto) o, si no se indica carpeta, dentro de la principal.
function fotoDe_(id, carpetaId) {
  const f = DriveApp.getFileById(id);
  if (carpetaId) {
    const padres = f.getParents();
    while (padres.hasNext()) if (padres.next().getId() === carpetaId) return f;
    throw new Error('La foto no está en esa carpeta');
  }
  dentroDeRaiz_(f);
  return f;
}

// "Eliminar": mueve las fotos a Papelera/<ruta original> y anota la fecha.
// Con la versión vieja de la app (sin ruta), van a la papelera de Drive.
function eliminarArchivos_(req) {
  let destino = null;
  if (req.carpetaId) {
    const origen = DriveApp.getFolderById(req.carpetaId);
    dentroDeRaiz_(origen);
    const ruta = rutaDe_(origen);
    destino = ruta.indexOf(CARPETA_PAPELERA + '/') === 0 ? null : carpetaRuta_(CARPETA_PAPELERA + '/' + ruta).carpeta;
  }
  let borradas = 0;
  (req.ids || []).forEach((id) => {
    const f = fotoDe_(id, req.carpetaId);
    if (destino) {
      f.setDescription(JSON.stringify({ borrado: Date.now() }));
      f.moveTo(destino);
    } else {
      f.setTrashed(true);
    }
    borradas++;
  });
  return { borradas, papelera: !!destino };
}

// Devuelve fotos de la papelera a su carpeta original (se crea si ya no existe).
function restaurarArchivos_(req) {
  const origen = DriveApp.getFolderById(req.carpetaId);
  dentroDeRaiz_(origen);
  const ruta = rutaPapelera_(origen);
  if (ruta.indexOf(CARPETA_PAPELERA + '/') !== 0) throw new Error('Esa carpeta no está en la papelera');
  const original = ruta.slice(CARPETA_PAPELERA.length + 1);
  const destino = carpetaRuta_(original);
  let restauradas = 0;
  (req.ids || []).forEach((id) => {
    const f = fotoDe_(id, req.carpetaId);
    f.setDescription('');
    f.moveTo(destino.carpeta);
    restauradas++;
  });
  borrarSiVacia_(origen);
  return { restauradas, destinoId: destino.carpeta.getId(), destino: destino.ruta };
}

// Borrar ya (a la papelera de Google Drive, que también guarda 30 días).
function eliminarDefinitivo_(req) {
  let borradas = 0;
  (req.ids || []).forEach((id) => { fotoDe_(id, req.carpetaId).setTrashed(true); borradas++; });
  if (req.carpetaId) borrarSiVacia_(DriveApp.getFolderById(req.carpetaId));
  return { borradas };
}

// Ruta completa dentro de la principal (sirve para la papelera, que tiene
// un nivel más: Papelera/Periodo/Carpeta).
function rutaPapelera_(carpeta) {
  const raizId = raiz_().getId();
  const partes = [carpeta.getName()];
  let actual = carpeta;
  for (let i = 0; i < 4; i++) {
    const padres = actual.getParents();
    if (!padres.hasNext()) break;
    actual = padres.next();
    if (actual.getId() === raizId) break;
    partes.unshift(actual.getName());
  }
  return partes.join('/');
}

// Quita carpetas vacías de la papelera (y sus padres vacíos dentro de ella).
function borrarSiVacia_(carpeta) {
  const raizId = raiz_().getId();
  let actual = carpeta;
  for (let i = 0; i < 3; i++) {
    if (actual.getId() === raizId || actual.getName() === CARPETA_PAPELERA) return;
    if (actual.getFiles().hasNext() || actual.getFolders().hasNext()) return;
    const padres = actual.getParents();
    const padre = padres.hasNext() ? padres.next() : null;
    if (rutaPapelera_(actual).indexOf(CARPETA_PAPELERA + '/') !== 0) return;
    actual.setTrashed(true);
    if (!padre) return;
    actual = padre;
  }
}

// Vacía lo que lleve más de DIAS_PAPELERA en la papelera. Se ejecuta solo,
// como máximo una vez cada 12 horas, al listar carpetas.
function purgarPapelera_() {
  const ultima = Number(props.getProperty('ULTIMA_PURGA') || 0);
  if (Date.now() - ultima < 12 * 3600 * 1000) return;
  props.setProperty('ULTIMA_PURGA', String(Date.now()));
  const it = raiz_().getFoldersByName(CARPETA_PAPELERA);
  if (!it.hasNext()) return;
  const limite = Date.now() - DIAS_PAPELERA * 24 * 3600 * 1000;
  const revisar = (carpeta) => {
    const fs = carpeta.getFiles();
    while (fs.hasNext()) {
      const f = fs.next();
      let fecha = 0;
      try { fecha = JSON.parse(f.getDescription() || '{}').borrado || 0; } catch (e) { fecha = 0; }
      if (!fecha) fecha = f.getLastUpdated().getTime();
      if (fecha < limite) f.setTrashed(true);
    }
    const hijas = carpeta.getFolders();
    const lista = [];
    while (hijas.hasNext()) lista.push(hijas.next());
    lista.forEach(revisar);
    if (carpeta.getName() !== CARPETA_PAPELERA && !carpeta.getFiles().hasNext() && !carpeta.getFolders().hasNext()) carpeta.setTrashed(true);
  };
  revisar(it.next());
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

/* ---------- Migración a Cloudflare R2 (temporal) ----------
 * Pasos (en el editor de script.google.com, botón Ejecutar):
 *   1. Pegar este archivo y ejecutar `migrarAjustes` UNA vez (copia PIN, PIN de
 *      compañeros y botones de equipos al servidor nuevo).
 *   2. Ejecutar `migrarAR2` las veces que haga falta, hasta que el registro diga
 *      "TERMINADO". Cada vez sigue donde se quedó (tarda hasta ~5 min).
 *   3. Si quieres volver a empezar de cero: `migrarReiniciar`.
 * Es seguro repetirla: el servidor omite las fotos que ya están (mismo nombre y tamaño). */
const R2_URL = 'https://fotos-mantenimiento.jfmj.workers.dev';
const R2_MS_MAX = 5 * 60 * 1000; // el límite de Apps Script es 6 min

function r2Api_(cuerpo, token) {
  const r = UrlFetchApp.fetch(R2_URL + '/api', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    payload: JSON.stringify(cuerpo),
  });
  const j = JSON.parse(r.getContentText());
  if (!j.ok) throw new Error(j.error || 'Error del servidor nuevo');
  return j;
}

// Entra al servidor nuevo con el PIN real y devuelve el token de admin.
function r2Token_() {
  return r2Api_({ accion: 'ping', pin: props.getProperty('PIN') || PIN_INICIAL }).token;
}

function migrarAjustes() {
  const nuevoPin = props.getProperty('PIN') || PIN_INICIAL;
  const comp = props.getProperty('PIN_COMPANEROS') || '';
  const cfg = props.getProperty('CONFIG');
  // El servidor nuevo arranca con PIN 1234; si ya se importó, esto avisa.
  const token = r2Api_({ accion: 'ping', pin: '1234' }).token;
  r2Api_({ accion: 'importarAjustes', nuevoPin: nuevoPin, pinCompaneros: comp, config: cfg ? JSON.parse(cfg) : null }, token);
  Logger.log('Ajustes copiados. PIN de compañeros: ' + (comp ? 'sí' : 'no') + ' · Botones de equipos: ' + (cfg ? 'sí' : 'no'));
}

function migrarReiniciar() {
  props.deleteProperty('MIGRACION');
  Logger.log('Migración reiniciada.');
}

function migrarAR2() {
  const inicio = Date.now();
  const token = r2Token_();
  let est = JSON.parse(props.getProperty('MIGRACION') || 'null');
  if (!est) {
    // Cola de carpetas por recorrer: cada periodo y "Subidas de compañeros".
    // La Papelera se omite.
    est = { cola: [], actual: null, fotos: 0, repetidas: 0, fallos: 0, ultimosFallos: [] };
    const it = raiz_().getFolders();
    while (it.hasNext()) {
      const f = it.next();
      if (f.getName() === CARPETA_PAPELERA) continue;
      est.cola.push({ id: f.getId(), ruta: f.getName() });
    }
    est.cola.reverse(); // así se pasa de la última a la primera con pop()
  }
  const guardar = () => props.setProperty('MIGRACION', JSON.stringify(est));

  while (Date.now() - inicio < R2_MS_MAX) {
    if (!est.actual) {
      const sig = est.cola.pop();
      if (!sig) break;
      est.actual = { id: sig.id, ruta: sig.ruta, token: null, subCarpetas: false };
      guardar();
    }
    const a = est.actual;
    const carpeta = DriveApp.getFolderById(a.id);
    // Primero las subcarpetas (se agregan a la cola; la carpeta vacía se crea aparte).
    if (!a.subCarpetas) {
      const sub = carpeta.getFolders();
      let n = 0;
      while (sub.hasNext()) {
        const s = sub.next();
        est.cola.push({ id: s.getId(), ruta: a.ruta + '/' + s.getName() });
        n++;
      }
      a.subCarpetas = true;
      a.tieneSub = n > 0;
      guardar();
    }
    // Luego las fotos de esta carpeta, con el avance guardado (continuationToken).
    const archivos = a.token ? DriveApp.continueFileIterator(a.token) : carpeta.getFiles();
    let huboArchivos = !!a.vistas;
    let tiempoAgotado = false;
    while (archivos.hasNext()) {
      if (Date.now() - inicio > R2_MS_MAX) { tiempoAgotado = true; break; }
      const f = archivos.next();
      huboArchivos = true;
      try {
        const r = migrarArchivo_(f, a.ruta, token);
        if (r.repetida) est.repetidas++; else est.fotos++;
      } catch (e) {
        est.fallos++;
        est.ultimosFallos.push(a.ruta + '/' + f.getName() + ': ' + e.message);
        est.ultimosFallos = est.ultimosFallos.slice(-10);
      }
      a.token = archivos.getContinuationToken();
      a.vistas = true;
      if ((est.fotos + est.repetidas + est.fallos) % 10 === 0) guardar();
    }
    if (tiempoAgotado) { guardar(); break; }
    // Carpeta sin fotos ni subcarpetas: se crea vacía para que exista.
    if (!huboArchivos && !a.tieneSub) {
      try { r2Api_({ accion: 'crearCarpeta', nombre: a.ruta }, token); } catch (e) { est.fallos++; est.ultimosFallos.push(a.ruta + ': ' + e.message); }
    }
    est.actual = null;
    guardar();
  }

  const termino = !est.actual && !est.cola.length;
  guardar();
  Logger.log((termino ? 'TERMINADO' : 'FALTA — vuelve a ejecutar migrarAR2') +
    ' · subidas: ' + est.fotos + ' · ya estaban: ' + est.repetidas + ' · fallos: ' + est.fallos +
    ' · carpetas pendientes: ' + est.cola.length + (est.actual ? ' (+1 en curso: ' + est.actual.ruta + ')' : ''));
  if (est.ultimosFallos.length) Logger.log('Últimos fallos:\n' + est.ultimosFallos.join('\n'));
}

// Sube una foto y su miniatura al servidor nuevo. El archivo conserva su nombre.
function migrarArchivo_(f, ruta, token) {
  const cab = { Authorization: 'Bearer ' + token };
  const blob = f.getBlob();
  const q = '?ruta=' + encodeURIComponent(ruta) + '&nombre=' + encodeURIComponent(f.getName());
  const r = UrlFetchApp.fetch(R2_URL + '/subir' + q, {
    method: 'post', contentType: blob.getContentType() || 'image/jpeg', headers: cab,
    payload: blob.getBytes(), muteHttpExceptions: true,
  });
  const j = JSON.parse(r.getContentText());
  if (!j.ok) throw new Error(j.error || 'No se pudo subir');
  if (j.repetida) return { repetida: true };
  try {
    const m = f.getThumbnail();
    if (m) {
      UrlFetchApp.fetch(R2_URL + '/mini?id=' + encodeURIComponent(j.id), {
        method: 'post', contentType: 'image/jpeg', headers: cab, payload: m.getBytes(), muteHttpExceptions: true,
      });
    }
  } catch (e) { /* sin miniatura: la app usa la foto */ }
  return { repetida: false };
}
