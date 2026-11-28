# Demo sin servidor (Vercel)

La web publicada en Vercel no tiene backend: el navegador contesta las llamadas a `/api` con lo
que se grabó de la demo real.

- `demo/`: respuestas grabadas (`manifest.json`, `f/`) y copias de imágenes en su ruta (`mirror/`).
- `shim.js`: intercepta `fetch` y socket.io en el navegador y repite lo grabado. Lo que necesita
  la IA o guardar datos nuevos responde con un aviso.
- `demo-inject.mjs`: después de `npm run build`, copia `demo/` y el shim al build y los carga
  antes que la app. Solo lo usa `vercel.json`, así que los builds normales no cambian.
- `har-to-demo.mjs`: convierte una grabación HAR de la app real en la carpeta `demo/`.

La web publicada lee todo de `/_demo/` (`/demo/...` es una ruta de la app) y Plano 3D pide de
aquí los modelos (`/api/catalog/<id>/model.glb`) y las texturas (`/api/textures`, con CORS).

Para volver a grabar, levanta la app completa con la cuenta demo, recórrela con Playwright
(`recordHar` con `content: 'attach'` y filtro `/api/`) y ejecuta:

    node demo-tools/har-to-demo.mjs grabacion.har,texturas.har demo /api/textures
