// Periodos de mantenimiento (Alturas / Suelo 1 / Suelo 2) según el ciclo
// de config.js. Cada periodo es una carpeta "AAAA-MM · Tipo" en Drive.
import { CICLO, EQUIPOS } from './config.js';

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

export function periodoActual() {
  const d = new Date();
  return nombrePeriodo(d.getFullYear(), d.getMonth() + 1);
}

// Periodo del mes siguiente (por si se adelanta trabajo).
export function periodoSiguiente() {
  const d = new Date();
  const m = d.getMonth() + 2;
  return m > 12 ? nombrePeriodo(d.getFullYear() + 1, m - 12) : nombrePeriodo(d.getFullYear(), m);
}

// "2026-12 · Alturas" → { mes: "Diciembre 2026", tipo: "Alturas", detalle }
export function infoPeriodo(nombre) {
  const m = /^(\d{4})-(\d{2}) · (.+)$/.exec(nombre || '');
  if (!m) return { mes: 'Otras carpetas', tipo: '', detalle: 'Carpetas sin periodo' };
  const tipo = m[3];
  const conf = CICLO.meses.find((x) => x.tipo === tipo);
  return { mes: `${MESES[+m[2] - 1]} ${m[1]}`, tipo, detalle: conf?.detalle || '' };
}

export function equiposDe(periodo) {
  const { tipo } = infoPeriodo(periodo);
  if (tipo.startsWith('Alturas')) return EQUIPOS.Alturas;
  if (tipo.startsWith('Suelo')) return EQUIPOS.Suelo;
  return [...EQUIPOS.Alturas, ...EQUIPOS.Suelo];
}
