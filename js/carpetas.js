// Pestaña "Carpetas": lista, buscador, crear carpeta y elegir carpeta
// para fotos compartidas.
import { llamar } from './api.js';
import { icono } from './iconos.js';
import { $, escapar, fechaHoy, partirNombre, abrirModal, cerrarModal, aviso } from './util.js';

let carpetas = null;   // [{ id, nombre, fecha }]
const CLAVE_RECIENTES = 'fm_recientes';

/* ---------- Datos ---------- */

export async function obtenerCarpetas(forzar = false) {
  if (!carpetas || forzar) carpetas = (await llamar('carpetas')).carpetas;
  return carpetas;
}

export function buscarCarpeta(id) {
  return carpetas?.find((c) => c.id === id) || null;
}

export function olvidarCarpetas() { carpetas = null; }

async function crear(nombreCorto) {
  const nombre = `${fechaHoy()} ${nombreCorto.trim()}`;
  const c = await llamar('crearCarpeta', { nombre });
  guardarReciente(nombreCorto.trim());
  if (carpetas && !carpetas.some((x) => x.id === c.id)) carpetas.unshift(c);
  return c;
}

/* ---------- Lista ---------- */

function filaCarpeta(c) {
  const { titulo, fecha } = partirNombre(c.nombre);
  return `<li><button class="fila-carpeta" data-id="${c.id}">
      <span class="fila-ico">${icono('carpeta')}</span>
      <span class="fila-texto"><b>${escapar(titulo)}</b><small>${escapar(fecha || c.nombre)}</small></span>
      ${icono('flecha', 'fila-flecha')}
    </button></li>`;
}

function pintarLista() {
  const cont = $('#lista-carpetas');
  if (!carpetas) return;
  const f = $('#buscar').value.trim().toLowerCase();
  const lista = carpetas.filter((c) => c.nombre.toLowerCase().includes(f));
  if (!lista.length) {
    cont.innerHTML = `<li class="vacio">${icono('carpeta')}<p>${f ? 'No hay carpetas con ese nombre' : '<b>Aún no hay carpetas</b><br>Toca <b>Nueva carpeta</b> para crear la primera.'}</p></li>`;
    return;
  }
  cont.innerHTML = lista.map(filaCarpeta).join('');
}

export async function mostrarCarpetas(forzar = false) {
  const cont = $('#lista-carpetas');
  if (!carpetas || forzar) cont.innerHTML = '<li class="cargando"><span class="giro"></span> Cargando carpetas…</li>';
  try {
    await obtenerCarpetas(forzar);
    pintarLista();
  } catch (err) {
    cont.innerHTML = `<li class="vacio error">${icono('alerta')}<p>${escapar(err.message)}</p></li>`;
  }
}

/* ---------- Nueva carpeta ---------- */

function recientes() {
  try { return JSON.parse(localStorage.getItem(CLAVE_RECIENTES)) || []; } catch { return []; }
}

function guardarReciente(n) {
  const lista = [n, ...recientes().filter((x) => x.toLowerCase() !== n.toLowerCase())].slice(0, 8);
  try { localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(lista)); } catch { }
}

let alCrear = null;

export function pedirNuevaCarpeta(callback) {
  alCrear = callback;
  $('#nombre-nueva').value = '';
  $('#vista-previa-nueva').textContent = '—';
  $('#recientes').innerHTML = recientes().map((n) => `<button type="button" class="chip">${escapar(n)}</button>`).join('');
  abrirModal('#modal-nueva');
  setTimeout(() => $('#nombre-nueva').focus(), 150);
}

/* ---------- Elegir carpeta (fotos compartidas) ---------- */

export function elegirCarpeta(titulo) {
  return new Promise(async (resolve) => {
    $('#elegir-titulo').textContent = titulo;
    const lista = $('#elegir-lista');
    lista.innerHTML = '<li class="cargando"><span class="giro"></span> Cargando…</li>';
    abrirModal('#modal-elegir');
    const terminar = (c) => { cerrarModal('#modal-elegir'); resolve(c); };
    $('#modal-elegir').onclick = (e) => {
      if (e.target.closest('[data-cerrar]') || e.target.id === 'modal-elegir') return terminar(null);
      const b = e.target.closest('.fila-carpeta');
      if (b) terminar(buscarCarpeta(b.dataset.id));
      if (e.target.closest('#elegir-nueva')) {
        cerrarModal('#modal-elegir');
        pedirNuevaCarpeta((c) => resolve(c));
      }
    };
    try {
      const cs = await obtenerCarpetas();
      lista.innerHTML = cs.slice(0, 30).map(filaCarpeta).join('') || '<li class="ayuda">Aún no hay carpetas.</li>';
    } catch (err) {
      lista.innerHTML = `<li class="vacio error">${escapar(err.message)}</li>`;
    }
  });
}

/* ---------- Inicio ---------- */

export function iniciarCarpetas(abrir) {
  $('#buscar').addEventListener('input', pintarLista);
  $('#btn-recargar').addEventListener('click', () => mostrarCarpetas(true));
  $('#lista-carpetas').addEventListener('click', (e) => {
    const b = e.target.closest('.fila-carpeta');
    if (b) abrir(b.dataset.id);
  });
  $('#btn-nueva').addEventListener('click', () => pedirNuevaCarpeta((c) => abrir(c.id)));

  $('#nombre-nueva').addEventListener('input', (e) => {
    const v = e.target.value.trim();
    $('#vista-previa-nueva').textContent = v ? `${fechaHoy()} ${v}` : '—';
  });
  $('#recientes').addEventListener('click', (e) => {
    if (!e.target.classList.contains('chip')) return;
    $('#nombre-nueva').value = e.target.textContent;
    $('#nombre-nueva').dispatchEvent(new Event('input'));
  });
  $('#modal-nueva').addEventListener('click', (e) => {
    if (e.target.closest('[data-cerrar]') || e.target.id === 'modal-nueva') cerrarModal('#modal-nueva');
  });
  $('#form-nueva').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = $('#nombre-nueva').value.trim();
    if (!v) return;
    const boton = e.submitter;
    boton.disabled = true;
    boton.textContent = 'Creando…';
    try {
      const c = await crear(v);
      cerrarModal('#modal-nueva');
      pintarLista();
      alCrear?.(c);
    } catch (err) {
      aviso(err.message, 5000);
    } finally {
      boton.disabled = false;
      boton.textContent = 'Crear carpeta';
    }
  });
}
