// Arranque: PIN, rol, rutas (#carpetas, #carpeta/ID, #ajustes, #subir).
import { llamar } from './api.js';
import { obtenerPin, obtenerRol, guardarPin, borrarPin, pinRecordado, guardarAcceso, verificarAcceso } from './pin.js';
import { $, aviso } from './util.js';
import { pintarIconos } from './iconos.js';
import { iniciarCamara } from './camara.js';
import { agregarFotos, hayPendientes, restaurarPendientes } from './cola.js';
import { iniciarCarpetas, mostrarCarpetas, elegirCarpeta, olvidarCarpetas } from './carpetas.js';
import { iniciarCarpeta, abrirCarpeta, carpetaActual } from './carpeta.js';
import { iniciarCompanero, recibirEnCompanero } from './companero.js';
import { tomarCompartidos, borrarCompartidos } from './compartidos.js';
import { iniciarAjustes, mostrarAjustes, cargarConfig } from './ajustes.js';

const VISTAS = ['pin', 'carpetas', 'carpeta', 'ajustes', 'subir'];
let compartidosPendientes = [];

const esAdmin = () => obtenerRol() === 'admin';

function mostrar(vista) {
  VISTAS.forEach((v) => $(`#vista-${v}`).classList.toggle('oculto', v !== vista));
  // El menú inferior solo en Carpetas y Ajustes (en una carpeta van los botones de subir).
  $('#menu').classList.toggle('oculto', !['carpetas', 'ajustes'].includes(vista));
  document.querySelectorAll('#menu a').forEach((a) => a.classList.toggle('activo', a.dataset.vista === vista));
  document.body.dataset.vista = vista;
  window.scrollTo(0, 0);
}

function enrutar() {
  if (!obtenerPin()) return mostrar('pin');
  if (!esAdmin()) return mostrar('subir');
  // #carpeta/<ruta codificada>  (el id de una carpeta es su ruta en R2)
  const h = location.hash.slice(1);
  const ruta = h.split('/')[0];
  let id = h.slice(ruta.length + 1);
  try { id = decodeURIComponent(id); } catch { }
  if (ruta === 'carpeta' && id) {
    mostrar('carpeta');
    if (carpetaActual()?.id !== id || !document.querySelector('#grilla .foto, #grilla .vacio')) abrirCarpeta(id);
    return;
  }
  if (ruta === 'ajustes') { mostrar('ajustes'); mostrarAjustes(); return; }
  mostrar('carpetas');
  mostrarCarpetas();
}

// Fotos que llegaron por "Compartir": el admin escoge la carpeta.
async function atenderCompartidos() {
  if (!compartidosPendientes.length || !obtenerPin()) return;
  const archivos = compartidosPendientes;
  compartidosPendientes = [];
  if (!esAdmin()) { recibirEnCompanero(archivos); borrarCompartidos(); return; }
  const c = await elegirCarpeta(`¿Dónde guardo ${archivos.length} ${archivos.length === 1 ? 'foto' : 'fotos'}?`);
  borrarCompartidos();
  if (!c) return aviso('No se subieron las fotos compartidas');
  // Solo las que no estén ya en esa carpeta.
  let yaSubidas = null;
  try { yaSubidas = new Set((await llamar('archivos', { carpetaId: c.id })).archivos.map((a) => a.nombre)); } catch { }
  let omitidas = 0;
  const n = agregarFotos(archivos, c.nombre, { yaSubidas, alOmitir: (k) => { omitidas = k; } });
  if (omitidas) aviso(n ? `Subiendo ${n} · ${omitidas} ya estaban` : `Todas ya estaban en la carpeta (${omitidas})`, 4000);
  location.hash = `#carpeta/${encodeURIComponent(c.id)}`;
}

function salir() {
  borrarPin();
  olvidarCarpetas();
  location.hash = '';
  mostrar('pin');
}

async function entrar(e) {
  e.preventDefault();
  const pin = $('#pin').value.trim();
  const msg = $('#pin-msg');
  msg.textContent = 'Verificando…';
  try {
    let r;
    try {
      r = await llamar('ping', {}, pin);
      guardarAcceso(pin, r.token, r.rol || 'admin');   // para poder entrar después sin internet
    } catch (err) {
      if (err.message !== 'Sin conexión') throw err;
      // Sin internet: se compara el PIN con el guardado en este equipo.
      r = await verificarAcceso(pin);
      if (!r) throw new Error(localStorage.getItem('fm_offline')
        ? 'Sin internet. PIN incorrecto'
        : 'Sin internet. La primera vez hay que entrar con internet');
      aviso('Sin internet: puedes tomar y subir fotos, se envían solas cuando vuelva la señal', 6000);
    }
    guardarPin(r.token, $('#recordar').checked, r.rol || 'admin');   // se guarda la sesión, no el PIN
    $('#pin').value = '';
    msg.textContent = '';
    cargarConfig();
    enrutar();
    atenderCompartidos();
    retomar();
  } catch (err) {
    msg.textContent = err.message;
  }
}

async function cambiarPin(e) {
  e.preventDefault();
  const nuevo = $('#nuevo-pin').value.trim();
  const msg = $('#ajustes-msg');
  if (!/^\d{4,8}$/.test(nuevo)) return (msg.textContent = 'Debe tener de 4 a 8 números');
  try {
    const r = await llamar('cambiarPin', { nuevoPin: nuevo });
    if (r.token) { guardarPin(r.token, pinRecordado(), 'admin'); guardarAcceso(nuevo, r.token, 'admin'); }
    $('#nuevo-pin').value = '';
    msg.textContent = '✅ PIN cambiado';
  } catch (err) { msg.textContent = err.message; }
}

async function pinCompaneros(e) {
  e.preventDefault();
  const nuevo = $('#pin-companeros').value.trim();
  const msg = $('#companeros-msg');
  if (nuevo && !/^\d{4,8}$/.test(nuevo)) return (msg.textContent = 'Debe tener de 4 a 8 números');
  try {
    const r = await llamar('pinCompaneros', { nuevoPin: nuevo });
    $('#pin-companeros').value = '';
    if (r.token) guardarPin(r.token, pinRecordado(), 'admin');
    msg.textContent = r.activo ? '✅ PIN de compañeros guardado' : 'PIN de compañeros desactivado';
  } catch (err) { msg.textContent = err.message; }
}

// Fotos que quedaron sin subir la última vez (app cerrada o minimizada).
async function retomar() {
  if (!obtenerPin()) return;
  const n = await restaurarPendientes();
  if (n) aviso(`Retomando ${n} ${n === 1 ? 'foto pendiente' : 'fotos pendientes'}…`, 4000);
}

// Aviso en la pantalla del PIN: ¿la app ya quedó guardada para abrirse sin internet?
async function revisarOffline() {
  const el = $('#estado-offline');
  let listo = false;
  try {
    if ('serviceWorker' in navigator && 'caches' in window) {
      const claves = await caches.keys();
      const k = claves.find((x) => x.startsWith('fotos-mtto'));
      if (k && navigator.serviceWorker.controller) {
        const c = await caches.open(k);
        listo = !!(await c.match('js/app.js', { ignoreSearch: true })) && !!(await c.match('css/estilos.css', { ignoreSearch: true }));
      }
    }
  } catch { }
  el.classList.toggle('listo', listo);
  el.textContent = listo ? '✓ Lista para usar sin internet' : 'Ábrela con internet una o dos veces para poder usarla sin señal';
}

/* ---------- Inicio ---------- */

pintarIconos();
revisarOffline();
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(revisarOffline, 1500));

// Celular con "Sitio de escritorio": pantalla angosta pero ventana ancha.
if (matchMedia('(pointer: coarse)').matches && screen.width < 700 && window.innerWidth > 900) {
  $('#aviso-escritorio').classList.remove('oculto');
}
document.body.classList.toggle('es-pc', !matchMedia('(pointer: coarse)').matches);

window.addEventListener('pin-invalido', (e) => {
  if ($('#vista-pin').classList.contains('oculto')) {
    salir();
    aviso(e.detail + '. Ingresa el PIN de nuevo.', 5000);
  }
});

$('#form-pin').addEventListener('submit', entrar);
$('#form-cambiar-pin').addEventListener('submit', cambiarPin);
$('#form-pin-companeros').addEventListener('submit', pinCompaneros);
$('#btn-salir').addEventListener('click', salir);
$('#btn-salir-comp').addEventListener('click', salir);
window.addEventListener('hashchange', enrutar);

iniciarCamara();
iniciarCarpetas((id) => { location.hash = `#carpeta/${encodeURIComponent(id)}`; });
iniciarCarpeta();
iniciarCompanero();
iniciarAjustes();
if (obtenerPin()) cargarConfig();

tomarCompartidos()
  .then((archivos) => { compartidosPendientes = archivos; })
  .catch(() => {})
  .finally(() => {
    if (location.hash === '#subir' && esAdmin()) history.replaceState(null, '', location.pathname);
    enrutar();
    atenderCompartidos();
    retomar();
  });

// Service worker: cuando hay una versión nueva, se recarga una vez para
// no quedar con una mezcla de archivos viejos y nuevos.
if ('serviceWorker' in navigator) {
  let recargado = false;
  const habiaControlador = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (recargado || !habiaControlador || hayPendientes()) return;
    recargado = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => reg.update()).catch(() => {});
}
