# Instalación paso a paso

Hay que hacer esto **una sola vez**. Se puede hacer desde el celular, pero es más cómodo desde un PC.

## 1. Crear el script de Google (conecta la app con tu Drive)

1. Entra a <https://script.google.com> con la cuenta de Google donde quieres guardar las fotos.
2. Toca **Nuevo proyecto** y cámbiale el nombre a `Fotos Mantenimiento` (arriba a la izquierda).
3. Borra todo lo que trae el archivo `Código.gs` y pega el contenido de [`apps-script/Codigo.gs`](../apps-script/Codigo.gs).
4. En la línea `const PIN_INICIAL = '1234';` cambia `1234` por tu PIN (de 4 a 8 números).
5. Guarda con el ícono 💾.
6. Arriba, en el selector de funciones, escoge **instalar** y dale **Ejecutar**.
   - Google te pide permisos: **Revisar permisos** → tu cuenta.
   - Aparece "Google no ha verificado esta aplicación". Es normal porque el script es tuyo: **Configuración avanzada** → **Ir a Fotos Mantenimiento (no seguro)** → **Permitir**.
   - En tu Drive aparece la carpeta **Fotos Mantenimiento**.

## 2. Publicar el script como aplicación web

1. Arriba a la derecha: **Implementar** → **Nueva implementación**.
2. En el engranaje ⚙️, escoge **Aplicación web**.
3. Configura:
   - **Ejecutar como:** Yo
   - **Quién tiene acceso:** Cualquier usuario
4. Dale **Implementar** y copia la **URL de la aplicación web** (termina en `/exec`).

> "Cualquier usuario" significa que la app puede conectarse sin pedir una cuenta de Google. Las fotos siguen protegidas con tu PIN, y después de 5 intentos fallidos se bloquea 10 minutos.

## 3. Poner la URL en la app

Pásale la URL a Claude para que la ponga en `js/config.js`, o edítala tú en GitHub:

```js
export const SCRIPT_URL = 'https://script.google.com/macros/s/XXXX/exec';
```

## 4. Activar GitHub Pages

En el repositorio: **Settings** → **Pages** → *Branch*: `main`, carpeta `/ (root)` → **Save**.

Después de 1 o 2 minutos la app queda en:
**https://jfmj22.github.io/fotos-mantenimiento/**

## 5. Usarla

- **Celular:** abre el enlace en Chrome → menú ⋮ → **Agregar a pantalla principal**. Ingresa el PIN y marca "Recordar en este equipo".
- **Cualquier PC:** abre `jfmj22.github.io/fotos-mantenimiento/#descargar`, pon el PIN **sin** marcar "Recordar" y, al terminar, toca **Cerrar sesión**.
- **Tus PC (opcional):** instala **Google Drive para escritorio**. La carpeta *Fotos Mantenimiento* aparece en el explorador de Windows y se sincroniza sola.

## Recibir fotos desde WhatsApp

1. Instala la app en el celular (paso 5, *Agregar a pantalla principal*).
2. En WhatsApp mantén presionadas las fotos → **Compartir** (ícono ↗) → **Fotos Mtto**.
3. La app se abre con las fotos en la cola: escoge *Carpeta nueva* o *Carpeta existente* y toca **Subir fotos**.

> Si Fotos Mtto no aparece al compartir, abre la app una vez, ciérrala y vuelve a intentar. Solo funciona con la app instalada.
> Para que lleguen en calidad original, pide a tus compañeros que las envíen **en HD** o **como documento**.

## Compañeros (solo subir)

1. En **Ajustes → PIN de compañeros**, pon un PIN distinto al tuyo y dale **Guardar**.
2. Compárteles el enlace de la app y ese PIN. Ellos solo ven la pantalla **Subir**.
3. Para quitarles el acceso, cambia ese PIN o déjalo vacío y guarda.

## Si cambias el script después

1. Copia de nuevo todo `apps-script/Codigo.gs` y pégalo en tu proyecto de script.google.com (reemplazando todo). Si nunca cambiaste el PIN desde la app, revisa `PIN_INICIAL`.
2. Guarda 💾.
3. Sigue con lo de abajo para publicar la nueva versión.


**Implementar** → **Administrar implementaciones** → ✏️ → *Versión*: **Nueva versión** → **Implementar**.
Así la URL sigue siendo la misma. (Si haces "Nueva implementación", cambia la URL.)

## Espacio

Google Drive gratis trae 15 GB, compartidos con Gmail y Google Fotos. Con unos 150 MB de fotos al día, alcanza para unos 3 meses. Puedes revisar el espacio en <https://one.google.com/storage>.
