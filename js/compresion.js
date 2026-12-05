// Compresión de fotos en el celular antes de subir: el lado más largo queda
// en 2560 px y JPEG al 85 %. Una foto de ~4 MB queda en ~1 MB: sube unas 4
// veces más rápido y ocupa 4 veces menos en Drive. Se ve bien para las
// órdenes de trabajo (se leen placas y letreros).
// Nota: la foto comprimida no guarda los datos EXIF (GPS, modelo de cámara).

const LADO_MAX = 2560;
const CALIDAD = 0.85;
const CLAVE = 'fm_calidad';   // 'comprimida' (por defecto) | 'original'

export function calidadGuardada() {
  try { return localStorage.getItem(CLAVE) === 'original' ? 'original' : 'comprimida'; } catch { return 'comprimida'; }
}

export function guardarCalidad(valor) {
  try { localStorage.setItem(CLAVE, valor === 'original' ? 'original' : 'comprimida'); } catch { }
}

// Devuelve un File comprimido, o el mismo si no vale la pena (ya es pequeño
// o el resultado salió más pesado).
export async function comprimir(archivo) {
  try {
    const bmp = await createImageBitmap(archivo);   // ya viene derecha (orientación EXIF aplicada)
    const escala = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
    const ancho = Math.round(bmp.width * escala);
    const alto = Math.round(bmp.height * escala);
    let blob;
    if ('OffscreenCanvas' in window) {
      const lienzo = new OffscreenCanvas(ancho, alto);
      lienzo.getContext('2d').drawImage(bmp, 0, 0, ancho, alto);
      blob = await lienzo.convertToBlob({ type: 'image/jpeg', quality: CALIDAD });
    } else {
      const lienzo = document.createElement('canvas');
      lienzo.width = ancho; lienzo.height = alto;
      lienzo.getContext('2d').drawImage(bmp, 0, 0, ancho, alto);
      blob = await new Promise((r) => lienzo.toBlob(r, 'image/jpeg', CALIDAD));
    }
    bmp.close?.();
    if (!blob || blob.size >= archivo.size) return archivo;
    const nombre = (archivo.name || 'foto').replace(/\.\w+$/, '') + '.jpg';
    return new File([blob], nombre, { type: 'image/jpeg', lastModified: archivo.lastModified || Date.now() });
  } catch {
    return archivo;   // si algo falla, se sube la original
  }
}
