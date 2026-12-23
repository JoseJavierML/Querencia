---
type: Proceso
title: Flujo de trabajo, CI y despliegue
description: Proceso observable en el historial y en el workflow de GitHub Actions, actualizado en el Sprint 4.
timestamp: 2026-12-23
---

# Procesos

## Flujo de trabajo

Cada cambio se prepara en una rama de funcionalidad, corrección, documentación o mantenimiento y llega a `main` con un pull request y un commit de merge. Desde el 22/12/2026, `main` está protegida: exige que el check «Pruebas y Validación (CI)» esté en verde, también para los administradores, y no admite force push ni borrado. No hay etiquetas Git. El refactor del Sprint 3 (T1–T5) se entregó en un único pull request, para revisarlo en conjunto.

## Integración continua

En [ci.yml](../.github/workflows/ci.yml), los eventos `pull_request` contra `main` y `push` a `main` ejecutan un job con Ubuntu y Node.js 22. Un commit nuevo en un pull request cancela la ejecución anterior. El job instala dependencias con `npm ci` dentro de `backend` y ejecuta `npm test`. La última ejecución es de **71 suites y 1189 tests**, todos pasados. Casi todas las pruebas usan dobles de repositorios, autenticación y red, sin llamadas externas. `userModel.test.js`, `sessionPersistence.test.js`, `loginAttemptModel.test.js`, `linkAuditModel.test.js`, `cmsPersistence.test.js` y `pushPersistence.test.js` usan una MongoDB real: en el CI, un contenedor `mongo:8.0` que se crea y se elimina en cada ejecución.

El refactor añade pruebas de las validaciones compartidas (`validation.test.js`), del escapado y la serialización HTML (`htmlUtils.test.js`), de la proyección pública de usuarios y de los caminos de error de El Archivo (HTTP no satisfactorio, JSON malformado y timeout). Desde el rediseño de El Archivo, varias vistas se prueban con jsdom (D-37).

## Revisión semanal de enlaces

[vigilar-enlaces.yml](../.github/workflows/vigilar-enlaces.yml) se ejecuta los lunes a las 6:17 UTC y también a mano, desde la pestaña Actions. Comprueba que los vídeos de YouTube y las portadas de los 120 discos del repositorio siguen disponibles. Solo lee: no usa secretos, no instala dependencias y no entra en la base de datos ni en producción (D-56).

El resultado queda en el resumen de la ejecución. Si algún enlace falla, o si no se pudo comprobar la mayoría, el workflow queda en rojo. Los discos con fallo se corrigen en el panel. La misma comprobación se puede lanzar en local:

```bash
node backend/scripts/vigilarEnlaces.js                    # catálogo del repositorio
node backend/scripts/vigilarEnlaces.js --base             # discos de MONGO_URI, solo lectura
node backend/scripts/vigilarEnlaces.js --base --guardar   # además guarda el informe del panel
```

## Avisos de El Velo

[avisar-velo.yml](../.github/workflows/avisar-velo.yml) se ejecuta cada día a las 7:47 UTC (8:47 en Madrid en invierno y 9:47 en verano) y también a mano. Pide a la aplicación publicada que avise de la pista de hoy (D-58). Queda en rojo si no llegó a nadie de quienes lo esperaban. Mientras no exista el secreto `PUSH_CRON_SECRET`, termina en verde sin hacer nada.

**Para activarlos:**

1. Generar las claves VAPID desde `backend`, una sola vez:

   ```bash
   npx web-push generate-vapid-keys
   ```

2. Generar el secreto del envío diario:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Crear cuatro secretos en GitHub, en Settings → Secrets and variables → Actions:

   | Secreto | Valor |
   |---|---|
   | `VAPID_PUBLIC_KEY` | La clave pública del paso 1 |
   | `VAPID_PRIVATE_KEY` | La clave privada del paso 1 |
   | `VAPID_SUBJECT` | `mailto:` y un correo de contacto, o una dirección `https://`. Lo reciben los proveedores push, no los usuarios |
   | `PUSH_CRON_SECRET` | El secreto del paso 2, de 32 caracteres como mínimo |

4. Volver a desplegar: en Actions, abrir la última ejecución de `main` y pulsar «Re-run all jobs».
5. Entrar en El Velo con una cuenta de administrador, activar los avisos y pulsar «Enviar prueba».
6. En Actions, abrir «Aviso Diario de El Velo» y pulsar «Run workflow».

Las variables no se añaden a mano en App Engine: `app.yaml` se reconstruye en cada despliegue y se perderían. Las claves no se guardan en el repositorio. Si se cambian, cada navegador renueva su suscripción al volver a entrar en El Velo.

Desde `backend`, el mismo envío se puede hacer en la terminal:

```bash
node scripts/avisarVelo.js             # simulación: solo cuenta
node scripts/avisarVelo.js --aplicar   # envía los avisos
```

## Verificación del refactor

La comprobación reproducible del Sprint 3 es:

```bash
cd backend
npm test
```

Además se comprueba que `server.js` se puede importar sin efectos secundarios:

```bash
cd backend
node -e "const { app, start } = require('./server'); console.log(Boolean(app), typeof start);"
```

La salida esperada es `true function`, sin conexión a MongoDB ni puerto abierto. Los módulos de `backend/frontend/js` se validan con `node --input-type=module --check`; los 19 archivos pasan la comprobación de sintaxis.

Queda pendiente la verificación manual en navegador: iniciar sesión, arrastrar un vinilo de El Archivo al tocadiscos, abrir los modales del Muro y de El Archivo, y recorrer el Diario extraído a `js/diario.js` (guardar, leer, borrar y adjuntar vinilo).

## Verificación manual del diario

La integración frontend del diario no añade pruebas de navegador a Jest. Se verifica manualmente con el servidor en local: iniciar sesión, comprobar el `GET /api/diario` al cargar `diario.html`, guardar entradas con y sin título, abrir un eco para leer su contenido completo, comprobar el extracto de 40 caracteres cuando no hay título y borrar un eco con confirmación. Tras el Sprint 3, el módulo vive en `js/diario.js` y la página solo lo carga como `type="module"`.

## Verificación manual del muro

`muroView.test.js` cubre con jsdom la carga, la lectura y las reacciones. El resto se verifica manualmente: iniciar sesión, comprobar que `muro.html` carga las tarjetas con `GET /api/debates`, que cada clic en una reacción alterna el voto y actualiza el contador, y que al recargar se conserva el estado `active` de las reacciones propias.

La administración se comprueba con dos sesiones. Un `admin` y un `oyente` deben ver El Muro igual, sin controles para publicar ni borrar (D-59). En `admin.html#muro`, el `admin` debe poder guardar un borrador, programarlo, publicarlo con y sin URL de portada, marcar “Publicar como anónimo”, editarlo y borrarlo, y ver el resultado en El Muro. La portada debe renderizarse sobre la tarjeta y, si la URL falla, debe aparecer el placeholder. El autor no anónimo debe aparecer sin el dominio del correo y el anónimo como “Publicado por Anónimo”, con `authorName: null` en la respuesta de la API, que no debe contener ningún correo. Las reflexiones de más de 250 caracteres deben aparecer colapsadas con puntos suspensivos y “Leer más”; al pulsar el control o la tarjeta debe abrirse un modal centrado con el texto completo, fondo oscurecido y estética glassmorphism. La “X” debe cerrarlo y devolver al mismo punto de scroll. Pulsar una reacción o el mini-vinilo no debe abrir la lectura. El aviso de una reacción fallida debe desvanecerse solo tras unos 3,5 segundos, mientras que “Cargando”, el error de carga y el muro vacío deben permanecer visibles. El borrado debe pedir confirmación en el panel. Si se fuerza una petición a `/api/admin/debates` sin rol `admin`, la API debe responder `403`; `POST` y `DELETE /api/debates` deben responder `404`.

## Verificación manual de El Velo

El Velo se comprueba con una sesión de administrador y otra de oyente. El administrador debe poder programar una pista para hoy y otra para una fecha futura desde “La cola de El Velo”, ver el estado `today` o `future`, editar una pista no pasada y recibir un error si intenta duplicar la fecha. El oyente debe recibir solo el reproductor en el estado ciego, sin título, artista ni portada en el DOM; al enviar una reflexión debe ver la ficha completa y el muro de voces, con la propia marcada como “Tu reflexión”. Un segundo envío debe responder `409`. El listado administrativo no debe ser accesible para un oyente (`403`), y las pistas pasadas o con reflexiones no deben poder editarse.

## Verificación manual de El Archivo

La galería debe cargar con `GET /api/archivo/discos`, filtrar por género sin repetir la consulta y mostrar los estados de carga, vacío, error y reintento. Un clic simple debe abrir la ficha con los datos del catálogo musical y cerrarse con la “X”, el fondo o `Escape`, devolviendo el foco a la portada. El botón «Poner en el tocadiscos» y el arrastre deben llevar el vinilo al plato y reproducirlo. Elegirlo otra vez no debe cortarlo: si suena, sigue; si está en pausa, continúa donde iba; si ha terminado, empieza de nuevo. Si no tiene `youtubeVideoId`, debe mostrarse el aviso sin romper la página. El MIME compartido es `application/x-querencia-vinilo` y el dock global debe aceptar tanto ese tipo como `text/plain`.

## Procedencia de los artistas

Cuando se añade un disco de un artista nuevo, aparece «Sin ubicar» en El Mapa. Para situarlo:

1. Buscar dónde nació el artista o dónde se formó el grupo, en una fuente que se pueda enlazar.
2. Añadir su línea en [origenesArtistas.js](../backend/origenesArtistas.js), con el territorio, el municipio y la fuente. Si las fuentes no coinciden en el municipio, se deja `null`.
3. Si no hay una fuente clara, no se rellena. Si el artista está en el catálogo del repositorio, se anota el motivo en `SIN_CONFIRMAR`.

`origenesArtistas.test.js` falla si un artista del catálogo no está en ninguna de las dos listas, si falta la fuente o si el territorio no existe.

## Vínculos entre artistas

La ficha de un disco solo llama «vínculo documentado» a lo que consta en [vinculosArtistas.js](../backend/vinculosArtistas.js) o a un disco que los dos artistas firman juntos (D-61). Para añadir uno:

1. Encontrarlo escrito en el artículo de uno de los dos artistas, o de otro que los nombre. Que se parezcan no basta.
2. Añadir la línea con los dos artistas, la clase (`colaboracion`, `grupo`, `familia` o `influencia`), una frase que no diga más que la fuente y el artista cuyo artículo lo cuenta.
3. No repetir la pareja: el orden da igual.

`vinculosArtistas.test.js` falla si un artista no está en `origenesArtistas.js`, si falta la fuente, si la clase no existe o si la pareja está repetida. Si la fuente no es de ninguno de los dos ni aparece en la frase, hay que añadir la línea a la lista de esa prueba.

## Redirección y seed

La redirección se comprueba desde `index.html`: un login correcto debe terminar en `muro.html`; el callback de Google también. Tras un registro, si la cuenta está activa se entra al muro y, si sigue pendiente de verificación, se muestra el aviso correspondiente sin inventar una sesión.

El seed se verifica con `node backend/seedDebate.js` desde la raíz o con `cd backend && npm run seed`: la primera ejecución crea el debate con portada y la segunda informa de que ya existe sin duplicarlo. La prueba requiere `MONGO_URI` y no forma parte de Jest.

## Despliegue continuo

El job `deploy` depende de `test` y solo se ejecuta en `push` a `main`. Reconstruye `backend/app.yaml`, autentica en Google Cloud y ejecuta `gcloud app deploy`. Desde el Sprint 3, el workflow escribe además `LASTFM_API_KEY` y `YOUTUBE_API_KEY` en `app.yaml` a partir de los secretos del repositorio. Los despliegues van de uno en uno y en orden.

El workflow escribe también `COMMIT_SHA` con el commit desplegado, y el job `verify` comprueba después la aplicación publicada con [verificarDespliegue.js](../backend/scripts/verificarDespliegue.js):

- **Versión:** `GET /api/health` devuelve exactamente ese commit y confirma que MongoDB responde. Lo intenta hasta 18 veces, con 10 segundos entre intentos.
- **Web:** las seis páginas y todos sus scripts, módulos y estilos responden `200` con el tipo correcto.
- **Sin conexión:** `sw.js` llega con `Cache-Control: no-cache`, el manifest con su tipo, y existen todos los archivos que guarda el Service Worker (D-57).
- **API:** las rutas privadas responden `401` sin sesión, `GET /api/debates` responde `200` con una lista JSON y una ruta inexistente, `404`.
- **El Mapa:** `GET /api/mapa` responde `200`, sus recuentos suman el total y no contiene ningún correo (D-60).
- **Discos relacionados:** la ruta responde `200` con el primer disco del mapa, sin ningún correo, y `400` con un identificador mal escrito (D-61).
- **CORS:** el origen propio recibe la cabecera `Access-Control-Allow-Origin` y un origen ajeno no.
- **Seguridad:** la portada lleva su política de contenido y las demás cabeceras, y una petición por `http` responde con el paso a `https` (D-62).

Un corte de red o un error `5xx` se reintenta dos veces. Si algo falla, el workflow queda en rojo, pero **no hay vuelta atrás automática**: la versión desplegada sigue en producción hasta que se corrige con otro pull request o se cambia de versión a mano en App Engine (D-49).

La misma comprobación se puede lanzar a mano, sin instalar dependencias:

```bash
node backend/scripts/verificarDespliegue.js https://querencia-511207.ew.r.appspot.com <commit>
```

## Variables de entorno

Los nombres declarados en [backend/.env.example](../backend/.env.example) son `PORT`, `MONGO_URI`, `BACKEND_URL`, `DIARY_MAX_TEXT_LENGTH`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `EMAIL_USER`, `EMAIL_PASS`, `YOUTUBE_API_KEY`, `YOUTUBE_API_URL`, `YOUTUBE_SEARCH_URL`, `YOUTUBE_SCRAPING_ENABLED`, `ARCHIVO_CACHE_TTL_DAYS`, `ARCHIVO_HTTP_TIMEOUT_MS`, `ARCHIVO_ITUNES_ENABLED`, `ARCHIVO_ITUNES_COUNTRY`, `ARCHIVO_LASTFM_ENABLED`, `LASTFM_API_KEY`, `LASTFM_API_URL`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` y `PUSH_CRON_SECRET`. No se documentan sus valores. `.gitignore` bloquea `.env` y `.env.*` en la raíz y en `backend/`, salvo `.env.example`. `COMMIT_SHA` no está en la plantilla porque solo la escribe el despliegue.

`BACKEND_URL` es obligatoria para que `mailer.js` construya el enlace de verificación; en local se usa `http://localhost:3000` y en App Engine debe coincidir con el origen público. `DIARY_MAX_TEXT_LENGTH` es opcional y solo reduce el límite de 5000 caracteres del diario. Las variables de El Archivo son opcionales: la búsqueda usa iTunes, que no necesita clave, y `LASTFM_API_KEY` solo interviene si `ARCHIVO_LASTFM_ENABLED` habilita el respaldo; `npm run seed:vinilos` tampoco la necesita. En el despliegue, el workflow escribe `LASTFM_API_KEY`, `YOUTUBE_API_KEY` y las cuatro variables de los avisos en `app.yaml` a partir de los secretos del repositorio. Las de los avisos también son opcionales (D-58).
