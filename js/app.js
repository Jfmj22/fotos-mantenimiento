// Arranque: PIN, menú y cambio entre vistas.
import { llamar } from './api.js';
import { obtenerPin, guardarPin, borrarPin } from './pin.js';
import { $, aviso } from './util.js';
import { iniciarSubir } from './subir.js';
import { iniciarDescargar, cargarCarpetas } from './descargar.js';

const VISTAS = ['pin', 'subir', 'descargar', 'ajustes'];
let carpetasCargadas = false;

function mostrar(vista) {
  VISTAS.forEach((v) => $(`#vista-${v}`).classList.toggle('oculto', v !== vista));
  $('#menu').classList.toggle('oculto', vista === 'pin');
  document.querySelectorAll('#menu a').forEach((a) => a.classList.toggle('activo', a.dataset.vista === vista));
  if (vista === 'descargar' && !carpetasCargadas) { carpetasCargadas = true; cargarCarpetas(); }
}

// En PC se abre "Descargar" por defecto; en celular, "Subir".
function vistaInicial() {
  const h = location.hash.slice(1);
  if (VISTAS.includes(h) && h !== 'pin') return h;
  return matchMedia('(pointer: coarse)').matches ? 'subir' : 'descargar';
}

function enrutar() {
  if (!obtenerPin()) return mostrar('pin');
  mostrar(vistaInicial());
}

async function entrar(e) {
  e.preventDefault();
  const pin = $('#pin').value.trim();
  const msg = $('#pin-msg');
  msg.textContent = 'Verificando…';
  try {
    await llamar('ping', {}, pin);
    guardarPin(pin, $('#recordar').checked);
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
    const recordado = (() => { try { return !!localStorage.getItem('fm_pin'); } catch { return false; } })();
    guardarPin(nuevo, recordado);
    $('#nuevo-pin').value = '';
    msg.textContent = '✅ PIN cambiado';
  } catch (err) {
    msg.textContent = err.message;
  }
}

// Si el PIN guardado deja de servir (lo cambiaron), se pide otra vez.
window.addEventListener('pin-invalido', (e) => {
  if ($('#vista-pin').classList.contains('oculto')) {
    borrarPin();
    carpetasCargadas = false;
    mostrar('pin');
    aviso(e.detail + '. Ingresa el PIN de nuevo.', 5000);
  }
});

$('#form-pin').addEventListener('submit', entrar);
$('#form-cambiar-pin').addEventListener('submit', cambiarPin);
$('#btn-salir').addEventListener('click', () => { borrarPin(); location.hash = ''; mostrar('pin'); });
window.addEventListener('hashchange', enrutar);

iniciarSubir();
iniciarDescargar();
enrutar();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
