---
type: Arquitectura
title: Arquitectura del MVP (Sprint 3)
description: Capas comprobables del backend y del frontend, modelos de Mongoose, caché de El Archivo, validaciones compartidas, módulos del refactor del Sprint 3 y galería y tocadiscos de El Archivo.
timestamp: 2026-12-02
---

# Arquitectura

## Backend

- **API/presentación:** [server.js](../backend/server.js) define las rutas HTTP, valida entradas básicas y construye respuestas; exporta `{ app, start }`, de modo que `app` se puede importar sin conectar a MongoDB ni abrir un puerto, y registra manejadores globales de `404` y de error con respuesta JSON bajo `/api`. [httpErrors.js](../backend/httpErrors.js) aporta `HttpError` para los errores con estado. [diaryRouter.js](../backend/diaryRouter.js) expone las rutas del diario, [debateRouter.js](../backend/debateRouter.js) expone las del muro, [veloRouter.js](../backend/veloRouter.js) expone la escucha ciega y la administración de su cola, y [archivoRouter.js](../backend/archivoRouter.js) expone el catálogo, el detalle y la búsqueda de El Archivo, traduciendo errores de dominio a HTTP. [adminRouter.js](../backend/adminRouter.js) agrupa las rutas de administración de usuarios y [cmsRouter.js](../backend/cmsRouter.js), la gestión de discos, calendario y debates del panel, [operationsRouter.js](../backend/operationsRouter.js), su sección de salud, y [healthRouter.js](../backend/healthRouter.js) indica la versión en marcha y si MongoDB responde.
- **Lógica de aplicación:** [userModel.js](../backend/userModel.js), [authMiddleware.js](../backend/authMiddleware.js), [sessionService.js](../backend/sessionService.js), [loginLimiter.js](../backend/loginLimiter.js), [signupLimiter.js](../backend/signupLimiter.js), [clientIp.js](../backend/clientIp.js), [adminMiddleware.js](../backend/adminMiddleware.js), [validation.js](../backend/validation.js), [timeConstants.js](../backend/timeConstants.js), [diaryService.js](../backend/diaryService.js), [debateService.js](../backend/debateService.js), [debateConstants.js](../backend/debateConstants.js), [catalogAdminService.js](../backend/catalogAdminService.js), [veloCalendarService.js](../backend/veloCalendarService.js), [operationsService.js](../backend/operationsService.js), [linkChecker.js](../backend/linkChecker.js), [linkAuditService.js](../backend/linkAuditService.js), [adminActions.js](../backend/adminActions.js), [veloService.js](../backend/veloService.js), [veloConstants.js](../backend/veloConstants.js), [archivoService.js](../backend/archivoService.js), [archivoConstants.js](../backend/archivoConstants.js), [archivoUtils.js](../backend/archivoUtils.js), [archivoErrors.js](../backend/archivoErrors.js), [httpJsonClient.js](../backend/httpJsonClient.js), [lastfmClient.js](../backend/lastfmClient.js), [youtubeClient.js](../backend/youtubeClient.js), [archivoCache.js](../backend/archivoCache.js), [vinylMapper.js](../backend/vinylMapper.js) y [vinylResponse.js](../backend/vinylResponse.js) gestionan usuarios, sesión, roles, límites de acceso, validaciones compartidas, entradas del diario, debates, pistas del Velo, reflexiones a ciegas, normalización musical, adaptadores externos, caché de El Archivo y la representación pública compartida de los vinilos. `archivoService.js` queda como orquestador y delega el transporte, los proveedores, la caché y el mapeo en los módulos anteriores.
- **Datos:** [database.js](../backend/database.js) conecta Mongoose con MongoDB; `userModel.js` usa el modelo persistente `User`, [sessionModel.js](../backend/sessionModel.js) define `Session` con el hash del token y su caducidad, [diaryModel.js](../backend/diaryModel.js) define `DiaryEntry` con referencia a `User` y un `vinylId` opcional, [debateModel.js](../backend/debateModel.js) define `Debate` con autor, portada opcional (`coverImageUrl`), flag de anonimato (`isAnonymous`), estado y fecha de publicación, un `vinylId` opcional y reacciones como arrays de `ObjectId`, [veloTrackModel.js](../backend/veloTrackModel.js) define `VeloTrack` con una pista única por fecha, metadatos musicales, un `vinylId` opcional y un array de reflexiones con `userId` y `text`, y [vinylModel.js](../backend/vinylModel.js) define `Vinyl` con la ficha musical, la clave de catálogo única y el repositorio de caché. Los tres repositorios de Diario, Muro y Velo pueblan `vinylId` con los campos públicos de `Vinyl`.
- **Datos de desarrollo:** [seedDebate.js](../backend/seedDebate.js) crea un debate inicial idempotente con portada musical. Reutiliza un administrador existente o crea un autor técnico si la base de datos todavía no tiene ninguno.
- **Servicios transversales:** [logger.js](../backend/logger.js) registra actividad, [htmlUtils.js](../backend/htmlUtils.js) escapa HTML y serializa valores para scripts inline, y [mailer.js](../backend/mailer.js) prepara el correo de confirmación. `mailer.js` exige `BACKEND_URL` para construir el enlace de verificación y ya no usa una URL de producción hardcodeada.

## Modelos de datos

Mongoose define las colecciones persistentes del MVP. Los repositorios encapsulan las consultas y los servicios de dominio no importan Express ni Mongoose.

- **`User`** ([userModel.js](../backend/userModel.js)): `email` único, contraseña hasheada con bcrypt, `role` (`usuario` por defecto), `status` y `verificationToken`.
- **`Session`** ([sessionModel.js](../backend/sessionModel.js)): `tokenHash` único con el SHA-256 del token, `email`, `emailKey` en minúsculas para cerrar todas las sesiones de una cuenta, `role`, `createdAt` y `expiresAt`, con un índice TTL que elimina las caducadas (D-45).
- **`LoginAttempt`** ([loginAttemptModel.js](../backend/loginAttemptModel.js)): hash de la red o de la cuenta como `_id`, `kind` (`cuenta`, `red` o `registro`), `count` y `expiresAt`, con un índice TTL. No guarda la IP ni el correo (D-46).
- **`LinkAudit`** ([linkAuditModel.js](../backend/linkAuditModel.js)): un único documento con el último informe de enlaces (`report`: fechas, recuentos e incidencias) y `runningUntil`, que impide dos revisiones a la vez y vence solo (D-56).
- **`PushSubscription`** ([pushSubscriptionModel.js](../backend/pushSubscriptionModel.js)): `userId` como `ObjectId` de `User`, `endpoint` único con la dirección que da el proveedor push, `keys` para cifrar los mensajes, `createdAt` y `lastSentAt` con el último aviso diario (D-58).
- **`DiaryEntry`** ([diaryModel.js](../backend/diaryModel.js)): `userId` como `ObjectId` de `User`, `text`, `title` opcional, `vinylId` opcional como `ObjectId` de `Vinyl`, `clientRequestId` opcional y `createdAt`, que pone el servidor salvo en los ecos escritos sin conexión. Un índice único por `userId` y `clientRequestId` evita guardar dos veces el mismo envío (D-57). La consulta por `userId` sostiene el aislamiento del diario.
- **`Debate`** ([debateModel.js](../backend/debateModel.js)): `title` y `content` obligatorios, `coverImageUrl` opcional, `isAnonymous` booleano con `false` por defecto, `authorId` como `ObjectId` de `User`, `vinylId` opcional como `ObjectId` de `Vinyl`, `status` (`borrador` o `publicado`), `publishedAt` opcional y `createdAt`. Los debates anteriores a D-55 no tienen `status` ni `publishedAt` y cuentan como publicados. `reactions` es un subesquema con tres arrays de `ObjectId`: `profundo`, `melancolico` y `rompeEsquemas`.
- **`VeloTrack`** ([veloTrackModel.js](../backend/veloTrackModel.js)): `releaseDate` obligatoria y única, `audioUrl`, `title`, `artist`, `coverUrl` opcional, `vinylId` opcional como `ObjectId` de `Vinyl` y `createdAt`. `reflections` es un array de subdocumentos con `userId` como `ObjectId` de `User`, `text` y `createdAt`; la unicidad de `releaseDate` impide dos pistas para el mismo día.
- **`Vinyl`** ([vinylModel.js](../backend/vinylModel.js)): `title` y `artist` obligatorios, `album` y `coverUrl` opcionales, `genre` normalizado, `youtubeVideoId` opcional pero validado, `lastFmInfo` como subdocumento sin `_id`, `catalogKey` obligatoria y única, `curatedAt` si la ficha se ha guardado desde el panel, `createdAt`, `updatedAt` y `lastAccessedAt`. El repositorio encapsula la búsqueda por clave, el listado filtrado, el `upsert` atómico, la actualización por identificador y el registro del último acceso.

## Frontend

- **Presentación:** las páginas HTML de [backend/frontend/](../backend/frontend/) contienen las vistas pública, privada, de administración y de escucha ciega; [diario.html](../backend/frontend/diario.html) renderiza el historial “Ecos”, el formulario de escritura con título opcional, el selector de vinilo y la vista de lectura de cada eco; [muro.html](../backend/frontend/muro.html) y [muro.js](../backend/frontend/js/muro.js) renderizan las tarjetas de debate, sus portadas, sus reacciones, el autor sin dominio de correo y el mini-vinilo enlazado, iguales para todos los roles; [velo.html](../backend/frontend/velo.html) y [velo.js](../backend/frontend/js/velo.js) implementan los estados ciego, revelado y entre entregas de la escucha ciega, el reproductor, el mini-vinilo revelado, el formulario de reflexión y el muro de voces. Las reflexiones largas del muro se muestran colapsadas y “Leer más” abre un modal de lectura completa sobre un backdrop oscurecido. El Archivo se implementa en [archivo.html](../backend/frontend/archivo.html) y [archivo.js](../backend/frontend/js/archivo.js): la vista presenta la galería de portadas, el buscador, la ficha detallada y el tocadiscos; cada portada se puede poner en el plato con su botón o arrastrándola, y el reproductor oculto de YouTube se activa al cargar el disco. Desde el rediseño del Sprint 3, la vista se apoya en [archivoCatalog.js](../backend/frontend/js/archivoCatalog.js), [archivoGallery.js](../backend/frontend/js/archivoGallery.js), [turntableDeck.js](../backend/frontend/js/turntableDeck.js), [turntableMotion.js](../backend/frontend/js/turntableMotion.js), [ambientColor.js](../backend/frontend/js/ambientColor.js) y [listeningShelf.js](../backend/frontend/js/listeningShelf.js), y El Mapa en [archiveMap.js](../backend/frontend/js/archiveMap.js), [spainMap.js](../backend/frontend/js/spainMap.js) y [mapa.css](../backend/frontend/css/mapa.css). Las piezas compartidas de la Tarea 7 viven en [vinilos.css](../backend/frontend/css/vinilos.css), [vinylPicker.js](../backend/frontend/js/vinylPicker.js) y [vinylPlayer.js](../backend/frontend/js/vinylPlayer.js). La navegación de las demás vistas incluye el enlace a El Archivo. El refactor del Sprint 3 extrajo el módulo inline de [diario.html](../backend/frontend/diario.html) a [diario.js](../backend/frontend/js/diario.js) y añadió [youtubeApi.js](../backend/frontend/js/youtubeApi.js), [constants.js](../backend/frontend/js/constants.js), [modal.js](../backend/frontend/js/modal.js) y [apiError.js](../backend/frontend/js/apiError.js) como piezas compartidas.
- **Comunicación:** [api.js](../backend/frontend/js/api.js) centraliza las peticiones de negocio, incluidas `crearEntradaDiario`, `listarDiario`, `eliminarEntradaDiario`, `listarDebates`, `reaccionarDebate`, `listarDebatesAdmin`, `crearDebateAdmin`, `actualizarDebateAdmin`, `eliminarDebateAdmin`, `obtenerVeloDelDia`, `reflexionarVelo`, `crearPistaVelo`, `listarPistasVelo`, `actualizarPistaVelo`, `listarCatalogoArchivo`, `obtenerDiscoArchivo`, `buscarArchivo`, `obtenerMapa` y `obtenerRelacionados`, y [auth.js](../backend/frontend/js/auth.js) añade el token, comprueba la sesión y cierra sesión. Solo El Diario define su propio cierre, `window.ejecutarLogout`, porque antes tiene que borrar los ecos guardados en el dispositivo. `api.js` lee JSON o texto según el `Content-Type`, lanza `ApiError` con estado y código cuando la respuesta no es satisfactoria, y `auth.js` distingue la sesión caducada por el estado `401`. La creación de ecos y la creación y edición de debates y pistas aceptan `vinylId` opcional.

## Frontera exacta

El frontend llama a rutas relativas que empiezan por `/api`. Express las recibe en `server.js`; allí se aplican `authMiddleware` y, cuando corresponde, `isAdminMiddleware`, antes de delegar en el modelo o la lógica. Las páginas estáticas se sirven desde `frontend` con [frontendAssets.js](../backend/frontendAssets.js), que añade a `express.static` un ETag por contenido y compone `/sw.js` con la lista de archivos y su versión (D-57).

En el diario, `server.js` actúa como composición: crea `DiaryRepository` y `createDiaryService` inyectando `userModel` y `VinylRepository`, y después crea `createDiaryRouter` con el servicio y `authMiddleware`. Así `diaryService.js` no importa Express ni Mongoose, y `diaryRouter.js` no accede a la base de datos.

El borrado usa `DiaryRepository.deleteByIdForUser(id, userId)`, que ejecuta `findOneAndDelete({ _id: id, userId })`. La consulta incluye la propiedad del eco, de modo que un usuario no puede borrar entradas ajenas. Si el eco no existe o pertenece a otro usuario, la API responde `404` sin distinguir ambos casos.

En el frontend, `diario.html` no llama a `fetch` directamente: usa `api.listarDiario()` al cargar la página, `api.crearEntradaDiario(text, title, vinylId, { clientRequestId, writtenAt })` al enviar cada eco, a través de la cola descrita en [Sin conexión](#sin-conexión), y `api.eliminarEntradaDiario(id)` al borrar un eco. El formulario incluye el selector compartido de vinilos y la lectura muestra el mini-vinilo cuando el eco tiene uno enlazado. `api.js` usa rutas relativas `/api` y `fetchAutenticado`, que añade `Authorization: Bearer` desde `localStorage` y gestiona el `401`.

En el muro, `server.js` compone `DebateRepository` y `createDebateService` inyectando `userModel` y `VinylRepository`, y después crea `createDebateRouter` con el servicio y `authMiddleware`. El router solo sirve para leer y reaccionar (D-59), y aplica autenticación opcional al `GET`: sin cabecera devuelve el muro público con `reactedByMe` en `false`; con token válido lo calcula para el usuario. `POST /:id/react` exige sesión. Crear, editar, programar y borrar corresponde a `cmsRouter.js`, en `/api/admin/debates`, que usa el mismo servicio. El borrado delega en `DebateRepository.deleteById`, que valida el `ObjectId` y usa `findByIdAndDelete`; si no encuentra el debate, el servicio lanza `DebateNotFoundError` y la ruta responde `404`. La creación y la edición aceptan `isAnonymous` como booleano opcional y `vinylId` como referencia opcional a `Vinyl`; el servicio normaliza ambos y rechaza valores inválidos.

Las reacciones se guardan como arrays de `ObjectId` por tipo. El catálogo vive en `debateConstants.js` con tres claves y sus etiquetas exactas: `profundo` (“Profundo”), `melancolico` (“Melancólico”) y `rompeEsquemas` (“Rompe esquemas”). Si el usuario ya había reaccionado, `DebateRepository.toggleReaction` ejecuta `$pull`; si no, `$addToSet`. La respuesta expone `label`, `count`, `reactedByMe`, `coverImageUrl`, `isAnonymous` y, cuando existe, el resumen `vinyl`. En el frontend, `muro.html` usa `api.listarDebates()` al cargar y `api.reaccionarDebate(id, reaction)` al pulsar un botón. `muro.js` reutiliza las clases existentes y actualiza solo el contenedor de reacciones. No distingue roles.

Las reflexiones de más de 250 caracteres se renderizan colapsadas: `muro.js` muestra un recorte de 250 caracteres con `...` y añade un botón “Leer más”. La tarjeta y el botón abren `crearModalLectura`, un diálogo único creado al cargar el módulo que muestra título, autor, fecha y contenido completo. El modal bloquea el scroll del documento, guarda la posición previa y la restaura al cerrar mediante la “X”, el backdrop o `Escape`; los clics en `.reactions-container` y en el mini-vinilo se excluyen para no interferir con las reacciones ni con la escucha.

Los avisos de `mostrarEstado` usan la clase `is-visible` y una transición CSS de opacidad y desplazamiento. Salvo los mensajes persistentes de carga, error de carga y muro vacío, cada aviso se oculta con `setTimeout` a los 3,5 segundos y se marca como `hidden` al terminar la transición de 350 ms.

La portada se guarda como `coverImageUrl` opcional. El servicio recorta la URL, limita su longitud y exige los protocolos `http` o `https`; el modelo aplica además `trim` y `maxlength`. Si la tarjeta no tiene portada o la imagen falla, el frontend usa el placeholder existente.

El router obtiene el autor visible recortando el dominio del correo (`admin@querencia.es` se devuelve como `authorName: "admin"`), así que el correo completo no sale de la API (D-53). Si la cuenta ya no existe, devuelve `la Administración`. Si `isAnonymous` es `true`, devuelve `authorName: null`, la tarjeta muestra “Publicado por Anónimo” y la API no filtra el correo del autor.

En El Velo, `server.js` compone `VeloRepository` y `createVeloService` inyectando `userModel`, y después crea `createVeloRouter` con el servicio, `authMiddleware` e `isAdminMiddleware`. `GET /api/velo/today` resuelve primero el `ObjectId` del usuario y busca la pista cuya `releaseDate` coincide con el día actual. Si el `userId` no aparece en `reflections`, la respuesta contiene solo `_id` y `audioUrl`, y la vista devuelve ese `_id` como `trackId` al enviar la reflexión para que no se guarde en la pista de otro día (#60); si ya participó, devuelve los metadatos y todas las reflexiones. Si hoy no hay pieza, `veloRouter.js` responde `200` con `{ resting: true, lastListening }`: `getLastListening` busca con `VeloRepository.findLatestBefore` la última entrega anterior a hoy, y el router solo añade título, artista, portada y `vinyl` si el usuario reflexionó sobre ella (D-43). `POST /api/velo/today/reflect` valida y recorta el texto, comprueba que no exista una reflexión previa del mismo usuario y añade el subdocumento con una actualización atómica que filtra por `reflections.userId: { $ne: userId }`. La participación repetida responde `409`. Las reflexiones se devuelven con `text`, `userId` e `isMine`, calculado en el router, pero nunca con el correo.

La fecha diaria se calcula con `Intl.DateTimeFormat` en `Europe/Madrid` y se normaliza a medianoche UTC antes de guardarla. El modelo declara `releaseDate` como único, de modo que no puede haber dos pistas para el mismo día. Los endpoints administrativos `POST /api/velo/tracks`, `GET /api/velo/tracks` y `PUT /api/velo/tracks/:id` exigen sesión y rol `admin`; el listado añade el estado `past`, `today` o `future`, y la edición bloquea las pistas pasadas para preservar el histórico y las que ya tienen reflexiones, porque se escribieron para esa canción (`409` con `TRACK_HEARD`, como el calendario). Un intento de duplicar fecha responde `409`.

En el frontend, `velo.html` mantiene dos estados excluyentes. El estado ciego solo monta el reproductor y el textarea; no inserta título, artista ni portada en el DOM. `velo.js` usa `api.obtenerVeloDelDia()` al cargar y `api.reflexionarVelo(text)` al enviar. Cuando la API responde con la pista revelada, se renderizan la portada, los metadatos, el reproductor y el muro de reflexiones con `textContent`; la reflexión propia se marca como “Tu reflexión” y las demás se numeran como “Voz 01”, “Voz 02”, etc. Con `resting`, la vista muestra el estado entre entregas (`#emptyState`): la pausa, la última escucha en `#restLast` (o solo la fecha, velada) con su mini-vinilo y tres enlaces `.rest-path` a El Archivo, El Diario y El Muro. La tarjeta de carga se retrasa 0,45 s para que una respuesta rápida no la muestre, y el campo de la reflexión solo se enfoca con puntero fino y sin desplazar la página. El reproductor usa `<audio controls>` para archivos directos y transforma los enlaces conocidos de YouTube, Spotify, SoundCloud, Vimeo y Bandcamp en iframes embebibles que no muestran los metadatos antes de tiempo.

La administración de El Velo vive en `admin.html`: el calendario mensual programa discos de El Archivo (D-55) y, debajo, un formulario permite programar una pista suelta para hoy o para una fecha futura. La tabla muestra fecha, título, artista, número de reflexiones y estado, y el botón “Editar” rellena ese formulario para actualizar una pista de hoy o futura que nadie haya escuchado; las demás aparecen como “Histórica” o “Ya escuchada”. `api.js` centraliza las llamadas `crearPistaVelo`, `listarPistasVelo` y `actualizarPistaVelo`. Desde T14, el panel comprueba el acceso con `GET /api/admin/dashboard` antes de cargar, lista los oyentes con su rol y su verificación, confirma los borrados en un diálogo propio (`#confirmModal`) y muestra estados de carga, vacío y error con reintento en la lista y en la cola. Para un administrador, la insignia de perfil que pinta `auth.js` enlaza con el panel.

El login de `index.html` y el callback de Google redirigen a `muro.html`. El registro intenta iniciar sesión automáticamente para entrar al muro; si la cuenta sigue pendiente de verificación, muestra el aviso y no crea una sesión ficticia.

El seed se ejecuta con `node backend/seedDebate.js` desde la raíz o con `npm run seed` desde `backend`. Conecta directamente con Mongoose, busca un debate por título para no duplicarlo, completa la portada si el debate ya existía sin ella y resuelve el autor con `SEED_AUTHOR_EMAIL`, con el primer administrador o con un autor técnico `seed@querencia.local`. No imprime credenciales y cierra la conexión al terminar.

## El Archivo — arquitectura de la discoteca interactiva

### Composición y frontera

`server.js` compone `VinylRepository` y `createArchivoService` sin que el servicio importe Express ni Mongoose. Después construye `createArchivoRouter` con el servicio y `authMiddleware`. El router solo conoce el contrato del servicio, y el servicio solo conoce el contrato del repositorio y un `fetchImpl` inyectable. Esta separación permite probar la lógica de caché con dobles de red y de base de datos, sin levantar MongoDB ni consumir APIs reales.

La frontera HTTP queda fijada en `/api/archivo`. Las tres rutas aplican autenticación mediante `router.use(authMiddleware)`: la búsqueda externa no queda expuesta a visitantes anónimos y el catálogo y el detalle conservan el mismo nivel de acceso que El Velo. La autorización de roles no interviene porque El Archivo es una función de consulta y escucha, no de administración.

### Modelo `Vinyl` y repositorio

El esquema `Vinyl` declara dos campos obligatorios de identidad visible (`title` y `artist`), un campo de publicación (`album`), una portada externa (`coverUrl`), un género normalizado (`genre`), el identificador de reproducción (`youtubeVideoId`), un subdocumento `lastFmInfo` y una clave de catálogo (`catalogKey`). El subdocumento `lastFmInfo` usa `_id: false` porque pertenece al vinilo y no necesita identidad propia:

| Campo de `lastFmInfo` | Contenido |
|---|---|
| `mbid` | Identificador del proveedor: `itunes:<colección>` o `itunes:song:<pista>` para iTunes, o el MusicBrainz de Last.fm. |
| `url` | Enlace a la ficha en Apple Music (o en Last.fm, si la creó el respaldo), validado como `http` o `https`. |
| `listeners` | Número de oyentes, normalizado a entero no negativo. |
| `playcount` | Número de reproducciones, normalizado a entero no negativo. |
| `duration` | Duración en milisegundos, o `null` si no se conoce. |
| `published` | Año o fecha de publicación según el proveedor. |
| `summary` | Resumen biográfico o descriptivo sin HTML. |
| `tags` | Etiquetas normalizadas y limitadas. |
| `album` | Álbum de referencia. |
| `fetchedAt` | Momento de la última extracción externa; alimenta el TTL. |

`catalogKey` se calcula con `buildCatalogKey(artist, title)` en [archivoUtils.js](../backend/archivoUtils.js). La función elimina tildes y signos, convierte a minúsculas, separa palabras con guiones y compone `artista::titulo`. El índice único del campo impide duplicados aunque dos peticiones lleguen simultáneamente. El hook `pre('validate')` recalcula la clave a partir de los campos visibles para que un documento creado directamente con `new Vinyl(...)` tampoco pueda quedar sin clave.

`VinylRepository` encapsula las operaciones de persistencia: `findByCatalogKey`, `findById`, `findAll`, `create`, `upsertByCatalogKey`, `updateById` y `touchById`. El `upsert` usa `findOneAndUpdate` con `$set`, `$setOnInsert`, `upsert: true` y `runValidators: true`. El `updatedAt` se renueva en cada escritura, mientras que `createdAt` solo se fija en la inserción. Las actualizaciones de refresco conservan la clave original del documento para no crear una segunda ficha si el proveedor devuelve una variante tipográfica del título.

### Servicio externo y adaptadores

`archivoService.js` define un servicio inyectable con `createArchivoService`. La inyección de `fetchImpl`, `now`, `logger`, las claves y los endpoints permite reproducir escenarios de error sin red. El servicio no persiste ni responde HTTP: normaliza, decide, delega y devuelve un resultado de dominio.

[metadataProvider.js](../backend/metadataProvider.js) elige el proveedor de la ficha. iTunes es el principal en las búsquedas y en los refrescos; Last.fm solo interviene si `ARCHIVO_LASTFM_ENABLED` está activo, hay clave y iTunes no ha encontrado el disco. Si Last.fm rechaza la clave, deja de consultarse durante una hora (`LASTFM_RETRY_AFTER_MS`).

El adaptador de iTunes, [itunesClient.js](../backend/itunesClient.js), consulta `https://itunes.apple.com/search` con `media=music`, `entity=album`, un máximo de diez resultados y la tienda de `ARCHIVO_ITUNES_COUNTRY` (España por defecto). No envía ninguna clave. Puntúa cada álbum por coincidencia de artista y título o por cobertura de la consulta, y a igualdad prefiere un álbum completo a un sencillo. Del título se retiran sufijos de edición como «(Remastered)», «(Edición …)» o «- Single». La portada se pide a 600 px, el enlace a Apple Music se limpia de parámetros de seguimiento y la duración se calcula sumando las pistas con `lookup`. Para refrescar una ficha se consulta `lookup` por su identificador; una ficha sin identificador de iTunes solo se sustituye si hay una coincidencia exacta de canción o álbum.

El adaptador de Last.fm construye una URL sobre `LASTFM_API_URL`, añade `method`, `api_key`, `format=json` y los parámetros de cada operación. La búsqueda usa `track.search` con un máximo de cinco candidatos; la selección puntúa coincidencias exactas de artista y título y conserva el orden de relevancia cuando no hay coincidencia exacta. La ficha se completa con `track.getInfo`, que aporta álbum, etiquetas, resumen, duración y portada. Si `track.getInfo` falla pero la búsqueda devolvió un candidato, el servicio continúa con los datos de búsqueda y registra el incidente. Si no hay ningún candidato, devuelve un error de dominio de tipo “no encontrado”.

El adaptador de YouTube tiene dos niveles. El primero es YouTube Data API: si `YOUTUBE_API_KEY` existe, consulta `search` con `part=snippet`, `type=video`, `videoCategoryId=10` y `maxResults=1`, y valida que el identificador tenga once caracteres. El segundo es un fallback de scraping sobre `https://www.youtube.com/results?search_query=...` que solo se ejecuta si `YOUTUBE_SCRAPING_ENABLED` no está desactivado. El fallback busca un `videoId` o un enlace `/watch?v=` en el HTML. Cualquier fallo de YouTube se registra y se traduce en `youtubeVideoId: null`; no invalida la ficha cultural ni impide guardar el vinilo.

Los errores del servicio se clasifican para que el router pueda responder con precisión: `ArchivoValidationError` para entradas inválidas, `ArchivoNotFoundError` para discos inexistentes, `ArchivoConfigurationError` para claves ausentes o rechazadas, `ArchivoTimeoutError` para abortos por tiempo y `ArchivoUpstreamError` para fallos de red, estados HTTP no satisfactorios o respuestas malformadas. El router traduce estas clases a `400`, `404`, `503`, `504` y `502`, respectivamente.

### Flujo de caché

El flujo se diseña como cache-aside con escritura de refresco:

1. Normalización de la entrada y cálculo de la clave cuando el cliente envía artista y título.
2. Lectura de MongoDB. Una ficha revisada en el panel (`curatedAt`) se devuelve tal cual, sin refrescarla ni buscarle otro vídeo (D-55). Si la ficha está vigente, se devuelve sin consultar el proveedor de metadatos y se actualiza `lastAccessedAt`. Si falta el audio, se intenta resolver con YouTube como máximo una vez al día para no consumir cuota en cada búsqueda.
3. Si la ficha está caducada, se refresca con el proveedor (`lookup` de iTunes) y, si el audio aún no existe, a YouTube. La actualización se hace por `_id`, no por `catalogKey`, para evitar duplicados si cambia la grafía canónica.
4. Si el refresco falla, se devuelve la ficha anterior con `stale: true`. La lectura sigue disponible aunque el proveedor esté caído o limite las consultas.
5. Si no hay ficha, se resuelve el candidato con el proveedor (iTunes y, si está habilitado, Last.fm), se intenta YouTube y se ejecuta `upsertByCatalogKey`.
6. Si el `upsert` choca con el índice único porque otra petición ganó la carrera, el servicio vuelve a leer por `catalogKey` y devuelve la ficha existente. La operación es idempotente desde el punto de vista del cliente.

La vigencia se calcula con `lastFmInfo.fetchedAt` y, si falta, con `updatedAt` o `createdAt`. El TTL por defecto es de treinta días. La decisión de usar un TTL largo se justifica porque los metadatos musicales cambian poco y porque el coste de una ficha obsoleta es menor que el de agotar una cuota gratuita. El detalle completo de la justificación económica está en [decisiones.md](decisiones.md).

### Catálogo y contrato de respuesta

El servicio `getCatalog` obtiene los vinilos, filtrados opcionalmente por género o artista, y devuelve una lista plana `{ total, generos, discos }`. Cada disco es el resumen público de `toVinylSummary` más `year`, el año extraído de `lastFmInfo.published` con `extractReleaseYear` (o `null` si no hay un año reconocible); la ficha completa de Last.fm no viaja en el catálogo. Los discos se ordenan por artista y título con el orden alfabético español, y `generos` devuelve `{ etiqueta, total }` ordenado de mayor a menor. El género usa el campo normalizado, de modo que Last.fm puede devolver etiquetas como “flamenco”, “copla” o “bulerías” y todas ellas se presentan como “Flamenco” cuando el mapa de géneros las reconoce. Este endpoint sustituye en el Sprint 3 a `GET /api/archivo/cajones`, que agrupaba en el servidor y respondía `{ agrupacion, total, cajones }`; la agrupación visual es ahora responsabilidad del cliente (D-35).

El detalle de un disco devuelve la ficha completa, incluida `lastFmInfo` y `catalogKey`, más `playable`, un booleano derivado de la presencia de `youtubeVideoId`. La búsqueda devuelve `{ disco, cached, created, stale }`. El estado HTTP es `201` cuando se inserta una ficha y `200` cuando se reutiliza una existente, aunque el cuerpo conserva los tres indicadores para que el cliente pueda mostrar el origen del dato.

### Interacción del cliente

`archivo.html` mantiene una estructura en cuatro piezas: el buscador, la galería de portadas, el tocadiscos y el diálogo de ficha. En escritorio, el tocadiscos ocupa una columna fija a la derecha de la galería; en móvil (hasta 900 px) se apila entre el buscador y la colección. La página carga `archivo.js` como módulo, que a su vez reutiliza `api.js` y la cabecera de `auth.js`. `archivo.js` conserva en memoria la lista de discos y un `Map` de vinilos por `_id`; el render crea los nodos con `createElement` y `textContent`, sin interpolar datos externos en HTML.

La consulta usa `api.listarCatalogoArchivo()` una sola vez; un identificador de petición evita que una respuesta antigua sobrescriba una nueva. [archivoCatalog.js](../backend/frontend/js/archivoCatalog.js) normaliza la respuesta, construye los filtros por género, filtra en cliente y calcula las fuentes de portada: las URL de iTunes se piden a 300 px con `srcset` de 600 px, y las de Last.fm que queden se reescriben a JPEG de 300 px con `srcset` de 500 px. [archivoGallery.js](../backend/frontend/js/archivoGallery.js) pinta cada `.sleeve-item` con un botón que abre la ficha, la funda con la portada en carga diferida, el vinilo que asoma al pasar el ratón, los metadatos y el botón «Poner en el tocadiscos». Sin portada, la funda se imprime como un cartón con título y artista. Mientras carga, la galería muestra fundas de espera con las mismas medidas que las reales, y el HTML ya incluye las primeras para que la maquetación no salte.

Los filtros por género son botones con `aria-pressed`, el primero «Todo». Si un filtro no deja discos visibles, se muestra un estado con «Ver todo el archivo»; si el archivo está vacío o la consulta falla, se muestran sus estados, el de error con un reintento.

### El Mapa y la línea temporal

El Mapa es una sección plegable de `archivo.html` (D-60). La primera vez que se abre, `archivo.js` pide `GET /api/mapa`; con `#mapa` en la dirección se abre al entrar.

- **Servidor.** [mapaService.js](../backend/mapaService.js) lee los discos del repositorio y busca a cada artista en [origenesArtistas.js](../backend/origenesArtistas.js). El resultado tiene los territorios con sus artistas y fuentes, el rango de años y, para cada disco, sus territorios. [mapaRouter.js](../backend/mapaRouter.js) lo publica sin sesión. No escribe nada en MongoDB.
- **Varios artistas.** Un nombre como «Michel Camilo & Tomatito» se busca primero entero y después por partes. El disco cuenta en todos los territorios encontrados.
- **Dibujo.** [spainMap.js](../backend/frontend/js/spainMap.js) tiene la silueta como coordenadas propias y la proyecta en un SVG decorativo. Los puntos son botones HTML colocados encima, así que reciben el foco y se anuncian con su recuento.
- **Filtros.** [archiveMap.js](../backend/frontend/js/archiveMap.js) pinta los puntos, la lista de procedencias y las décadas, y avisa a `archivo.js` de lo elegido. `filterCatalog` combina género, territorio y década, y cada control enseña los recuentos que deja el resto. «Sin ubicar» y «Sin fecha» son opciones como las demás.
- **Cierre.** Al cerrar la sección se quitan sus filtros, para que la galería no quede filtrada sin que se vea por qué.

### Discos relacionados

La sección «Si te gustó este disco...» está al final de la ficha (D-61). `openDetail` la pide a `GET /api/archivo/:id/relacionados` a la vez que la ficha, y un fallo en una no afecta a la otra.

- **Servidor.** [relacionadosService.js](../backend/relacionadosService.js) compara el disco con los demás del repositorio. Los vínculos salen de [vinculosArtistas.js](../backend/vinculosArtistas.js) y de los discos que dos artistas firman juntos; las afinidades, del género, el estilo, la época y la procedencia. No escribe nada en MongoDB.
- **Ruta pública.** [relacionadosRouter.js](../backend/relacionadosRouter.js) se monta en `/api/archivo` antes que `archivoRouter`, que exige sesión en todas sus rutas.
- **Grafo y lista.** [relatedDiscs.js](../backend/frontend/js/relatedDiscs.js) pinta las dos cosas con los mismos datos y el mismo filtro. Las líneas son un SVG decorativo y los discos, botones HTML con su nombre completo. El grafo es una sola parada de tabulador: dentro se avanza con las flechas.
- **Saltar de disco.** Elegir uno abre su ficha en el mismo diálogo. Al cerrar, el foco vuelve a la portada con la que se empezó.
- **Respuestas tardías.** Un contador propio descarta la respuesta de una ficha que ya no está abierta.

### Buscador, ficha y tocadiscos

El buscador queda encima de la galería. El formulario envía una consulta libre con `api.buscarArchivo({ query })` a `POST /api/archivo/buscar`; el cliente también puede enviar `{ artist, title }` juntos. El disco devuelto se fusiona en la lista en su sitio alfabético con `mergeDisc`, se resalta con `.is-found`, recibe el foco y, si el filtro activo lo ocultaría, el filtro vuelve a «Todo». Los fallos `400`, `404`, `502` y `504` muestran el `message` del servidor; un `503` muestra un texto genérico sin detalles de configuración. Todos ofrecen un reintento con la última consulta.

La ficha se abre con un clic simple en la portada. La delegación de clics de la galería descarta el clic si acaba de terminar un arrastre; `openDetail` pinta inmediatamente los datos básicos de la tarjeta y lanza `api.obtenerDiscoArchivo(id)`. El `detailRequestId` invalida respuestas de aperturas anteriores. La portada se precarga fuera del DOM y solo se pinta al terminar de cargar, con la miniatura de la galería como vista previa y la versión de 300 px como respaldo; al abrir o cerrar la ficha, `clearDiscoCover` vacía `src` y `srcset` e incrementa un contador que descarta los `load` y `error` tardíos (D-40). `renderDetail` inserta la sinopsis y las etiquetas con `textContent`, construye las métricas con `dt`/`dd` y valida con `new URL` el enlace externo, que solo se muestra si lleva a Apple Music. El modal bloquea el scroll, atrapa el foco, se cierra con la «X», el fondo o `Escape` y restaura la posición de scroll y el foco en la portada de origen.

Un disco llega al plato por tres vías: el botón «Poner en el tocadiscos» de la tarjeta, el mismo botón de la ficha o el arrastre. Cada `.sleeve-item` declara `draggable="true"`; `dragstart` guarda el identificador y el `youtubeVideoId` en `DataTransfer` y usa la funda como imagen de arrastre, `dragover` resalta el plato como destino, `drop` recupera el vinilo del `Map` y `dragend` limpia las clases visuales. `playVinyl` reutiliza el patrón de carga de El Velo: `loadYouTubeApi` inyecta el script una sola vez, `ensureYouTubePlayer` crea un único `YT.Player` dentro de un contenedor oculto y `loadVideoById`/`playVideo` inician la escucha. Si el vinilo no tiene `youtubeVideoId`, el plato muestra un aviso y el botón de reproducción queda deshabilitado.

[turntableDeck.js](../backend/frontend/js/turntableDeck.js) traduce los estados de YouTube (`idle`, `playing`, `paused`, `ended`) al tocadiscos. El giro lo calcula [turntableMotion.js](../backend/frontend/js/turntableMotion.js), un modelo puro con aceleración y frenada lineales: 33⅓ RPM (0,2 °/ms), 1,2 s hasta la velocidad nominal y 1,9 s hasta detenerse en el ángulo alcanzado, con cada fotograma acotado a 100 ms. Un bucle de `requestAnimationFrame` aplica `rotate()` al vinilo y a la galleta del mini tocadiscos, y se detiene cuando el disco está parado o si el usuario prefiere movimiento reducido. El brazo usa la propiedad `--arm-angle`: 0° en reposo, 26° al entrar en los surcos y hasta 46° junto a la galleta, según el progreso que `archivo.js` lee cada segundo con `getCurrentTime`/`getDuration`. La galleta muestra la portada recortada en círculo (D-34). [ambientColor.js](../backend/frontend/js/ambientColor.js) importa ColorThief bajo demanda, lee la portada con `crossOrigin="anonymous"`, acota saturación y luminosidad y devuelve el latón de Querencia ante cualquier fallo; el color se aplica a la propiedad `--ambient`, declarada con `@property` para que el halo cambie con una transición.

Bajo el tocadiscos, el estante de escucha (`#listeningShelf`) guarda la cola de discos en espera. [listeningShelf.js](../backend/frontend/js/listeningShelf.js) separa el modelo de la cola (`createListeningQueue`, persistido en `localStorage` con la clave `querencia_estante`) del pintado (`renderShelf`, que crea cada `.shelf-item` con su ordinal, la funda, el título y los botones adelantar, retirar y retrasar). [archivoGallery.js](../backend/frontend/js/archivoGallery.js) añade a las fundas con audio el botón `.sleeve-queue`, y `setQueueButtonState` lo cambia de «+» a «✓» cuando el disco ya espera. En `archivo.js`, `addToShelf` atiende el botón de la funda, el de la ficha (`#discoQueue`) y el arrastre desde la galería; los duplicados, los discos sin audio y el estante lleno se avisan en `#shelfStatus`. El estante está dentro del `<aside>` del tocadiscos, así que sus manejadores de arrastre detienen la propagación para que el plato no trate el mismo arrastre. `dropIndexFromPoint` calcula el hueco de inserción según la posición horizontal del puntero y `markDropIndex` lo marca con una línea de latón. Una funda arrastrada del estante declara `copyMove`, de modo que puede reordenarse o caer en el plato. `playVinyl` retira del estante el disco que suena, y el estado `ENDED` de YouTube pone a sonar el primero de la cola. En escritorio, `fitStickyDeck` ajusta la variable `--deck-top` de la columna `sticky` para que el tocadiscos y el estante quepan en la ventana (D-42).

En móvil, un `IntersectionObserver` sobre el tocadiscos muestra un mini tocadiscos fijo en el borde inferior cuando hay un disco cargado y el plato está fuera de la pantalla; su botón comparte `togglePlayback` con el del plato.

### Vinilos transversales y tocadiscos global

La Tarea 7 convierte `Vinyl` en una entidad compartida por Diario, Muro y El Velo. `Debate`, `DiaryEntry` y `VeloTrack` declaran un `vinylId` opcional con `ref: 'Vinyl'`, `default: null` e índice. `server.js` inyecta `VinylRepository` en `createDebateService`, `createDiaryService` y `createVeloService`. Los servicios normalizan el identificador solo cuando se envía y, si el repositorio está presente, comprueban que el vinilo exista antes de guardar; un identificador inválido o inexistente se traduce en un error de validación y responde `400`. La inyección es opcional para no romper las suites que construyen los servicios con dobles sin El Archivo.

[vinylResponse.js](../backend/vinylResponse.js) centraliza la representación pública del vinilo. `VINYL_POPULATE_FIELDS` limita la población a `title`, `artist`, `album`, `coverUrl`, `genre` y `youtubeVideoId`; `toVinylSummary` construye `{ _id, title, artist, album, coverUrl, genre, youtubeVideoId, playable }`, y `resolveVinylSummary` acepta un documento con `vinyl` o con `vinylId` poblado. Los repositorios de Diario, Muro y Velo aplican ese `populate` en sus consultas de lectura. Los routers añaden `vinyl` y `vinylId` a la respuesta solo cuando existe un vinilo enlazado, de modo que las publicaciones sin vínculo conservan exactamente el contrato anterior. En la edición de una pista del Velo, `vinylId` ausente mantiene el vínculo y `null` o la cadena vacía lo eliminan.

En el frontend, [vinylPicker.js](../backend/frontend/js/vinylPicker.js) construye el selector compartido. Al enfocar el buscador consulta `GET /api/archivo/discos` mediante `api.listarCatalogoArchivo()`, elimina duplicados y filtra en cliente por título, artista, álbum o género. El catálogo se cachea en memoria durante la página. El selector se monta en el diálogo administrativo de El Muro, en el formulario de la cola de El Velo y en el formulario de El Diario. En El Muro y en El Velo la autorización real sigue en el backend: solo un administrador puede crear o editar la publicación que lleva el vínculo. En El Diario, el usuario autenticado adjunta el vinilo a su propio eco y el aislamiento por `userId` no cambia.

[vinylPlayer.js](../backend/frontend/js/vinylPlayer.js) renderiza el mini-vinilo y el tocadiscos global. `appendMiniVinyl` solo pinta el disco cuando la publicación contiene un `vinyl` poblado, de modo que un debate o una pista sin vínculo no genera un falso reproductor. El mini-vinilo muestra la carátula, el título y el artista, se activa con clic y se puede arrastrar con un MIME propio y una copia JSON en `text/plain`. El primer clic o arrastre crea un dock fijo, carga la YouTube Iframe API una sola vez y monta un `YT.Player` oculto bajo demanda. El dock permite pausar, reanudar y cerrar; si el vinilo no tiene `youtubeVideoId`, muestra un aviso y deshabilita el control de reproducción. Los mini-vinilos aparecen en las tarjetas y el modal del Muro, en la lectura del Diario y en el estado revelado de El Velo; el estado ciego nunca revela la ficha del vinilo.

### Variables y operación

La configuración vive en `backend/.env`, que `server.js` carga con una ruta fija, y se documenta en `backend/.env.example`. La búsqueda de discos no necesita clave; `ARCHIVO_ITUNES_ENABLED` y `ARCHIVO_ITUNES_COUNTRY` ajustan el proveedor principal y `ARCHIVO_LASTFM_ENABLED` habilita el respaldo de Last.fm. Las claves `LASTFM_API_KEY` y `YOUTUBE_API_KEY` no se envían al navegador ni se guardan en MongoDB, y un fallo de configuración responde `503` con un mensaje genérico. `ARCHIVO_CACHE_TTL_DAYS` y `ARCHIVO_HTTP_TIMEOUT_MS` permiten ajustar la política sin modificar código. `LASTFM_API_URL`, `YOUTUBE_API_URL` y `YOUTUBE_SEARCH_URL` existen para pruebas controladas y para adaptar el servicio a un proxy o a un entorno de integración. `BACKEND_URL` es obligatoria para construir el enlace de verificación del correo y debe apuntar al origen público o local del backend.

## Sin conexión

Desde el Sprint 4, Querencia se puede instalar y El Diario funciona sin red (D-57).

| Archivo | Qué hace |
|---|---|
| [manifest.webmanifest](../backend/frontend/manifest.webmanifest) | Nombre, colores e iconos de la aplicación instalada |
| [sw.js](../backend/frontend/sw.js) | Service Worker: red primero y, si falla, la copia guardada |
| [offline.html](../backend/frontend/offline.html) | Página para lo que no se guarda, como el panel. No depende de ningún otro archivo |
| [pwa.js](../backend/frontend/js/pwa.js) | Registra el Service Worker y busca su versión nueva en cada visita |
| [diaryOutbox.js](../backend/frontend/js/diaryOutbox.js) | Ecos pendientes y borradores en IndexedDB (`querencia-diario`), separados por cuenta |
| [diarySync.js](../backend/frontend/js/diarySync.js) | Cola de envío, sin DOM: orden, reintentos y estado de la conexión y de la sesión |

Un eco sigue siempre el mismo camino, con red o sin ella:

1. Se guarda en IndexedDB con un `clientRequestId` aleatorio.
2. Se envía a `POST /api/diario`. Si el servidor lo confirma, sale de la cola.
3. Si no llega, queda como «Pendiente de sincronizar». Se reintenta al volver la conexión, al volver a la pestaña, al abrir El Diario y con «Sincronizar ahora».

`GET /sw.js` no es el archivo tal cual: el servidor le antepone la constante `APP_SHELL`, con los archivos que hay que guardar y una versión calculada a partir de su contenido. Se sirve con `Cache-Control: no-cache`. Quedan fuera los archivos cuyo nombre empieza por `admin`.

`solicitarCierreSesion`, en [auth.js](../backend/frontend/js/auth.js), es el único camino para cerrar sesión: avisa si queda algo sin enviar, cierra la sesión en el servidor y vacía IndexedDB.

## Avisos de El Velo

| Archivo | Qué hace |
|---|---|
| [pushConfig.js](../backend/pushConfig.js) | Lee y comprueba las claves VAPID. Sin ellas, los avisos quedan apagados |
| [pushService.js](../backend/pushService.js) | Direcciones admitidas, altas, bajas, prueba y envío diario |
| [pushRouter.js](../backend/pushRouter.js) | Rutas de `/api/push` y secreto del envío diario |
| [pushDevice.js](../backend/frontend/js/pushDevice.js) | Suscripción del navegador, sin hablar con la API |
| [veloNotices.js](../backend/frontend/js/veloNotices.js) | Control para activar y desactivar los avisos en El Velo |

El recorrido de un aviso (D-58):

1. La tarea diaria llama a `POST /api/push/cron/velo` con su secreto.
2. `pushService.notifyToday()` comprueba que hoy hay pista, en hora de Madrid, y anota la fecha en cada suscripción antes de enviar.
3. `web-push` cifra el mensaje para cada navegador y lo entrega a su proveedor.
4. `sw.js` recibe `push` y enseña la notificación. Al pulsarla, `notificationclick` va a la pestaña de El Velo si está abierta, o abre una nueva.

`solicitarCierreSesion` da de baja el dispositivo antes de cerrar la sesión, y `adminRouter.js` borra las suscripciones de una cuenta antes de eliminarla.

## Refactor del Sprint 3

El Sprint 3 no cambia los endpoints ni los contratos de respuesta. Su objetivo es reducir duplicación y separar responsabilidades antes de seguir ampliando el MVP. El detalle de tareas, criterios y riesgos está en [sprint-3.md](sprint-3.md).

- **Validaciones compartidas (T1).** `validation.js` concentra `isValidObjectId`, `normalizeVinylId`, `resolveUserId` y `normalizeHttpUrl`; `timeConstants.js` expone `DAY_IN_MILLISECONDS`. Diario, Muro, El Velo y El Archivo conservan sus clases de error y sus mensajes, pero dejan de duplicar la lógica.
- **El Archivo por adaptadores (T2).** `archivoService.js` orquesta; `httpJsonClient.js` gestiona timeout y respuesta; `lastfmClient.js` y `youtubeClient.js` encapsulan proveedores; `archivoCache.js` aplica TTL y refresco; `vinylMapper.js` construye la respuesta completa; `archivoErrors.js` define los errores de dominio.
- **API endurecida (T3).** `userModel.js` usa errores codificados y `getAll()` proyecta solo campos públicos; `server.js` revierte registros si falla el correo, separa `401` de `500`, escapa HTML, serializa el callback OAuth y responde JSON en los `404`; `database.js` propaga el fallo de conexión y `mailer.js` exige `BACKEND_URL`.
- **Frontend modular (T4).** `youtubeApi.js` centraliza la carga de YouTube, `constants.js` unifica el MIME de arrastre y la zona horaria, `modal.js` concentra la trampa de foco, `apiError.js` tipa los errores HTTP y `diario.js` sale del HTML inline. `admin.js` y `auth.js` construyen sus nodos con `textContent`.
- **Sesión.** El Sprint 3 mantuvo la sesión en memoria. Desde el Sprint 4 se guarda en MongoDB: `sessionService.js` crea, busca y cierra las sesiones, `authMiddleware.js` las comprueba en cada petición y todas las instancias comparten las mismas (D-45).
- **Acceso.** Desde el Sprint 4, `loginLimiter.js` limita los intentos fallidos de inicio de sesión, `signupLimiter.js` limita las altas por red, `clientIp.js` obtiene la IP real en App Engine y CORS solo admite el origen de `BACKEND_URL` (D-46, D-48). Los dos límites comparten la colección `loginattempts`.
- **Salud y versión.** El workflow escribe el commit en la variable `COMMIT_SHA` de `app.yaml`, porque App Engine no recibe el repositorio Git, y `GET /api/health` lo devuelve. Sin esa variable, o si no es un commit completo, devuelve `local`. La ruta no expone el motivo de un fallo, que solo queda en el registro del servidor. [verificarDespliegue.js](../backend/scripts/verificarDespliegue.js) la usa después de cada despliegue (D-49).

## Panel editorial

Desde el Sprint 4, `admin.html` tiene cinco secciones: Oyentes, El Archivo, El Velo, El Muro (D-55) y Salud (D-56). Cada una se carga al abrirla y tiene su propia dirección (`#archivo`, `#velo`, `#muro`, `#salud`).

**Servidor.** [cmsRouter.js](../backend/cmsRouter.js) comprueba la sesión y el rol en la entrada y convierte cada error de dominio en un estado y un `code`. [operationsRouter.js](../backend/operationsRouter.js) hace lo mismo con la salud. Comparten el tratamiento de errores de [adminActions.js](../backend/adminActions.js). La lógica está en estos servicios:

- [catalogAdminService.js](../backend/catalogAdminService.js): lista, valida, crea, corrige y borra discos, busca en iTunes y cuenta en cuántas pistas, ecos y debates aparece cada disco.
- [veloCalendarService.js](../backend/veloCalendarService.js): compone el mes, asigna, mueve, intercambia y quita pistas, y calcula los días seguidos programados. Usa las mismas funciones de fecha que El Velo, con la zona de Madrid.
- [debateService.js](../backend/debateService.js): añade la edición y el estado de publicación. `DebateRepository.findPublished` filtra en la consulta lo que puede ver cualquiera.
- [operationsService.js](../backend/operationsService.js): reúne los recuentos de sesiones, límites y contenido, y cierra sesiones.
- [linkAuditService.js](../backend/linkAuditService.js): lanza la revisión de enlaces, guarda el último informe y señala los discos corregidos después. Las comprobaciones están en [linkChecker.js](../backend/linkChecker.js), que no depende de ningún paquete y también usa [vigilarEnlaces.js](../backend/scripts/vigilarEnlaces.js) en la tarea semanal.

**Navegador:**

| Módulo | Qué hace |
|---|---|
| [admin.js](../backend/frontend/js/admin.js) | Oyentes, cola de El Velo y arranque del panel |
| [adminTabs.js](../backend/frontend/js/adminTabs.js) | Pestañas, con flechas del teclado y dirección propia |
| [adminUi.js](../backend/frontend/js/adminUi.js) | Avisos y diálogos de confirmación |
| [adminCatalog.js](../backend/frontend/js/adminCatalog.js) | Lista de discos, buscador de iTunes y formulario |
| [youtubeTester.js](../backend/frontend/js/youtubeTester.js) | Prueba de un vídeo de YouTube antes de guardarlo |
| [adminCalendar.js](../backend/frontend/js/adminCalendar.js) | Calendario de El Velo, con arrastre y diálogo por día |
| [adminDebates.js](../backend/frontend/js/adminDebates.js) | Borradores, programación y vista previa |
| [adminHealth.js](../backend/frontend/js/adminHealth.js) | Sesiones, límites, contenido y revisión de enlaces |
| [madridTime.js](../backend/frontend/js/madridTime.js) | Conversión entre la hora de Madrid y la fecha ISO |
| [dom.js](../backend/frontend/js/dom.js) | Creación de nodos con `textContent` |

Los estilos están en [admin.css](../backend/frontend/css/admin.css).

## Endpoints

`server.js` monta los routers de dominio bajo `/api/diario`, `/api/debates`, `/api/velo`, `/api/archivo` (el público de relacionados y el que exige sesión) y `/api/mapa`, `adminRouter.js` bajo `/api` para la administración de usuarios, `cmsRouter.js` bajo `/api/admin` para la de contenidos y `operationsRouter.js` bajo `/api/admin/salud` para el estado de la aplicación. Las rutas de autenticación siguen definidas directamente en `server.js`.

### Autenticación, usuarios y administración

| Método | Ruta | Quién puede |
|---|---|---|
| GET | `/api/health` | Cualquiera; `200` con `{ status: 'ok', commit, db: 'ok' }` si MongoDB responde y `503` con `status` y `db` en `'error'` si no lo hace en 3 segundos |
| GET | `/api/auth/google` | Cualquiera |
| GET | `/api/auth/google/callback` | Proveedor OAuth |
| POST | `/api/registro` | Cualquiera; `429` con `Retry-After` y `code: 'TOO_MANY_SIGNUPS'` si su red supera 50 altas en 24 horas |
| GET | `/api/auth/verify/:token` | Cualquiera con el enlace |
| POST | `/api/login` | Cualquiera; `429` con `Retry-After` y `code: 'TOO_MANY_ATTEMPTS'` si supera el límite de intentos fallidos |
| POST | `/api/logout` | Cualquiera; cierra la sesión del token si se envía |
| GET | `/api/session` | Usuario con sesión |
| GET | `/api/admin/dashboard` | Administrador con sesión |
| GET | `/api/users` | Administrador con sesión; devuelve `email`, `role` y `status` |
| DELETE | `/api/users/:email` | Administrador con sesión; `400` si el correo llega vacío; `409` si intenta borrar su propia cuenta; cierra las sesiones abiertas de la cuenta borrada |

### Gestión de contenidos

Todas exigen sesión y rol de administrador: `401` sin sesión y `403` a un oyente. Los errores llevan `message` y `code`.

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/api/admin/discos` | Lista los discos con lo que le falta a cada uno; `buscar` filtra por texto y `revision=1` deja solo los incompletos |
| GET | `/api/admin/discos/:id` | Devuelve un disco y cuántas veces se usa en El Velo, El Diario y El Muro |
| POST | `/api/admin/discos` | Crea un disco; `409` con `VINYL_DUPLICATED` si ya existe |
| PUT | `/api/admin/discos/:id` | Corrige un disco y sus pistas de El Velo de hoy en adelante, salvo las que ya tienen reflexiones |
| DELETE | `/api/admin/discos/:id` | Borra un disco; `409` con `VINYL_IN_USE` si está en uso y no se envía `confirmar=1` |
| GET | `/api/admin/itunes` | Busca `termino` en iTunes por canciones o, con `tipo=album`, por álbumes; `502` o `504` si iTunes falla o tarda |
| GET | `/api/admin/velo/calendario` | Devuelve los días de `mes` (`AAAA-MM`, el actual por defecto) y la cobertura |
| PUT | `/api/admin/velo/calendario/:date` | Programa `vinylId`; `409` con `DATE_OCCUPIED` si hay pista y no se envía `replace` |
| POST | `/api/admin/velo/calendario/:date/mover` | Mueve la pista a `to`; si está ocupado, `swap` las intercambia |
| DELETE | `/api/admin/velo/calendario/:date` | Quita la pista; `409` con `TRACK_HEARD` si tiene reflexiones |
| GET | `/api/admin/debates` | Lista todos los debates con su estado: `borrador`, `programado` o `publicado` |
| POST | `/api/admin/debates` | Crea un borrador, publica ahora o programa con `publishedAt` |
| PUT | `/api/admin/debates/:id` | Edita un debate y su publicación |
| DELETE | `/api/admin/debates/:id` | Borra un debate |

### Salud operativa

También exigen sesión y rol de administrador.

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/api/admin/salud` | Recuentos de sesiones, límites, contenido y última revisión; una parte que falla llega como `null` |
| POST | `/api/admin/salud/sesiones/cerrar` | Cierra sesiones según `alcance`: `caducadas`, `propias` (menos la actual) o `cuenta`, con su `email` |
| GET | `/api/admin/salud/enlaces` | Devuelve el último informe de enlaces, o `report: null` si no hay ninguno |
| POST | `/api/admin/salud/enlaces/revisar` | Revisa ahora los vídeos y las portadas; `409` con `AUDIT_RUNNING` si ya hay una revisión en marcha |

### Diario

| Método | Ruta | Quién puede |
|---|---|---|
| POST | `/api/diario` | Usuario con sesión; crea una entrada propia con título opcional y `vinylId` opcional |
| GET | `/api/diario` | Usuario con sesión; lista solo sus entradas y añade `vinyl` cuando hay vínculo |
| DELETE | `/api/diario/:id` | Usuario con sesión; elimina solo un eco propio |

### Muro

| Método | Ruta | Quién puede |
|---|---|---|
| GET | `/api/debates` | Público; solo devuelve debates publicados cuya fecha ha llegado; con token válido añade `reactedByMe`; cada reacción incluye `label`, el debate incluye `coverImageUrl` e `isAnonymous` y añade `vinyl` si hay vínculo; `authorName` es el alias del autor, sin correo, y `null` si es anónimo |
| POST | `/api/debates/:id/react` | Usuario con sesión; alterna su reacción y devuelve `label`, `count` y `reactedByMe` |

### El Velo

| Método | Ruta | Quién puede |
|---|---|---|
| GET | `/api/velo/today` | Usuario con sesión; devuelve solo `_id` y `audioUrl` si no ha reflexionado, o la pista revelada con las reflexiones y el `vinyl` enlazado si ya participó; sin pista hoy, `200` con `{ resting: true, lastListening }` |
| POST | `/api/velo/today/reflect` | Usuario con sesión; guarda una reflexión de 1 a 5000 caracteres y devuelve la pista revelada; `trackId` opcional con la pista escuchada; `404` si no hay pista hoy; `409` si ya había participado o, con `code: 'TRACK_CHANGED'`, si `trackId` ya no es la de hoy |
| POST | `/api/velo/tracks` | Administrador con sesión; programa una pista única para una fecha de hoy o futura, con `vinylId` opcional |
| GET | `/api/velo/tracks` | Administrador con sesión; lista la cola con estado, número de reflexiones y `vinyl` si existe |
| PUT | `/api/velo/tracks/:id` | Administrador con sesión; edita una pista de hoy o futura, permite enlazar o desvincular `vinylId`; las pasadas son inmutables; `409` con `TRACK_HEARD` si ya tiene reflexiones |

### Avisos de El Velo

| Método | Ruta | Quién puede |
|---|---|---|
| GET | `/api/push/config` | Usuario con sesión; devuelve `pushEnabled` y la clave pública, o `null` si están apagados |
| POST | `/api/push/subscribe` | Usuario con sesión; `201` si el dispositivo es nuevo y `200` si ya estaba; `400` si la dirección no es de un proveedor conocido; `503` si están apagados |
| DELETE | `/api/push/unsubscribe` | Usuario con sesión; quita el dispositivo de `endpoint` o, sin él, todos los suyos |
| POST | `/api/push/test` | Administrador con sesión; envía una prueba a sus propios dispositivos |
| POST | `/api/push/cron/velo` | Quien tenga `PUSH_CRON_SECRET`, en la cabecera `X-Push-Cron-Secret`; avisa de la pista de hoy y devuelve solo recuentos |

### El Archivo

| Método | Ruta | Quién puede |
|---|---|---|
| GET | `/api/archivo/discos` | Usuario con sesión; admite filtros `genero` y `artista`; devuelve `{ total, generos, discos }` con los discos ordenados por artista y título y el año de publicación. Sustituye a `/api/archivo/cajones`, que ahora responde `404` |
| GET | `/api/archivo/disco/:id` | Usuario con sesión; devuelve la ficha completa con `lastFmInfo`, `catalogKey` y `playable`; `400` si el identificador no es válido y `404` si no existe |
| GET | `/api/archivo/:id/relacionados` | Cualquiera; devuelve `{ disco, relacionados }`, con el tipo y los motivos de cada relación y sin datos de usuarios; `400` si el identificador no es válido y `404` si no existe (D-61) |
| POST | `/api/archivo/buscar` | Usuario con sesión; recibe `{ query }` o `{ artist, title }`; responde `201` si crea la ficha y `200` si reutiliza la caché, con `{ disco, cached, created, stale }`; `400`, `502`, `503` o `504` ante entradas o proveedores no disponibles |
| GET | `/api/mapa` | Cualquiera; devuelve `{ total, ubicados, fueraDeEspana, sinUbicar, anios, territorios, discos }`, sin datos de usuarios (D-60) |
