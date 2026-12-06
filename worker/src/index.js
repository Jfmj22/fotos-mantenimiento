// Fotos Mantenimiento — servidor en Cloudflare (Worker + R2).
//   GET  /                      → estado y versión
//   POST /api   {accion, ...}   → acciones JSON (ver acciones.js)
//   POST /subir?ruta=&nombre=   → sube una foto (cuerpo = la foto, sin convertir)
//   POST /mini?id=              → sube la miniatura de una foto
//   GET  /foto?id=&t=           → la foto (para ver o descargar)
//   GET  /mini?id=&t=           → la miniatura
// Autor: Jhon Faver Mendoza Javela
import { acciones, SOLO_COMPANEROS } from './acciones.js';
import { rolDe, verificarToken } from './auth.js';
import { COMPANEROS, PAPELERA, limpiarRuta, limpiarNombre, mini, nombreDe } from './r2.js';

const VERSION = 10;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS },
});
const error = (err) => json({ ok: false, error: String(err?.message || err) });

function tokenDe(request) {
  const cab = request.headers.get('Authorization') || '';
  return cab.startsWith('Bearer ') ? cab.slice(7) : new URL(request.url).searchParams.get('t');
}

async function api(request, env) {
  let cuerpo = {};
  try { cuerpo = await request.json(); } catch { }
  const fn = acciones[cuerpo.accion];
  if (!fn) throw new Error('Acción desconocida');
  if (cuerpo.accion === 'ping') return json({ ok: true, ...(await fn(env, cuerpo)) });
  const rol = await rolDe(env, request, cuerpo);
  if (rol === 'companero' && !SOLO_COMPANEROS.includes(cuerpo.accion)) throw new Error('Sin permiso para esta acción');
  if (cuerpo.accion === 'importarAjustes' && rol !== 'admin') throw new Error('Sin permiso para esta acción');
  return json({ ok: true, ...(await fn(env, cuerpo)) });
}

// Subida de una foto: el cuerpo es la foto tal cual (sin base64).
async function subir(request, env) {
  const rol = await verificarToken(env, tokenDe(request));
  const u = new URL(request.url);
  let ruta = limpiarRuta(u.searchParams.get('ruta'));
  // Lo que suben los compañeros siempre va a su carpeta aparte.
  if (rol === 'companero') ruta = `${COMPANEROS}/${nombreDe(ruta)}`;
  if (ruta.startsWith(PAPELERA + '/') || ruta.startsWith('__')) throw new Error('No se puede subir ahí');
  const nombre = limpiarNombre(u.searchParams.get('nombre')) || `foto_${Date.now()}.jpg`;
  const tipo = request.headers.get('Content-Type') || 'image/jpeg';
  const datos = await request.arrayBuffer();
  if (!datos.byteLength) throw new Error('No llegó la foto');
  const clave = `${ruta}/${nombre}`;
  // Misma foto (nombre y tamaño): no se repite.
  const ya = await env.FOTOS.head(clave);
  if (ya && ya.size === datos.byteLength) return json({ ok: true, id: clave, repetida: true });
  await env.FOTOS.put(clave, datos, { httpMetadata: { contentType: tipo } });
  return json({ ok: true, id: clave });
}

async function subirMini(request, env) {
  await verificarToken(env, tokenDe(request));
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!id.includes('/') || id.startsWith('__') || id.includes('..')) throw new Error('Sin acceso a ese elemento');
  await env.FOTOS.put(mini(id), await request.arrayBuffer(), { httpMetadata: { contentType: 'image/jpeg' } });
  return json({ ok: true });
}

// Ver o descargar una foto / miniatura (con el token en la dirección).
async function entregar(request, env, esMini) {
  const rol = await verificarToken(env, tokenDe(request));
  if (rol !== 'admin') throw new Error('Sin permiso para esta acción');
  const u = new URL(request.url);
  const id = u.searchParams.get('id') || '';
  if (!id.includes('/') || id.startsWith('__') || id.includes('..')) throw new Error('Sin acceso a ese elemento');
  const o = await env.FOTOS.get(esMini ? mini(id) : id);
  if (!o) return new Response('No existe', { status: 404, headers: CORS });
  const h = new Headers(CORS);
  h.set('Content-Type', o.httpMetadata?.contentType || 'image/jpeg');
  h.set('Content-Length', String(o.size));
  h.set('Cache-Control', 'private, max-age=31536000, immutable');
  if (u.searchParams.get('descargar')) h.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(nombreDe(id))}`);
  return new Response(o.body, { headers: h });
}

// Vacía la papelera: lo que lleve más de DIAS_PAPELERA días.
async function vaciarPapelera(env) {
  const limite = Date.now() - Number(env.DIAS_PAPELERA || 30) * 86400000;
  let cursor;
  do {
    const r = await env.FOTOS.list({ prefix: PAPELERA + '/', include: ['customMetadata'], cursor });
    const viejas = r.objects.filter((o) => {
      const fecha = Number(o.customMetadata?.borrado || 0) || o.uploaded.getTime();
      return fecha < limite;
    }).map((o) => o.key);
    for (let i = 0; i < viejas.length; i += 400) {
      const lote = viejas.slice(i, i + 400);
      await env.FOTOS.delete([...lote, ...lote.map(mini)]);
    }
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const { pathname } = new URL(request.url);
    try {
      if (request.method === 'GET' && pathname === '/') return json({ ok: true, app: 'fotos-mantenimiento', servidor: 'cloudflare', version: VERSION });
      if (request.method === 'POST' && pathname === '/api') return await api(request, env);
      if (request.method === 'POST' && pathname === '/subir') return await subir(request, env);
      if (request.method === 'POST' && pathname === '/mini') return await subirMini(request, env);
      if (request.method === 'GET' && pathname === '/foto') return await entregar(request, env, false);
      if (request.method === 'GET' && pathname === '/mini') return await entregar(request, env, true);
      return json({ ok: false, error: 'No encontrado' }, 404);
    } catch (err) {
      return error(err);
    }
  },

  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(vaciarPapelera(env));
  },
};
