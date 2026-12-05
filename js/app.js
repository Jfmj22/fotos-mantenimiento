// Arranque: PIN, rol, menú y cambio entre vistas.
import { llamar } from './api.js';
import { obtenerPin, obtenerRol, guardarPin, borrarPin, pinRecordado } from './pin.js';
import { $, aviso } from './util.js';
import { iniciarSubir, recibirCompartidos, reiniciarModo } from './subir.js';
import { iniciarDescargar, cargarCarpetas } from './descargar.js';

const VISTAS = ['pin', 'subir', 'descargar', 'ajustes'];
let carpetasCargadas = false;

function esAdmin() { return obtenerRol() === 'admin'; }

function mostrar(vista) {
  document.body.classList.toggle('companero', !esAdmin());
  VISTAS.forEach((v) => $(`#vista-${v}`).classList.toggle('oculto', v !== vista));
  $('#menu').classList.toggle('oculto', vista === 'pin');
  document.querySelectorAll('#menu a').forEach((a) => a.classList.toggle('activo', a.dataset.vista === vista));
  if (vista === 'descargar' && !carpetasCargadas) { carpetasCargadas = true; cargarCarpetas(); }
}

// Compañeros: solo "Subir". Admin: en PC "Descargar", en celular "Subir".
function vistaInicial() {
  if (!esAdmin()) return 'subir';
  const h = location.hash.slice(1);
  if (VISTAS.includes(h) && h !== 'pin') return h;
  return matchMedia('(pointer: coarse)').matches ? 'subir' : 'descargar';
}

function enrutar() {
  if (!obtenerPin()) return mostrar('pin');
  mostrar(vistaInicial());
}

function salir() {
  borrarPin();
  carpetasCargadas = false;
  reiniciarModo();
  mostrar('pin');
}

async function entrar(e) {
  e.preventDefault();
  const pin = $('#pin').value.trim();
  const msg = $('#pin-msg');
  msg.textContent = 'Verificando…';
  try {
    const r = await llamar('ping', {}, pin);
    guardarPin(pin, $('#recordar').checked, r.rol || 'admin');
    $('#pin').value = '';
    msg.textContent = '';
    enrutar();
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
    await llamar('cambiarPin', { nuevoPin: nuevo });
    guardarPin(nuevo, pinRecordado(), 'admin');
    $('#nuevo-pin').value = '';
    msg.textContent = '✅ PIN cambiado';
  } catch (err) {
    msg.textContent = err.message;
  }
}

async function pinCompaneros(e) {
  e.preventDefault();
  const nuevo = $('#pin-companeros').value.trim();
  const msg = $('#companeros-msg');
  if (nuevo && !/^\d{4,8}$/.test(nuevo)) return (msg.textContent = 'Debe tener de 4 a 8 números');
  try {
    const r = await llamar('pinCompaneros', { nuevoPin: nuevo });
    $('#pin-companeros').value = '';
    msg.textContent = r.activo ? '✅ PIN de compañeros guardado' : 'PIN de compañeros desactivado';
  } catch (err) {
    msg.textContent = err.message;
  }
}

// Si el PIN guardado deja de servir (lo cambiaron), se pide otra vez.
window.addEventListener('pin-invalido', (e) => {
  if ($('#vista-pin').classList.contains('oculto')) {
    salir();
    aviso(e.detail + '. Ingresa el PIN de nuevo.', 5000);
  }
});

$('#form-pin').addEventListener('submit', entrar);
$('#form-cambiar-pin').addEventListener('submit', cambiarPin);
$('#form-pin-companeros').addEventListener('submit', pinCompaneros);
$('#btn-salir').addEventListener('click', () => { location.hash = ''; salir(); });
window.addEventListener('hashchange', enrutar);

// Celular con "Sitio de escritorio" activado: pantalla física angosta
// pero ventana ancha. Se avisa para que lo desactive.
if (matchMedia('(pointer: coarse)').matches && screen.width < 700 && window.innerWidth > 900) {
  $('#aviso-escritorio').classList.remove('oculto');
}

iniciarSubir();
iniciarDescargar();

// Fotos compartidas desde WhatsApp u otra app: van directo a "Subir".
recibirCompartidos().then((n) => {
  if (n) {
    history.replaceState(null, '', location.pathname + '#subir');
    aviso(`📥 ${n} fotos recibidas. Escoge la carpeta y toca "Subir fotos".`, 5000);
  }
  enrutar();
}).catch(enrutar);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
