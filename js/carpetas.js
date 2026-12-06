// Pestaña "Carpetas": periodos (Alturas / Suelo 1 / Suelo 2), carpetas de
// trabajo de cada periodo, crear carpeta y elegir carpeta para fotos
// compartidas. El "nombre" de una carpeta es su ruta "Periodo/Carpeta".
import { llamar } from './api.js';
import { icono } from './iconos.js';
import { $, escapar, fechaHoy, partirNombre, abrirModal, cerrarModal, aviso } from './util.js';
import { periodoActual, periodosCercanos, periodoDeFecha, infoPeriodo, COMPANEROS, PAPELERA } from './periodos.js';
import { descargarFotos } from './descargar.js';

let datos = null;              // { periodos: [{id,nombre}], carpetas: [{id,nombre,periodo,fecha}] }
let periodoSel = periodoActual();
const CLAVE_RECIENTES = 'fm_recientes';
const OTRAS = '';              // carpetas sueltas, de antes de los periodos

/* ---------- Datos ---------- */

// La última lista se guarda en el equipo para poder abrirla sin internet.
const CLAVE_LISTA = 'fm_lista_carpetas';

function guardarLista() {
  try { localStorage.setItem(CLAVE_LISTA, JSON.stringify(datos)); } catch { }
}

function listaGuardada() {
  try { return JSON.parse(localStorage.getItem(CLAVE_LISTA)); } catch { return null; }
}

export let sinConexion = false;   // true si la lista que se ve es la guardada

export async function obtenerCarpetas(forzar = false) {
  if (!datos || forzar) {
    try {
      const nuevo = await llamar('carpetas');
      // Las carpetas creadas sin internet siguen hasta que tengan fotos en el servidor.
      const locales = (datos || listaGuardada())?.carpetas.filter((c) => c.local && !nuevo.carpetas.some((x) => x.id === c.id)) || [];
      datos = { ...nuevo, carpetas: [...locales, ...nuevo.carpetas] };
      sinConexion = false;
      guardarLista();
    } catch (err) {
      const guardada = listaGuardada();
      if (err.message !== 'Sin conexión' || !guardada) throw err;
      datos = guardada;
      sinConexion = true;
    }
  }
  return datos.carpetas;
}

export function buscarCarpeta(id) {
  return datos?.carpetas.find((c) => c.id === id) || null;
}

export function olvidarCarpetas() { datos = null; }

async function crear(sector, periodo, fecha) {
  const ruta = `${periodo}/${fecha || fechaHoy()} ${sector.trim()}`;
  let c;
  try {
    c = await llamar('crearCarpeta', { nombre: ruta });
  } catch (err) {
    if (err.message !== 'Sin conexión') throw err;
    // Sin internet: la carpeta se anota aquí y el servidor la crea con la primera foto.
    c = { id: ruta, nombre: ruta, fecha: Date.now(), local: true };
    aviso('Sin internet: la carpeta se creará al subir las fotos', 5000);
  }
  guardarReciente(sector.trim());
  if (!datos) datos = listaGuardada() || { periodos: [], carpetas: [] };
  if (!datos.carpetas.some((x) => x.id === c.id)) {
    datos.carpetas.unshift({ ...c, periodo });
    if (!datos.periodos.some((p) => p.nombre === periodo)) datos.periodos.unshift({ id: '', nombre: periodo });
  }
  guardarLista();
  return c;
}

/* ---------- Periodos ---------- */

// Periodos de meses (cercanos + los que ya tienen carpetas), luego
// "Subidas de compañeros" y "Sin periodo" si existen.
function periodosDeMes() {
  const existentes = (datos?.periodos || []).map((p) => p.nombre).filter((n) => n !== COMPANEROS && n !== PAPELERA);
  return [...new Set([...periodosCercanos(), ...existentes])].sort((a, b) => b.localeCompare(a));
}

function listaPeriodos() {
  const lista = periodosDeMes();
  // Las subidas de compañeros van primero para verlas apenas lleguen.
  if (datos?.carpetas.some((c) => c.periodo === COMPANEROS)) lista.unshift(COMPANEROS);
  if (datos?.carpetas.some((c) => c.periodo === OTRAS)) lista.push(OTRAS);
  lista.push(PAPELERA);   // siempre visible, aunque esté vacía
  return lista;
}

function pintarPeriodos() {
  $('#periodos').innerHTML = listaPeriodos().map((p) => {
    const i = infoPeriodo(p);
    const n = datos ? datos.carpetas.filter((c) => c.periodo === p).length : 0;
    let corto = `${i.mes.slice(0, 3)} ${i.mes.split(' ')[1]}`;
    let tipo = i.tipo;
    if (p === OTRAS) { corto = 'Otras'; tipo = 'Sin periodo'; }
    if (p === COMPANEROS) { corto = 'Compañeros'; tipo = 'Subidas'; }
    if (p === PAPELERA) { corto = 'Eliminadas'; tipo = 'Papelera'; }
    return `<button class="periodo-chip ${p === periodoSel ? 'activo' : ''} ${p === COMPANEROS ? 'chip-companeros' : ''} ${p === PAPELERA ? 'chip-papelera' : ''}" data-p="${escapar(p)}">
      <small>${escapar(corto)}${n ? ` · ${n}` : ''}</small><b>${escapar(tipo)}</b></button>`;
  }).join('');
  const cont = $('#periodos');
  const act = cont.querySelector('.activo');
  if (act) cont.scrollLeft = act.offsetLeft - cont.clientWidth / 2 + act.clientWidth / 2;
  const i = infoPeriodo(periodoSel);
  const n = datos ? datos.carpetas.filter((c) => c.periodo === periodoSel).length : 0;
  $('#periodo-info').innerHTML = `
    <div class="periodo-texto">
      <span class="periodo-etiqueta ${periodoSel === PAPELERA ? 'papelera' : periodoSel === COMPANEROS ? 'companeros' : i.tipo.startsWith('Alturas') ? 'alturas' : 'suelo'}">${escapar(i.tipo || 'Otras')}</span>
      <b>${escapar(i.mes)}</b>
      <small>${escapar(i.detalle)}${datos ? ` · ${n} ${n === 1 ? 'carpeta' : 'carpetas'}` : ''}</small>
    </div>
    ${n ? `<button id="btn-zip-periodo" class="btn-icono solo-pc" title="Descargar periodo completo">${icono('descargar')}</button>` : ''}`;
}

/* ---------- Lista ---------- */

function filaCarpeta(c, conPeriodo = false, elegir = false) {
  const { titulo, fecha } = partirNombre(c.nombre);
  let sub = conPeriodo && c.periodo ? `${fecha} · ${infoPeriodo(c.periodo).tipo}` : (fecha || c.nombre);
  if (c.periodo === PAPELERA) {
    const origen = c.nombre.split('/').slice(1, -1)[0];
    sub = [fecha, origen ? `de ${infoPeriodo(origen).mes} · ${infoPeriodo(origen).tipo}` : ''].filter(Boolean).join(' · ');
  }
  // El chulito (órdenes ya subidas a la plataforma) no va en la papelera ni al elegir carpeta.
  return `<li class="${esSubida(c.id) ? 'subida' : ''}"><button class="fila-carpeta" data-id="${escapar(c.id)}">
      <span class="fila-ico">${icono('carpeta')}</span>
      <span class="fila-texto"><b>${escapar(titulo)}</b><small>${escapar(sub)}${esSubida(c.id) ? ' · órdenes subidas' : ''}</small></span>
      ${icono('flecha', 'fila-flecha')}
    </button>${c.periodo === PAPELERA || elegir ? '' : `<button class="chulo ${esSubida(c.id) ? 'marcado' : ''}" data-chulo="${escapar(c.id)}" role="checkbox" aria-checked="${esSubida(c.id)}" aria-label="Órdenes subidas a la plataforma" title="Marcar cuando ya subiste las órdenes">${icono('check')}</button>`}</li>`;
}

function pintarLista() {
  const cont = $('#lista-carpetas');
  pintarPeriodos();
  pintarOrden();
  $('#btn-nueva').classList.toggle('oculto', periodoSel === PAPELERA);
  if (!datos) return;
  const f = $('#buscar').value.trim().toLowerCase();
  // Con búsqueda se busca en todos los periodos; sin búsqueda, solo en el escogido.
  const lista = f
    ? datos.carpetas.filter((c) => c.nombre.toLowerCase().includes(f))
    : datos.carpetas.filter((c) => c.periodo === periodoSel);
  if (!lista.length) {
    cont.innerHTML = `<li class="vacio">${icono('carpeta')}<p>${f
      ? 'No hay carpetas con ese nombre'
      : periodoSel === PAPELERA ? '<b>La papelera está vacía</b>'
      : '<b>Sin carpetas en este periodo</b><br>Toca <b>Nueva carpeta</b> al llegar al sector.'}</p></li>`;
    return;
  }
  cont.innerHTML = ordenCronologico(lista).map((c) => filaCarpeta(c, !!f)).join('');
}

// Orden por fecha del mantenimiento (la del nombre "AAAA-MM-DD …"), de la
// más antigua a la más reciente; las sin fecha van al final.
function fechaDe(c) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(c.nombre.split('/').pop());
  return m ? m[1] : '9999';
}
// Sentido del orden por fecha de mantenimiento; se recuerda en el aparato.
const CLAVE_ORDEN = 'fm_orden_fecha';
let descendente = localStorage.getItem(CLAVE_ORDEN) === 'desc';
function ordenCronologico(lista) {
  const r = [...lista].sort((a, b) => fechaDe(a).localeCompare(fechaDe(b))
    || a.nombre.split('/').pop().localeCompare(b.nombre.split('/').pop(), 'es', { numeric: true }));
  return descendente ? r.reverse() : r;
}
function pintarOrden() {
  $('#btn-orden').textContent = descendente ? '↓ Fecha: más recientes primero' : '↑ Fecha: más antiguas primero';
}

export async function mostrarCarpetas(forzar = false) {
  const cont = $('#lista-carpetas');
  if (!datos || forzar) {
    pintarPeriodos();
    cont.innerHTML = '<li class="cargando"><span class="giro"></span> Cargando carpetas…</li>';
  }
  try {
    await obtenerCarpetas(forzar);
    pintarLista();
    if (sinConexion) aviso('Sin internet: se muestran las últimas carpetas guardadas', 5000);
  } catch (err) {
    cont.innerHTML = `<li class="vacio error">${icono('alerta')}<p>${escapar(err.message)}</p></li>`;
  }
}

// Chulito: "ya subí las órdenes de esta carpeta a la plataforma". Se guarda
// solo en este aparato (localStorage), no en el servidor.
const CLAVE_SUBIDAS = 'fm_subidas';
function leerSubidas() {
  try { return JSON.parse(localStorage.getItem(CLAVE_SUBIDAS)) || []; } catch { return []; }
}
export function esSubida(id) { return leerSubidas().includes(id); }
export function alternarSubida(id) {
  const lista = leerSubidas().filter((x) => x !== id);
  const nuevo = !esSubida(id);
  if (nuevo) lista.push(id);
  try { localStorage.setItem(CLAVE_SUBIDAS, JSON.stringify(lista)); } catch { aviso('No se pudo guardar el chulito', 3000); }
  if (datos) pintarLista();
  return nuevo;
}
function moverSubida(idViejo, idNuevo) {
  if (idViejo === idNuevo || !esSubida(idViejo)) return;
  localStorage.setItem(CLAVE_SUBIDAS, JSON.stringify([...leerSubidas().filter((x) => x !== idViejo), idNuevo]));
}

async function descargarPeriodo() {
  const carpetas = datos.carpetas.filter((c) => c.periodo === periodoSel);
  try {
    aviso('Buscando fotos del periodo…', 60000);
    const archivos = [];
    for (const c of carpetas) {
      const r = await llamar('archivos', { carpetaId: c.id });
      r.archivos.forEach((a) => archivos.push({ ...a, carpeta: c.nombre.split('/').pop() }));
    }
    if (!archivos.length) return aviso('El periodo no tiene fotos');
    const r = await descargarFotos(periodoSel || 'Otras carpetas', archivos, (t) => t && aviso(t, 60000), { siempreZip: true });
    aviso(r?.fallidas?.length ? `ZIP listo, faltaron ${r.fallidas.length} fotos` : '✅ Periodo descargado', 4000);
  } catch (err) { aviso(err.message, 5000); }
}

/* ---------- Nueva carpeta ---------- */

function recientes() {
  try { return JSON.parse(localStorage.getItem(CLAVE_RECIENTES)) || []; } catch { return []; }
}

function guardarReciente(n) {
  const lista = [n, ...recientes().filter((x) => x.toLowerCase() !== n.toLowerCase())].slice(0, 10);
  try { localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(lista)); } catch { }
}

let alCrear = null;
let periodoNueva = periodoActual();
let editando = null;   // carpeta que se está editando (null = nueva)

function pintarPeriodoNueva() {
  const opciones = [...new Set([...periodosDeMes(), periodoNueva])].sort((a, b) => b.localeCompare(a));
  $('#periodo-nueva').innerHTML = opciones.map((p) => {
    const i = infoPeriodo(p);
    return `<button type="button" class="periodo-chip ${p === periodoNueva ? 'activo' : ''}" data-p="${escapar(p)}">
      <small>${escapar(i.mes)}</small><b>${escapar(i.tipo)}</b></button>`;
  }).join('');
  const v = $('#nombre-nueva').value.trim();
  const f = $('#fecha-nueva').value || fechaHoy();
  $('#vista-previa-nueva').textContent = v ? `${f} ${v}` : '—';
}

export function pedirNuevaCarpeta(callback) {
  alCrear = callback;
  editando = null;
  $('#titulo-nueva').textContent = 'Nueva carpeta';
  $('#btn-guardar-nueva').textContent = 'Crear carpeta';
  // Fecha: hoy por defecto (se puede cambiar si el mantenimiento fue otro día).
  $('#fecha-nueva').value = fechaHoy();
  $('#fecha-nueva').max = fechaHoy();
  periodoNueva = periodoSel && periodoSel !== COMPANEROS && periodoSel !== PAPELERA ? periodoSel : periodoActual();
  if (periodoNueva === periodoActual()) periodoNueva = periodoDeFecha(fechaHoy());
  $('#nombre-nueva').value = '';
  $('#recientes').innerHTML = recientes().map((n) => `<button type="button" class="chip">${escapar(n)}</button>`).join('');
  pintarPeriodoNueva();
  abrirModal('#modal-nueva');
  setTimeout(() => $('#nombre-nueva').focus(), 150);
}

// Editar una carpeta: cambiar fecha del mantenimiento y sector; si la fecha
// es de otro mes, la carpeta pasa a ese periodo. Sirve también para pasar
// una carpeta de "Subidas de compañeros" a su periodo.
export function pedirEditarCarpeta(carpeta, callback) {
  alCrear = callback;
  editando = carpeta;
  const ruta = carpeta.nombre.split('/');
  const ultimo = ruta.pop();
  const m = /^(\d{4}-\d{2}-\d{2})\s+(.*)$/.exec(ultimo);
  const fecha = m ? m[1] : fechaHoy();
  $('#titulo-nueva').textContent = 'Editar carpeta';
  $('#btn-guardar-nueva').textContent = 'Guardar cambios';
  $('#fecha-nueva').value = fecha;
  $('#fecha-nueva').max = fechaHoy();
  $('#nombre-nueva').value = m ? m[2] : ultimo;
  const periodoActualCarpeta = ruta[0];
  periodoNueva = periodoActualCarpeta && periodoActualCarpeta !== COMPANEROS ? periodoActualCarpeta : periodoDeFecha(fecha);
  $('#recientes').innerHTML = '';
  pintarPeriodoNueva();
  abrirModal('#modal-nueva');
}

async function guardarEdicion(sector, periodo, fecha) {
  const nombre = `${fecha || fechaHoy()} ${sector.trim()}`;
  // El servidor mueve las fotos por tandas: se repite hasta terminar.
  const idViejo = editando.id;
  let r = await llamar('editarCarpeta', { carpetaId: idViejo, nombre, periodo });
  while (r.pendientes) r = await llamar('editarCarpeta', { carpetaId: idViejo, nombre, periodo, continuar: true });
  moverSubida(idViejo, r.id);
  const c = datos?.carpetas.find((x) => x.id === idViejo);
  if (c) { c.id = r.id; c.nombre = r.nombre; c.periodo = periodo; }
  if (datos && !datos.periodos.some((p) => p.nombre === periodo)) datos.periodos.unshift({ id: '', nombre: periodo });
  return { ...editando, id: r.id, nombre: r.nombre, periodo };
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
      // Primero las del periodo actual, luego las demás.
      const vivas = cs.filter((c) => c.periodo !== PAPELERA);
      const orden = [...vivas.filter((c) => c.periodo === periodoActual()), ...vivas.filter((c) => c.periodo !== periodoActual())];
      lista.innerHTML = orden.slice(0, 40).map((c) => filaCarpeta(c, true, true)).join('') || '<li class="ayuda">Aún no hay carpetas.</li>';
    } catch (err) {
      lista.innerHTML = `<li class="vacio error">${escapar(err.message)}</li>`;
    }
  });
}

/* ---------- Inicio ---------- */

export function iniciarCarpetas(abrir) {
  $('#buscar').addEventListener('input', pintarLista);
  $('#btn-orden').addEventListener('click', () => {
    descendente = !descendente;
    try { localStorage.setItem(CLAVE_ORDEN, descendente ? 'desc' : 'asc'); } catch { }
    pintarLista();
  });
  $('#btn-recargar').addEventListener('click', () => mostrarCarpetas(true));
  $('#periodos').addEventListener('click', (e) => {
    const b = e.target.closest('.periodo-chip');
    if (!b) return;
    periodoSel = b.dataset.p;
    $('#buscar').value = '';
    pintarLista();
  });
  $('#periodo-info').addEventListener('click', (e) => {
    if (e.target.closest('#btn-zip-periodo')) descargarPeriodo();
  });
  $('#lista-carpetas').addEventListener('click', (e) => {
    const ch = e.target.closest('.chulo');
    if (ch) { alternarSubida(ch.dataset.chulo); return; }
    const b = e.target.closest('.fila-carpeta');
    if (b) abrir(b.dataset.id);
  });
  $('#btn-nueva').addEventListener('click', () => pedirNuevaCarpeta((c) => abrir(c.id)));

  $('#periodo-nueva').addEventListener('click', (e) => {
    const b = e.target.closest('.periodo-chip');
    if (b) { periodoNueva = b.dataset.p; pintarPeriodoNueva(); }
  });
  $('#nombre-nueva').addEventListener('input', pintarPeriodoNueva);
  // Al cambiar la fecha, se escoge solo el periodo de ese mes.
  $('#fecha-nueva').addEventListener('change', () => {
    periodoNueva = periodoDeFecha($('#fecha-nueva').value);
    pintarPeriodoNueva();
  });
  $('#recientes').addEventListener('click', (e) => {
    if (!e.target.classList.contains('chip')) return;
    $('#nombre-nueva').value = e.target.textContent;
    pintarPeriodoNueva();
  });
  $('#modal-nueva').addEventListener('click', (e) => {
    if (e.target.closest('[data-cerrar]') || e.target.id === 'modal-nueva') cerrarModal('#modal-nueva');
  });
  $('#form-nueva').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = $('#nombre-nueva').value.trim();
    if (!v) return;
    const boton = e.submitter || $('#form-nueva button[type=submit]');
    boton.disabled = true;
    const textoBoton = editando ? 'Guardar cambios' : 'Crear carpeta';
    boton.textContent = editando ? 'Guardando…' : 'Creando…';
    try {
      const c = editando
        ? await guardarEdicion(v, periodoNueva, $('#fecha-nueva').value)
        : await crear(v, periodoNueva, $('#fecha-nueva').value);
      periodoSel = periodoNueva;
      cerrarModal('#modal-nueva');
      pintarLista();
      alCrear?.({ ...c, periodo: periodoNueva });
    } catch (err) {
      aviso(err.message, 5000);
    } finally {
      boton.disabled = false;
      boton.textContent = textoBoton;
    }
  });
}
