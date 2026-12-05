# Contexto del proyecto — Fotos Mantenimiento

> Leer este archivo al empezar un chat nuevo. Actualizarlo en cada cambio.

## Qué es
App web (PWA) de Jhon Faver Mendoza Javela para reemplazar WhatsApp al pasar las fotos de mantenimiento (grupos de equipos como SOS 1, CCTV, DAI…) del celular al PC y subir las órdenes de trabajo.

- **Celular:** se escribe el nombre del grupo, se escogen fotos (galería o cámara) y se suben en **calidad original** a Google Drive, en la carpeta `AAAA-MM-DD Nombre del grupo`.
- **Cualquier PC:** se abre un enlace, se pone el PIN y se descargan las fotos (ZIP o sueltas) sin entrar a Google.
- Las fotos **se guardan siempre** (no se borran solas).

## Arquitectura
- **Frontend:** HTML + CSS + JavaScript (módulos ES), sin frameworks ni compilación. Se publica en GitHub Pages: `https://jfmj22.github.io/fotos-mantenimiento/`
- **Backend:** Google Apps Script (`apps-script/Codigo.gs`), implementado como *aplicación web* ("Ejecutar como: Yo", "Cualquier usuario"). Guarda en la carpeta de Drive **Fotos Mantenimiento**.
- **Comunicación:** `POST` con `Content-Type: text/plain` (evita el preflight CORS), cuerpo JSON `{accion, pin, ...}`. Las fotos van en base64.
- **PIN:** se guarda en las *Script Properties* (`PIN`). Si no existe, usa `PIN_INICIAL`. Bloqueo de 10 min tras 5 fallos (CacheService).
- **Seguridad:** el script solo lee carpetas y fotos que estén dentro de la carpeta principal (`dentroDeRaiz_`).

## Archivos
| Archivo | Para qué |
|---|---|
| `index.html` | Estructura: vistas PIN, Subir, Descargar, Ajustes |
| `css/estilos.css` | Estilos (mobile-first) |
| `js/config.js` | `SCRIPT_URL`, subidas simultáneas (2), reintentos (3) |
| `js/app.js` | Arranque, PIN, menú y vistas (#subir, #descargar, #ajustes) |
| `js/api.js` | `llamar()`, `llamarConProgreso()` (XHR con progreso), base64 |
| `js/pin.js` | Guarda el PIN (localStorage si "Recordar", si no sessionStorage) |
| `js/util.js` | Utilidades: fecha, avisos, descarga de blobs, `enParalelo` |
| `js/subir.js` | Cola de subida, reintentos, nombres recientes, wake lock |
| `js/descargar.js` | Lista de carpetas, miniaturas, descarga ZIP (JSZip por CDN) |
| `sw.js` / `manifest.json` / `icons/` | PWA (instalable, primero la red) |
| `apps-script/Codigo.gs` | Servidor en Google (copiar y pegar en script.google.com) |
| `docs/instalacion.md` | Guía paso a paso de instalación |

## Acciones del script
`ping`, `subir` (no duplica: si existe el mismo nombre y tamaño, la omite), `carpetas`, `archivos`, `miniatura`, `descargar`, `cambiarPin`.

## Decisiones
- Almacenamiento: Google Drive (descartados Cloudflare R2 y Supabase).
- Nombre de carpeta: texto libre + fecha automática.
- Acceso por IP local: **no** es posible desde una PWA. Por ahora se usa la app LocalSend ("Compartir por enlace"). **Más adelante**, si la app funciona bien, se hará una versión nativa Android con servidor local.
- Las fotos de cámara llamadas `image.jpg` se renombran a `foto_HHMMSS_xxxx.jpg`.
- ZIP con compresión STORE (las fotos ya vienen comprimidas, es más rápido).

## Límites conocidos
- Apps Script acepta unos 50 MB por petición: sirve para fotos, no para videos largos.
- Drive gratis tiene 15 GB, compartidos con Gmail.
- Si se cambia el script hay que hacer *Administrar implementaciones → Nueva versión* (así no cambia la URL).

## Pendiente / ideas
- [ ] Poner la `SCRIPT_URL` real en `js/config.js`.
- [ ] Extras: nota/OT por carpeta, renombrar o borrar carpetas desde la app, ver el espacio de Drive.
- [ ] Versión nativa Android con acceso por IP local.

## Historial
- 2026-12-05 — v1: subir (cola, reintentos, recientes, cámara), descargar (ZIP/sueltas, miniaturas, buscador), PIN con bloqueo, PWA.
