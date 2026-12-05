// Cámara dentro de la app (pantalla completa). Cada foto que se toma se
// entrega a alCapturar(file) para que se suba a la carpeta escogida.
import { $ } from './util.js';

let flujo = null;          // MediaStream de la cámara
let capturador = null;     // ImageCapture (fotos a resolución completa)
let linterna = false;
let alCapturar = null;
let ocupado = false;
let equipo = '';           // botón de equipo escogido (va al inicio del nombre)

export function camaraDisponible() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

function pintarEquipos(equipos) {
  if (equipo && !equipos.includes(equipo)) equipo = '';
  $('#cam-equipos').innerHTML = equipos.length
    ? ['', ...equipos].map((e) => `<button class="cam-chip ${e === equipo ? 'activo' : ''}" data-e="${e}">${e || 'Sin equipo'}</button>`).join('')
    : '';
}

export async function abrirCamara(carpeta, callback, equipos = []) {
  alCapturar = callback;
  $('#cam-carpeta').textContent = carpeta;
  pintarEquipos(equipos);
  $('#cam-ultima').removeAttribute('src');
  $('#camara').classList.remove('oculto');
  document.body.classList.add('con-camara');
  try {
    flujo = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 3072 } },
    });
  } catch (err) {
    cerrarCamara();
    throw new Error(err.name === 'NotAllowedError'
      ? 'Permite el uso de la cámara para esta página'
      : 'No se pudo abrir la cámara');
  }
  const video = $('#cam-video');
  video.srcObject = flujo;
  const pista = flujo.getVideoTracks()[0];
  capturador = 'ImageCapture' in window ? new ImageCapture(pista) : null;

  // Linterna (muy útil en túneles y de noche), si el celular la tiene.
  linterna = false;
  let tieneLinterna = false;
  try { tieneLinterna = !!pista.getCapabilities?.().torch; } catch { }
  $('#cam-linterna').classList.toggle('oculto', !tieneLinterna);
  $('#cam-linterna').classList.remove('activo');
}

export function cerrarCamara() {
  flujo?.getTracks().forEach((t) => t.stop());
  flujo = null;
  capturador = null;
  $('#cam-video').srcObject = null;
  $('#camara').classList.add('oculto');
  document.body.classList.remove('con-camara');
}

async function cambiarLinterna() {
  const pista = flujo?.getVideoTracks()[0];
  if (!pista) return;
  linterna = !linterna;
  try {
    await pista.applyConstraints({ advanced: [{ torch: linterna }] });
    $('#cam-linterna').classList.toggle('activo', linterna);
  } catch { linterna = false; }
}

// Foto a resolución completa con ImageCapture; si no se puede, se toma
// el cuadro actual del video.
async function tomarBlob() {
  if (capturador) {
    try { return await capturador.takePhoto(); } catch { /* respaldo abajo */ }
  }
  const video = $('#cam-video');
  const lienzo = document.createElement('canvas');
  lienzo.width = video.videoWidth;
  lienzo.height = video.videoHeight;
  lienzo.getContext('2d').drawImage(video, 0, 0);
  return new Promise((res) => lienzo.toBlob(res, 'image/jpeg', 0.92));
}

async function disparar() {
  if (!flujo || ocupado) return;
  ocupado = true;
  const flash = $('#cam-flash');
  flash.classList.remove('activo'); void flash.offsetWidth; flash.classList.add('activo');
  navigator.vibrate?.(30);
  try {
    const blob = await tomarBlob();
    if (!blob) throw new Error('vacía');
    const d = new Date();
    const p = (n, k = 2) => String(n).padStart(k, '0');
    const prefijo = equipo ? `${equipo.replace(/\s+/g, '-')}_` : '';
    const nombre = `${prefijo}foto_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}_${p(d.getMilliseconds(), 3)}.jpg`;
    const archivo = new File([blob], nombre, { type: blob.type || 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    const img = $('#cam-ultima');
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = url;
    alCapturar?.(archivo);
  } catch {
    $('#cam-contador').textContent = 'No se tomó la foto, intenta de nuevo';
  } finally {
    // Si la linterna estaba prendida, algunos celulares la apagan al tomar la foto.
    if (linterna) {
      try { await flujo?.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: true }] }); } catch { }
    }
    ocupado = false;
  }
}

export function iniciarCamara() {
  $('#cam-disparar').addEventListener('click', disparar);
  $('#cam-cerrar').addEventListener('click', cerrarCamara);
  $('#cam-linterna').addEventListener('click', cambiarLinterna);
  $('#cam-equipos').addEventListener('click', (e) => {
    const b = e.target.closest('.cam-chip');
    if (!b) return;
    equipo = b.dataset.e;
    document.querySelectorAll('.cam-chip').forEach((x) => x.classList.toggle('activo', x === b));
  });
  // Si el celular se bloquea o cambia de app, se libera la cámara.
  document.addEventListener('visibilitychange', () => { if (document.hidden && flujo) cerrarCamara(); });
}
