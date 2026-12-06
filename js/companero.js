// Vista para compañeros (PIN de compañeros): solo subir fotos a una
// carpeta "fecha + nombre". No ven carpetas ni descargan.
import { $, fechaHoy, aviso, escapar } from './util.js';
import { icono } from './iconos.js';
import { agregarFotos, itemsDe, resumen, reintentar, suscribir } from './cola.js';
import { camaraDisponible, abrirCamara } from './camara.js';
import { periodoActual, equiposDe, COMPANEROS } from './periodos.js';

let enEspera = [];   // fotos compartidas que llegaron antes de escribir el nombre

function carpeta() {
  // Va a "Subidas de compañeros" (el script también lo obliga), con su nombre.
  const g = $('#grupo-comp').value.trim();
  const quien = $('#nombre-comp').value.trim();
  return g ? `${COMPANEROS}/${fechaHoy()} ${g}${quien ? ` (${quien})` : ''}` : '';
}

function pintar() {
  const c = carpeta();
  $('#carpeta-comp').textContent = c ? c.replace('/', ' › ') : '—';
  const items = c ? itemsDe(c) : [];
  const pendientes = enEspera.map((f) => ({ mini: '', estado: 'espera' }));
  $('#grilla-comp').innerHTML = [...pendientes, ...items].map((i) => `
    <div class="foto">${i.mini ? `<img src="${escapar(i.mini)}" alt="" decoding="async">` : ''}
      ${i.estado !== 'ok' ? `<span class="foto-estado ${i.estado}">${i.estado === 'error' ? icono('alerta') : '<span class="giro claro"></span>'}</span>` : ''}
    </div>`).join('');
  const el = $('#estado-comp');
  if (enEspera.length) {
    el.classList.remove('oculto');
    el.innerHTML = `<div class="estado-fila">${icono('alerta')}<span>Escribe el nombre del grupo para subir ${enEspera.length} fotos</span></div>`;
    return;
  }
  const r = c ? resumen(c) : { total: 0 };
  if (!r.total) { el.classList.add('oculto'); return; }
  el.classList.remove('oculto');
  el.innerHTML = `<div class="estado-fila">${r.pendientes ? '<span class="giro"></span>' : icono(r.error ? 'alerta' : 'check')}
    <span>${r.pendientes ? `Subiendo ${r.ok} de ${r.total}…` : r.error ? (r.sinRed === r.error ? `Sin internet: ${r.error} esperan señal para subirse` : `${r.error} no se subieron`) : `${r.ok} fotos subidas`}</span>
    ${r.error && !r.pendientes ? '<button id="btn-reintentar-comp" class="btn-texto">Reintentar</button>' : ''}</div>
    <div class="progreso"><span style="width:${Math.round(((r.ok + r.error) / r.total) * 100)}%"></span></div>`;
}

function subir(archivos, opciones) {
  const c = carpeta();
  if (!c) { enEspera.push(...archivos); pintar(); $('#grupo-comp').focus(); return; }
  agregarFotos(archivos, c, opciones);
}

export function recibirEnCompanero(archivos) { subir(archivos); }

export function iniciarCompanero() {
  suscribir(() => { if (!$('#vista-subir').classList.contains('oculto')) pintar(); });
  try { $('#nombre-comp').value = localStorage.getItem('fm_nombre_comp') || ''; } catch { }
  $('#nombre-comp').addEventListener('input', (e) => {
    try { localStorage.setItem('fm_nombre_comp', e.target.value.trim()); } catch { }
    pintar();
  });
  $('#grupo-comp').addEventListener('input', pintar);
  // Las fotos en espera se suben cuando termina de escribir (al salir del campo).
  $('#grupo-comp').addEventListener('change', () => {
    if (carpeta() && enEspera.length) {
      const lista = enEspera; enEspera = [];
      agregarFotos(lista, carpeta());
    }
    pintar();
  });
  $('#in-galeria-comp').addEventListener('change', (e) => { subir([...e.target.files]); e.target.value = ''; });
  $('#btn-camara-comp').addEventListener('click', async () => {
    const c = carpeta();
    if (!c) { aviso('Primero escribe el nombre del grupo'); return $('#grupo-comp').focus(); }
    if (!camaraDisponible()) return aviso('Este navegador no permite usar la cámara');
    try {
      await abrirCamara($('#grupo-comp').value.trim(), (f, o) => agregarFotos([f], c, { original: o?.hd }), equiposDe(periodoActual()));
    } catch (err) { aviso(err.message, 4000); }
  });
  $('#estado-comp').addEventListener('click', (e) => {
    if (e.target.id === 'btn-reintentar-comp') reintentar(carpeta());
  });
  pintar();
}
