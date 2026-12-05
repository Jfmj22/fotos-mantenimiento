// Ajustes compartidos: botones de equipos de la cámara (se guardan en el
// script de Google para que salgan igual en todos los equipos).
import { llamar } from './api.js';
import { SCRIPT_URL } from './config.js';

// Versión del script que debe tener la app (sube cuando cambia Codigo.gs).
export const VERSION_SCRIPT = 8;
import { $, escapar } from './util.js';
import { icono } from './iconos.js';
import { usarEquipos, equiposActuales } from './periodos.js';
import { calidadGuardada, guardarCalidad } from './compresion.js';

let borrador = null;   // { Alturas: [...], Suelo: [...] }

// Al entrar: trae la configuración guardada (si hay).
export async function cargarConfig() {
  try {
    const r = await llamar('leerConfig');
    if (r.config?.equipos) usarEquipos(r.config.equipos);
  } catch { /* se quedan los de config.js */ }
}

function pintar() {
  $('#editor-equipos').innerHTML = ['Alturas', 'Suelo'].map((tipo) => `
    <div class="grupo-equipos" data-tipo="${tipo}">
      <span class="periodo-etiqueta ${tipo === 'Alturas' ? 'alturas' : 'suelo'}">${tipo}</span>
      <div class="chips">
        ${borrador[tipo].map((e, i) => `<span class="chip chip-borrable">${escapar(e)}
          <button type="button" class="quitar" data-i="${i}" aria-label="Quitar ${escapar(e)}">${icono('cerrar')}</button></span>`).join('')
          || '<span class="ayuda">Sin botones</span>'}
      </div>
      <div class="fila-agregar">
        <input type="text" maxlength="20" placeholder="Agregar equipo…" enterkeyhint="done">
        <button type="button" class="btn btn-secundario agregar">${icono('mas')}</button>
      </div>
    </div>`).join('');
}

async function revisarVersion() {
  const el = $('#version-script');
  el.textContent = 'Script de Google: revisando…';
  try {
    const r = await (await fetch(SCRIPT_URL)).json();
    const v = Number(r.version || 0);
    el.textContent = v >= VERSION_SCRIPT
      ? `Script de Google: versión ${v} ✅`
      : `Script de Google: versión ${v} ⚠️ falta actualizar a la ${VERSION_SCRIPT}`;
  } catch { el.textContent = 'Script de Google: no responde'; }
}

export function mostrarAjustes() {
  revisarVersion();
  document.querySelectorAll('#opciones-calidad input').forEach((i) => { i.checked = i.value === calidadGuardada(); });
  borrador = equiposActuales();
  $('#equipos-msg').textContent = '';
  pintar();
}

function agregar(grupo) {
  const input = grupo.querySelector('input');
  const v = input.value.trim();
  const tipo = grupo.dataset.tipo;
  if (!v) return;
  if (!borrador[tipo].some((x) => x.toLowerCase() === v.toLowerCase())) borrador[tipo].push(v);
  pintar();
  document.querySelector(`.grupo-equipos[data-tipo="${tipo}"] input`).focus();
}

export function iniciarAjustes() {
  $('#opciones-calidad').addEventListener('change', (e) => {
    if (e.target.name === 'calidad') guardarCalidad(e.target.value);
  });
  const editor = $('#editor-equipos');
  editor.addEventListener('click', (e) => {
    const grupo = e.target.closest('.grupo-equipos');
    if (!grupo) return;
    const quitar = e.target.closest('.quitar');
    if (quitar) { borrador[grupo.dataset.tipo].splice(+quitar.dataset.i, 1); pintar(); }
    if (e.target.closest('.agregar')) agregar(grupo);
  });
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); agregar(e.target.closest('.grupo-equipos')); }
  });
  $('#btn-guardar-equipos').addEventListener('click', async () => {
    const msg = $('#equipos-msg');
    msg.textContent = 'Guardando…';
    try {
      await llamar('guardarConfig', { config: { equipos: borrador } });
      usarEquipos(borrador);
      borrador = equiposActuales();
      msg.textContent = '✅ Botones guardados';
    } catch (err) { msg.textContent = err.message; }
  });
}
