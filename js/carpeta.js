// Vista de una carpeta: fotos (de Drive y las que se están subiendo),
// cámara, galería, selección y descarga.
import { llamar } from './api.js';
import { icono } from './iconos.js';
import { $, escapar, aviso, partirNombre, descargarBlob } from './util.js';
import { agregarFotos, itemsDe, resumen, reintentar, suscribir } from './cola.js';
import { camaraDisponible, abrirCamara } from './camara.js';
import { descargarFotos, bajarUna } from './descargar.js';
import { obtenerCarpetas, buscarCarpeta, elegirCarpeta, olvidarCarpetas } from './carpetas.js';
import { equiposDe, infoPeriodo } from './periodos.js';

let actual = null;          // { id, nombre }
let archivos = [];          // de Drive: { id, nombre, tamano }
const miniaturas = new Map(); // id → src
let seleccion = null;       // Set de ids cuando está en modo selección
let cargaId = 0;

/* ---------- Abrir ---------- */

export async function abrirCarpeta(id) {
  const miCarga = ++cargaId;
  salirSeleccion();
  let c = buscarCarpeta(id);
  if (!c) { try { await obtenerCarpetas(); c = buscarCarpeta(id); } catch { } }
  actual = { id, nombre: c?.nombre || '' };
  archivos = [];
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
    cargarMiniaturas(miCarga);
  } catch (err) {
    if (miCarga !== cargaId) return;
    $('#grilla').innerHTML = `<div class="vacio error">${icono('alerta')}<p>${escapar(err.message)}</p></div>`;
  }
}

export function carpetaActual() { return actual; }

function pintarCabecera() {
  const { titulo, fecha } = partirNombre(actual.nombre || 'Carpeta');
  $('#carpeta-titulo').textContent = titulo;
  const ruta = (actual.nombre || '').split('/');
  const tipo = ruta.length > 1 ? infoPeriodo(ruta[0]).tipo : '';
  $('#carpeta-sub').textContent = [fecha, tipo, archivos.length ? `${archivos.length} ${archivos.length === 1 ? 'foto' : 'fotos'}` : ''].filter(Boolean).join(' · ');
}

/* ---------- Grilla ---------- */

// Fotos de Drive + las de la cola que aún no aparecen en Drive.
function fotos() {
  const lista = archivos.map((a) => ({ ...a, mime: a.tipo, tipo: 'drive' }));
  const enDrive = new Set(archivos.map((a) => a.id));
  for (const c of itemsDe(actual.nombre)) {
    if (c.estado === 'ok' && enDrive.has(c.fileId)) continue;
    lista.push({ tipo: 'cola', id: c.fileId || 'c' + c.id, nombre: c.nombre, estado: c.estado, url: c.url, colaId: c.id });
  }
  return lista;
}

function pintar() {
  if (!actual) return;
  const lista = fotos();
  $('#carpeta-vacia').classList.toggle('oculto', lista.length > 0);
  $('#grilla').innerHTML = lista.map((f) => {
    const src = f.tipo === 'cola' ? f.url : miniaturas.get(f.id);
    const marca = f.tipo === 'cola' && f.estado !== 'ok'
      ? `<span class="foto-estado ${f.estado}">${f.estado === 'error' ? icono('alerta') : '<span class="giro claro"></span>'}</span>`
      : '';
    const sel = seleccion ? `<span class="foto-check ${seleccion.has(f.id) ? 'on' : ''}">${icono('check')}</span>` : '';
    return `<button class="foto ${seleccion?.has(f.id) ? 'marcada' : ''}" data-id="${f.id}" data-tipo="${f.tipo}">
        ${src ? `<img src="${src}" alt="" loading="lazy">` : `<span class="foto-vacia">${icono('imagen')}</span>`}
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
      <span>${r.pendientes ? `Subiendo ${r.ok} de ${r.total}…` : `${r.error} fotos no se subieron`}</span>
      ${r.error && !r.pendientes ? '<button id="btn-reintentar" class="btn-texto">Reintentar</button>' : ''}
    </div>
    <div class="progreso"><span style="width:${pct}%"></span></div>`;
}

// Miniaturas por lotes de 12 (una llamada a Google por lote).
async function cargarMiniaturas(miCarga) {
  const faltan = archivos.filter((a) => !miniaturas.has(a.id)).map((a) => a.id);
  for (let i = 0; i < faltan.length; i += 12) {
    if (miCarga !== cargaId) return;
    try {
      const r = await llamar('miniaturas', { ids: faltan.slice(i, i + 12) });
      for (const [id, b64] of Object.entries(r.miniaturas)) {
        if (!b64) continue;
        const src = `data:image/jpeg;base64,${b64}`;
        miniaturas.set(id, src);
        const btn = document.querySelector(`.foto[data-id="${id}"]`);
        if (btn) btn.querySelector('.foto-vacia, img')?.replaceWith(Object.assign(new Image(), { src, alt: '' }));
      }
    } catch { /* se quedan sin miniatura */ }
  }
}

// Cuando la cola avanza: las fotos subidas pasan a ser de Drive.
function alCambiarCola() {
  if (!actual || $('#vista-carpeta').classList.contains('oculto')) return;
  const ids = new Set(archivos.map((a) => a.id));
  for (const c of itemsDe(actual.nombre)) {
    if (c.estado === 'ok' && c.fileId && !ids.has(c.fileId)) {
      archivos.push({ id: c.fileId, nombre: c.nombre, tamano: c.archivo.size });
      miniaturas.set(c.fileId, c.url);
    }
  }
  pintarCabecera();
  pintar();
  const r = resumen(actual.nombre);
  $('#cam-contador').textContent = `${r.ok} de ${r.total} subidas` + (r.error ? ` · ${r.error} con error` : '');
}

/* ---------- Selección y descarga ---------- */

function entrarSeleccion() {
  seleccion = new Set();
  $('#acciones-normal').classList.add('oculto');
  $('#acciones-seleccion').classList.remove('oculto');
  pintar();
  actualizarSeleccion();
}

function salirSeleccion() {
  seleccion = null;
  $('#acciones-normal').classList.remove('oculto');
  $('#acciones-seleccion').classList.add('oculto');
}

function actualizarSeleccion() {
  const n = seleccion?.size || 0;
  $('#btn-bajar-sel').disabled = !n;
  $('#btn-mover-sel').disabled = !n;
  $('#btn-borrar-sel').disabled = !n;
  $('#btn-bajar-sel span').textContent = n ? `Descargar (${n})` : 'Descargar';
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

// Eliminar fotos: van a la papelera de Google Drive (30 días para recuperar).
// Si el script aún no tiene "eliminarArchivos" (versión vieja), se mueven a
// una carpeta "Papelera" dentro de Fotos Mantenimiento.
async function eliminar(ids) {
  if (!ids.length) return false;
  const texto = ids.length === 1 ? '¿Eliminar esta foto?' : `¿Eliminar ${ids.length} fotos?`;
  if (!confirm(`${texto}\n\nQuedan en la papelera de Google Drive por 30 días.`)) return false;
  aviso('Eliminando…', 60000);
  try {
    try {
      await llamar('eliminarArchivos', { ids });
    } catch (err) {
      if (!/Acción desconocida/.test(err.message)) throw err;
      await llamar('moverArchivos', { ids, destino: 'Papelera' });
    }
    archivos = archivos.filter((a) => !ids.includes(a.id));
    ids.forEach((id) => miniaturas.delete(id));
    pintarCabecera();
    pintar();
    aviso(ids.length === 1 ? 'Foto eliminada' : `${ids.length} fotos eliminadas`, 3000);
    return true;
  } catch (err) { aviso(err.message, 5000); return false; }
}

/* ---------- Visor ---------- */

let visorFoto = null;

async function abrirVisor(f) {
  visorFoto = f;
  const img = $('#visor-img');
  img.src = f.url || miniaturas.get(f.id) || '';
  $('#visor-nombre').textContent = f.nombre;
  $('#visor-estado').textContent = '';
  $('#visor').classList.remove('oculto');
  if (f.tipo === 'drive' && !f.url) {
    $('#visor-estado').textContent = 'Cargando en alta calidad…';
    try {
      const blob = await bajarUna(f.id);
      if (visorFoto !== f) return;
      f.blob = blob;
      img.src = URL.createObjectURL(blob);
      $('#visor-estado').textContent = '';
    } catch { $('#visor-estado').textContent = 'No se pudo cargar en alta calidad'; }
  }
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
    const n = agregarFotos(e.target.files, actual.nombre);
    if (n) aviso(`Subiendo ${n} fotos…`);
    e.target.value = '';
  });
  $('#in-camara').addEventListener('change', (e) => {
    agregarFotos(e.target.files, actual.nombre, { deCamara: true });
    e.target.value = '';
  });
  $('#btn-camara').addEventListener('click', async () => {
    if (!camaraDisponible()) return $('#in-camara').click();
    try {
      await abrirCamara(partirNombre(actual.nombre).titulo, (f) => agregarFotos([f], actual.nombre), equiposDe(actual.nombre.split('/')[0]));
      alCambiarCola();
    } catch (err) {
      aviso(err.message + '. Se abrirá la cámara del teléfono.', 4000);
      $('#in-camara').click();
    }
  });
  $('#btn-zip').addEventListener('click', () => descargar(archivos));

  $('#btn-seleccionar').addEventListener('click', () => (seleccion ? salirSeleccion() : entrarSeleccion(), pintar()));
  $('#btn-cancelar-sel').addEventListener('click', () => { salirSeleccion(); pintar(); });
  $('#btn-todas').addEventListener('click', () => {
    archivos.forEach((a) => seleccion.add(a.id));
    pintar(); actualizarSeleccion();
  });
  $('#btn-mover-sel').addEventListener('click', moverSeleccion);
  $('#btn-borrar-sel').addEventListener('click', async () => {
    if (await eliminar(archivos.filter((a) => seleccion.has(a.id)).map((a) => a.id))) { salirSeleccion(); pintar(); }
  });
  $('#visor-borrar').addEventListener('click', async () => {
    const f = visorFoto;
    if (!f) return;
    if (f.tipo !== 'drive') return aviso('Espera a que termine de subir para eliminarla');
    if (await eliminar([f.id])) cerrarVisor();
  });
  $('#btn-bajar-sel').addEventListener('click', () => descargar(archivos.filter((a) => seleccion.has(a.id))));

  $('#grilla').addEventListener('click', (e) => {
    const b = e.target.closest('.foto');
    if (!b) return;
    const f = fotos().find((x) => x.id === b.dataset.id);
    if (!f) return;
    if (f.tipo === 'cola' && f.estado === 'error') return reintentar(actual.nombre);
    if (seleccion) {
      if (f.tipo !== 'drive') return;
      seleccion.has(f.id) ? seleccion.delete(f.id) : seleccion.add(f.id);
      pintar(); actualizarSeleccion();
      return;
    }
    abrirVisor(f);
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
