// Vista de una carpeta: fotos (de la nube y las que se están subiendo),
// cámara, galería, selección y descarga.
import { llamar, urlMini, urlFoto } from './api.js';
import { icono } from './iconos.js';
import { $, escapar, aviso, partirNombre, descargarBlob, enParalelo, abrirModal, cerrarModal } from './util.js';
import { agregarFotos, itemsDe, resumen, reintentar, suscribir } from './cola.js';
import { camaraDisponible, abrirCamara } from './camara.js';
import { descargarFotos, bajarUna } from './descargar.js';
import { obtenerCarpetas, buscarCarpeta, elegirCarpeta, olvidarCarpetas, pedirEditarCarpeta, esSubida, alternarSubida } from './carpetas.js';
import { PAPELERA, DIAS_PAPELERA } from './periodos.js';
import { equiposDe, infoPeriodo } from './periodos.js';

let actual = null;          // { id, nombre }
let archivos = [];          // de la nube (R2): { id: clave, nombre, tamano }
const miniaturas = new Map(); // id → miniatura local (fotos subidas en esta sesión)
const completas = new Map();  // id → foto completa local (las subidas en esta sesión)
let seleccion = null;       // Set de ids cuando está en modo selección
let cargaId = 0;
let sinRed = false;         // true si no se pudo leer la carpeta (sin internet)

/* ---------- Abrir ---------- */

export async function abrirCarpeta(id) {
  const miCarga = ++cargaId;
  salirSeleccion();
  let c = buscarCarpeta(id);
  if (!c) { try { await obtenerCarpetas(); c = buscarCarpeta(id); } catch { } }
  actual = { id, nombre: c?.nombre || '' };
  archivos = [];
  sinRed = false;
  pintarCabecera();
  $('#grilla').innerHTML = '<div class="cargando"><span class="giro"></span> Cargando fotos…</div>';
  $('#carpeta-vacia').classList.add('oculto');
  try {
    const r = await llamar('archivos', { carpetaId: id });
    if (miCarga !== cargaId) return;
    actual.nombre = r.nombre;
    archivos = r.archivos;
    pintarCabecera();
    pintar();
  } catch (err) {
    if (miCarga !== cargaId) return;
    if (err.message === 'Sin conexión' && actual.nombre) {
      // Sin internet no se ven las fotos de la nube, pero se puede subir.
      sinRed = true;
      pintarCabecera();
      pintar();
      return aviso('Sin internet: puedes subir fotos, se envían solas al volver la señal', 5000);
    }
    $('#grilla').innerHTML = `<div class="vacio error">${icono('alerta')}<p>${escapar(err.message)}</p></div>`;
  }
}

export function carpetaActual() { return actual; }

// Nombres de las fotos que ya están en la nube en la carpeta abierta.
function nombresEnCarpeta() { return new Set(archivos.map((a) => a.nombre)); }

const esPapelera = () => !!actual?.nombre?.startsWith(PAPELERA + '/');

// En la papelera: sin cámara ni galería; se restaura o se borra definitivo.
function aplicarModo() {
  const pap = esPapelera();
  document.body.classList.toggle('en-papelera', pap);
  if (!seleccion) {
    $('#acciones-normal').classList.toggle('oculto', pap);
    $('#acciones-papelera').classList.toggle('oculto', !pap);
  }
  $('#btn-editar-carpeta').classList.toggle('oculto', pap || !!seleccion);
  $('#btn-chulo-carpeta').classList.toggle('oculto', pap || !!seleccion);
  $('#btn-borrar-carpeta').classList.toggle('oculto', pap || !!seleccion);
  pintarChulo();
}

function pintarChulo() {
  const on = !!actual && esSubida(actual.id);
  const b = $('#btn-chulo-carpeta');
  b.classList.toggle('marcado', on);
  b.setAttribute('aria-checked', on);
}

function pintarCabecera() {
  if (seleccion) return actualizarSeleccion();   // en selección la barra muestra el conteo
  aplicarModo();
  if (esPapelera()) {
    const { titulo } = partirNombre(actual.nombre);
    $('#carpeta-titulo').textContent = titulo;
    $('#carpeta-sub').textContent = `En la papelera · ${archivos.length} ${archivos.length === 1 ? 'foto' : 'fotos'} · se borran a los ${DIAS_PAPELERA} días`;
    return;
  }
  const { titulo, fecha } = partirNombre(actual.nombre || 'Carpeta');
  $('#carpeta-titulo').textContent = titulo;
  const ruta = (actual.nombre || '').split('/');
  const tipo = ruta.length > 1 ? infoPeriodo(ruta[0]).tipo : '';
  $('#carpeta-sub').textContent = [fecha, tipo, archivos.length ? `${archivos.length} ${archivos.length === 1 ? 'foto' : 'fotos'}` : ''].filter(Boolean).join(' · ');
}

/* ---------- Grilla ---------- */

// Fotos de la nube + las de la cola que aún no aparecen allá.
function fotos() {
  const lista = archivos.map((a) => ({ ...a, mime: a.tipo, tipo: 'drive' }));
  const enDrive = new Set(archivos.map((a) => a.id));
  for (const c of itemsDe(actual.nombre)) {
    if (c.estado === 'ok' && enDrive.has(c.fileId)) continue;
    lista.push({ tipo: 'cola', id: c.fileId || 'c' + c.id, nombre: c.nombre, estado: c.estado, url: c.url, mini: c.mini, colaId: c.id });
  }
  return lista;
}

function pintar() {
  if (!actual) return;
  const lista = fotos();
  $('#carpeta-vacia').classList.toggle('oculto', lista.length > 0 || sinRed);
  if (sinRed && !lista.length) {
    $('#grilla').innerHTML = `<div class="vacio">${icono('alerta')}<p><b>Sin internet</b><br>No se pueden ver las fotos de esta carpeta, pero puedes tomar o escoger fotos: se suben solas cuando vuelva la señal.</p></div>`;
    pintarEstado();
    return;
  }
  $('#grilla').innerHTML = lista.map((f) => {
    // Las de la nube: miniatura directa del servidor (el navegador la guarda);
    // si una foto no tiene miniatura, se muestra la foto.
    const src = f.tipo === 'cola' ? f.mini : (miniaturas.get(f.id) || urlMini(f.id));
    const marca = f.tipo === 'cola' && f.estado !== 'ok'
      ? `<span class="foto-estado ${f.estado}">${f.estado === 'error' ? icono('alerta') : '<span class="giro claro"></span>'}</span>`
      : '';
    const sel = seleccion ? `<span class="foto-check ${seleccion.has(f.id) ? 'on' : ''}">${icono('check')}</span>` : '';
    const respaldo = f.tipo === 'drive' ? ` onerror="this.onerror=null;this.src='${escapar(urlFoto(f.id))}'"` : '';
    return `<button class="foto ${seleccion?.has(f.id) ? 'marcada' : ''}" data-id="${escapar(f.id)}" data-tipo="${f.tipo}">
        ${src ? `<img src="${escapar(src)}" alt="" loading="lazy" decoding="async"${respaldo}>` : `<span class="foto-vacia">${icono('imagen')}</span>`}
        ${marca}${sel}
      </button>`;
  }).join('');
  pintarEstado();
}

function pintarEstado() {
  const r = resumen(actual.nombre);
  const el = $('#estado-subida');
  if (!r.total || (!r.pendientes && !r.error)) { el.classList.add('oculto'); return; }
  el.classList.remove('oculto');
  const hechas = r.ok + r.error;
  const pct = Math.round((hechas / r.total) * 100);
  el.innerHTML = `
    <div class="estado-fila">
      ${r.pendientes ? '<span class="giro"></span>' : icono('alerta')}
      <span>${r.pendientes ? `Subiendo ${r.ok} de ${r.total}…`
        : r.sinRed === r.error ? `Sin internet: ${r.error} ${r.error === 1 ? 'foto espera' : 'fotos esperan'} señal para subirse`
        : `${r.error} fotos no se subieron`}</span>
      ${r.error && !r.pendientes ? '<button id="btn-reintentar" class="btn-texto">Reintentar</button>' : ''}
    </div>
    <div class="progreso"><span style="width:${pct}%"></span></div>`;
}

// Cuando la cola avanza: las fotos subidas pasan a ser de la nube.
function alCambiarCola() {
  if (!actual || $('#vista-carpeta').classList.contains('oculto')) return;
  const ids = new Set(archivos.map((a) => a.id));
  for (const c of itemsDe(actual.nombre)) {
    if (c.estado === 'ok' && c.fileId && !ids.has(c.fileId)) {
      archivos.push({ id: c.fileId, nombre: c.nombre, tamano: c.archivo.size });
      completas.set(c.fileId, c.url);
    }
    // Mientras tanto se usa la miniatura hecha en el celular.
    if (c.fileId && c.mini && !miniaturas.has(c.fileId)) miniaturas.set(c.fileId, c.mini);
  }
  pintarCabecera();
  pintar();
  const r = resumen(actual.nombre);
  $('#cam-contador').textContent = `${r.ok} de ${r.total} subidas` + (r.error ? ` · ${r.error} con error` : '');
}

/* ---------- Selección y descarga ---------- */

function entrarSeleccion(idInicial) {
  seleccion = new Set(idInicial ? [idInicial] : []);
  $('#acciones-normal').classList.add('oculto');
  $('#acciones-papelera').classList.add('oculto');
  $('#acciones-seleccion').classList.remove('oculto');
  ['#btn-volver', '#btn-seleccionar', '#btn-editar-carpeta', '#btn-chulo-carpeta', '#btn-borrar-carpeta'].forEach((x) => $(x).classList.add('oculto'));
  ['#btn-cancelar-sel', '#btn-todas'].forEach((x) => $(x).classList.remove('oculto'));
  document.body.classList.add('seleccionando');
  pintar();
  actualizarSeleccion();
}

function salirSeleccion() {
  seleccion = null;
  $('#acciones-normal').classList.toggle('oculto', esPapelera());
  $('#acciones-papelera').classList.toggle('oculto', !esPapelera());
  $('#acciones-seleccion').classList.add('oculto');
  ['#btn-volver', '#btn-seleccionar', '#btn-editar-carpeta', '#btn-chulo-carpeta', '#btn-borrar-carpeta'].forEach((x) => $(x).classList.remove('oculto'));
  ['#btn-cancelar-sel', '#btn-todas'].forEach((x) => $(x).classList.add('oculto'));
  document.body.classList.remove('seleccionando');
  if (actual) pintarCabecera();
}

function actualizarSeleccion() {
  const n = seleccion?.size || 0;
  ['#btn-restaurar-sel', '#btn-compartir-sel', '#btn-mover-sel', '#btn-bajar-sel', '#btn-borrar-sel'].forEach((x) => ($(x).disabled = !n));
  $('#btn-borrar-sel span').textContent = esPapelera() ? 'Borrar' : 'Eliminar';
  $('#carpeta-titulo').textContent = n ? `${n} ${n === 1 ? 'seleccionada' : 'seleccionadas'}` : 'Toca las fotos';
  $('#carpeta-sub').textContent = !n ? 'para seleccionarlas'
    : esPapelera() ? 'Restaurar, descargar o borrar definitivamente' : 'Compartir, mover, descargar o eliminar';
}

function alternar(id) {
  seleccion.has(id) ? seleccion.delete(id) : seleccion.add(id);
  const b = document.querySelector(`.foto[data-id="${CSS.escape(id)}"]`);
  if (b) {
    b.classList.toggle('marcada', seleccion.has(id));
    b.querySelector('.foto-check')?.classList.toggle('on', seleccion.has(id));
  }
  actualizarSeleccion();
}

/* ---------- Compartir (WhatsApp, correo…) ---------- */

// Las fotos se bajan primero; luego un botón abre el menú de compartir
// (el celular exige que compartir salga de un toque reciente).
let paraCompartir = null;

async function compartir(lista) {
  if (!lista.length) return;
  if (!navigator.canShare) return descargar(lista);   // PC sin compartir: se descargan
  try {
    const archivosListos = [];
    let k = 0;
    await enParalelo(lista, 3, async (a) => {
      const blob = a.blob || await bajarUna(a.id);
      archivosListos.push(new File([blob], a.nombre, { type: blob.type || 'image/jpeg' }));
      aviso(`Preparando ${++k} de ${lista.length}…`, 60000);
    });
    if (!navigator.canShare({ files: archivosListos })) { aviso('Este celular no permite compartir fotos desde aquí', 4000); return; }
    paraCompartir = archivosListos;
    aviso('', 1);
    $('#compartir-titulo').textContent = archivosListos.length === 1 ? 'Foto lista' : `${archivosListos.length} fotos listas`;
    abrirModal('#modal-compartir');
  } catch (err) { aviso(err.message, 5000); }
}

async function descargar(lista) {
  if (!lista.length) return aviso('No hay fotos para descargar');
  try {
    const r = await descargarFotos(actual.nombre.split('/').pop(), lista, (t) => t && aviso(t, 60000));
    aviso(r?.fallidas?.length ? `ZIP listo, faltaron ${r.fallidas.length} fotos` : '✅ Descarga lista', 4000);
  } catch (err) {
    aviso(err.message, 5000);
  }
}

// Mover fotos a otra carpeta (útil para las subidas de compañeros).
async function moverSeleccion() {
  const ids = archivos.filter((a) => seleccion.has(a.id)).map((a) => a.id);
  if (!ids.length) return;
  const destino = await elegirCarpeta(`¿A qué carpeta muevo ${ids.length} ${ids.length === 1 ? 'foto' : 'fotos'}?`);
  if (!destino || destino.nombre === actual.nombre) return;
  aviso('Moviendo…', 60000);
  try {
    await llamar('moverArchivos', { ids, destino: destino.nombre });
    archivos = archivos.filter((a) => !ids.includes(a.id));
    salirSeleccion();
    pintarCabecera();
    pintar();
    olvidarCarpetas();
    aviso(`✅ ${ids.length} movidas a "${partirNombre(destino.nombre).titulo}"`, 4000);
  } catch (err) { aviso(err.message, 5000); }
}

// Eliminar: las fotos desaparecen AL INSTANTE de la grilla y se mandan a la
// Papelera de la app por detrás (lotes de 15, tres a la vez). Si alguna
// falla, vuelve a aparecer. Con "Deshacer" se restauran.
// En la papelera, "Borrar" es definitivo (pide confirmación).
function partir(lista, n) {
  const lotes = [];
  for (let i = 0; i < lista.length; i += n) lotes.push(lista.slice(i, i + n));
  return lotes;
}

// Las fotos eliminadas salen al instante: se marcan con una papelera roja
// un momento (se ven cuáles son) y se quitan de la grilla SIN volver a
// dibujarla toda (así las demás no parpadean ni recargan).
function quitarDeGrilla(ids) {
  const fijos = new Set(ids);
  const botones = [...document.querySelectorAll('#grilla .foto')].filter((b) => fijos.has(b.dataset.id));
  botones.forEach((b) => {
    b.classList.add('borrando');
    b.insertAdjacentHTML('beforeend', `<span class="foto-borrando">${icono('basura')}</span>`);
  });
  setTimeout(() => {
    botones.forEach((b) => b.remove());
    if (actual && !fotos().length) pintar();   // si no queda ninguna, muestra "Carpeta vacía"
  }, 450);
}

async function eliminar(ids, alEmpezar) {
  if (!ids.length) return false;
  const definitivo = esPapelera();
  if (definitivo) {
    const t = ids.length === 1 ? '¿Borrar definitivamente esta foto?' : `¿Borrar definitivamente ${ids.length} fotos?`;
    if (!confirm(`${t}\n\nYa no se podrán restaurar desde la app.`)) return false;
  }
  alEmpezar?.();   // p. ej. salir de la selección o cerrar el visor, ya mismo
  const carpeta = { ...actual };
  const quitadas = archivos.filter((a) => ids.includes(a.id));
  archivos = archivos.filter((a) => !ids.includes(a.id));
  pintarCabecera();
  quitarDeGrilla(ids);

  const texto = definitivo
    ? `${ids.length} ${ids.length === 1 ? 'foto borrada' : 'fotos borradas'}`
    : `${ids.length} ${ids.length === 1 ? 'foto' : 'fotos'} a la papelera`;
  let deshacer = false;
  aviso(texto, 6000, definitivo ? null : { texto: 'Deshacer', fn: () => { deshacer = true; } });

  const fallidas = [];
  let motivo = '';
  await enParalelo(partir(ids, 15), 3, async (lote) => {
    try {
      await llamar(definitivo ? 'eliminarDefinitivo' : 'eliminarArchivos', { ids: lote, carpetaId: carpeta.id });
    } catch (err) { fallidas.push(...lote); motivo = err.message; }
  });
  olvidarCarpetas();

  if (fallidas.length) {
    devolver(carpeta.id, quitadas.filter((a) => fallidas.includes(a.id)));
    aviso(`No se pudieron eliminar ${fallidas.length}: ${motivo || 'sin conexión'}`, 9000);
  }
  if (deshacer) await deshacerEliminar(carpeta, quitadas.filter((a) => !fallidas.includes(a.id)));
  return true;
}

// Eliminar la carpeta completa: sus fotos van a la Papelera (se pueden
// restaurar 30 días) y la carpeta vacía se quita de la lista. Pide confirmación.
async function eliminarCarpeta() {
  if (!actual || esPapelera()) return;
  if (resumen(actual.nombre).pendientes) return aviso('Espera a que terminen de subir las fotos para eliminar la carpeta', 4000);
  const { titulo } = partirNombre(actual.nombre);
  const n = archivos.length;
  const detalle = n ? ` y sus ${n} ${n === 1 ? 'foto' : 'fotos'}` : '';
  if (!confirm(`¿Eliminar la carpeta "${titulo}"${detalle}?\n\nLas fotos van a la papelera y se borran solas a los ${DIAS_PAPELERA} días.`)) return;
  const carpeta = { ...actual };
  const ids = archivos.map((a) => a.id);
  aviso('Eliminando carpeta…', 60000);
  try {
    for (const lote of partir(ids, 15)) await llamar('eliminarArchivos', { ids: lote, carpetaId: carpeta.id });
    await llamar('eliminarDefinitivo', { ids: [], carpetaId: carpeta.id });   // quita la carpeta ya vacía
  } catch (err) {
    return aviso(`No se pudo eliminar la carpeta: ${err.message}`, 8000);
  }
  olvidarCarpetas();
  location.hash = '#carpetas';
  aviso(`✅ Carpeta "${titulo}" eliminada${n ? ` · ${n} ${n === 1 ? 'foto' : 'fotos'} en la papelera` : ''}`, 5000);
}

// Vuelve a poner fotos en la grilla si se sigue viendo esa carpeta.
function devolver(carpetaId, lista) {
  if (actual?.id !== carpetaId || !lista.length) return;
  const ya = new Set(archivos.map((a) => a.id));
  archivos.push(...lista.filter((a) => !ya.has(a.id)));
  archivos.sort((a, b) => a.nombre.localeCompare(b.nombre));
  pintarCabecera();
  pintar();
}

async function deshacerEliminar(carpeta, lista) {
  if (!lista.length) return;
  try {
    const cs = await obtenerCarpetas(true);
    const pap = cs.find((c) => c.nombre === `${PAPELERA}/${carpeta.nombre}`);
    if (!pap) throw new Error('Actualiza el script de Google para poder deshacer');
    await llamar('restaurarArchivos', { ids: lista.map((a) => a.id), carpetaId: pap.id });
    olvidarCarpetas();
    devolver(carpeta.id, lista);
    aviso('Fotos restauradas', 3000);
  } catch (err) { aviso(err.message, 5000); }
}

// Papelera → carpeta original.
async function restaurar(ids) {
  if (!ids.length) return;
  const carpeta = { ...actual };
  const quitadas = archivos.filter((a) => ids.includes(a.id));
  archivos = archivos.filter((a) => !ids.includes(a.id));
  pintarCabecera();
  pintar();
  aviso('Restaurando…', 60000);
  const fallidas = [];
  let motivo = '';
  let destino = '';
  await enParalelo(partir(ids, 15), 3, async (lote) => {
    try {
      const r = await llamar('restaurarArchivos', { ids: lote, carpetaId: carpeta.id });
      destino = r.destino || destino;
    } catch (err) { fallidas.push(...lote); motivo = err.message; }
  });
  olvidarCarpetas();
  if (fallidas.length) {
    devolver(carpeta.id, quitadas.filter((a) => fallidas.includes(a.id)));
    return aviso(`No se pudieron restaurar ${fallidas.length}: ${motivo || 'sin conexión'}`, 9000);
  }
  aviso(`✅ ${ids.length} ${ids.length === 1 ? 'foto restaurada' : 'fotos restauradas'} en "${partirNombre(destino).titulo}"`, 4000);
  if (!archivos.length && actual?.id === carpeta.id) location.hash = '#carpetas';
}

/* ---------- Visor ---------- */

let visorFoto = null;

async function abrirVisor(f) {
  visorFoto = f;
  const img = $('#visor-img');
  if (!f.url && completas.has(f.id)) f.url = completas.get(f.id);
  $('#visor-nombre').textContent = f.nombre;
  $('#visor-estado').textContent = '';
  $('#visor').classList.remove('oculto');
  if (f.url) { img.src = f.url; return; }
  if (f.tipo !== 'drive') { img.src = f.mini || ''; return; }
  // Primero la miniatura (al instante) y encima la foto completa directa.
  img.src = miniaturas.get(f.id) || urlMini(f.id);
  $('#visor-estado').textContent = 'Cargando en alta calidad…';
  const completa = new Image();
  completa.onload = () => { if (visorFoto === f) { img.src = completa.src; $('#visor-estado').textContent = ''; } };
  completa.onerror = () => { if (visorFoto === f) $('#visor-estado').textContent = 'No se pudo cargar en alta calidad'; };
  completa.src = urlFoto(f.id);
}

function cerrarVisor() {
  visorFoto = null;
  $('#visor').classList.add('oculto');
}

/* ---------- Inicio ---------- */

export function iniciarCarpeta() {
  suscribir(alCambiarCola);

  $('#btn-volver').addEventListener('click', () => { location.hash = '#carpetas'; });
  $('#in-galeria').addEventListener('change', (e) => {
    let omitidas = 0;
    const n = agregarFotos(e.target.files, actual.nombre, { yaSubidas: nombresEnCarpeta(), alOmitir: (k) => { omitidas = k; } });
    const extra = omitidas ? ` · ${omitidas} ya estaban` : '';
    aviso(n ? `Subiendo ${n} ${n === 1 ? 'foto' : 'fotos'}${extra}` : `Todas ya estaban en la carpeta (${omitidas})`, 4000);
    e.target.value = '';
  });
  $('#in-camara').addEventListener('change', (e) => {
    agregarFotos(e.target.files, actual.nombre, { deCamara: true });
    e.target.value = '';
  });
  $('#btn-camara').addEventListener('click', async () => {
    if (!camaraDisponible()) return $('#in-camara').click();
    try {
      await abrirCamara(partirNombre(actual.nombre).titulo, (f, o) => agregarFotos([f], actual.nombre, { original: o?.hd }), equiposDe(actual.nombre.split('/')[0]));
      alCambiarCola();
    } catch (err) {
      aviso(err.message + '. Se abrirá la cámara del teléfono.', 4000);
      $('#in-camara').click();
    }
  });
  $('#btn-zip').addEventListener('click', () => descargar(archivos));

  $('#btn-seleccionar').addEventListener('click', () => entrarSeleccion());
  $('#btn-chulo-carpeta').addEventListener('click', () => {
    if (!actual) return;
    const on = alternarSubida(actual.id);
    pintarChulo();
    aviso(on ? '✅ Marcada: órdenes subidas' : 'Chulito quitado', 2500);
  });
  $('#btn-borrar-carpeta').addEventListener('click', eliminarCarpeta);
  $('#btn-editar-carpeta').addEventListener('click', () => {
    if (!actual) return;
    // Las fotos pendientes van por nombre de carpeta: se espera a que terminen.
    if (resumen(actual.nombre).pendientes) return aviso('Espera a que terminen de subir las fotos para editar la carpeta', 4000);
    pedirEditarCarpeta({ id: actual.id, nombre: actual.nombre }, (c) => {
      // En R2 el id de la carpeta es su ruta: al editar cambia.
      actual.id = c.id;
      actual.nombre = c.nombre;
      history.replaceState(null, '', `#carpeta/${encodeURIComponent(c.id)}`);
      pintarCabecera();
      aviso('✅ Carpeta actualizada', 3000);
    });
  });
  $('#btn-cancelar-sel').addEventListener('click', () => { salirSeleccion(); pintar(); });
  $('#btn-todas').addEventListener('click', () => {
    const todas = archivos.every((a) => seleccion.has(a.id));
    seleccion = new Set(todas ? [] : archivos.map((a) => a.id));
    pintar(); actualizarSeleccion();
  });
  const elegidas = () => archivos.filter((a) => seleccion?.has(a.id));
  $('#btn-bajar-sel').addEventListener('click', () => descargar(elegidas()));
  $('#btn-compartir-sel').addEventListener('click', () => compartir(elegidas()));
  $('#btn-compartir-ya').addEventListener('click', async () => {
    const files = paraCompartir;
    cerrarModal('#modal-compartir');
    if (!files) return;
    try { await navigator.share({ files }); } catch (err) { if (err.name !== 'AbortError') aviso('No se pudo compartir', 3000); }
  });
  $('#modal-compartir').addEventListener('click', (e) => {
    if (e.target.closest('[data-cerrar]') || e.target.id === 'modal-compartir') cerrarModal('#modal-compartir');
  });

  // Mantener presionada una foto = empezar a seleccionar (como la galería).
  let presion = null;
  let ignorarClic = false;
  const grilla = $('#grilla');
  grilla.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.foto[data-tipo="drive"]:not(.borrando)');
    if (!b) return;
    const x = e.clientX, y = e.clientY;
    presion = { b, x, y, t: setTimeout(() => {
      presion = null;
      ignorarClic = true;
      navigator.vibrate?.(25);
      if (!seleccion) entrarSeleccion(b.dataset.id);
      else if (!seleccion.has(b.dataset.id)) alternar(b.dataset.id);
    }, 450) };
  });
  const cancelarPresion = () => { if (presion) { clearTimeout(presion.t); presion = null; } };
  grilla.addEventListener('pointermove', (e) => {
    if (presion && Math.hypot(e.clientX - presion.x, e.clientY - presion.y) > 10) cancelarPresion();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => grilla.addEventListener(ev, cancelarPresion));
  // Tras una pulsación larga, el clic que algunos celulares mandan al soltar
  // se ignora; los siguientes toques funcionan normal.
  grilla.addEventListener('pointerup', () => { if (ignorarClic) setTimeout(() => { ignorarClic = false; }, 60); });
  grilla.addEventListener('contextmenu', (e) => e.preventDefault());

  $('#grilla').addEventListener('click', (e) => {
    if (ignorarClic) { ignorarClic = false; return; }
    const b = e.target.closest('.foto');
    if (!b) return;
    const f = fotos().find((x) => x.id === b.dataset.id);
    if (!f) return;
    if (f.tipo === 'cola' && f.estado === 'error') return reintentar(actual.nombre);
    if (seleccion) { if (f.tipo === 'drive') alternar(f.id); return; }
    abrirVisor(f);
  });
  $('#btn-mover-sel').addEventListener('click', moverSeleccion);
  $('#btn-restaurar-sel').addEventListener('click', () => {
    const ids = archivos.filter((a) => seleccion?.has(a.id)).map((a) => a.id);
    salirSeleccion(); pintar();
    restaurar(ids);
  });
  $('#btn-restaurar-todo').addEventListener('click', () => restaurar(archivos.map((a) => a.id)));
  $('#btn-vaciar-carpeta').addEventListener('click', () => {
    eliminar(archivos.map((a) => a.id), () => { location.hash = '#carpetas'; });
  });
  $('#btn-borrar-sel').addEventListener('click', () => {
    eliminar(archivos.filter((a) => seleccion.has(a.id)).map((a) => a.id), () => salirSeleccion());
  });
  $('#visor-compartir').addEventListener('click', () => {
    const f = visorFoto;
    if (!f) return;
    if (f.tipo !== 'drive') return aviso('Espera a que termine de subir');
    compartir([{ id: f.id, nombre: f.nombre, blob: f.blob }]);
  });
  $('#visor-borrar').addEventListener('click', async () => {
    const f = visorFoto;
    if (!f) return;
    if (f.tipo !== 'drive') return aviso('Espera a que termine de subir para eliminarla');
    eliminar([f.id], cerrarVisor);
  });

  $('#estado-subida').addEventListener('click', (e) => {
    if (e.target.id === 'btn-reintentar') reintentar(actual.nombre);
  });

  $('#visor-cerrar').addEventListener('click', cerrarVisor);
  $('#visor-bajar').addEventListener('click', async () => {
    const f = visorFoto;
    if (!f) return;
    try {
      const blob = f.blob || (f.tipo === 'drive' ? await bajarUna(f.id) : itemsDe(actual.nombre).find((c) => c.id === f.colaId)?.archivo);
      if (blob) descargarBlob(blob, f.nombre);
    } catch (err) { aviso(err.message); }
  });
}
