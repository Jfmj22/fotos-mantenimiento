# Contexto del proyecto — Fotos Mantenimiento

> Leer este archivo al empezar un chat nuevo. Actualizarlo en cada cambio.

## Qué es
App web (PWA) de Jhon Faver Mendoza Javela para reemplazar WhatsApp al pasar las fotos de mantenimiento (grupos de equipos como SOS 1, CCTV, DAI…) del celular al PC y subir las órdenes de trabajo.

- **Celular:** se escribe el nombre del grupo, se escogen fotos (galería o cámara) y se suben en **calidad original** a Google Drive, en la carpeta `AAAA-MM-DD Nombre del grupo`.
- **Cualquier PC:** se abre un enlace, se pone el PIN y se descargan las fotos (ZIP o sueltas) sin entrar a Google.
- Las fotos **se guardan siempre** (no se borran solas).
- Botones para escoger fotos: **Galería** (selector de fotos de Android) y **📸 Cámara**: cámara **dentro de la app** (getUserMedia + ImageCapture a resolución completa, linterna si el celular la tiene). Cada foto que se toma se sube sola a la carpeta escogida. Esas fotos **no** quedan en la galería del teléfono, solo en Drive. Si el navegador no deja usar la cámara, se usa el input `capture` de respaldo.
- Para fotos que ya están en el celular (muchas, por día): Galería del teléfono → marcar → *Compartir → Fotos Mtto*. El botón "Otra app" se probó y se quitó: en el Xiaomi del usuario no abría la Galería.
- Se puede subir a una **carpeta nueva** (fecha + nombre) o a una **carpeta existente** (lista con buscador).
- **Compartir desde WhatsApp:** con la app instalada (Android/Chrome), *Compartir → Fotos Mtto* abre la app con las fotos en la cola (Web Share Target).
- **Compañeros:** con un PIN de compañeros (opcional, se configura en Ajustes) solo pueden **subir**; no ven Descargar, Ajustes ni carpetas existentes.

## Arquitectura
- **Frontend:** HTML + CSS + JavaScript (módulos ES), sin frameworks ni compilación. Se publica en GitHub Pages: `https://jfmj22.github.io/fotos-mantenimiento/`
- **Backend:** Google Apps Script (`apps-script/Codigo.gs`), implementado como *aplicación web* ("Ejecutar como: Yo", "Cualquier usuario"). Guarda en la carpeta de Drive **Fotos Mantenimiento**.
- **Comunicación:** `POST` con `Content-Type: text/plain` (evita el preflight CORS), cuerpo JSON `{accion, pin, ...}`. Las fotos van en base64.
- **PIN:** se guarda en las *Script Properties* (`PIN` = admin, `PIN_COMPANEROS` = solo subir). Si no existe `PIN`, usa `PIN_INICIAL`. Bloqueo de 10 min tras 5 fallos (CacheService). `ping` devuelve el `rol` (`admin` | `companero`); el script rechaza con compañeros todo lo que no sea `ping`/`subir`.
- **Compartir (share target):** `manifest.json` → `share_target` (POST multipart a `./compartir`, campo `fotos`). `sw.js` lo intercepta, guarda las fotos en la caché `fm-compartidos` y redirige a `./#subir`; `subir.js → recibirCompartidos()` las pasa a la cola.
- **Seguridad:** el script solo lee carpetas y fotos que estén dentro de la carpeta principal (`dentroDeRaiz_`).

## Archivos
| Archivo | Para qué |
|---|---|
| `index.html` | Estructura: vistas PIN, Subir, Descargar, Ajustes |
| `css/estilos.css` | Estilos. En celular (≤700 px): menú inferior con íconos, botones grandes, botones de subir fijos |
| `js/config.js` | `SCRIPT_URL`, subidas simultáneas (2), reintentos (3) |
| `js/app.js` | Arranque, PIN y rol, menú, vistas, PIN de compañeros, fotos compartidas |
| `js/api.js` | `llamar()`, `llamarConProgreso()` (fetch; **no usar XHR con upload.onprogress**: provoca un preflight OPTIONS que Apps Script no responde y la subida falla), base64 |
| `js/pin.js` | Guarda PIN y rol (localStorage si "Recordar", si no sessionStorage) |
| `js/util.js` | Utilidades: fecha, avisos, descarga de blobs, `enParalelo` |
| `js/subir.js` | Carpeta nueva/existente, cola, reintentos, recientes, wake lock, `recibirCompartidos()` |
| `js/camara.js` | Cámara en pantalla completa: disparador, linterna, miniatura de la última foto |
| `js/descargar.js` | Lista de carpetas, miniaturas, descarga ZIP (JSZip por CDN) |
| `sw.js` / `manifest.json` / `icons/` | PWA (instalable, primero la red) y recepción de fotos compartidas |
| `apps-script/Codigo.gs` | Servidor en Google (copiar y pegar en script.google.com) |
| `docs/instalacion.md` | Guía paso a paso de instalación |

## Acciones del script
`ping` (devuelve rol), `subir` (no duplica: si existe el mismo nombre y tamaño, la omite), `carpetas`, `archivos`, `miniatura`, `descargar`, `cambiarPin`, `pinCompaneros` (vacío = desactivar).

## Decisiones
- Almacenamiento: Google Drive (descartados Cloudflare R2 y Supabase).
- Nombre de carpeta: texto libre + fecha automática.
- Acceso por IP local: **no** es posible desde una PWA. Por ahora se usa la app LocalSend ("Compartir por enlace"). **Más adelante**, si la app funciona bien, se hará una versión nativa Android con servidor local.
- Las fotos de cámara llamadas `image.jpg` se renombran a `foto_HHMMSS_xxxx.jpg`.
- WhatsApp comprime las fotos enviadas como "foto": pedir a los compañeros que las manden en HD o como documento.
- ZIP con compresión STORE (las fotos ya vienen comprimidas, es más rápido).

## Límites conocidos
- Si Chrome tiene "Sitio de escritorio" activado, la app se ve diminuta; `app.js` lo detecta y muestra un aviso para desactivarlo.
- Apps Script acepta unos 50 MB por petición: sirve para fotos, no para videos largos.
- Drive gratis tiene 15 GB, compartidos con Gmail.
- Si se cambia el script hay que hacer *Administrar implementaciones → Nueva versión* (así no cambia la URL).

## Pendiente / ideas
- [x] `SCRIPT_URL` real puesta en `js/config.js` (2026-12-05).
- [ ] Extras: nota/OT por carpeta, renombrar o borrar carpetas desde la app, ver el espacio de Drive.
- [ ] Versión nativa Android con acceso por IP local.

## Historial
- 2026-12-05 — Arreglo: las subidas fallaban en Google por el preflight de XHR; ahora usan fetch. Cámara dentro de la app con subida automática. Se quitó "Otra app".
- 2026-12-05 — Diseño tipo app en celular (menú abajo, todo más grande) y aviso de "Sitio de escritorio".
- 2026-12-05 — Botón "Otra app" (Galería del teléfono) y consejo de compartir desde la Galería.
- 2026-12-05 — v1: además, compartir desde WhatsApp, carpeta existente y PIN de compañeros (solo subir).
- 2026-12-05 — v1 base: subir (cola, reintentos, recientes, cámara), descargar (ZIP/sueltas, miniaturas, buscador), PIN con bloqueo, PWA.
