// Periodos de mantenimiento (Alturas / Suelo 1 / Suelo 2) según el ciclo
// de config.js. Cada periodo es una carpeta "AAAA-MM · Tipo" en Drive.
import { CICLO, EQUIPOS } from './config.js';

export const COMPANEROS = 'Subidas de compañeros';
export const PAPELERA = 'Papelera';
export const DIAS_PAPELERA = 30;

// Botones de equipos: los de config.js, o los que se guardaron en Ajustes.
let equipos = EQUIPOS;
export function usarEquipos(e) {
  if (e && Array.isArray(e.Alturas) && Array.isArray(e.Suelo)) equipos = e;
}
export function equiposActuales() { return { Alturas: [...equipos.Alturas], Suelo: [...equipos.Suelo] }; }

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
  'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function tipoDelMes(anio, mes) {   // mes 1-12
  const [ai, mi] = CICLO.inicio.split('-').map(Number);
  const dif = (anio - ai) * 12 + (mes - mi);
  const n = CICLO.meses.length;
  return CICLO.meses[((dif % n) + n) % n];
}

function nombrePeriodo(anio, mes) {
  return `${anio}-${String(mes).padStart(2, '0')} · ${tipoDelMes(anio, mes).tipo}`;
}

// Periodo al que pertenece una fecha "AAAA-MM-DD".
export function periodoDeFecha(fecha) {
  const m = /^(\d{4})-(\d{2})/.exec(fecha || '');
  return m ? nombrePeriodo(+m[1], +m[2]) : periodoActual();
}

export function periodoActual() {
  const d = new Date();
  return nombrePeriodo(d.getFullYear(), d.getMonth() + 1);
}

// Periodos cercanos: el siguiente, el actual y los 3 anteriores (para
// subir lo que faltó del mes pasado o adelantar el próximo).
export function periodosCercanos() {
  const d = new Date();
  const lista = [];
  for (let k = 1; k >= -3; k--) {
    const f = new Date(d.getFullYear(), d.getMonth() + k, 1);
    lista.push(nombrePeriodo(f.getFullYear(), f.getMonth() + 1));
  }
  return lista;
}

// "2026-12 · Alturas" → { mes: "Diciembre 2026", tipo: "Alturas", detalle }
export function infoPeriodo(nombre) {
  if (nombre === PAPELERA) return { mes: 'Papelera', tipo: 'Papelera', detalle: `Fotos eliminadas · se borran solas a los ${DIAS_PAPELERA} días` };
  if (nombre === COMPANEROS) return { mes: 'Subidas de compañeros', tipo: 'Compañeros', detalle: 'Revisa y mueve las fotos a su carpeta' };
  const m = /^(\d{4})-(\d{2}) · (.+)$/.exec(nombre || '');
  if (!m) return { mes: 'Otras carpetas', tipo: '', detalle: 'Carpetas sin periodo' };
  const tipo = m[3];
  const conf = CICLO.meses.find((x) => x.tipo === tipo);
  return { mes: `${MESES[+m[2] - 1]} ${m[1]}`, tipo, detalle: conf?.detalle || '' };
}

export function equiposDe(periodo) {
  const { tipo } = infoPeriodo(periodo);
  if (tipo.startsWith('Alturas')) return equipos.Alturas;
  if (tipo.startsWith('Suelo')) return equipos.Suelo;
  return [...equipos.Alturas, ...equipos.Suelo];
}
