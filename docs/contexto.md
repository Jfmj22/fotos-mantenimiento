# Contexto del proyecto — Fotos Mantenimiento

> Leer este archivo al empezar un chat nuevo. Actualizarlo en cada cambio.

## ▶ ESTADO ACTUAL Y CÓMO SEGUIR (actualizado 2026-12-06)

> **2026-12-06: `r2-migracion` se unió a `main` y se publicó. La app ya usa Cloudflare (Worker + R2), SIN migrar fotos** (el usuario decidió empezar limpio). Worker con PIN `1234` hasta que lo cambie en Ajustes. Las fotos viejas siguen intactas en Drive. Sigue SIN probarse en navegador. Las funciones `migrarAR2` quedan por si luego quiere pasar las fotos de Drive. Para volver a Drive: revertir el merge en `main`. Lo de abajo sobre `main` = Drive describe el estado anterior.

### Dónde está cada cosa
- **`main`** = la app que el usuario usa hoy (GitHub Pages → `https://jfmj22.github.io/fotos-mantenimiento/`), con **Google Drive + Apps Script**. Funciona.
- **Rama `r2-migracion`** = el paso a **Cloudflare R2**, **a medio terminar y SIN probar en navegador**. No unir a `main` hasta probarlo.

### Migración a Cloudflare R2 (en curso)
**Por qué:** con Drive todo pasa por Apps Script (fotos en base64 +33 %, arranque lento del script, miniaturas y descargas una por una). R2 + Worker = subida/descarga binaria directa y miniaturas por URL (caché del navegador). El usuario activó R2 en su cuenta de Cloudflare (la de AromaVela) con tarjeta, **solo plan gratis** (10 GB). Llegó un cargo de ~352 COP: es la verificación de la tarjeta (se reversa), no un cobro de R2.

**Ya hecho (en Cloudflare, en vivo):**
- Bucket R2 **`fotos-mantenimiento`** (vacío).
- Worker **`fotos-mantenimiento`** publicado en **`https://fotos-mantenimiento.jfmj.workers.dev`** (versión 9), binding `FOTOS` → bucket, variable `DIAS_PAPELERA=30`, secreto `SECRETO` (aleatorio, para firmar tokens), cron diario `0 8 * * *` (3 a. m. Colombia) que vacía la papelera.
- ⚠️ **El Worker arranca con PIN `1234`** (no tiene datos todavía). Al migrar se importan el PIN y ajustes reales con la acción `importarAjustes` (solo funciona una vez).

**Ya hecho (código en la rama `r2-migracion`):**
- `worker/` (wrangler.jsonc, `src/index.js`, `auth.js`, `r2.js`, `acciones.js`). Mismas acciones JSON que el script de Google (`POST /api {accion}`) + `POST /subir?ruta&nombre` (foto binaria), `POST /mini?id`, `GET /foto?id&t`, `GET /mini?id&t`. Login con PIN → **token firmado de 30 días** (cambia la "versión" al cambiar PIN → tokens viejos dejan de servir). Claves en R2: `Periodo/Carpeta/foto.jpg`, miniatura `__mini/<clave>`, carpeta vacía `<ruta>/.carpeta`, ajustes `__ajustes.json`. Papelera = prefijo `Papelera/<ruta original>` con `customMetadata.borrado`. Editar carpeta mueve por tandas de 120 (`pendientes:true` → la app repite con `continuar:true`). El **id de una carpeta es su ruta** (la app la codifica en el hash `#carpeta/<encodeURIComponent(ruta)>`).
- `pruebas/probar-worker.mjs`: 37 pruebas del Worker con `wrangler dev` → **todas pasaron**.
- App adaptada: `js/config.js` (`API_URL`), `js/api.js` (token, `subirFoto`, `urlFoto`, `urlMini`, `bajarFoto`), `js/pin.js` (guarda el token, no el PIN), `sw.js` (subida binaria + miniatura hecha en el SW con OffscreenCanvas), `js/cola.js`, `js/carpeta.js` (miniaturas por URL con respaldo a la foto; visor carga la foto directa), `js/descargar.js` (binario), `js/carpetas.js` (bucle de editar), `js/app.js` (hash codificado, guarda token), `js/ajustes.js` (versión del servidor = 9). Se quitó `js/miniaturas.js`.

**Falta (en este orden):**
1. **Probar la app completa** contra `wrangler dev` (la prueba de navegador quedó interrumpida): login con token, crear carpeta, galería y cámara (subida por SW), miniaturas, visor, compartir, eliminar + Deshacer, papelera/restaurar, editar carpeta (cambia el id/ruta), mover, compañeros, ZIP en PC, omitir repetidas.
2. **Migración Drive → R2** — **código escrito (2026-12-06), sin ejecutar**: al final de `apps-script/Codigo.gs` hay `migrarAjustes()` (copia PIN, PIN de compañeros y botones de equipos con `importarAjustes`; ejecutar UNA vez), `migrarAR2()` (recorre `Fotos Mantenimiento` con carpetas, subcarpetas y compañeros, omite la Papelera; sube cada foto binaria a `/subir` y su miniatura `getThumbnail` a `/mini`; guarda el avance en la propiedad `MIGRACION`; se ejecuta varias veces hasta que el registro diga "TERMINADO"; repetirla es segura porque el Worker omite fotos con mismo nombre y tamaño) y `migrarReiniciar()`. Pasos para el usuario: pegar el script en script.google.com → ejecutar `migrarAjustes` → ejecutar `migrarAR2` hasta "TERMINADO" → revisar el registro (fallos). Después verificar en el bucket que las cantidades coincidan.
3. Unir `r2-migracion` a `main` (con permiso del usuario) y avisarle qué probar.
4. Después: **archivo automático en el PC de Cajamarca** (rclone + Programador de tareas de Windows): fotos con más de 10 días bajan a una carpeta local con la misma estructura y se borran de R2. Con R2 se usan las llaves S3 de R2 (crear token de API de R2 en el panel).

### Para probar el Worker en local
```
cd worker && npx wrangler dev --port 8787        # necesita worker/.dev.vars con SECRETO=algo (no se sube)
node pruebas/probar-worker.mjs                     # en otra terminal
```
Para publicar cambios del Worker: `npx wrangler deploy` desde `worker/` (o por la API de Cloudflare). El secreto `SECRETO` ya está en Cloudflare: no cambiarlo (invalidaría todas las sesiones).

### Otros pendientes abiertos
- **Script de Google v8** (papelera): el usuario reportó "No se pudieron eliminar 7" y no se confirmó la causa (probablemente el script aún no estaba en v8). En `main` ya está el diagnóstico (el aviso muestra el error real y Ajustes muestra la versión). Con R2 esto queda reemplazado.
- Automatizar el script de Google con clasp → deja de ser necesario si se termina R2.
- Avance por equipos y lista fija de sectores: cuando el usuario pase las listas.
- Versión nativa Android con IP local: solo si la sigue necesitando.

### Forma de trabajo con el usuario
- Responder siempre en español, claro y corto (lee desde el celular).
- **Pedir permiso antes de subir a GitHub** (push), publicar o cambiar configuraciones; juntar varios cambios por subida.
- **No probar/simular en navegador salvo que él lo pida**: hacer el cambio, decirle qué probar; él prueba. Avisar antes de tareas que gasten mucho uso y proponer la forma más barata.
- Actualizar este `docs/contexto.md` en el mismo cambio. Al cerrar el día, dejar aquí decisiones, opciones descartadas y pendientes.
- Antes de subir cambios del script de Google: `node pruebas/probar-script.js`.

## Qué es
App web (PWA) de Jhon Faver Mendoza Javela para reemplazar WhatsApp al pasar las fotos de mantenimiento (SOS, CCTV, DAI…) del celular al PC y subir las órdenes de trabajo. Las fotos quedan en su Google Drive, carpeta **Fotos Mantenimiento**, y **se guardan siempre**.

### Organización del trabajo (ciclo de 3 meses)
- 1 mes de **Alturas** (por sectores: cielos abiertos entre túneles, túneles cortos, galerías dentro del túnel; equipos: domos, antenas, CLV, AFL, PMV, altavoces).
- 2 meses de **Suelo** (SOS, subestaciones, galerías, cuartos técnicos): **Suelo 1** hasta la mitad del túnel principal, **Suelo 2** de la mitad en adelante.
- Diciembre 2026 = Alturas, enero 2027 = Suelo 1, febrero 2027 = Suelo 2, y se repite (`CICLO` en `js/config.js`).
- En Drive: `Fotos Mantenimiento / 2026-12 · Alturas / 2026-12-05 Sector`. **Una carpeta por día y sector** (no por equipo, para no perder tiempo en campo). Los sectores se escriben y la app recuerda los últimos (más adelante quizá una lista fija).
- En la cámara hay botones de **equipo** (Domo, PMV, SOS…): si se escoge uno, las fotos se llaman `PMV_foto_HHMMSS_mmm.jpg`. Es opcional. Se **editan en Ajustes → Botones de equipos** (Alturas y Suelo) y se guardan en el script (`guardarConfig`, propiedad `CONFIG`), así salen iguales en todos los equipos y para compañeros. `EQUIPOS` de `js/config.js` es solo el valor inicial.
- Siempre se puede **cambiar de periodo**: aparecen el mes siguiente, el actual y los 3 anteriores aunque no tengan carpetas (para subir lo que faltó).
- **Compañeros:** todo lo que suben queda en la carpeta **"Subidas de compañeros"** (el script lo obliga), como `AAAA-MM-DD Sector (Nombre)`. En la app sale como primer chip "Compañeros · Subidas". Para redirigir: abrir la carpeta → ✔ seleccionar → **Mover** → escoger carpeta destino (o crear una).
- Avance por equipos (cuántos llevo de cuántos): **pendiente**, el usuario no lo pidió por ahora.

### Cómo se usa (v2, organizada por carpetas)
- **Carpetas** (pestaña principal): arriba los **periodos** (el del mes actual escogido), una tarjeta con el periodo (en PC: descargar periodo completo en ZIP con subcarpetas) y la lista de carpetas del periodo. El buscador busca en todos los periodos. Las carpetas sueltas de antes quedan en "Sin periodo". Botón naranja **Nueva carpeta** → **fecha del mantenimiento** (hoy por defecto, no deja fechas futuras; al cambiarla se escoge solo el periodo de ese mes) + periodo + sector → se crea `Periodo/AAAA-MM-DD Sector` (con la fecha escogida) y se abre.
- **Dentro de una carpeta:** grilla de fotos (miniaturas de Drive) y abajo **Galería** y **Cámara**. Lo que se escoge o se toma **se sube solo** a esa carpeta (cola automática con reintentos). En PC además **Descargar todo** (ZIP). Botón ✔ arriba = modo selección para descargar algunas. Tocar una foto abre el visor (alta calidad + descargar).
- **Cámara dentro de la app** (getUserMedia con vista previa liviana 1280×720@30 fps + ImageCapture.takePhoto a resolución completa del sensor, linterna si hay): cada foto se sube sola a la carpeta abierta. Esas fotos **no** quedan en la galería del teléfono.
- **Compartir desde WhatsApp / Galería del teléfono** (con la app instalada): *Compartir → Fotos Mtto* → la app pregunta "¿Dónde guardo N fotos?" (carpeta existente o nueva) y las sube.
- **Ajustes:** cambiar PIN, PIN de compañeros, cerrar sesión.
- **Compañeros** (PIN de compañeros): solo ven una pantalla "Subir fotos" (sector + Galería/Cámara), que sube al periodo del mes actual. No ven carpetas ni descargan.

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
| `index.html` | Vistas: pin, carpetas, carpeta, ajustes, subir (compañeros); hojas (nueva carpeta, elegir carpeta), visor, cámara |
| `css/estilos.css` | Diseño (variables de color, barras, tarjetas, grilla, hojas, cámara). Celular primero; ≥700 px ajusta para PC |
| `js/config.js` | `SCRIPT_URL`, subidas simultáneas (2), reintentos (3) |
| `js/app.js` | Arranque, PIN/rol, rutas por hash (`#carpetas`, `#carpeta/ID`, `#ajustes`), fotos compartidas, recarga al haber versión nueva |
| `js/carpetas.js` | Periodos, lista, buscador, crear carpeta (`crearCarpeta`), recientes, descargar periodo, `elegirCarpeta()` |
| `js/ajustes.js` | Editor de botones de equipos; `cargarConfig()` al entrar |
| `js/periodos.js` | Ciclo Alturas/Suelo 1/Suelo 2: periodo actual, nombres, equipos por tipo |
| `js/carpeta.js` | Vista de una carpeta: grilla, miniaturas por lotes, galería/cámara, selección, ZIP, visor |
| `js/cola.js` | **v3: subida en segundo plano.** Guarda cada foto en IndexedDB y avisa al service worker, que sube (2 a la vez, 3 reintentos), sigue con la app minimizada y, con Background Sync (`subir-fotos`), Chrome lo despierta con internet aunque la app esté cerrada. La página solo recibe mensajes `{tipo:'subida', clave, estado, fileId}`. Miniaturas livianas (360 px con `createImageBitmap`) para que la grilla no se ponga lenta. Si no hay service worker, sube desde la página (respaldo). |
| `js/camara.js` | Cámara en pantalla completa: disparador, linterna, última foto |
| `js/companero.js` | Pantalla de compañeros (solo subir) |
| `js/compartidos.js` | Lee/borra las fotos que dejó el service worker al compartir |
| `js/miniaturas.js` | Miniaturas guardadas en el celular (Cache Storage `fm-miniaturas`, por id de Drive): la 2ª vez salen al instante. El SW no borra esa caché al actualizar |
| `js/compresion.js` | Comprime en el celular antes de subir (lado mayor 2560 px, JPEG 85 %; ~4 MB → ~1 MB). Preferencia por equipo en `localStorage` `fm_calidad` (por defecto comprimida). Pierde datos EXIF |
| `js/db.js` | IndexedDB: guarda las fotos pendientes de subir para retomarlas si la app se cierra |
| `js/descargar.js` | Bajar una foto o varias en ZIP (JSZip por CDN) |
| `js/api.js` | `llamar()`, `llamarConProgreso()` (fetch; **no usar XHR con upload.onprogress**: provoca un preflight OPTIONS que Apps Script no responde y la subida falla), base64 |
| `js/pin.js` | Guarda token y rol (localStorage si "Recordar", si no sessionStorage) + huella del PIN para entrar sin internet (`guardarAcceso` / `verificarAcceso`) |
| `js/iconos.js` | Íconos SVG de línea (estilo Lucide); `<i data-ico="nombre">` en el HTML |
| `js/util.js` | Utilidades: fechas, avisos, hojas, descargas, `enParalelo` |
| `icons/` | Ícono elegido: arco de túnel naranja + cámara blanca sobre azul (`icono.svg`; PNG 192/512 y `icon-maskable-512.png`) |
| `sw.js` / `manifest.json` | (además) **trabajador de subida**: lee `fotos-mtto/pendientes` de IndexedDB, usa el PIN/URL del registro `__ajustes`, base64 por pedazos, borra el registro al subir |
| `apps-script/Codigo.gs` | Servidor en Google (copiar y pegar en script.google.com) |
| `pruebas/probar-script.js` | Prueba todas las acciones de `Codigo.gs` con un Drive simulado: `node pruebas/probar-script.js`. **Correrla antes de subir cualquier cambio del script** |
| `docs/instalacion.md` | Guía de instalación |

## Acciones del script
`ping` (devuelve rol), `subir` (devuelve id) (no duplica: si existe el mismo nombre y tamaño, la omite), `carpetas` (devuelve `periodos` y `carpetas` con `periodo`), `crearCarpeta` (acepta ruta `Periodo/Carpeta`), `editarCarpeta` ({carpetaId, nombre, periodo}: renombra y mueve de periodo; no deja nombres repetidos), `archivos`, `miniatura`, `miniaturas` ({ids, carpetaId}, hasta 40; v6: rápido con Drive API `thumbnailLink` + `UrlFetchApp.fetchAll` en paralelo, respaldo `getThumbnail`; necesita el permiso "conectarse a un servicio externo"), `descargar`, `cambiarPin`, `pinCompaneros` (vacío = desactivar), `moverArchivos` ({ids, destino: ruta}), `eliminarArchivos` ({ids, carpetaId} → mueve a `Papelera/<ruta original>` con la fecha en la descripción; sin carpetaId va a la papelera de Drive), `restaurarArchivos` ({ids, carpetaId de la papelera} → vuelve a la carpeta original, la crea si no existe), `eliminarDefinitivo` ({ids, carpetaId} → papelera de Drive), `leerConfig`, `guardarConfig`. Con PIN de compañeros solo `ping`, `subir` (forzado a "Subidas de compañeros") y `leerConfig`.

## Decisiones
- Almacenamiento: empezó en Google Drive (15 GB gratis, sin tarjeta). Supabase descartado (1 GB). **Se decidió pasar a Cloudflare R2** (más rápido; 10 GB gratis; exige tarjeta, el usuario la puso). Sin tarjeta, Cloudflare solo ofrece KV (1 GB, 1.000 escrituras/día) o D1 (5 GB, filas de 2 MB): descartados.
- Fotos **comprimidas por defecto** (~1 MB) + botón **HD**; con eso 10 GB rinden ~50 días de trabajo, y el archivo automático al PC de Cajamarca (>10 días) libera espacio.
- Nombre de carpeta: texto libre + fecha automática.
- Acceso por IP local: **no** es posible desde una PWA. Por ahora se usa la app LocalSend ("Compartir por enlace"). **Más adelante**, si la app funciona bien, se hará una versión nativa Android con servidor local.
- Las fotos de cámara llamadas `image.jpg` se renombran a `foto_HHMMSS_xxxx.jpg`.
- WhatsApp comprime las fotos enviadas como "foto": pedir a los compañeros que las manden en HD o como documento.
- ZIP con compresión STORE (las fotos ya vienen comprimidas, es más rápido).

## Límites conocidos
- **Al cambiar `Codigo.gs` hay que pegarlo de nuevo en script.google.com e implementar Nueva versión** (la v2 necesita `crearCarpeta` y `miniaturas`; los periodos necesitan las rutas anidadas del script v3; mover, compañeros aparte y botones editables necesitan el v4; eliminar a la papelera, el v5 (papelera de la app con restaurar: v8); miniaturas rápidas, el v6 + ejecutar `instalar` una vez para dar el permiso de UrlFetch; editar carpeta, el v7).
- Hubo un caso de archivos mezclados (HTML nuevo con JS viejo) por la caché HTTP de GitHub Pages (10 min): por eso el SW pide todo con `cache: 'no-cache'` y la app se recarga sola cuando se activa un SW nuevo (salvo si hay subidas pendientes).
- Si Chrome tiene "Sitio de escritorio" activado, la app se ve diminuta; `app.js` lo detecta y muestra un aviso para desactivarlo.
- Apps Script acepta unos 50 MB por petición: sirve para fotos, no para videos largos.
- Drive gratis tiene 15 GB, compartidos con Gmail.
- Si se cambia el script hay que hacer *Administrar implementaciones → Nueva versión* (así no cambia la URL).

## Pendiente / ideas
- [x] `SCRIPT_URL` real puesta en `js/config.js` (2026-12-05).
- [ ] Extras: nota/OT por carpeta, renombrar o borrar carpetas desde la app, ver el espacio de Drive.
- [ ] **Automatizar el script con clasp + GitHub Actions** (acordado para cuando el usuario esté en el PC): activar la API de Apps Script, `npx @google/clasp login`, guardar la llave como secreto del repo, y pasar el ID del script y el ID de la implementación. Mientras tanto el script se actualiza a mano.
- [ ] **Archivo automático** en el PC de **Cajamarca**: fotos con más de 10 días se bajan a una carpeta (misma estructura) y se borran de Drive (rclone programado en Windows). Configurar cuando el usuario esté en ese PC.
- [ ] Avance por equipos (cuando el usuario pase la lista de equipos y sectores).
- [ ] Versión nativa Android con acceso por IP local.

## Historial
- 2026-12-18 — **Aviso "✓ Lista para usar sin internet"** en la pantalla del PIN (`revisarOffline` en `app.js`): verde si el service worker controla la página y tiene guardados `app.js` y el CSS; si no, dice que la abra con internet una o dos veces. Motivo: el usuario probó sin internet sin haberla abierto antes con internet tras la actualización. `sw.js` v29. Sin probar en el celular.
- 2026-12-18 — **Arreglo 2: la app se veía sin diseño ~15 s con red colgada.** Probado en un navegador de prueba con una red que no responde: el SW v27 esperaba 3 s por cada archivo (se piden en cadena) y la página salía sin CSS ni JS (la captura del usuario: bloques apilados, ícono roto, PIN que no hacía nada). Ahora `sw.js` (v28) responde **al instante con la copia guardada** y baja la versión nueva en segundo plano: **los cambios se ven en la 2.ª apertura** y hay que **subir el número de `CACHE` en cada cambio de la app**. Sin copia guardada usa la red.
- 2026-12-07 — **Eliminar carpeta** (botón papelera en la barra de la carpeta, junto a editar; pide confirmación). Mueve todas las fotos a la Papelera (30 días, restaurables) con `eliminarArchivos` en lotes de 15 y luego quita la carpeta vacía con `eliminarDefinitivo` sin ids (el Worker borra la marca `.carpeta` si no quedan fotos): **no hizo falta cambiar el Worker**. No se puede con fotos subiéndose ni dentro de la Papelera. Necesita internet. Sin probar.
- 2026-12-07 — **Arreglo: no abría sin señal en el túnel.** Causa: sin señal el celular no siempre falla rápido, la conexión se queda colgada, y (1) el `<script>` de JSZip (CDN, `defer`) en `index.html` frenaba el arranque de `app.js`, y (2) el service worker esperaba a la red antes de usar su copia. Ahora JSZip se carga solo al descargar varias fotos (`cargarJSZip` en `descargar.js`) y `sw.js` (v24) usa la copia guardada si la red no responde en 3 s (la descarga sigue y actualiza la copia). Sin probar. Recordar: la app se abre sin señal solo si antes se abrió con internet después de esta versión (hay que abrirla 2 veces con internet para que el SW nuevo quede activo).
- 2026-12-06 — **Eliminar: desaparecen al instante con marca roja.** Las fotos eliminadas salen de la lista de inmediato (el borrado en el servidor sigue por detrás en lotes de 15; si falla, vuelven con aviso, y hay Deshacer). Durante ~0,4 s cada miniatura muestra un círculo rojo con papelera en la esquina superior derecha, se atenúa y se quita del DOM (`quitarDeGrilla` en `carpeta.js`, `.foto.borrando` / `.foto-borrando` en el CSS) **sin redibujar toda la grilla** (antes `pintar()` rehacía todo el HTML y las miniaturas recargaban, lo que se sentía como que no desaparecían de una vez). Se descartó dejarlas en pantalla hasta que el servidor confirme. Sin probar.
- 2026-12-06 — **Orden por fecha de mantenimiento**: botón sobre la lista de carpetas que alterna "↑ más antiguas primero" (por defecto) y "↓ más recientes primero"; se recuerda en el aparato (`fm_orden_fecha`). `sw.js` v26. Sin probar.
- 2026-12-06 — **Chulito "órdenes subidas"** (para marcar que ya subiste las órdenes de esa carpeta a am.winsoftware.com.co). Cuadro a la derecha de cada carpeta en la lista (verde con ✔ al marcar; el ícono se pone verde y dice "· órdenes subidas") y botón ✔ en la barra de la carpeta abierta. **Se guarda solo en el aparato** (`localStorage` `fm_subidas`, lista de ids/rutas), NO en el servidor: no hay que publicar el Worker. Decisión del usuario (primero se hizo en el Worker v10 y se descartó). Límite: cada aparato (PC/celular) tiene su propio chulito y se pierde si se borran los datos del navegador. Al editar la carpeta (cambia la ruta) el chulito se mueve (`moverSubida`). No sale en la papelera ni en "elegir carpeta". Funciona sin internet. `sw.js` v25. Sin probar.
- 2026-12-06 — **Papelera roja en cada miniatura al eliminar**: las fotos que se están eliminando se quedan en la grilla, atenuadas y con un círculo rojo con papelera en la esquina superior derecha de la miniatura, y salen de la grilla cuando el servidor confirma cada lote (`borrandoIds` en `carpeta.js`, `.foto-borrando` en el CSS). Si un lote falla, la foto vuelve a verse normal con el aviso del error. Mientras se borra, no se pueden abrir ni seleccionar. Antes desaparecían al instante. Sin probar.
- 2026-12-06 — **Cámara y protección de fotos.** Vista previa de la cámara en 4:3 (1280×960) con `object-fit: contain` y zoom al mínimo si el celular lo permite: antes era 16:9 recortado y se veía más cerca que la cámara del celular (la foto guardada ya salía igual que la nativa, solo era la vista previa). Protección: `cola.js` pide `navigator.storage.persist()` y avisa si no se pudo guardar una foto en el celular (`guardarPendiente` devuelve false). Sin probar.
- 2026-12-06 — **Funciona sin internet** (túneles / zonas sin señal; sin probar en navegador, sin subir a GitHub aún). Antes: sin internet la pantalla del PIN decía "Sin conexión" y no dejaba entrar. Ahora: (1) **Entrar sin internet**: al entrar con internet, `pin.js` guarda en `localStorage` (`fm_offline`) una huella SHA-256 con sal del PIN + el token, por rol (admin / compañero); sin internet `app.js` compara el PIN escrito con esa huella y entra con ese token. La **primera vez** hay que entrar con internet; el PIN nuevo (Ajustes) actualiza la huella. (2) **Lista de carpetas guardada** (`fm_lista_carpetas`): sin internet `carpetas.js` muestra la última lista (aviso "Sin internet…"). (3) **Crear carpeta sin internet**: se anota en el equipo (`local: true`) y el servidor la crea con la primera foto (el id es la ruta); se conserva en la lista hasta que exista en el servidor. (4) **Abrir una carpeta sin internet**: no se ven las fotos de la nube pero sí se puede tomar/escoger fotos (`carpeta.js`, `sinRed`). (5) Las fotos se guardan en IndexedDB y el service worker las sube solas al volver la señal (evento `online`, Background Sync; si quedan fotos al terminar, el `sync` falla a propósito para que Chrome reintente). (6) Si no hay red, la barra dice "Sin internet: N fotos esperan señal" en vez de "no se subieron" (`resumen().sinRed` en `cola.js`; también en `companero.js`). `sw.js` v23. Límite: no se ve el contenido de carpetas ni miniaturas viejas sin internet; no se pueden eliminar/mover/editar sin internet. Al cerrar sesión la huella queda (hace falta el PIN para usarla).
- 2026-12-06 — **Cambio a Cloudflare en vivo**: `main` = app con Worker/R2, sin copiar fotos. Pendiente: que el usuario pruebe y cambie el PIN.
- 2026-12-06 — Respuesta a "¿ya cambió todo a Cloudflare?": **no**; `main` (Drive) sigue siendo lo que usa la app, el bucket está vacío y `r2-migracion` sin unir ni probar en navegador. Se escribió el código de migración Drive → R2 (`migrarAjustes`, `migrarAR2`, `migrarReiniciar` en `Codigo.gs`); no se ejecutó ni se probó contra el Worker.
- 2026-12-05 (noche) — **Inicio de la migración a Cloudflare R2**: bucket y Worker publicados; código en la rama `r2-migracion` (ver arriba). `main` sigue con Drive.
- 2026-12-05 — Diagnóstico: los avisos de eliminar/restaurar muestran el error real del script, y Ajustes muestra la versión del script conectado (`VERSION_SCRIPT` en `js/ajustes.js`, subirla cuando cambie `Codigo.gs`). Caso: "No se pudieron eliminar 7" en el celular.
- 2026-12-05 — El chip Papelera se muestra siempre (antes solo si tenía fotos).
- 2026-12-05 — **No repetir fotos**: al escoger de la galería o compartir, se omiten las que ya están en esa carpeta (por nombre, también con la extensión .jpg de las comprimidas) y se avisa "Subiendo N · M ya estaban". Además el script ya omitía misma foto (nombre + tamaño). Caso real: de 88 fotos llegaron 79.
- 2026-12-05 — **Papelera de la app** (carpeta `Papelera` con la estructura original; chip "Eliminadas · Papelera"; dentro: Restaurar todo / Borrar todo y en selección Restaurar, Descargar, Borrar definitivo; se vacía sola a los 30 días: `purgarPapelera_` corre como máximo cada 12 h al listar). **Eliminar al instante**: las fotos salen de la grilla de una vez, se borran por detrás en lotes de 15 (3 a la vez), vuelven si fallan, y hay **Deshacer** en el aviso. Script v8.
- 2026-12-05 — **Fotos comprimidas por defecto** (Ajustes → Calidad: Comprimidas/Originales) y **botón HD** en la cámara (fotos siguientes en calidad original; se apaga al cerrar la cámara). La compresión se hace una por una antes de guardar en IndexedDB. Se decidió seguir con Google Drive (no Cloudflare R2 por ahora: R2 exige tarjeta). Pendiente: archivo automático >10 días al PC de Cajamarca con rclone.
- 2026-12-05 — **Editar carpeta** (✏️ en la carpeta: fecha del mantenimiento y sector; si cambia el mes pasa a ese periodo; sirve para pasar carpetas de compañeros a su periodo; no deja editar con fotos subiendo). **Orden cronológico** de carpetas por la fecha del nombre, de la más antigua a la más reciente. Script v7.
- 2026-12-05 — Arreglo: nombres de carpeta largos ensanchaban la página (grid sin `minmax(0,1fr)`); ahora bajan a 2 líneas con … y la página nunca es más ancha que la pantalla.
- 2026-12-05 — **Arreglo urgente del script**: al cambiar `miniaturas_` se borraron por error `moverArchivos_`, `eliminarArchivos_`, `leerConfig_` y `guardarConfig_` (el script fallaba en todo). Restauradas y agregada `pruebas/probar-script.js`.
- 2026-12-05 — **Miniaturas rápidas**: guardadas en el celular, lotes de 20 con 3 en paralelo, y script v6 con `fetchAll`. Las miniaturas son de baja calidad solo para la grilla; descargar/visor usan la foto original.
- 2026-12-05 — **Subidas en segundo plano** desde el service worker + Background Sync; miniaturas livianas; avisos agrupados por cuadro. Probado: pantalla fluida (cuadros de ~17 ms) y las fotos terminaron de subir con la app cerrada.
- 2026-12-05 — Fecha del mantenimiento al crear carpeta (`periodoDeFecha` en `periodos.js`).
- 2026-12-05 — **Selección tipo galería**: mantener presionada una foto (450 ms) entra a seleccionar; arriba "N seleccionadas" con ✕ y marcar todas; abajo Compartir / Mover / Descargar / Eliminar. **Compartir** (Web Share API): baja las fotos y abre una hoja con botón Compartir (el celular exige un toque reciente); en PC sin compartir, descarga. También Compartir en el visor. No requiere cambiar el script.
- 2026-12-05 — **Eliminar fotos** (selección → 🗑 o desde el visor; a la papelera de Drive; si el script es viejo, se mueven a la carpeta "Papelera"). **Cola persistente**: lo que falta por subir se guarda en el celular y se retoma al abrir. Arreglo: las fotos de Drive no se podían seleccionar/mover porque el `tipo` (mime) pisaba `tipo: 'drive'`. Script v5.
- 2026-12-05 — Ícono nuevo (túnel + cámara), también en la pantalla del PIN.
- 2026-12-05 — Cámara más fluida: vista previa 1280×720 a 30 fps; la foto se toma con `takePhoto()` a la resolución máxima del sensor (`getPhotoCapabilities`).
- 2026-12-05 — Cambiar de periodo (meses cercanos siempre visibles), botones de equipos editables en Ajustes (guardados en el script), subidas de compañeros en carpeta aparte con su nombre, **Mover** fotos entre carpetas. Script v4.
- 2026-12-05 — **Periodos** Alturas / Suelo 1 / Suelo 2 (carpetas `Periodo/Día Sector`), botones de equipo en la cámara, descargar periodo completo. Script v3: rutas anidadas (`carpetaRuta_`), `rutaDe_`, `dentroDeRaiz_` hasta 4 niveles.
- 2026-12-05 — **v2: rediseño por carpetas** (pestaña Carpetas, vista de carpeta con subida automática, íconos SVG, diseño más profesional), crearCarpeta y miniaturas por lote en el script, arreglo de caché.
- 2026-12-05 — Arreglo: las subidas fallaban en Google por el preflight de XHR; ahora usan fetch. Cámara dentro de la app con subida automática. Se quitó "Otra app".
- 2026-12-05 — Diseño tipo app en celular (menú abajo, todo más grande) y aviso de "Sitio de escritorio".
- 2026-12-05 — Botón "Otra app" (Galería del teléfono) y consejo de compartir desde la Galería.
- 2026-12-05 — v1: además, compartir desde WhatsApp, carpeta existente y PIN de compañeros (solo subir).
- 2026-12-05 — v1 base: subir (cola, reintentos, recientes, cámara), descargar (ZIP/sueltas, miniaturas, buscador), PIN con bloqueo, PWA.
