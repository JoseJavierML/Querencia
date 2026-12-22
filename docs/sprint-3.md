---
type: Sprint
title: Sprint 3
description: Refactor interno del MVP, rediseño de El Archivo, que sustituye los cajones por una galería de portadas y rehace el tocadiscos a 33⅓ RPM, revisión de las vistas en móvil y puesta al día del panel de administración.
timestamp: 2026-12-22
---

# Sprint 3

## Estado general

El Sprint 3 tiene tres partes. La primera (T1–T5) es un refactor interno del MVP: no añade funcionalidades ni cambia los contratos HTTP, sino que reorganiza el código para reducir duplicación, aislar las integraciones externas, endurecer el tratamiento de errores y facilitar el mantenimiento. Se ejecutó en la rama `refactor/sprint-3` y se entregó en un único Pull Request hacia `main`. Después se integraron el buscador de El Archivo (#58) y la corrección de la búsqueda de audio en YouTube (#55).

La segunda parte (T6–T8, Issue #62 y Pull Request #63, rama `feat/rediseno-archivo-tocadiscos`) rediseña El Archivo. Los cajones apilados se sustituyen por una galería de portadas servida por `GET /api/archivo/discos`, que reemplaza a `GET /api/archivo/cajones`, y el tocadiscos se rehace con un plato que gira a 33⅓ RPM con inercia, un brazo sincronizado con la reproducción y luz ambiental tomada de la portada. El buscador (#58), la ficha del álbum y la reproducción por YouTube (#55) conservan su comportamiento.

La tercera parte corrige El Archivo en uso real. T9 (Pull Request #64, rama `fix/archivo-busqueda-itunes`) cambia el proveedor de metadatos a iTunes Search API / Apple Music, deja Last.fm como respaldo opcional, migra las fichas guardadas y corrige la carga de la configuración y la exposición de errores internos. T10 (Pull Request #65, rama `fix/archivo-portada-ficha`) evita que la ficha muestre la portada del disco anterior al cambiar rápido de disco. T11 (Issue #67, rama `fix/vistas-movil`) revisa todas las vistas en móvil y corrige los desbordamientos, la navegación cortada y los controles demasiado pequeños. T12 (Pull Request #70, rama `feat/estante-cola-tocadiscos`) añade bajo el tocadiscos un estante de escucha con la cola de discos en espera.

T13 (Issue #71, Pull Request #72, rama `feat/velo-estado-reposo`) audita El Velo y le da un estado propio entre entregas: una pausa explicada, la última escucha y caminos para seguir por Querencia. T11, T12 y T13 corresponden a los Pull Requests #68, #70 y #72, fusionados en `main` el 5 de diciembre.

T14 (Issue #73, Pull Request #74, rama `feat/mejora-vista-admin`), fusionada el 8 de diciembre, audita el panel de administración y lo alinea con el resto de vistas: métricas reales, oyentes con su rol y su verificación, confirmación integrada, estados de carga, vacío y error, y rutas propias en `adminRouter.js` que impiden borrar la cuenta propia.

La suite automatizada queda en **28 suites y 386 tests pasados** con `cd backend && npm test`. El servidor se puede importar sin abrir puertos ni conectar a MongoDB gracias a la separación entre `app` y `start()`. El Archivo rediseñado se verificó en navegador a 1440×900 y 390×844, y con Lighthouse antes y después del cambio. Siguen pendientes la verificación manual del dock global, los modales de las otras vistas y el Diario extraído, y el despliegue en Google App Engine se ejecutó con éxito tras las fusiones de #64, #65, #70, #72 y #74.

## Objetivo

Consolidar la base del MVP antes de seguir añadiendo historias:

- Una sola implementación de las validaciones que compartían Diario, Muro, El Velo y El Archivo.
- Un servicio de El Archivo que orqueste sin mezclar transporte HTTP, adaptadores de proveedores, caché y mapeo de respuestas.
- Una API con errores codificados, proyecciones públicas seguras y respuestas JSON homogéneas.
- Un frontend sin cargadores de YouTube duplicados, con constantes compartidas y renderizado seguro del DOM.
- Documentación actualizada y una verificación reproducible de la suite.

Y, sobre esa base, hacer de El Archivo una discoteca que se recorra de un vistazo:

- Una galería de portadas en lugar de cajones apilados, con cada disco a un solo clic o toque del plato.
- Un tocadiscos que se comporte como uno real: arranque y frenada con inercia, y un brazo que sigue la canción y vuelve a su soporte.
- Menos saltos de maquetación y mejor tiempo de carga en móvil, medidos con Lighthouse antes y después.
- Pruebas automatizadas del frontend de El Archivo, que hasta ahora solo se verificaba a mano.
- Una búsqueda de discos que no dependa de una clave externa con restricciones y que clasifique el catálogo por género, año y portada.

## Tareas

### T1 — Validaciones de dominio compartidas

**Qué se hizo:** se añadieron [validation.js](../backend/validation.js) y [timeConstants.js](../backend/timeConstants.js). `validation.js` concentra `isValidObjectId`, `normalizeVinylId`, `resolveUserId` y `normalizeHttpUrl`; cada servicio inyecta su propia clase de error para conservar los mensajes y los códigos HTTP existentes. `timeConstants.js` expone `DAY_IN_MILLISECONDS`, usado por la caché de El Archivo y por el cálculo diario de El Velo.

**Servicios ajustados:** [diaryService.js](../backend/diaryService.js), [debateService.js](../backend/debateService.js), [veloService.js](../backend/veloService.js) y [archivoUtils.js](../backend/archivoUtils.js). Las funciones locales duplicadas se sustituyeron por delegaciones a `validation.js`; `archivoUtils.js` mantiene la reexportación de `isValidObjectId` para no romper imports existentes.

**Criterios de aceptación:**

- Una única implementación de cada validación compartida.
- Los mensajes de error de cada dominio no cambian.
- Las referencias opcionales a `Vinyl` siguen aceptando ausencia, cadena vacía y `null`.
- La suite existente sigue pasando.

**Evidencia:** [validation.test.js](../backend/validation.test.js) cubre identificadores, referencias opcionales, resolución de usuario y URLs `http`/`https`, incluido el rechazo de `javascript:`.

### T2 — Descomposición de El Archivo

**Qué se hizo:** [archivoService.js](../backend/archivoService.js) queda como orquestador de búsqueda, detalle y cajones. La implementación se reparte en módulos con una responsabilidad cada uno:

| Módulo | Responsabilidad |
|---|---|
| [archivoErrors.js](../backend/archivoErrors.js) | Errores de dominio de El Archivo. |
| [httpJsonClient.js](../backend/httpJsonClient.js) | Fetch con timeout, validación de respuesta y traducción de fallos de red o JSON. |
| [lastfmClient.js](../backend/lastfmClient.js) | Construcción de URLs, búsqueda, ficha y normalización de Last.fm. |
| [youtubeClient.js](../backend/youtubeClient.js) | YouTube Data API y fallback de scraping. |
| [archivoCache.js](../backend/archivoCache.js) | TTL, enriquecimiento de audio, refresco y registro de acceso. |
| [vinylMapper.js](../backend/vinylMapper.js) | Respuesta pública completa del vinilo. |

`archivoService.js` conserva la exportación de las clases de error para que [archivoRouter.js](../backend/archivoRouter.js) y las pruebas no cambien su punto de importación.

**Criterios de aceptación:**

- El contrato de `createArchivoService` y las respuestas `{ disco, cached, created, stale }` no cambian.
- Un fallo de Last.fm, YouTube o la red no impide devolver una ficha cacheada.
- Los timeouts y las respuestas JSON inválidas se traducen a errores de dominio.
- Las pruebas pueden inyectar `fetchImpl`, `now` y `logger` sin red real.

**Evidencia:** [archivoService.test.js](../backend/archivoService.test.js) añade casos de error HTTP, JSON malformado y timeout, además de conservar los escenarios de caché, refresco y `upsert`.

### T3 — Endurecimiento de autenticación, errores y arranque

**Qué se hizo:**

- [userModel.js](../backend/userModel.js) usa errores con `code` (`EMAIL_ALREADY_REGISTERED`, `INVALID_VERIFICATION_TOKEN`, `USER_NOT_FOUND`, `INVALID_CREDENTIALS`, `EMAIL_NOT_VERIFIED`), centraliza `SALT_ROUNDS` y limita `getAll()` a `email role status createdAt`, sin hash de contraseña ni token de verificación.
- [server.js](../backend/server.js) distingue `401` de credenciales o cuenta pendiente frente a `500` inesperado, revierte el registro si falla el correo, escapa el HTML de verificación, serializa los valores del callback OAuth para un script inline, devuelve `404` y errores JSON bajo `/api`, y separa `app` de `start()`.
- [httpErrors.js](../backend/httpErrors.js) define `HttpError` para que los routers puedan lanzar errores con estado sin acoplarse a Express.
- [htmlUtils.js](../backend/htmlUtils.js) concentra `escapeHtml` y `serializeForInlineScript`.
- [database.js](../backend/database.js) registra el fallo y lo propaga; [mailer.js](../backend/mailer.js) exige `BACKEND_URL` y elimina el valor por defecto de Render.
- [backend/.env.example](../backend/.env.example) documenta `BACKEND_URL=http://localhost:3000`.
- [frontend/js/apiError.js](../backend/frontend/js/apiError.js) define `ApiError`; [frontend/js/api.js](../backend/frontend/js/api.js) lee JSON o texto sin asumir el contenido y [frontend/js/auth.js](../backend/frontend/js/auth.js) detecta la sesión caducada por estado HTTP.

**Criterios de aceptación:**

- Importar `server.js` no conecta a MongoDB ni abre un puerto.
- `npm start` sigue arrancando el servidor y App Engine sigue usando `npm start`.
- Un correo de verificación fallido no deja un usuario huérfano.
- La lista de usuarios no expone campos sensibles.
- Las respuestas de error de `/api` son JSON y los 404 también.

**Evidencia:** [htmlUtils.test.js](../backend/htmlUtils.test.js) y el caso de proyección segura en [userModel.test.js](../backend/userModel.test.js). La comprobación `node -e "require('./server')"` devuelve `app` y `start` sin efectos secundarios.

### T4 — Modularización del frontend

**Qué se hizo:**

- [youtubeApi.js](../backend/frontend/js/youtubeApi.js) centraliza la carga única de la YouTube Iframe API.
- [constants.js](../backend/frontend/js/constants.js) define `VINYL_MIME` y `TIME_ZONE`.
- [modal.js](../backend/frontend/js/modal.js) concentra la trampa de foco de los modales.
- [diario.js](../backend/frontend/js/diario.js) recoge el módulo que vivía inline en [diario.html](../backend/frontend/diario.html); la página solo carga `js/auth.js` y `js/diario.js`.
- [archivo.js](../backend/frontend/js/archivo.js), [velo.js](../backend/frontend/js/velo.js) y [vinylPlayer.js](../backend/frontend/js/vinylPlayer.js) reutilizan `loadYouTubeApi` y el mismo MIME.
- [muro.js](../backend/frontend/js/muro.js) reutiliza `handleFocusTrap`.
- [admin.js](../backend/frontend/js/admin.js) construye la tabla de usuarios con `createElement` y `textContent`, y codifica el correo en la URL de borrado.
- [auth.js](../backend/frontend/js/auth.js) pinta la cabecera con nodos y `textContent` en lugar de interpolar el correo en `innerHTML`.

El MIME anterior de `vinylPlayer.js` era `application/x-querencia-vinyl`, mientras que `archivo.js` usaba `application/x-querencia-vinilo`; ahora ambos comparten `application/x-querencia-vinilo`. El arrastre conserva una copia en `text/plain` para los navegadores que la necesiten.

**Criterios de aceptación:**

- El arrastre nativo sigue funcionando entre El Archivo y el dock global.
- Los modales conservan foco, cierre con `Escape` y restauración de scroll.
- El Diario conserva guardado, lectura, borrado y selector de vinilo.
- Ningún dato de usuario se interpola como HTML.

**Evidencia:** los trece módulos de `backend/frontend/js` pasan una comprobación de sintaxis con `node --input-type=module --check`. No hay pruebas automatizadas de navegador; la verificación manual del arrastre, los modales y el Diario extraído sigue pendiente.

### T5 — Documentación y verificación

**Qué se hizo:** se creó este documento y se actualizaron [index.md](index.md), [arquitectura.md](arquitectura.md), [procesos.md](procesos.md), [log.md](log.md), [decisiones.md](decisiones.md), [requisitos.md](requisitos.md), [sprint-2.md](sprint-2.md) y [README.md](../README.md). La documentación registra el alcance del refactor, las decisiones nuevas, la limitación de la sesión en memoria y el debate abierto sobre JWT.

**Criterios de aceptación:**

- La documentación no presenta el refactor como una funcionalidad nueva.
- La suite y el comando de verificación quedan actualizados.
- La limitación de la sesión en memoria y la alternativa JWT quedan explícitas.
- El README permite configurar y ejecutar el proyecto en local sin depender de valores hardcodeados.

### T6 — Galería de portadas en El Archivo (Issue #62, PR #63)

**Qué se hizo:**

- [archivoService.js](../backend/archivoService.js) sustituye `getDrawers` por `getCatalog`, y [archivoRouter.js](../backend/archivoRouter.js) expone `GET /api/archivo/discos` con filtros opcionales `genero` y `artista`. La respuesta es `{ total, generos, discos }`: los discos se ordenan por artista y título con el orden alfabético español, cada uno incluye el año extraído de `lastFmInfo.published` y `generos` devuelve el recuento por etiqueta. `GET /api/archivo/cajones` se retira y responde `404`.
- [archivoUtils.js](../backend/archivoUtils.js) añade `extractReleaseYear`; [archivoConstants.js](../backend/archivoConstants.js) pierde las agrupaciones que solo usaban los cajones.
- [api.js](../backend/frontend/js/api.js) sustituye `listarCajonesArchivo` y `listarVinilosArchivo` por `listarCatalogoArchivo`. El selector compartido [vinylPicker.js](../backend/frontend/js/vinylPicker.js) del Muro, el Diario y El Velo, y el script [seedVinyls.js](../backend/scripts/seedVinyls.js), leen el nuevo catálogo.
- [archivoCatalog.js](../backend/frontend/js/archivoCatalog.js) reúne la lógica pura de la vista: normalización, filtros por género, fusión del resultado del buscador y fuentes de portada. Las portadas de Last.fm se piden en JPEG de 300 px con `srcset` de 500 px para pantallas densas, en lugar del PNG original (31 KB frente a 202 KB en una portada de ejemplo).
- [archivoGallery.js](../backend/frontend/js/archivoGallery.js) pinta cada funda con `createElement` y `textContent`: portada con `loading="lazy"`, título, artista, género y año. Sin portada, la funda se imprime como un cartón con título y artista; si el tamaño grande falla, se vuelve al de 300 px. Al pasar el ratón, el vinilo asoma de la funda.
- [archivo.js](../backend/frontend/js/archivo.js) y [archivo.html](../backend/frontend/archivo.html) conectan la galería con filtros por género (`aria-pressed`) y con los estados de carga (fundas de espera), archivo vacío, filtro sin resultados y error con reintento. Cada tarjeta tiene el botón «Poner en el tocadiscos», y también la ficha del disco, que se abre al pulsar la portada. El disco devuelto por el buscador se incorpora a la galería en su sitio, se resalta y recibe el foco.
- En móvil, un mini tocadiscos fijo en el borde inferior muestra el disco que suena y permite pausarlo cuando el plato queda fuera de la pantalla.

**Criterios de aceptación:**

- Un disco se reproduce con un solo clic o toque desde la galería, o arrastrándolo al plato.
- El buscador, la ficha del álbum y la reproducción por YouTube conservan su comportamiento.
- La galería no desborda horizontalmente a 390 px.
- Ningún dato externo se interpola como HTML.

**Evidencia:** [archivoRouter.test.js](../backend/archivoRouter.test.js) y [archivoService.test.js](../backend/archivoService.test.js) cubren el catálogo, los filtros, la traducción de errores y el `404` de la ruta antigua. [archivoCatalog.test.js](../backend/archivoCatalog.test.js) cubre la normalización, los filtros, la fusión del buscador, las portadas y el año.

### T7 — Tocadiscos a 33⅓ RPM con luz ambiental

**Qué se hizo:**

- El tocadiscos de [archivo.html](../backend/frontend/archivo.html) se rehace con plinto de madera, plato con puntos estroboscópicos, vinilo con surcos, galleta central con la portada del disco cargado, eje metálico y brazo con contrapeso y cápsula. Las medidas usan unidades de contenedor (`cqw`) para que el conjunto escale sin deformarse.
- [turntableMotion.js](../backend/frontend/js/turntableMotion.js) modela el giro: 33⅓ RPM (1,8 s por vuelta), aceleración hasta la velocidad nominal en 1,2 s y frenada inercial en 1,9 s. Al pausar, el disco se detiene en el ángulo que haya alcanzado, sin volver al origen. Un fotograma muy largo se acota a 100 ms para que el disco no salte.
- El brazo descansa en su soporte (0°), entra en los surcos exteriores al sonar (26°) y avanza hasta la galleta (46°) según el progreso que devuelve el reproductor de YouTube. Al pausar o terminar vuelve al soporte.
- [turntableDeck.js](../backend/frontend/js/turntableDeck.js) aplica la rotación con `requestAnimationFrame` y `transform`, sin bibliotecas de animación, y la detiene cuando el disco está parado. Con `prefers-reduced-motion`, el plato no gira.
- [ambientColor.js](../backend/frontend/js/ambientColor.js) carga ColorThief bajo demanda y extrae el color dominante de la portada para teñir el halo del plato. El color se acota en saturación y luminosidad para que el halo no se apague ni deslumbre. Si la portada no admite lectura de color, el CDN falla o no hay portada, se usa el latón de Querencia. El cálculo se aplaza hasta que el navegador queda libre para no competir con la carga del reproductor.
- El plato es la zona de destino del arrastre y se resalta mientras se arrastra una portada.

**Criterios de aceptación:**

- El plato gira a 33⅓ RPM, acelera y frena de forma progresiva y se detiene en su ángulo.
- El brazo sigue la reproducción y vuelve al soporte al pausar.
- La luz ambiental nunca deja el plato sin color, aunque falle la lectura de la portada.
- Se respeta `prefers-reduced-motion`.

**Evidencia:** [turntableMotion.test.js](../backend/turntableMotion.test.js) cubre la velocidad nominal, la aceleración, la frenada, la parada en el ángulo alcanzado, el acotado de fotogramas, el recorrido del brazo y la luz ambiental con su color por defecto. La elección de la galleta central frente a un *picture disc* se justifica en D-34.

### T8 — Pruebas del frontend y medición antes y después

**Qué se hizo:**

- Se añaden `jest-environment-jsdom` y `@babel/plugin-transform-modules-commonjs` como dependencias de desarrollo, con [babel.config.js](../backend/babel.config.js), para que Jest pueda importar los módulos ES del frontend.
- Las pruebas del frontend viven en `backend/` y no en `backend/frontend/`, que se sirve como contenido estático público.
- [archivoView.test.js](../backend/archivoView.test.js) carga el HTML de El Archivo en jsdom con la API y YouTube simulados y recorre la vista completa: galería sin cajones, filtros, estados vacío y de error con reintento, buscador (resultado, validación y fallo del catálogo musical), ficha del disco, botón «Poner en el tocadiscos», arrastrar y soltar, y pausa.
- Se midió El Archivo con Lighthouse en escritorio y móvil antes y después del rediseño, tanto en la carga de la página como en el flujo «abrir ficha → reproducir». Los saltos de maquetación detectados se corrigieron así: reservando el espacio de la cabecera de sesión, los filtros, las fundas de espera y el texto del tocadiscos; colocando los botones de la ficha antes del contenido variable del proveedor, y estabilizando la barra de desplazamiento.

**Criterios de aceptación:**

- La suite completa pasa en verde.
- Accesibilidad 100 en Lighthouse y CLS inferior a 0,1 en escritorio y móvil.
- Sin errores propios en la consola.

**Evidencia:** la tabla de métricas de este documento y `cd backend && npm test`, con 20 suites y 277 tests al cerrar T8.

### T9 — iTunes Search API como proveedor de metadatos y configuración segura (PR #64)

**Qué se hizo:**

- Se diagnosticó la clave de Last.fm del entorno: `track.search`, `album.search`, `artist.search`, `album.getinfo`, `track.getInfo` y `artist.getinfo` respondían `error 33` («Pro Required»). Una clave inventada devuelve `error 10`, así que el bloqueo afectaba a toda la clave y no a un método concreto.
- [itunesClient.js](../backend/itunesClient.js) busca álbumes en la API pública de iTunes sin clave y los traduce al formato que ya usaba el servicio. Limpia los sufijos de edición del título, pide la portada a 600 px, suma la duración de las pistas, toma el año de `releaseDate` y el género de `primaryGenreName`. Para las fichas antiguas, `findExactMatch` exige que coincidan artista y título, ignorando añadidos como «(Cap.1: Augurio)» o «(feat. …) [Bulería]».
- [metadataProvider.js](../backend/metadataProvider.js) usa iTunes como proveedor principal en búsquedas y refrescos. Last.fm queda como respaldo desactivado por defecto (`ARCHIVO_LASTFM_ENABLED`); si rechaza la clave, se aparta durante una hora. [archivoCache.js](../backend/archivoCache.js) refresca las fichas a través del proveedor y no de Last.fm directamente.
- [migrarDiscosItunes.js](../backend/scripts/migrarDiscosItunes.js) (`npm run migrar:itunes`, con `--dry-run` para simular) rehace con iTunes las fichas guardadas que venían de Last.fm. Es idempotente y espacia las consultas para respetar el límite de iTunes.
- El frontend pide las portadas de iTunes a 300 px con `srcset` de 600 px, muestra el año del disco recién buscado, reintenta la portada pequeña si falla la grande y elimina cualquier referencia visible a Last.fm: el enlace de la ficha solo aparece si lleva a Apple Music.
- `server.js` carga `backend/.env` con una ruta fija; el router responde `503` con un mensaje genérico y deja el detalle en el log; `.gitignore` bloquea `.env` y `.env.*`; el workflow inyecta `LASTFM_API_KEY` y `YOUTUBE_API_KEY` desde los secretos del repositorio.

**Criterios de aceptación:**

- La búsqueda devuelve discos con portada, género y año sin ninguna clave configurada.
- El formato JSON de `POST /api/archivo/buscar` y del catálogo no cambia.
- Ninguna respuesta ni pantalla muestra nombres de variables internas ni referencias a Last.fm.
- La migración se puede repetir sin cambiar el resultado.

**Evidencia:** [itunesClient.test.js](../backend/itunesClient.test.js) cubre la búsqueda, la elección del álbum, el refresco por colección y por pista, la migración de fichas antiguas, el respaldo de Last.fm con su bloqueo de una hora y que la clave nunca viaja a iTunes. [migrarDiscosItunes.test.js](../backend/scripts/migrarDiscosItunes.test.js) cubre el plan de migración y su idempotencia. [archivoRouter.test.js](../backend/archivoRouter.test.js) y [archivoView.test.js](../backend/archivoView.test.js) cubren el `503` genérico y el enlace a Apple Music. `cd backend && npm test`: 22 suites y 302 tests al cerrar T9.

**Resultado de la migración:**

| Fichas | Discos |
|---|---|
| Migradas con coincidencia exacta (género, año, duración, portada y enlace a Apple Music) | 28 |
| Sin coincidencia exacta (datos conservados y enlace de búsqueda en Apple Music) | 1 |
| Ya creadas con iTunes | 1 |
| Con portada / con año / «Sin clasificar» entre las 29 fichas antiguas, antes → después | 14 / 0 / 29 → 28 / 28 / 1 |

### T10 — Carga de la portada en la ficha del disco (PR #65)

**Qué se hizo:**

- Al cerrar la ficha y justo antes de rellenar la de otro disco, [archivo.js](../backend/frontend/js/archivo.js) vacía `src` y `srcset` de la portada, la oculta y muestra la funda neutra, de modo que nunca queda a la vista el *bitmap* del álbum anterior.
- La portada de 600 px se precarga fuera de pantalla en un `Image` independiente y solo se pinta cuando ha cargado; si falla, se prueba automáticamente la de 300 px.
- Si la tarjeta de la galería ya tiene cargada su miniatura de 300 px, la ficha la usa como vista previa instantánea mientras llega la grande.
- Un contador incremental por apertura y cierre de la ficha descarta cualquier `onload` u `onerror` tardío de un disco anterior. La petición de los datos de la ficha ya estaba protegida por `detailRequestId`.

**Criterios de aceptación:**

- Al cerrar una ficha y abrir otra enseguida, nunca aparece la portada del disco anterior, aunque su descarga termine después.
- La ficha muestra la miniatura de la galería o la funda neutra hasta que llega la portada grande.
- Si la portada grande falla, se muestra la de 300 px.

**Evidencia:** [archivoView.test.js](../backend/archivoView.test.js) añade tres pruebas de regresión que sustituyen `Image` por una imagen simulada cuya carga se completa a voluntad; las tres fallan con el código anterior. `cd backend && npm test`: 22 suites y 305 tests. En el navegador, con las portadas grandes ralentizadas, la segunda ficha solo mostró su propia portada y no hubo errores en la consola.

### T11 — Revisión y ajuste de las vistas en móvil (Issue #67)

**Qué se hizo:**

- Se revisaron todas las vistas (`index.html`, `muro.html`, `diario.html`, `velo.html`, `archivo.html` y `admin.html`) a 390×844 y 360×800, con y sin sesión, abriendo los modales de lectura y de nueva reflexión del Muro, la ficha del disco y el mini tocadiscos de El Archivo, la lista de ecos del Diario y el formulario y la tabla de la cola del Velo. En cada vista se midió el desbordamiento horizontal (`scrollWidth` frente a `clientWidth`), los elementos fuera de la pantalla y los controles de menos de 32 px.
- [muro.html](../backend/frontend/muro.html): la rejilla de debates pasa de `1fr` a `minmax(0, 1fr)` en móvil. El texto sin saltos del vinilo enlazado ensanchaba la columna y la página medía 619 px. «Leer más» gana área táctil.
- [velo.html](../backend/frontend/velo.html): los enlaces del menú, centrados y sin ajuste de línea, se cortaban por los dos lados; ahora se ajustan de línea alineados a la izquierda.
- [muro.html](../backend/frontend/muro.html), [diario.html](../backend/frontend/diario.html) y [admin.html](../backend/frontend/admin.html): las etiquetas del menú dejan de partirse en dos líneas y los enlaces ganan alto para pulsarlos.
- [index.html](../backend/frontend/index.html): se recorta el relleno de la tarjeta de acceso y del contenedor, para que los títulos y el botón de Google no se partan en varias líneas a 360 px, y «Olvidé mi contraseña» gana área táctil.
- [diario.html](../backend/frontend/diario.html): el botón de borrar un eco pasa de 28 a 36 px.
- [admin.html](../backend/frontend/admin.html): menos relleno lateral en la página y en el formulario de la cola del Velo, botones «Eliminar» de 36 px y tabla de la cola con un ancho mínimo de 40 rem que se desplaza dentro de su tarjeta en lugar de partir los títulos palabra a palabra.
- [vinilos.css](../backend/frontend/css/vinilos.css): en el selector de vinilos compartido, la etiqueta y la ayuda pasan a dos filas, porque en paralelo se partían en tres líneas cada una.
- [archivo.html](../backend/frontend/archivo.html) no necesitó cambios.

**Criterios de aceptación:**

- Ninguna vista tiene `scrollWidth` mayor que `clientWidth` a 390×844 ni a 360×800.
- Los menús de navegación no cortan ni parten ninguna etiqueta.
- Las tablas anchas se desplazan dentro de su tarjeta sin desbordar la página.
- Los controles táctiles corregidos miden al menos unos 30 px de alto.
- A 1440×900 las vistas y las medidas de sus controles no cambian.

**Evidencia:** antes de los cambios, el Muro medía 619 px de ancho en los dos tamaños y El Velo 398 px a 390 y 382 px a 360. Después, las seis vistas miden exactamente el ancho de la pantalla a 390 y 360 px, con capturas de página completa de cada una. A 1440×900, los controles mantienen las medidas anteriores. Los ajustes siguen la pauta de D-41. `cd backend && npm test`: 22 suites y 305 tests.

### T12 — Estante de escucha bajo el tocadiscos

**Qué se hizo:**

- [archivo.html](../backend/frontend/archivo.html) añade bajo el tocadiscos el estante `#listeningShelf`: una tabla de madera oscura a juego con el plinto, con canto de latón y títulos en serif. Cada funda en espera muestra su ordinal (`1.º`, `2.º`…), la portada, el título y los botones para adelantarla, retirarla o retrasarla. Vacío, el estante muestra una indicación breve, distinta en pantallas táctiles.
- [listeningShelf.js](../backend/frontend/js/listeningShelf.js) contiene el modelo de la cola (`createListeningQueue`), que admite hasta 12 discos con audio, rechaza duplicados, reordena por hueco de destino y se guarda en `localStorage` con la clave `querencia_estante`. También contiene el pintado (`renderShelf`) y el cálculo del hueco al arrastrar (`dropIndexFromPoint` y `markDropIndex`).
- [archivoGallery.js](../backend/frontend/js/archivoGallery.js) añade a cada funda con audio el botón `.sleeve-queue` («+», o «✓» si el disco ya espera). Con ratón asoma al pasar por la funda o al llegar con el teclado; en pantallas táctiles está siempre visible. La ficha del disco suma el botón «Añadir al estante» (`#discoQueue`).
- [archivo.js](../backend/frontend/js/archivo.js) conecta el estante. Las portadas se arrastran de la galería al estante y las fundas se arrastran dentro del estante para reordenarlas, con una línea de latón en el hueco de destino. Pulsar una funda, o arrastrarla al plato, la pone a sonar y la retira del estante. Al terminar el disco que suena, el primero del estante sube al plato. Los duplicados, los discos sin audio y el estante lleno se avisan en `#shelfStatus`.
- En escritorio, la columna del tocadiscos acompaña el desplazamiento como antes, y `fitStickyDeck` ajusta su `top` para que el tocadiscos y el estante quepan juntos en la ventana. En móvil, el estante se apila bajo el tocadiscos; en pantallas táctiles, sus controles miden 30 px.

**Criterios de aceptación:**

- Un disco con audio entra en el estante arrastrándolo, con el botón «+» de la funda o desde la ficha, y nunca aparece dos veces.
- Las fundas muestran su orden y se reordenan arrastrándolas o con las flechas; «×» las retira.
- Pulsar una funda o soltarla en el plato la reproduce al momento.
- Al terminar un disco suena el primero del estante.
- La cola se conserva al recargar la página.
- En escritorio, la columna del tocadiscos con el estante no queda cortada al desplazarse; a 390×844 y 360×800 no hay desbordamiento horizontal.

**Evidencia:** [listeningShelf.test.js](../backend/listeningShelf.test.js) cubre la cola (añadir, duplicados, discos sin audio, límite, reordenar, retirar, avance, persistencia, sincronización con el catálogo y almacenamiento bloqueado) y el pintado. [archivoView.test.js](../backend/archivoView.test.js) añade diez casos: el estado vacío, el botón «+», la ficha, el arrastre de la galería al estante sin duplicados, la reordenación por botones y por arrastre, retirar, poner una funda en el plato con un toque o arrastrándola, el avance automático al terminar el disco y la persistencia al recargar. `cd backend && npm test`: 23 suites y 323 tests en su rama; 24 suites y 331 tests al combinarla con `main`, que ya incluía las ocho pruebas del Diario del PR #61. Captura de escritorio en [capturas/estante-tocadiscos.png](capturas/estante-tocadiscos.png).

### T13 — El Velo entre entregas (Issue #71, PR #72)

**Qué se hizo:**

- Auditoría en local de `velo.html` a 1440×900, 390×844 y 360×800 sin pieza activa y, con una pieza temporal, a ciegas y revelada. Se encontraron textos que prometían una canción diaria, dos errores en consola por el `404` sin pieza, la tarjeta de carga sustituida al instante por la del resultado, un salto de la página al enfocar la reflexión, el contador partido en móvil y el halo de la portada revelada fuera de la pantalla a 360 px.
- Sin pieza, `GET /api/velo/today` responde `200` con `{ resting: true, lastListening }` (D-43). `VeloRepository.findLatestBefore` y `getLastListening` buscan la última entrega; el router solo revela su título, artista, portada y vinilo a quien reflexionó sobre ella.
- [velo.html](../backend/frontend/velo.html) sustituye la tarjeta vacía por «El velo descansa»: la pausa explicada en serif, `#restLast` con la última escucha o la fecha de la última entrega con el nombre velado, y tres enlaces `.rest-path` a El Archivo, el Diario Íntimo y el Muro de Debates. En móvil la tarjeta pasa a una columna.
- Cabecera «Escucha ciega» sin la promesa diaria; carga retrasada 0,45 s; en [velo.js](../backend/frontend/js/velo.js), enfoque de la reflexión con `preventScroll` y solo con puntero fino; contador sin salto de línea y halo de la portada acotado en móvil.

**Criterios de aceptación:**

- Sin pieza, la vista muestra la pausa, la última entrega según la participación y los tres caminos, sin errores en consola.
- Los estados a ciegas y revelado conservan su comportamiento.
- Sin desbordamiento horizontal propio a 390×844 ni a 360×800.

**Evidencia:** [veloView.test.js](../backend/veloView.test.js) añade 11 pruebas con jsdom; 9 fallan con la vista anterior. El router, el servicio y el repositorio suman 7 pruebas nuevas y sustituyen la del `404`. `cd backend && npm test`: 23 suites y 322 tests en su rama; 25 suites y 348 tests al combinarla con `main`. Captura del reposo a 1440×900 en [velo-reposo.png](capturas/velo-reposo.png).

![El Velo en reposo](capturas/velo-reposo.png)

### T14 — Panel de administración (Issue #73, PR #74)

**Qué se hizo:**

- Auditoría en local de `admin.html` a 1440×900, 390×844 y 360×800 con un administrador, dos oyentes y dos pistas temporales, borrados al terminar. Se encontraron métricas que no se comprobaban («Seguro», «tiempo real»), un correo de administrador escrito en el HTML, un `MutationObserver` que añadía clases a lo que pintaba `admin.js`, estilos sin uso, `confirm()` y `alert()` nativos, el rol en crudo y sin el estado de verificación, ningún reintento si fallaba la carga, ningún enlace al panel desde las demás vistas y, en móvil, el botón «Eliminar» y las acciones de la cola fuera de la vista. Además, `DELETE /api/users/:email` permitía al administrador borrar su propia cuenta.
- [adminRouter.js](../backend/adminRouter.js) reúne `GET /api/admin/dashboard`, `GET /api/users` y `DELETE /api/users/:email`, que salen de `server.js` sin cambiar sus rutas. El listado expone solo `email`, `role` y `status` (`toPublicUser`), y el borrado de la cuenta propia responde `409` (D-44).
- [admin.html](../backend/frontend/admin.html) usa la misma barra de navegación que el resto de vistas, una cabecera centrada en serif y un resumen con cuatro métricas calculadas en el cliente: cuentas, administradores, cuentas sin verificar y pistas por sonar. Los oyentes pasan de una tabla a la lista `#usersList`, con inicial, correo y etiquetas de rol y verificación; la cuenta propia se marca como «Tu cuenta» y no tiene botón de borrar. El buscador filtra por correo, rol o estado.
- [admin.js](../backend/frontend/js/admin.js) comprueba el acceso con `api.comprobarAccesoAdmin()` antes de cargar nada y, con `403`, muestra `#adminGate`. Las acciones destructivas se confirman en `#confirmModal`, con trampa de foco (`handleFocusTrap`) y Escape, y los resultados se avisan en `#adminToast`. La lista y la cola tienen estados de carga, vacío, sin coincidencias y error, con `#usersRetryBtn` y `#veloRetryBtn` para reintentar. En móvil, cada pista de la cola se lee como una tarjeta con su estado y sus acciones a la vista.
- [api.js](../backend/frontend/js/api.js) añade `comprobarAccesoAdmin`, `listarUsuarios` y `eliminarUsuario`. En [auth.js](../backend/frontend/js/auth.js), la insignia de perfil de un administrador enlaza con el panel desde las demás vistas.
- La regla `[hidden] { display: none !important; }` corrige un fallo que apareció durante la auditoría: los botones con `display: inline-flex` seguían visibles aunque tuvieran el atributo `hidden`.
- Tras la revisión del PR #74: borrar una cuenta cierra sus sesiones abiertas con `revokeSessionsFor` ([authMiddleware.js](../backend/authMiddleware.js)), un correo vacío responde `400`, la primera métrica pasa a llamarse «Cuentas» porque incluye a los administradores, y borrar a otro administrador muestra un aviso propio en el diálogo (D-44).

**Criterios de aceptación:**

- No quedan `alert()`, `confirm()`, el `MutationObserver` ni métricas sin respaldo.
- Eliminar una cuenta pide confirmación en un diálogo propio, y la cuenta propia no se puede borrar ni desde la vista ni desde la API.
- La lista de oyentes y la cola tienen estados de carga, vacío y error con reintento.
- Sin desbordamiento horizontal ni errores en consola a 1440×900, 390×844 y 360×800, con todas las acciones visibles en móvil.

**Evidencia:** [adminRouter.test.js](../backend/adminRouter.test.js) cubre el acceso, el listado con sus valores por defecto, el borrado, el `409` de la cuenta propia, los errores, el `400` del correo vacío y el cierre de sesiones (14 pruebas). [adminView.test.js](../backend/adminView.test.js) prueba la vista con jsdom: estructura, acceso, oyentes, búsqueda, estados, confirmación, cola y el enlace de la cabecera (22 pruebas; 19 de las 21 iniciales fallan con la vista anterior). [authMiddleware.test.js](../backend/authMiddleware.test.js) prueba `revokeSessionsFor` (2 pruebas). `cd backend && npm test`: 28 suites y 386 tests. En el navegador, los tres tamaños quedan sin desbordamiento horizontal ni errores en consola; el borrado real de una cuenta temporal la quita de la lista y de la API, y el intento de borrar la propia responde `409`. Captura a 1440×900 en [admin-panel.png](capturas/admin-panel.png), con solo las cuentas temporales de la auditoría.

![Panel de administración](capturas/admin-panel.png)

## Métricas antes y después del rediseño

| Métrica | Antes (cajones) | Después (galería y tocadiscos) |
|---|---|---|
| Lighthouse Performance escritorio / móvil | 97 / 90 | 100 / 98 |
| Lighthouse Accesibilidad escritorio / móvil | 100 / 100 | 100 / 100 |
| CLS escritorio / móvil | 0,115 / 0,063 | 0,005 / 0,028 |
| CLS del flujo ficha → reproducir en móvil | 0,208 | 0,002 |
| LCP móvil | 3,4 s | 1,8 s |
| Errores en consola | 2 × `404` del favicon | Ninguno propio |
| Pasos para escuchar un disco | 2 clics o 1 arrastre; en móvil, desplazamiento y 2 toques, sin arrastre táctil | 1 clic o 1 arrastre; en móvil, desplazamiento y 1 toque |
| Suite automatizada (`npm test`) | 16 suites / 222 tests | 20 suites / 277 tests |

## Verificación

| Comprobación | Resultado |
|---|---|
| `cd backend && npm test` | 16 suites y 222 tests tras el refactor; 20 suites y 277 tests tras el rediseño de El Archivo; 22 suites y 302 tests tras el cambio a iTunes; 22 suites, 305 tests y 0 fallos tras la corrección de la portada de la ficha; 23 suites, 313 tests y 0 fallos tras la corrección del borrador del Diario (#61); 24 suites, 331 tests y 0 fallos tras el estante de escucha; 25 suites, 348 tests y 0 fallos tras el estado entre entregas de El Velo; 27 suites, 380 tests y 0 fallos tras la puesta al día del panel de administración; 28 suites, 386 tests y 0 fallos tras atender la revisión del PR #74. |
| Importación de `server.js` | `app` y `start` disponibles; sin conexión ni `listen`. |
| Sintaxis de módulos del frontend | 13 archivos correctos con `node --input-type=module --check`. |
| Arranque con `npm start` | Correcto en local: conexión con MongoDB y servidor en el puerto 3000. |
| Despliegue en App Engine | Correcto tras las fusiones de #64 y #65: el job `deploy` terminó con éxito y la URL pública sirve `archivo.html` con la versión nueva; la API responde `401` sin sesión. |
| El Archivo en navegador | Comprobado a 1440×900 y 390×844: vista inicial, vinilo que asoma al pasar el ratón, carga por botón y por arrastre, giro, frenada, posición del brazo, mini tocadiscos y ausencia de desbordamiento horizontal en móvil. |
| Lighthouse | Dos pasadas finales en escritorio y móvil, con valores estables (ver la tabla de métricas). |
| Búsqueda real con iTunes | Comprobada en local con sesión: los discos buscados entran con portada, género, año y duración y suenan en el tocadiscos, sin errores en consola a 1440×900 ni a 390×844. Tras la migración, las 29 portadas de la galería cargan y ninguna pantalla menciona Last.fm. |
| Portada de la ficha al cambiar rápido de disco | Comprobada en el navegador con las portadas de 600 px ralentizadas: al cerrar una ficha y abrir otra, solo se muestra la portada del disco abierto, primero la miniatura de la galería y después la grande. |
| Vistas en móvil | Comprobadas a 390×844 y 360×800 con sesión de prueba: las seis vistas sin desbordamiento horizontal, con los modales del Muro, la ficha y el mini tocadiscos de El Archivo, la lista de ecos del Diario y la cola del Velo. A 1440×900, sin cambios. |
| Estante de escucha en navegador | Comprobado en local con sesión de prueba a 1440×900: arrastre de la galería al estante, botón «+», aviso de duplicado, reordenación arrastrando, persistencia al recargar y columna del tocadiscos fija al desplazarse, sin salirse de la ventana. A 1366×768, la columna se fija por su borde inferior y no queda cortada. A 390×844 y 360×800, con emulación táctil: sin desbordamiento horizontal, controles de 30 px y sin errores en la consola. El avance automático al terminar un disco se comprobó solo con jsdom. |
| El Velo en navegador | Comprobado en local a 1440×900, 390×844 y 360×800 con un usuario y piezas temporales, borrados al terminar: reposo con la última entrega velada, reposo con la última escucha y su vinilo, pieza a ciegas sin salto de la página y pieza revelada, sin errores en consola. Con el ajuste del menú del PR #68, ya fusionado, ningún tamaño se desplaza en horizontal. |
| Panel de administración en navegador | Comprobado en local a 1440×900, 390×844 y 360×800 con cuentas y pistas temporales, borradas al terminar: sin desbordamiento horizontal ni errores en consola, confirmación integrada, borrado real de una cuenta temporal y `409` al intentar borrar la propia. |
| Verificación manual en navegador | Pendiente en el resto de vistas: dock global, modales y Diario extraído. La revisión móvil de T11 comprueba la maquetación, no el comportamiento de los modales ni del Diario. |

## Riesgos y limitaciones

- **Sesión en memoria.** `authMiddleware.js` sigue usando un `Map` del proceso. Es la opción más conservadora para no invalidar sesiones existentes ni alterar el despliegue actual, pero las sesiones se pierden al reiniciar o al cambiar de instancia. La migración a JWT stateless queda como debate abierto en el Pull Request y en [decisiones.md](decisiones.md).
- **Pruebas de navegador limitadas.** Desde T8, Jest cubre el DOM de El Archivo con jsdom, pero no el resto de vistas ni el arrastre real del navegador. La extracción de `diario.js` y el cambio de MIME siguen requiriendo una pasada manual.
- **Despliegue sin pruebas de humo.** El workflow despliega en App Engine tras cada fusión en `main` (#64 y #65 se desplegaron con éxito), pero no ejecuta comprobaciones automáticas sobre la URL pública; su disponibilidad se revisa a mano.
- **Dependencias externas.** iTunes y YouTube siguen siendo puntos de fallo; la caché y los errores de dominio limitan el impacto, no lo eliminan. iTunes limita las consultas por minuto, aunque la caché de treinta días hace que cada disco se consulte muy pocas veces. Last.fm, cuya clave responde `error 33` («Pro Required»), queda desactivado por defecto desde T9.
- **ColorThief desde un CDN.** La luz ambiental depende de `cdn.jsdelivr.net`. Si no responde, el plato usa el color latón y el resto de la vista no se ve afectado.
- **INP del flujo de la ficha.** El nuevo tocadiscos anima más elementos: el INP del flujo «abrir ficha → reproducir» pasa de 210 a unos 300 ms en escritorio y de 170 a unos 330 ms en móvil. El flujo directo de un clic se mantiene entre 80 y 220 ms.
- **Estante solo en este navegador.** La cola del estante se guarda en `localStorage`: no se comparte entre navegadores ni dispositivos y se pierde si se borran los datos del sitio (D-42).
- **Géneros del proveedor.** Tras la migración, solo «El primer rayo de luz (Tangos)» sigue sin portada ni género. Los géneros son los de la tienda de Apple Music y no siempre coinciden con la etiqueta esperada: varias pistas de flamenco aparecen como «Pop» o «Músicas del mundo», y una como «Iberia».

## Retrospectiva

### Qué funcionó

- La suite existente actuó como red de seguridad: las tareas se pudieron aplicar sin cambiar los contratos HTTP.
- La inyección de dependencias de El Archivo permitió dividir el servicio sin reescribir las pruebas desde cero.
- La separación `app`/`start` facilita comprobaciones de importación y futuras pruebas de integración.
- Medir con Lighthouse antes de tocar El Archivo dio una línea base objetiva y permitió localizar cada salto de maquetación por su elemento.
- Separar la lógica pura de la vista (`archivoCatalog.js`, `turntableMotion.js` y `ambientColor.js`) permitió probarla sin navegador.

### Qué cambiaría

- Habría sido útil disponer de una prueba de humo de navegador para el arrastre y el Diario antes de extraer módulos.
- La documentación de variables de entorno debería haber acompañado antes al cambio de `mailer.js`.
- El debate JWT debería cerrarse con una prueba de despliegue multiinstancia, no solo con una decisión teórica.
- Las mediciones de CLS en flujos con interacción varían entre pasadas; conviene repetir cada medición al menos dos veces antes de darla por buena.

## Trabajo abierto

- Pasa al Sprint 4: El Velo guarda la reflexión en la pista del día siguiente si se envía después de medianoche (Issue #60, con el Pull Request #75 en revisión).
- Pasa al Sprint 4: en El Archivo, volver a pulsar el disco que ya suena lo reinicia (Issue #76).
- Verificar manualmente en navegador el dock global, los modales y el Diario extraído.
- Revisar a mano los géneros que asigna Apple Music y completar la portada del disco sin coincidencia.
- Añadir una prueba de humo sobre la URL pública al final del job `deploy`.
- Comprobar en el navegador el avance automático del estante con un disco que suene completo.
- Decidir si se migra la sesión a JWT stateless o se mantiene la sesión en memoria con una configuración de una sola instancia.
- Completar las verificaciones heredadas del Sprint 1 y del Sprint 2: correo real, primer administrador, endpoint de usuario activo y Pull requests de GitHub.
