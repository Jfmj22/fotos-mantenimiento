// Prueba el servidor de Cloudflare (wrangler dev). Uso:
//   cd worker && npx wrangler dev --port 8787   (en otra terminal)
//   node pruebas/probar-worker.mjs [http://127.0.0.1:8787]
const URL_ = process.argv[2] || 'http://127.0.0.1:8787';
let token = '';
const api = async (accion, datos = {}, conPin) => {
  const r = await fetch(URL_ + '/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && !conPin ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ accion, ...(conPin ? { pin: conPin } : {}), ...datos }) });
  return r.json();
};
const subir = async (ruta, nombre, bytes, tk = token) => (await fetch(`${URL_}/subir?ruta=${encodeURIComponent(ruta)}&nombre=${encodeURIComponent(nombre)}`,
  { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'image/jpeg' }, body: bytes })).json();
let fallos = 0;
const ok = (n, r, cond = r.ok) => { console.log((cond ? 'OK ' : 'XX ') + n, cond ? '' : JSON.stringify(r)); if (!cond) fallos++; };

let r = await api('ping', {}, '0000'); ok('PIN malo rechazado', r, !r.ok);
r = await api('ping', {}, '1234'); ok('ping', r); token = r.token;
r = await api('importarAjustes', { nuevoPin: '2468', config: { equipos: { Alturas: ['Domo'], Suelo: ['SOS'] } } }); ok('importarAjustes', r);
r = await api('carpetas'); ok('token viejo rechazado tras importar', r, !r.ok);
r = await api('ping', {}, '2468'); ok('ping con PIN importado', r); token = r.token;
const C = '2026-12 · Alturas/2026-12-05 GAL 15';
ok('crearCarpeta', await api('crearCarpeta', { nombre: C }));
const foto = new Uint8Array(5000).fill(7);
r = await subir(C, 'a.jpg', foto); ok('subir binario', r); const A = r.id;
r = await subir(C, 'a.jpg', foto); ok('repetida', r, r.repetida);
r = await subir(C, 'b.jpg', new Uint8Array(3000).fill(3)); const B = r.id;
r = await fetch(`${URL_}/mini?id=${encodeURIComponent(A)}`, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: new Uint8Array(200) }); ok('subir mini', await r.json());
r = await fetch(`${URL_}/foto?id=${encodeURIComponent(A)}&t=${token}`); ok('ver foto', { ok: r.ok }, r.ok && (await r.arrayBuffer()).byteLength === 5000);
r = await fetch(`${URL_}/mini?id=${encodeURIComponent(A)}&t=${token}`); ok('ver mini', { ok: r.ok }, r.ok);
r = await fetch(`${URL_}/foto?id=${encodeURIComponent(A)}&t=malo`); ok('foto sin token rechazada', {}, !(await r.json()).ok);
r = await api('carpetas'); ok('carpetas', r); console.log('   ', JSON.stringify(r.carpetas.map((c) => c.nombre)), JSON.stringify(r.periodos.map((p) => p.nombre)));
r = await api('archivos', { carpetaId: C }); ok('archivos', r, r.archivos?.length === 2);
r = await api('eliminarArchivos', { ids: [A], carpetaId: C }); ok('eliminar a papelera', r);
r = await api('carpetas'); const pap = r.carpetas.find((c) => c.periodo === 'Papelera'); ok('aparece en papelera', r, pap?.nombre === 'Papelera/' + C);
r = await fetch(`${URL_}/mini?id=${encodeURIComponent('Papelera/' + A)}&t=${token}`); ok('mini viajó a la papelera', {}, r.ok);
r = await api('restaurarArchivos', { ids: ['Papelera/' + A], carpetaId: pap.id }); ok('restaurar', r, r.restauradas === 1 && r.destino === C);
r = await api('carpetas'); ok('papelera vacía tras restaurar', r, !r.carpetas.some((c) => c.periodo === 'Papelera'));
r = await api('moverArchivos', { ids: [B], destino: '2026-12 · Alturas/2026-12-06 Otra' }); ok('mover', r);
r = await api('editarCarpeta', { carpetaId: C, nombre: '2026-11-30 GAL 15', periodo: '2026-11 · Suelo 2' }); ok('editar (cambia periodo)', r, r.nombre === '2026-11 · Suelo 2/2026-11-30 GAL 15');
r = await api('editarCarpeta', { carpetaId: '2026-12 · Alturas/2026-12-06 Otra', nombre: '2026-11-30 GAL 15', periodo: '2026-11 · Suelo 2' }); ok('no deja duplicar', r, !r.ok);
r = await api('archivos', { carpetaId: '2026-11 · Suelo 2/2026-11-30 GAL 15' }); ok('fotos viajaron al editar', r, r.archivos?.length === 1);
ok('guardarConfig', await api('guardarConfig', { config: { equipos: { Alturas: ['PMV'], Suelo: ['SOS'] } } }));
r = await api('leerConfig'); ok('leerConfig', r, r.config?.equipos?.Alturas[0] === 'PMV');
ok('pinCompaneros', await api('pinCompaneros', { nuevoPin: '9999' }));
r = await api('ping', {}, '9999'); ok('ping compañero', r, r.rol === 'companero'); const tc = r.token;
r = await subir('2026-12 · Alturas/2026-12-05 Galería 4 (Carlos)', 'c.jpg', foto, tc); ok('compañero sube a su carpeta', r, r.id?.startsWith('Subidas de compañeros/2026-12-05 Galería 4 (Carlos)/'));
r = await fetch(URL_ + '/api', { method: 'POST', headers: { Authorization: 'Bearer ' + tc }, body: JSON.stringify({ accion: 'carpetas' }) }).then((x) => x.json()); ok('compañero no lista', r, !r.ok);
r = await fetch(`${URL_}/foto?id=${encodeURIComponent(A)}&t=${tc}`).then((x) => x.json()); ok('compañero no ve fotos', r, !r.ok);
r = await api('eliminarDefinitivo', { ids: [B.replace('2026-12 · Alturas/2026-12-05 GAL 15', '2026-12 · Alturas/2026-12-06 Otra')], carpetaId: '2026-12 · Alturas/2026-12-06 Otra' }); ok('eliminar definitivo', r);
r = await api('carpetas'); ok('carpeta vacía desaparece', r, !r.carpetas.some((c) => c.nombre.endsWith('Otra')));
r = await api('cambiarPin', { nuevoPin: '1357' }); ok('cambiarPin', r); const tn = r.token;
r = await api('carpetas'); ok('token viejo rechazado tras cambiar PIN', r, !r.ok && /PIN/.test(r.error)); token = tn;
r = await api('carpetas'); ok('token nuevo sirve', r);
r = await fetch(URL_ + '/api', { method: 'OPTIONS' }); ok('CORS preflight', {}, r.status === 204 && r.headers.get('access-control-allow-origin') === '*');
r = await api('subir'); ok('acción desconocida', r, !r.ok);
console.log(fallos ? `\n${fallos} FALLARON` : '\nTodo bien');
