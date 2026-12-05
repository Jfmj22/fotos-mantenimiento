// Funciones pequeñas compartidas.
export const $ = (sel) => document.querySelector(sel);

const p2 = (n) => String(n).padStart(2, '0');

export function fechaHoy() {
  const d = new Date();
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

// "2026-12-05 SOS 1 túnel" → { titulo: "SOS 1 túnel", fecha: "vie, 5 dic 2026" }
// Si viene una ruta "Periodo/Carpeta" se usa solo la última parte.
export function partirNombre(ruta) {
  const nombre = String(ruta || '').split('/').pop();
  const m = /^(\d{4})-(\d{2})-(\d{2})\s+(.*)$/.exec(nombre);
  if (!m) return { titulo: nombre, fecha: '' };
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  const fecha = d.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return { titulo: m[4], fecha };
}

export function tamanoLegible(bytes) {
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

export function escapar(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let temporizador;
// accion (opcional): { texto: 'Deshacer', fn: () => {...} } = botón en el aviso.
export function aviso(texto, ms = 3000, accion = null) {
  const el = $('#aviso');
  el.textContent = texto;
  if (accion) {
    const b = document.createElement('button');
    b.className = 'aviso-accion';
    b.textContent = accion.texto;
    b.onclick = () => { el.classList.add('oculto'); accion.fn(); };
    el.appendChild(b);
  }
  el.classList.remove('oculto');
  clearTimeout(temporizador);
  temporizador = setTimeout(() => el.classList.add('oculto'), ms);
}

export function descargarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Ejecuta tareas asíncronas con un máximo de N al mismo tiempo.
export async function enParalelo(items, n, tarea) {
  let i = 0;
  const trabajadores = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      await tarea(item);
    }
  });
  await Promise.all(trabajadores);
}

// Ventanas emergentes (hojas inferiores en celular).
export function abrirModal(id) { $(id).classList.remove('oculto'); document.body.classList.add('con-modal'); }
export function cerrarModal(id) { $(id).classList.add('oculto'); document.body.classList.remove('con-modal'); }
