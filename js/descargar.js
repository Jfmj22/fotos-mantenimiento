// Vista "Descargar": ver carpetas y bajar fotos (sueltas o en ZIP).
import { llamar, deBase64 } from './api.js';
import { $, escapar, aviso, descargarBlob, enParalelo, tamanoLegible } from './util.js';

let carpetas = [];
let actual = null;   // { id, nombre, archivos: [] }
let ocupado = false;

/* ---------- Carpetas ---------- */

export async function cargarCarpetas() {
  $('#lista-carpetas').innerHTML = '<li class="ayuda">Cargando…</li>';
  try {
    carpetas = (await llamar('carpetas')).carpetas;
    pintarCarpetas();
  } catch (err) {
    $('#lista-carpetas').innerHTML = `<li class="msg error">${escapar(err.message)}</li>`;
  }
}

function pintarCarpetas() {
  const filtro = $('#buscar').value.trim().toLowerCase();
  const lista = carpetas.filter((c) => c.nombre.toLowerCase().includes(filtro));
  $('#lista-carpetas').innerHTML = lista.length
    ? lista.map((c) => `<li><button class="carpeta" data-id="${c.id}">📁 ${escapar(c.nombre)}</button></li>`).join('')
    : '<li class="ayuda">No hay carpetas.</li>';
}

/* ---------- Fotos de una carpeta ---------- */

async function abrirCarpeta(id) {
  $('#panel-carpetas').classList.add('oculto');
  $('#panel-fotos').classList.remove('oculto');
  $('#titulo-carpeta').textContent = 'Cargando…';
  $('#grilla').innerHTML = '';
  $('#estado-descarga').textContent = '';
  $('#marcar-todo').checked = false;
  try {
    const r = await llamar('archivos', { carpetaId: id });
    actual = { id, nombre: r.nombre, archivos: r.archivos };
    const total = r.archivos.reduce((s, a) => s + a.tamano, 0);
    $('#titulo-carpeta').textContent = r.nombre;
    $('#estado-descarga').textContent = `${r.archivos.length} fotos · ${tamanoLegible(total)}`;
    pintarGrilla();
    cargarMiniaturas();
  } catch (err) {
    $('#titulo-carpeta').textContent = 'Error';
    $('#estado-descarga').textContent = err.message;
  }
}

function pintarGrilla() {
  $('#grilla').innerHTML = actual.archivos.map((a) => `
    <label class="foto" data-id="${a.id}">
      <input type="checkbox" value="${a.id}">
      <span class="mini">📷</span>
      <span class="pie">${escapar(a.nombre)}</span>
    </label>`).join('');
  actualizarSeleccion();
}

async function cargarMiniaturas() {
  const carpetaId = actual.id;
  await enParalelo(actual.archivos, 4, async (a) => {
    if (!actual || actual.id !== carpetaId) return; // cambió de carpeta
    try {
      const r = await llamar('miniatura', { id: a.id });
      const el = document.querySelector(`.foto[data-id="${a.id}"] .mini`);
      if (r.datos && el) el.innerHTML = `<img src="data:image/jpeg;base64,${r.datos}" alt="">`;
    } catch { /* se queda el ícono */ }
  });
}

function seleccionadas() {
  return [...document.querySelectorAll('#grilla input:checked')].map((i) => i.value);
}

function actualizarSeleccion() {
  const n = seleccionadas().length;
  $('#btn-zip-sel').disabled = ocupado || !n;
  $('#btn-zip-sel').textContent = n ? `Descargar marcadas (${n})` : 'Descargar marcadas';
  $('#btn-zip-todo').disabled = ocupado || !actual?.archivos.length;
}

/* ---------- Descarga ---------- */

async function descargar(ids) {
  if (ocupado || !ids.length) return;
  ocupado = true;
  actualizarSeleccion();
  const archivos = actual.archivos.filter((a) => ids.includes(a.id));
  const estado = $('#estado-descarga');
  let hechas = 0;
  const fallidas = [];

  try {
    // Una sola foto: se baja directa, sin ZIP.
    if (archivos.length === 1) {
      estado.textContent = 'Descargando…';
      const r = await llamar('descargar', { id: archivos[0].id });
      descargarBlob(new Blob([deBase64(r.datos)], { type: r.tipo }), r.nombre);
      estado.textContent = '✅ Descargada';
      return;
    }

    if (!window.JSZip) throw new Error('No cargó el componente ZIP (revisa internet)');
    const zip = new JSZip();
    const usados = new Set();
    estado.textContent = `Descargando 0 de ${archivos.length}…`;

    await enParalelo(archivos, 3, async (a) => {
      try {
        const r = await llamar('descargar', { id: a.id });
        let nombre = r.nombre;
        for (let k = 2; usados.has(nombre); k++) nombre = r.nombre.replace(/(\.\w+)?$/, `_${k}$1`);
        usados.add(nombre);
        zip.file(nombre, deBase64(r.datos), { binary: true });
      } catch { fallidas.push(a.nombre); }
      estado.textContent = `Descargando ${++hechas} de ${archivos.length}…`;
    });

    if (fallidas.length === archivos.length) throw new Error('No se pudo descargar ninguna foto');
    estado.textContent = 'Armando el ZIP…';
    // Las fotos ya vienen comprimidas: STORE es mucho más rápido.
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    descargarBlob(blob, `${actual.nombre}.zip`);
    estado.textContent = fallidas.length
      ? `⚠️ ZIP listo, faltaron ${fallidas.length}: ${fallidas.join(', ')}`
      : `✅ ZIP listo (${archivos.length} fotos)`;
  } catch (err) {
    estado.textContent = '❌ ' + err.message;
    aviso(err.message);
  } finally {
    ocupado = false;
    actualizarSeleccion();
  }
}

/* ---------- Inicio ---------- */

export function iniciarDescargar() {
  $('#buscar').addEventListener('input', pintarCarpetas);
  $('#btn-actualizar').addEventListener('click', cargarCarpetas);
  $('#lista-carpetas').addEventListener('click', (e) => {
    const b = e.target.closest('.carpeta');
    if (b) abrirCarpeta(b.dataset.id);
  });
  $('#btn-volver').addEventListener('click', () => {
    actual = null;
    $('#panel-fotos').classList.add('oculto');
    $('#panel-carpetas').classList.remove('oculto');
  });
  $('#grilla').addEventListener('change', actualizarSeleccion);
  $('#marcar-todo').addEventListener('change', (e) => {
    document.querySelectorAll('#grilla input').forEach((i) => (i.checked = e.target.checked));
    actualizarSeleccion();
  });
  $('#btn-zip-todo').addEventListener('click', () => descargar(actual.archivos.map((a) => a.id)));
  $('#btn-zip-sel').addEventListener('click', () => descargar(seleccionadas()));
}
