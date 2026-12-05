// Miniaturas guardadas en el celular (Cache Storage). Una foto de Drive no
// cambia, así que su miniatura se guarda una vez y luego sale al instante.
const CACHE = 'fm-miniaturas';
const ruta = (id) => `./__mini/${id}`;

// Devuelve Map id → URL para las que ya están guardadas.
export async function miniaturasGuardadas(ids) {
  const out = new Map();
  if (!('caches' in window)) return out;
  try {
    const c = await caches.open(CACHE);
    await Promise.all(ids.map(async (id) => {
      const r = await c.match(ruta(id));
      if (r) out.set(id, URL.createObjectURL(await r.blob()));
    }));
  } catch { /* sin caché */ }
  return out;
}

export async function guardarMiniatura(id, blob) {
  if (!blob || !('caches' in window)) return;
  try {
    const c = await caches.open(CACHE);
    await c.put(ruta(id), new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } }));
  } catch { }
}
