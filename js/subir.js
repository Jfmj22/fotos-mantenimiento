// Vista "Subir": escoger fotos y enviarlas a la carpeta del grupo.
import { llamar, llamarConProgreso, aBase64 } from './api.js';
import { SUBIDAS_SIMULTANEAS, REINTENTOS } from './config.js';
import { $, fechaHoy, tamanoLegible, escapar, aviso, enParalelo } from './util.js';
import { camaraDisponible, abrirCamara, iniciarCamara } from './camara.js';

const CLAVE_RECIENTES = 'fm_recientes';
let cola = [];        // { id, archivo, nombre, estado, progreso, error }
let subiendo = false;
let siguienteId = 1;

/* ---------- Nombre del grupo ---------- */

let modo = 'nueva';          // 'nueva' | 'existente'
let existentes = [];         // nombres de carpetas ya creadas

function carpetaFinal() {
  if (modo === 'existente') return $('#sel-existente').value || '';
  const g = $('#grupo').value.trim();
  return g ? `${fechaHoy()} ${g}` : '';
}

function cambiarModo(m) {
  modo = m;
  document.querySelectorAll('#modo-carpeta button').forEach((b) => b.classList.toggle('activo', b.dataset.modo === m));
  $('#bloque-nueva').classList.toggle('oculto', m !== 'nueva');
  $('#bloque-existente').classList.toggle('oculto', m !== 'existente');
  if (m === 'existente') cargarExistentes();
  actualizarCarpeta();
}

async function cargarExistentes() {
  const sel = $('#sel-existente');
  sel.innerHTML = '<option disabled>Cargando…</option>';
  try {
    existentes = (await llamar('carpetas')).carpetas.map((c) => c.nombre);
    pintarExistentes();
  } catch (err) {
    sel.innerHTML = `<option disabled>${escapar(err.message)}</option>`;
  }
}

function pintarExistentes() {
  const f = $('#buscar-existente').value.trim().toLowerCase();
  const lista = existentes.filter((n) => n.toLowerCase().includes(f));
  $('#sel-existente').innerHTML = lista.length
    ? lista.map((n) => `<option value="${escapar(n)}">${escapar(n)}</option>`).join('')
    : '<option disabled>No hay carpetas</option>';
  actualizarCarpeta();
}

function recientes() {
  try { return JSON.parse(localStorage.getItem(CLAVE_RECIENTES)) || []; } catch { return []; }
}

function guardarReciente(nombre) {
  const lista = [nombre, ...recientes().filter((n) => n.toLowerCase() !== nombre.toLowerCase())].slice(0, 8);
  try { localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(lista)); } catch { }
  pintarRecientes();
}

function pintarRecientes() {
  const cont = $('#recientes');
  cont.innerHTML = recientes()
    .map((n) => `<button type="button" class="chip">${escapar(n)}</button>`)
    .join('');
}

function actualizarCarpeta() {
  $('#carpeta-final').textContent = carpetaFinal() || '—';
  actualizarBotones();
}

/* ---------- Cola de fotos ---------- */

function agregar(archivos, deCamara) {
  for (const archivo of archivos) {
    const esFoto = archivo.type ? archivo.type.startsWith('image/') : /\.(jpe?g|png|heic|heif|webp)$/i.test(archivo.name);
    if (!esFoto) continue;
    let nombre = archivo.name || 'foto.jpg';
    // La cámara suele llamar todas las fotos "image.jpg": se renombran.
    if (deCamara || /^image\.\w+$/i.test(nombre)) {
      const ext = (nombre.split('.').pop() || 'jpg').toLowerCase();
      const h = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
      nombre = `foto_${h}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
    }
    // Evita agregar dos veces la misma foto.
    if (cola.some((c) => c.nombre === nombre && c.archivo.size === archivo.size)) continue;
    cola.push({ id: siguienteId++, archivo, nombre, estado: 'espera', progreso: 0, error: '' });
  }
  pintarCola();
}

const ICONOS = { espera: '⏳', subiendo: '⬆️', ok: '✅', error: '❌' };

function pintarCola() {
  $('#cola').innerHTML = cola.map((c) => `
    <li class="item-cola ${c.estado}" data-id="${c.id}">
      <span class="icono">${ICONOS[c.estado]}</span>
      <span class="nombre">${escapar(c.nombre)}<small>${tamanoLegible(c.archivo.size)}${c.error ? ' · ' + escapar(c.error) : ''}</small></span>
      ${c.estado === 'espera' && !subiendo ? '<button class="quitar" title="Quitar">✕</button>' : ''}
      <span class="progreso" style="width:${Math.round(c.progreso * 100)}%"></span>
    </li>`).join('');
  actualizarResumen();
  actualizarBotones();
}

function pintarItem(c) {
  const li = document.querySelector(`.item-cola[data-id="${c.id}"]`);
  if (!li) return pintarCola();
  li.className = `item-cola ${c.estado}`;
  li.querySelector('.icono').textContent = ICONOS[c.estado];
  li.querySelector('.progreso').style.width = Math.round(c.progreso * 100) + '%';
  li.querySelector('small').textContent = tamanoLegible(c.archivo.size) + (c.error ? ' · ' + c.error : '');
  actualizarResumen();
}

function actualizarResumen() {
  const okCam = cola.filter((c) => c.estado === 'ok').length;
  const errCam = cola.filter((c) => c.estado === 'error').length;
  $('#cam-contador').textContent = `${cola.length} fotos · ${okCam} subidas` + (errCam ? ` · ${errCam} ❌` : '');
  if (!cola.length) return ($('#resumen-cola').textContent = 'No hay fotos seleccionadas.');
  const ok = cola.filter((c) => c.estado === 'ok').length;
  const err = cola.filter((c) => c.estado === 'error').length;
  const total = cola.reduce((s, c) => s + c.archivo.size, 0);
  let t = `${cola.length} fotos (${tamanoLegible(total)})`;
  if (ok || err) t += ` · ${ok} subidas`;
  if (err) t += ` · ${err} fallidas`;
  $('#resumen-cola').textContent = t;
}

function actualizarBotones() {
  const pendientes = cola.some((c) => c.estado === 'espera');
  const fallidas = cola.some((c) => c.estado === 'error');
  $('#btn-subir').disabled = subiendo || !pendientes || !carpetaFinal();
  $('#btn-reintentar').classList.toggle('oculto', subiendo || !fallidas);
  $('#btn-limpiar').disabled = subiendo;
  $('#grupo').disabled = subiendo;
  $('#sel-existente').disabled = subiendo;
  document.querySelectorAll('#modo-carpeta button').forEach((b) => (b.disabled = subiendo));
}

/* ---------- Subida ---------- */

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function subirUna(c, carpeta) {
  for (let intento = 1; intento <= REINTENTOS; intento++) {
    try {
      c.estado = 'subiendo'; c.progreso = 0; c.error = '';
      pintarItem(c);
      const datos = await aBase64(c.archivo);
      await llamarConProgreso('subir', {
        carpeta, nombre: c.nombre, tipo: c.archivo.type, tamano: c.archivo.size, datos,
      }, (p) => { c.progreso = p * 0.95; pintarItem(c); });
      c.estado = 'ok'; c.progreso = 1;
      pintarItem(c);
      return;
    } catch (err) {
      c.error = err.message;
      if (/PIN incorrecto|Demasiados intentos/.test(err.message) || intento === REINTENTOS) break;
      await esperar(2000 * intento);
    }
  }
  c.estado = 'error'; c.progreso = 0;
  pintarItem(c);
}

async function subirPendientes() {
  const carpeta = carpetaFinal();
  if (!carpeta || subiendo) return;
  if (!cola.some((c) => c.estado === 'espera')) return;

  subiendo = true;
  pintarCola();
  if (modo === 'nueva') guardarReciente($('#grupo').value.trim());

  // Evita que la pantalla se apague mientras sube.
  let bloqueo = null;
  try { bloqueo = await navigator.wakeLock?.request('screen'); } catch { }

  // Se repite mientras haya fotos nuevas (la cámara sigue agregando).
  let pendientes;
  while ((pendientes = cola.filter((c) => c.estado === 'espera')).length) {
    await enParalelo(pendientes, SUBIDAS_SIMULTANEAS, (c) => subirUna(c, carpeta));
  }

  try { await bloqueo?.release(); } catch { }
  subiendo = false;
  pintarCola();

  if (!$('#camara').classList.contains('oculto')) return; // en cámara no se interrumpe
  const fallidas = cola.filter((c) => c.estado === 'error').length;
  aviso(fallidas ? `Terminó con ${fallidas} fallidas. Toca "Reintentar".` : '✅ Todas las fotos se subieron', 5000);
}

/* ---------- Cámara dentro de la app ---------- */

async function usarCamara() {
  const carpeta = carpetaFinal();
  if (!carpeta) return aviso('Primero escribe el nombre del grupo o escoge la carpeta');
  if (!camaraDisponible()) return $('#in-camara').click();
  try {
    await abrirCamara(carpeta, (archivo) => {
      agregar([archivo], false);
      subirPendientes();
    });
  } catch (err) {
    aviso(err.message, 5000);
  }
}

/* ---------- Fotos compartidas desde otras apps (WhatsApp) ---------- */

// El service worker (sw.js) guarda lo compartido en esta caché.
const CACHE_COMPARTIDOS = 'fm-compartidos';

export async function recibirCompartidos() {
  if (!('caches' in window) || !(await caches.has(CACHE_COMPARTIDOS))) return 0;
  const cache = await caches.open(CACHE_COMPARTIDOS);
  const archivos = [];
  for (const req of await cache.keys()) {
    const r = await cache.match(req);
    const blob = await r.blob();
    const nombre = decodeURIComponent(r.headers.get('X-Nombre') || 'foto.jpg');
    archivos.push(new File([blob], nombre, { type: blob.type || 'image/jpeg' }));
  }
  await caches.delete(CACHE_COMPARTIDOS);
  agregar(archivos, false);
  return archivos.length;
}

/* ---------- Inicio ---------- */

export function reiniciarModo() {
  cambiarModo('nueva');
}

export function iniciarSubir() {
  pintarRecientes();
  actualizarCarpeta();

  $('#modo-carpeta').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && !subiendo) cambiarModo(b.dataset.modo);
  });
  $('#buscar-existente').addEventListener('input', pintarExistentes);
  $('#sel-existente').addEventListener('change', actualizarCarpeta);

  $('#grupo').addEventListener('input', actualizarCarpeta);
  $('#recientes').addEventListener('click', (e) => {
    if (!e.target.classList.contains('chip') || subiendo) return;
    $('#grupo').value = e.target.textContent;
    actualizarCarpeta();
  });

  $('#in-galeria').addEventListener('change', (e) => { agregar(e.target.files, false); e.target.value = ''; });
  $('#in-camara').addEventListener('change', (e) => { agregar(e.target.files, true); e.target.value = ''; });
  $('#btn-camara').addEventListener('click', usarCamara);
  iniciarCamara();

  $('#cola').addEventListener('click', (e) => {
    if (!e.target.classList.contains('quitar')) return;
    const id = Number(e.target.closest('li').dataset.id);
    cola = cola.filter((c) => c.id !== id);
    pintarCola();
  });

  $('#btn-subir').addEventListener('click', subirPendientes);
  $('#btn-reintentar').addEventListener('click', () => {
    cola.forEach((c) => { if (c.estado === 'error') { c.estado = 'espera'; c.error = ''; } });
    subirPendientes();
  });
  $('#btn-limpiar').addEventListener('click', () => { cola = []; pintarCola(); });

  window.addEventListener('beforeunload', (e) => {
    if (subiendo) { e.preventDefault(); e.returnValue = ''; }
  });
}
