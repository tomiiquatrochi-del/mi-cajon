# Mi Cajón — guía para Claude

App personal para llevar el control del efectivo de una caja (pesos y dólares). Este repositorio es la **única versión vigente** de la app.

## Qué es cada cosa (para no confundirse)

- **La app real:** este repositorio, publicado con GitHub Pages en https://tomiiquatrochi-del.github.io/mi-cajon/ (rama `main`, carpeta raíz). Todo cambio se hace acá.
- **La base de datos:** proyecto de Firebase `mi-cajon-e593f` (Authentication + Firestore). Se administra en console.firebase.google.com; Claude no tiene acceso a esa consola.
- **Versión vieja, obsoleta:** un artifact de Claude llamado "Mi Cajón" (claude.ai/artifact/CaTcKDTUtAU3fEnfybkzXx). Fue el prototipo y solo tiene datos de prueba. **No modificarlo ni tomarlo como referencia**; si el usuario pide "cambios en la app", se refiere a este repositorio.

## Cómo está hecha

- Archivos estáticos, **sin paso de compilación** ni dependencias instaladas: `index.html`, `styles.css`, `app.js`.
- `firebase-config.js`: configuración pública del proyecto de Firebase (no es secreta). Si `apiKey` queda vacío, la app corre en "modo de prueba" con `localStorage`.
- `firestore.rules`: reglas de seguridad. **No se despliegan solas**: si cambian, el usuario tiene que pegarlas en Firebase → Firestore → Reglas → Publicar.
- `sw.js`: service worker para uso sin conexión. `manifest.webmanifest` e `icons/`: instalación como app.
- SDK de Firebase cargado por `import()` desde `www.gstatic.com/firebasejs/10.12.2/`.

- Cotización del dólar blue: se consulta desde el navegador a `dolarapi.com` y, si falla, a `api.bluelytics.com.ar` (gratis, sin clave). La última cotización se guarda en `localStorage`.

## Modelo de datos

Firestore: `users/{uid}/meses/{AAAA-MM}` → `{ items: { <id>: movimiento } }`.

Movimiento: `t` (`"in"` | `"out"`), `m` (`"ARS"` | `"USD"`), `a` (monto, número positivo), `n` (nota), `c` (categoría), `ts` (milisegundos), `aj` (1 si es un ajuste por conteo de caja).

- Se escribe con `setDoc(..., {merge:true})`; borrar es `deleteField()` sobre el id.
- Las sumas se hacen en centavos enteros.
- Los ajustes (`aj`) cambian el saldo pero **no** cuentan como ingreso ni gasto en los resúmenes.
- "Buscar en el mes" filtra los movimientos por nota, categoría o vehículo y suma lo gastado/cobrado (ej: limpieza).
- "Ventas por vehículo": `vehiculoDe()` en `app.js` reconoce marca y modelo en la nota/categoría de los ingresos con las listas `VEH_MARCAS` y `VEH_MODELOS` (para sumar un modelo nuevo, agregarlo ahí). No se guarda nada extra en Firestore.

## Al hacer cambios

1. Editar los archivos y probar en local: `python3 -m http.server` dentro del repo y abrir con Playwright a 320 y 390 px, en claro y oscuro.
2. **Subir la versión de `CACHE` en `sw.js`** (`mi-cajon-vN`) en cada cambio de la app; si no, los celulares siguen mostrando la versión anterior.
3. Commit y push a `main`: GitHub Pages publica solo en uno o dos minutos.
4. Lo que no se puede probar desde Claude (ingreso con Google, sincronización real, sensación al tocar) hay que decirlo y pedirle al usuario que lo confirme en su celular.

## Criterios de diseño

- Pensada para celular, una sola columna, textos en español rioplatense (voseo).
- Colores y tipografías como variables en `:root` de `styles.css`, con tema claro y oscuro.
- Un monto nunca se trunca ni se parte en dos renglones; inputs de 16 px o más; botones con respuesta al presionar; sin estilos `:hover` sin `@media (hover: hover)`.
- Para pulir se usaron las skills `impeccable` (pbakaus/impeccable) y `mobile-native`, `emil-design-eng` y `break-ui` (emilkowalski/skills). No están en el repo; se pueden reinstalar si el usuario lo pide.

## Sobre el usuario

- No es programador: explicar en lenguaje llano, paso a paso, con el nombre exacto de cada botón.
- Todo tiene que ser **gratis**: sin tiendas de apps, sin planes pagos, sin activar facturación en Firebase.
- Hoy cualquier persona con cuenta puede usar la app con su propia caja. Si pide que sea solo para él, restringir `firestore.rules` a su `uid`.
