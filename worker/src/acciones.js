// Acciones JSON (POST /api {accion, ...}). Son las mismas que tenía el
// script de Google, para que la app cambie lo mínimo.
import {
  PAPELERA, COMPANEROS, ES_PERIODO, MARCA, limpiarNombre, limpiarRuta, nombreDe, carpetaDe,
  subcarpetas, objetos, existeCarpeta, crearCarpeta, mover, quitarSiVacia, mini, leerSubidas, guardarSubidas,
} from './r2.js';
import { leerAjustes, guardarAjustes, crearToken, verificarPin, validarPinNuevo } from './auth.js';

export const SOLO_COMPANEROS = ['ping', 'leerConfig'];

// Las rutas que manda la app deben ser de fotos (nunca archivos internos).
function claveValida(id) {
  const k = String(id || '');
  if (!k || k.startsWith('__') || k.includes('..') || !k.includes('/')) throw new Error('Sin acceso a ese elemento');
  return k;
}

export const acciones = {
  // Entrar: con el PIN devuelve el rol y un token de 30 días.
  async ping(env, req) {
    const { rol, version } = await verificarPin(env, req.pin);
    return { rol, token: await crearToken(env, rol, version) };
  },

  // Periodos y carpetas. El "id" de una carpeta es su ruta.
  async carpetas(env) {
    const periodos = [];
    const carpetas = [];
    for (const p of await subcarpetas(env, '')) {
      if (p === PAPELERA) {
        for (const a of await subcarpetas(env, PAPELERA)) {
          const nombreA = nombreDe(a);
          if (ES_PERIODO.test(nombreA) || nombreA === COMPANEROS) {
            for (const b of await subcarpetas(env, a)) carpetas.push({ id: b, nombre: b, periodo: PAPELERA, fecha: 0 });
          } else {
            carpetas.push({ id: a, nombre: a, periodo: PAPELERA, fecha: 0 });
          }
        }
      } else if (ES_PERIODO.test(p) || p === COMPANEROS) {
        periodos.push({ id: p, nombre: p });
        for (const c of await subcarpetas(env, p)) carpetas.push({ id: c, nombre: c, periodo: p, fecha: 0 });
      } else {
        carpetas.push({ id: p, nombre: p, periodo: '', fecha: 0 });
      }
    }
    const subidas = new Set(await leerSubidas(env));
    carpetas.forEach((c) => { if (subidas.has(c.id)) c.subida = true; });
    carpetas.sort((a, b) => nombreDe(b.nombre).localeCompare(nombreDe(a.nombre)));
    periodos.sort((a, b) => b.nombre.localeCompare(a.nombre));
    return { periodos, carpetas };
  },

  async crearCarpeta(env, req) {
    const ruta = limpiarRuta(req.nombre);
    await crearCarpeta(env, ruta);
    return { id: ruta, nombre: ruta, fecha: Date.now() };
  },

  // Cambia nombre/fecha y periodo. R2 no renombra: se mueven las fotos por
  // tandas; si quedan, responde "pendientes: true" y la app vuelve a llamar.
  async editarCarpeta(env, req) {
    const origen = limpiarRuta(req.carpetaId);
    const nombre = limpiarNombre(req.nombre);
    if (!nombre) throw new Error('Falta el nombre de la carpeta');
    const padre = req.periodo ? limpiarRuta(req.periodo) : carpetaDe(origen);
    const destino = padre ? `${padre}/${nombre}` : nombre;
    if (destino === origen) return { id: destino, nombre: destino };
    if (!req.continuar && await existeCarpeta(env, destino)) throw new Error('Ya existe una carpeta con ese nombre en ese periodo');
    const lista = await objetos(env, origen);
    const tanda = lista.slice(0, 120);
    for (const o of tanda) await mover(env, o.key, `${destino}/${nombreDe(o.key)}`);
    const pendientes = lista.length > tanda.length;
    if (!pendientes) {
      await env.FOTOS.delete(`${origen}/${MARCA}`);
      await crearCarpeta(env, destino);
      const subidas = await leerSubidas(env);
      if (subidas.includes(origen)) await guardarSubidas(env, [...subidas.filter((r) => r !== origen), destino]);
    }
    return { id: destino, nombre: destino, pendientes };
  },

  // El chulito de "ya subí las órdenes de esta carpeta a la plataforma".
  async marcarSubida(env, req) {
    const ruta = limpiarRuta(req.carpetaId);
    const lista = (await leerSubidas(env)).filter((r) => r !== ruta);
    if (req.subida) lista.push(ruta);
    await guardarSubidas(env, lista);
    return { id: ruta, subida: !!req.subida };
  },

  async archivos(env, req) {
    const ruta = limpiarRuta(req.carpetaId);
    const lista = (await objetos(env, ruta)).map((o) => ({
      id: o.key, nombre: nombreDe(o.key), tamano: o.size, tipo: o.httpMetadata?.contentType || 'image/jpeg',
    }));
    lista.sort((a, b) => a.nombre.localeCompare(b.nombre));
    return { nombre: ruta, archivos: lista };
  },

  async moverArchivos(env, req) {
    const destino = limpiarRuta(req.destino);
    let movidas = 0;
    for (const id of req.ids || []) {
      const k = claveValida(id);
      await mover(env, k, `${destino}/${nombreDe(k)}`);
      movidas++;
    }
    return { movidas, destinoId: destino };
  },

  // A la papelera: "Papelera/<ruta original>/foto" con la fecha de borrado.
  async eliminarArchivos(env, req) {
    let borradas = 0;
    for (const id of req.ids || []) {
      const k = claveValida(id);
      if (k.startsWith(PAPELERA + '/')) await env.FOTOS.delete([k, mini(k)]);
      else await mover(env, k, `${PAPELERA}/${k}`, { borrado: String(Date.now()) });
      borradas++;
    }
    return { borradas, papelera: true };
  },

  async restaurarArchivos(env, req) {
    const carpeta = limpiarRuta(req.carpetaId);
    if (!carpeta.startsWith(PAPELERA + '/')) throw new Error('Esa carpeta no está en la papelera');
    const destino = carpeta.slice(PAPELERA.length + 1);
    let restauradas = 0;
    for (const id of req.ids || []) {
      const k = claveValida(id);
      if (!k.startsWith(PAPELERA + '/')) continue;
      await mover(env, k, k.slice(PAPELERA.length + 1));
      restauradas++;
    }
    await crearCarpeta(env, destino);
    return { restauradas, destinoId: destino, destino };
  },

  async eliminarDefinitivo(env, req) {
    let borradas = 0;
    for (const id of req.ids || []) {
      const k = claveValida(id);
      await env.FOTOS.delete([k, mini(k)]);
      borradas++;
    }
    if (req.carpetaId) await quitarSiVacia(env, limpiarRuta(req.carpetaId));
    return { borradas };
  },

  async leerConfig(env) {
    return { config: (await leerAjustes(env)).config };
  },

  async guardarConfig(env, req) {
    const txt = JSON.stringify(req.config || {});
    if (txt.length > 8000) throw new Error('Configuración demasiado grande');
    const a = await leerAjustes(env);
    a.config = req.config;
    await guardarAjustes(env, a);
    return {};
  },

  async cambiarPin(env, req) {
    const nuevo = String(req.nuevoPin || '');
    validarPinNuevo(nuevo);
    const a = await leerAjustes(env);
    if (nuevo === a.pinCompaneros) throw new Error('Debe ser distinto al PIN de compañeros');
    a.pin = nuevo;
    a.version += 1;   // los tokens anteriores dejan de servir
    await guardarAjustes(env, a);
    return { token: await crearToken(env, 'admin', a.version) };
  },

  async pinCompaneros(env, req) {
    const nuevo = String(req.nuevoPin || '');
    const a = await leerAjustes(env);
    if (!nuevo) { a.pinCompaneros = ''; a.version += 1; await guardarAjustes(env, a); return { activo: false, token: await crearToken(env, 'admin', a.version) }; }
    validarPinNuevo(nuevo);
    if (nuevo === a.pin) throw new Error('Debe ser distinto a tu PIN');
    a.pinCompaneros = nuevo;
    await guardarAjustes(env, a);
    return { activo: true };
  },

  // Para la migración desde Google Drive: copia PIN, PIN de compañeros y
  // botones de equipos. Solo funciona mientras el PIN siga siendo el inicial.
  async importarAjustes(env, req) {
    const a = await leerAjustes(env);
    if (a.importado) throw new Error('Los ajustes ya se importaron');
    if (req.nuevoPin) { validarPinNuevo(String(req.nuevoPin)); a.pin = String(req.nuevoPin); }
    if (req.pinCompaneros) a.pinCompaneros = String(req.pinCompaneros);
    if (req.config) a.config = req.config;
    a.importado = true;
    a.version += 1;
    await guardarAjustes(env, a);
    return {};
  },
};
