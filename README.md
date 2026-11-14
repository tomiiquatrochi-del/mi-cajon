# Mi Cajón

App instalable (PWA) para llevar el control del efectivo de una caja: ingresos, gastos y saldo en pesos y dólares.

- **Sin paso de compilación:** son archivos estáticos (`index.html`, `styles.css`, `app.js`).
- **Datos:** Firebase Authentication + Firestore. Cada persona ve solo su caja (`firestore.rules`).
- **Sin conexión:** `sw.js` guarda la app en el dispositivo y Firestore sincroniza al volver internet.

## Configuración

1. Crear un proyecto en Firebase, activar Authentication (correo/contraseña y Google) y Firestore.
2. Publicar el contenido de `firestore.rules` en las reglas de Firestore.
3. Pegar la configuración de la app web en `firebase-config.js`.
4. Agregar el dominio donde se publica en Authentication → Settings → Dominios autorizados.

Mientras `firebase-config.js` esté vacío, la app funciona en modo de prueba y guarda solo en el dispositivo.

## Actualizaciones

Al cambiar archivos de la app, subir el número de versión de `CACHE` en `sw.js` para que los dispositivos reciban la versión nueva.
