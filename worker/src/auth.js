// PIN, roles y token de sesión.
// El PIN se guarda en R2 (__ajustes.json). Al entrar con el PIN, el servidor
// entrega un token firmado (válido 30 días) que la app usa en cada pedido y
// en las direcciones de las fotos. Si cambias el PIN, los tokens viejos dejan
// de servir (la "version" del PIN cambia).

const AJUSTES = '__ajustes.json';
const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 10;
const DIAS_TOKEN = 30;

export async function leerAjustes(env) {
  const o = await env.FOTOS.get(AJUSTES);
  const a = o ? await o.json() : {};
  return { pin: '1234', pinCompaneros: '', version: 1, config: null, fallos: { n: 0, hasta: 0 }, ...a };
}

export async function guardarAjustes(env, a) {
  await env.FOTOS.put(AJUSTES, JSON.stringify(a), { httpMetadata: { contentType: 'application/json' } });
}

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function firmar(env, texto) {
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.SECRETO || 'cambiar-este-secreto'),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(texto)));
}

export async function crearToken(env, rol, version) {
  const exp = Date.now() + DIAS_TOKEN * 86400000;
  const base = `${rol}.${exp}.${version}`;
  return `${base}.${await firmar(env, base)}`;
}

// Devuelve el rol ('admin' | 'companero') o lanza error.
export async function verificarToken(env, token) {
  const partes = String(token || '').split('.');
  if (partes.length !== 4) throw new Error('PIN incorrecto');
  const [rol, exp, version, firma] = partes;
  if (Date.now() > Number(exp)) throw new Error('PIN incorrecto');
  if (firma !== await firmar(env, `${rol}.${exp}.${version}`)) throw new Error('PIN incorrecto');
  const a = await leerAjustes(env);
  if (Number(version) !== a.version) throw new Error('PIN incorrecto');
  return rol;
}

// Revisa un PIN (con bloqueo tras varios intentos fallidos).
export async function verificarPin(env, pin) {
  const a = await leerAjustes(env);
  if (a.fallos.n >= MAX_INTENTOS && Date.now() < a.fallos.hasta) {
    throw new Error(`Demasiados intentos. Espera ${MINUTOS_BLOQUEO} minutos.`);
  }
  const dado = String(pin || '');
  let rol = null;
  if (dado && dado === a.pin) rol = 'admin';
  else if (a.pinCompaneros && dado === a.pinCompaneros) rol = 'companero';
  if (!rol) {
    const n = (Date.now() < a.fallos.hasta ? a.fallos.n : 0) + 1;
    a.fallos = { n, hasta: Date.now() + MINUTOS_BLOQUEO * 60000 };
    await guardarAjustes(env, a);
    throw new Error('PIN incorrecto');
  }
  if (a.fallos.n) { a.fallos = { n: 0, hasta: 0 }; await guardarAjustes(env, a); }
  return { rol, version: a.version };
}

// Con el JSON puede venir el PIN (entrar) o el token (lo normal).
export async function rolDe(env, req, cuerpo) {
  const cab = req.headers.get('Authorization') || '';
  const token = cab.startsWith('Bearer ') ? cab.slice(7) : new URL(req.url).searchParams.get('t');
  if (token) return verificarToken(env, token);
  if (cuerpo && cuerpo.pin !== undefined) return (await verificarPin(env, cuerpo.pin)).rol;
  throw new Error('PIN incorrecto');
}

export function validarPinNuevo(nuevo) {
  if (!/^\d{4,8}$/.test(nuevo)) throw new Error('El PIN debe tener de 4 a 8 números');
}
