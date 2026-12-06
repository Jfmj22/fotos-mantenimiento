// Dirección del servidor en Cloudflare (Worker + R2). Ver worker/README.md
export const API_URL = 'https://fotos-mantenimiento.jfmj.workers.dev';

// Script de Google de antes (solo para la migración de Drive a R2).
export const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzFO6sGiXawOmjYVEdlPpIpHGDLsEYHtqiYF7-qxsvJeaWJkCpguK6nV8hD7HfvpxAGmA/exec';

// Fotos que se suben al mismo tiempo.
export const SUBIDAS_SIMULTANEAS = 2;

// Reintentos automáticos por foto antes de marcarla como fallida.
export const REINTENTOS = 3;

// Ciclo de mantenimiento de 3 meses que se repite:
// diciembre 2026 = Alturas, enero = Suelo 1, febrero = Suelo 2, marzo = Alturas…
export const CICLO = {
  inicio: '2026-12',
  meses: [
    { tipo: 'Alturas', detalle: 'Domos, antenas, CLV, AFL, PMV, altavoces' },
    { tipo: 'Suelo 1', detalle: 'Hasta la mitad del túnel principal' },
    { tipo: 'Suelo 2', detalle: 'De la mitad del túnel principal en adelante' },
  ],
};

// Botones de equipo en la cámara (el nombre va al inicio del archivo).
export const EQUIPOS = {
  Alturas: ['Domo', 'Antena', 'CLV', 'AFL', 'PMV', 'Altavoz'],
  Suelo: ['SOS', 'Subestación', 'Galería', 'Cuarto técnico'],
};
