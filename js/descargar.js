// Descarga de fotos desde Drive: una sola se baja directa; varias, en ZIP.
import { bajarFoto } from './api.js';
import { descargarBlob, enParalelo } from './util.js';

export const bajarUna = (id) => bajarFoto(id);

export async function descargarFotos(nombreZip, archivos, alEstado = () => {}, { siempreZip = false } = {}) {
  if (!archivos.length) return;

  if (archivos.length === 1 && !siempreZip) {
    alEstado('Descargando…');
    descargarBlob(await bajarUna(archivos[0].id), archivos[0].nombre);
    alEstado('');
    return { fallidas: [] };
  }

  if (!window.JSZip) throw new Error('No cargó el componente ZIP (revisa internet)');
  const zip = new JSZip();
  const usados = new Set();
  const fallidas = [];
  let hechas = 0;
  alEstado(`Descargando 0 de ${archivos.length}…`);

  await enParalelo(archivos, 3, async (a) => {
    try {
      const blob = await bajarFoto(a.id);
      // Si viene de varias carpetas (periodo completo), cada una va en su subcarpeta del ZIP.
      const base = a.carpeta ? `${a.carpeta}/${a.nombre}` : a.nombre;
      let nombre = base;
      for (let k = 2; usados.has(nombre); k++) nombre = base.replace(/(\.\w+)?$/, `_${k}$1`);
      usados.add(nombre);
      zip.file(nombre, blob, { binary: true });
    } catch { fallidas.push(a.nombre); }
    alEstado(`Descargando ${++hechas} de ${archivos.length}…`);
  });

  if (fallidas.length === archivos.length) throw new Error('No se pudo descargar ninguna foto');
  alEstado('Armando el ZIP…');
  // Las fotos ya vienen comprimidas: STORE es mucho más rápido.
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  descargarBlob(blob, `${nombreZip}.zip`);
  alEstado('');
  return { fallidas };
}
