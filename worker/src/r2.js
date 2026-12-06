// Ayudas para trabajar con R2 como si fueran carpetas.
// Clave de una foto:  "<ruta>/<nombre>"  p. ej. "2026-12 · Alturas/2026-12-05 GAL 15/foto.jpg"
// Miniatura:          "__mini/<clave de la foto>"
// Carpeta vacía:      "<ruta>/.carpeta"  (marca para que exista aunque no tenga fotos)

export const PAPELERA = 'Papelera';
export const COMPANEROS = 'Subidas de compañeros';
export const MARCA = '.carpeta';
export const ES_PERIODO = /^\d{4}-\d{2} · /;
const INTERNOS = ['__mini/', '__ajustes.json', '__subidas.json'];

// Carpetas cuyas órdenes ya se subieron a la plataforma (el "chulito").
// Se guarda como lista de rutas en "__subidas.json".
export async function leerSubidas(env) {
  const o = await env.FOTOS.get('__subidas.json');
  try { return o ? await o.json() : []; } catch { return []; }
}
export async function guardarSubidas(env, lista) {
  await env.FOTOS.put('__subidas.json', JSON.stringify(lista), { httpMetadata: { contentType: 'application/json' } });
}

export function limpiarNombre(s) {
  return String(s || '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);
}

export function limpiarRuta(ruta) {
  const partes = String(ruta || '').split('/').map(limpiarNombre).filter(Boolean);
  if (!partes.length) throw new Error('Falta el nombre de la carpeta');
  return partes.join('/');
}

export const esInterno = (clave) => INTERNOS.some((p) => clave.startsWith(p));
export const nombreDe = (clave) => clave.split('/').pop();
export const carpetaDe = (clave) => clave.split('/').slice(0, -1).join('/');
export const mini = (clave) => `__mini/${clave}`;

// Subcarpetas directas de un prefijo ("" = raíz).
export async function subcarpetas(env, prefijo) {
  const out = [];
  let cursor;
  do {
    const r = await env.FOTOS.list({ prefix: prefijo ? prefijo + '/' : '', delimiter: '/', cursor });
    r.delimitedPrefixes.forEach((p) => out.push(p.slice(0, -1)));
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  return out.filter((p) => !esInterno(p + '/'));
}

// Todos los objetos (fotos) directamente dentro de una carpeta.
export async function objetos(env, ruta, conMetadatos = false) {
  const out = [];
  let cursor;
  do {
    const r = await env.FOTOS.list({
      prefix: ruta + '/', delimiter: '/', cursor,
      include: conMetadatos ? ['httpMetadata', 'customMetadata'] : ['httpMetadata'],
    });
    r.objects.forEach((o) => { if (nombreDe(o.key) !== MARCA) out.push(o); });
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  return out;
}

export async function existeCarpeta(env, ruta) {
  const r = await env.FOTOS.list({ prefix: ruta + '/', limit: 1 });
  return r.objects.length > 0;
}

export async function crearCarpeta(env, ruta) {
  if (!(await existeCarpeta(env, ruta))) await env.FOTOS.put(`${ruta}/${MARCA}`, '');
}

// Mueve una foto (y su miniatura) a otra clave. R2 no tiene "mover":
// se copia y se borra. customMetadata permite anotar la fecha de borrado.
export async function mover(env, origen, destino, customMetadata = {}) {
  if (origen === destino) return;
  const o = await env.FOTOS.get(origen);
  if (!o) throw new Error('La foto ya no existe');
  await env.FOTOS.put(destino, await o.arrayBuffer(), { httpMetadata: o.httpMetadata, customMetadata });
  const m = await env.FOTOS.get(mini(origen));
  if (m) await env.FOTOS.put(mini(destino), await m.arrayBuffer(), { httpMetadata: m.httpMetadata });
  await env.FOTOS.delete([origen, mini(origen)]);
}

// Si una carpeta quedó sin fotos, se quita su marca (y deja de existir).
export async function quitarSiVacia(env, ruta) {
  if (!(await objetos(env, ruta)).length) await env.FOTOS.delete(`${ruta}/${MARCA}`);
}
