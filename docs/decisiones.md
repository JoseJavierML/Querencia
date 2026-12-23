---
type: Decisiones
title: Decisiones técnicas detectadas
description: Decisiones observables en el código, el README y el historial, con las incorporaciones del Sprint 2, del refactor del Sprint 3, del rediseño de El Archivo y del Sprint 4.
timestamp: 2026-12-22
---

# Decisiones

## D-01 — Backend con Node.js y Express

**Qué se decidió:** usar Node.js y Express para la API REST.

**Por qué:** el [README](../README.md) indica que proporciona un entorno ligero y un ecosistema unificado en JavaScript.

**Estado:** vigente.

## D-02 — Frontend sin framework

**Qué se decidió:** usar HTML y JavaScript vanilla para la presentación.

**Por qué:** el [README](../README.md) indica que mantiene separada la presentación sin añadir una compilación de framework en la etapa inicial.

**Estado:** vigente.

## D-03 — Hash de contraseñas con bcrypt

**Qué se decidió:** almacenar contraseñas mediante un hash de bcrypt.

**Por qué:** el código usa `bcrypt.hash` al crear usuarios y `bcrypt.compare` al iniciar sesión.

**Estado:** vigente.

## D-04 — Sustitución de memoria por MongoDB

**Qué se decidió:** sustituir la implementación inicial en memoria por persistencia en MongoDB.

**Por qué:** el historial contiene el commit `04039b0` de configuración de la base de datos y el modelo actual usa Mongoose.

**Estado:** vigente. La especificación indicaba que el cambio debía conservar la capa lógica; la equivalencia completa queda por verificar.

## D-05 — Sesión en memoria conservada y debate JWT abierto

**Qué se decidió:** mantener durante el Sprint 3 el mecanismo actual de sesiones en memoria de `authMiddleware.js` (`Map` de tokens, `generateToken` y `deleteToken`) y no migrar todavía a JWT stateless. La alternativa JWT queda documentada como debate abierto.

**Por qué:** el Sprint 3 es un refactor sin funcionalidades nuevas y la prioridad es no romper las sesiones existentes ni el despliegue actual en Google App Engine. Cambiar el formato del token, la validación y el almacenamiento en el cliente exigiría una migración coordinada y una prueba de despliegue multiinstancia que no forman parte de este alcance. La opción conservadora mantiene el comportamiento observable del MVP.

**Limitación:** el `Map` vive en el proceso de Node.js. Las sesiones se pierden al reiniciar el servidor, al suspender la instancia o al atender una petición en otra instancia. App Engine standard puede escalar horizontalmente, por lo que la limitación es real y no solo teórica.

**Debate abierto:** migrar a un JWT firmado con `jsonwebtoken` (ya declarado en `package.json`) permitiría validar al usuario en cualquier instancia sin memoria compartida. Habría que decidir el secreto, la expiración, la revocación, la compatibilidad con los tokens actuales y el almacenamiento en `localStorage`. La decisión se deja para una historia específica y se plantea en el Pull Request del Sprint 3.

**Estado:** cerrada en el Sprint 4 y sustituida por D-45. Las sesiones se guardan en MongoDB y se descarta JWT.

## D-06 — CI y despliegue desde GitHub Actions

**Qué se decidió:** ejecutar pruebas en PR y en `main`, y desplegar después de las pruebas en `push` a `main`.

**Por qué:** está definido en [ci.yml](../.github/workflows/ci.yml).

**Estado:** vigente.

## D-07 — Cambio de destino de despliegue documentado

**Qué se decidió:** el workflow actual despliega en Google App Engine.

**Por qué:** `ci.yml` reconstruye `app.yaml` y ejecuta `gcloud app deploy`; el historial contiene `27b848b` con el cambio hacia GCP. El README ya documenta App Engine como destino.

**Estado:** vigente en el workflow; la disponibilidad de la URL pública sigue **Por verificar**.

## D-08 — Diario privado por usuario

**Qué se decidió:** `GET /api/diario` devuelve únicamente las entradas del usuario autenticado. El `userId` de cada entrada se resuelve a partir del email que viaja en la sesión y se almacena como `ObjectId` con referencia al modelo `User`.

**Por qué:** el diario es íntimo y privado; cada usuario debe poder leer solo sus propias entradas y MongoDB garantiza la integridad referencial mediante el `ObjectId`.

**Estado:** vigente.

## D-09 — Fecha generada por el servidor y contrato de la API

**Qué se decidió:** la fecha de la entrada se genera automáticamente en el backend en formato ISO mediante Mongoose (`createdAt`) y nunca la envía el cliente. El payload de la API usa nomenclatura en inglés: `POST /api/diario` recibe `{ text, title? }`, `DELETE /api/diario/:id` no recibe cuerpo y las respuestas de las entradas incluyen `_id`, `text`, `title`, `createdAt` y `userId`.

**Por qué:** evitar que un usuario manipule fechas falsas desde el navegador y mantener un contrato de API homogéneo en inglés.

**Estado:** vigente.

## D-10 — Validación del texto del diario

**Qué se decidió:** `text` es obligatorio, se recorta con `trim` y debe tener entre 1 y 5000 caracteres. Un texto inválido devuelve `400`.

**Por qué:** evitar entradas vacías y saturar la base de datos con contenido desmesurado en el MVP.

**Estado:** vigente.

## D-11 — Consumo de la API con rutas relativas

**Qué se decidió:** el frontend consume la API mediante `fetch` a rutas relativas que empiezan por `/api`, sin URL absoluta ni configuración de CORS en el cliente.

**Por qué:** el mismo código funciona en local y en el despliegue sin cambiar la URL base; `express.static` sirve el frontend desde el mismo origen y se evita depender de CORS o de variables de entorno en el navegador.

**Estado:** vigente.

## D-12 — Título opcional en las entradas del diario

**Qué se decidió:** `title` es opcional, se recorta con `trim`, tiene un máximo estricto de 50 caracteres y vale `''` cuando no se envía. En el historial se muestra el título y, si está vacío, un extracto de los primeros 40 caracteres del texto.

**Por qué:** permite identificar cada eco de forma rápida sin obligar al usuario a titularlo, y mantiene la barra lateral compacta cuando no hay título.

**Estado:** vigente.

## D-13 — Borrado de ecos con verificación de propiedad

**Qué se decidió:** `DELETE /api/diario/:id` elimina la entrada mediante `findOneAndDelete({ _id: id, userId })`, de modo que la consulta solo encuentra ecos del usuario autenticado. Si el eco no existe o es de otro usuario, el servicio lanza `DiaryEntryNotFoundError` y la API responde `404`; sin sesión, responde `401`.

**Por qué:** impedir borrados cruzados entre usuarios y no revelar si existe una entrada ajena.

**Estado:** vigente.

## D-14 — Modelo `Debate` con reacciones del alma basadas en `ObjectId`

**Qué se decidió:** persistir los debates en el modelo `Debate` con `title` (obligatorio, recortado, máximo 120 caracteres), `content` (obligatorio, recortado, máximo 5000 caracteres), `coverImageUrl` (opcional, recortado, máximo 2048 caracteres y por defecto `null`), `isAnonymous` (booleano, por defecto `false`), `authorId` como `ObjectId` de `User`, `createdAt` generado por el servidor y un objeto `reactions` con tres claves fijas: `profundo`, `melancolico` y `rompeEsquemas`. Las etiquetas visibles son “Profundo”, “Melancólico” y “Rompe esquemas”, y viven junto a las claves en `REACTION_DEFINITIONS`. Cada clave es un array de `ObjectId` de usuarios, nunca un contador numérico. Las claves retiradas `intimo`, `inquietante` y `tecnologico` dejan de formar parte del subesquema; no se ejecuta una migración destructiva y la API solo expone las tres reacciones vigentes.

**Por qué:** los arrays permiten saber qué usuarios han reaccionado y evitan votos infinitos. El toggle se resuelve con dos operaciones atómicas: `$pull` si el usuario ya había votado y `$addToSet` si no había votado. Si un usuario vuelve a pulsar la misma reacción, se le retira el voto. Mantener claves estables sin acentos ni espacios evita problemas en MongoDB y permite cambiar la etiqueta visible sin migrar datos.

**Estado:** vigente.

## D-15 — Contrato y permisos del muro de debates

**Qué se decidió:** `POST /api/debates` exige `authMiddleware` y `adminMiddleware`, recibe `{ title, content, coverImageUrl, isAnonymous }` y responde `201`. Cuando `isAnonymous` es `true`, la respuesta devuelve `authorEmail: null` para no filtrar el correo del autor. `GET /api/debates` es público para respetar la lectura abierta del muro; si la petición incluye un token válido, calcula `reactedByMe` para el usuario y, si no lo incluye, devuelve ese campo en `false`. `POST /api/debates/:id/react` exige `authMiddleware`, recibe `{ reaction }` y devuelve `{ _id, reactions }` con el estado actualizado. `DELETE /api/debates/:id` exige `authMiddleware` y `adminMiddleware`, y responde `200` con `{ deleted: true, _id }`. Los errores se traducen a `400`, `401`, `403`, `404` o `500` según corresponda. No hay edición de debates en este MVP.

**Por qué:** la creación y el borrado quedan reservados a administración sin crear roles nuevos, mientras que la lectura puede ser anónima o personalizada sin duplicar endpoints. El frontend envía el token para que los botones conserven su estado `active` tras recargar.

**Estado:** vigente para leer y reaccionar. Desde D-53 el campo se llama `authorName` y contiene solo el alias. Desde D-59 no existen `POST /api/debates` ni `DELETE /api/debates/:id`: esas operaciones, y también la edición, están en `/api/admin/debates` con los mismos permisos.

## D-16 — Integración dinámica del muro en el frontend

**Qué se decidió:** `muro.html` deja de contener debates estáticos y carga las tarjetas desde `GET /api/debates` mediante `api.listarDebates()`. Las reacciones se envían con `api.reaccionarDebate(id, reaction)`, las nuevas reflexiones con `api.crearDebate(title, content, coverImageUrl, isAnonymous)` y el borrado con `api.eliminarDebate(id)`; todas añaden el token mediante `fetchAutenticado`. El autor se muestra sin el dominio del correo y, si `isAnonymous` es `true`, como “Publicado por Anónimo”. El renderizado reutiliza las clases existentes (`debate-grid`, `debate-card`, `album-cover-wrapper`, `album-cover`, `debate-meta`, `debate-title`, `debate-text`, `reactions-container`, `reaction-tag`, `count` y `active`), usa `coverImageUrl` como imagen principal con el placeholder como respaldo y el efecto de aura, usa el `label` que devuelve la API y emplea `textContent` para no inyectar HTML no confiable.

**Por qué:** mantiene intacta la maquetación y los estilos de scroll existentes, centraliza la comunicación en `api.js` y evita que un título o contenido malicioso se interprete como HTML.

**Estado:** vigente para la carga y las reacciones. Desde D-59, `muro.js` ya no crea ni borra, y `api.crearDebate` y `api.eliminarDebate` no existen.

## D-17 — Botón flotante de administración y autorización en servidor

**Qué se decidió:** `muro.js` construye un botón flotante fijo en la esquina inferior derecha, con el mismo icono de lápiz del Diario, y un diálogo modal de creación solo cuando `obtenerUsuarioActual()` devuelve `rol === 'admin'`. El botón no forma parte del flujo normal de la página ni del HTML estático. El diálogo incluye una casilla “Publicar como anónimo” con estilo propio y solo el textarea usa el scrollbar fino dorado del Diario; el contenedor del diálogo no añade `max-height` ni `overflow-y`. Para un oyente no se inserta ningún nodo del botón, del diálogo ni de las papeleras de las tarjetas en el DOM; `muro.html` solo aporta los estilos. La autorización real sigue en `POST /api/debates` y `DELETE /api/debates/:id` mediante `authMiddleware` e `isAdminMiddleware`, de modo que manipular `localStorage` solo produce un `403`.

**Por qué:** se evita dejar markup oculto o formularios inactivos para usuarios sin permiso, se mantiene el flujo de lectura limpio y no se confía en una comprobación de rol hecha en el navegador. El backend sigue siendo la única frontera de autorización.

**Estado:** sustituida por D-59 en lo que toca a la interfaz: el botón flotante, el diálogo y las papeleras se retiraron. Sigue vigente que la autorización se comprueba siempre en el servidor.

## D-18 — Seed idempotente para el muro

**Qué se decidió:** `seedDebate.js` crea un debate inicial sobre el duende, Camarón de la Isla y el consumo musical inmediato, con una portada de Camarón y Paco de Lucía. Busca el título antes de insertar para no duplicar datos y, si el debate ya existe sin portada, la completa. Carga `backend/.env` por ruta absoluta para que el script funcione desde la raíz del repositorio. Resuelve el autor con `SEED_AUTHOR_EMAIL`, con el primer usuario `admin` o, si no existe ninguno, con un autor técnico `seed@querencia.local` de rol `admin`, estado activo y contraseña aleatoria hasheada que no se imprime. La conexión se cierra al terminar.

**Por qué:** permite disponer de contenido inicial en una base vacía sin exigir una configuración manual previa, sin repetir el debate en ejecuciones sucesivas y sin exponer credenciales de una cuenta que no está pensada para iniciar sesión.

**Estado:** vigente.

## D-19 — Anonimato opcional y formato del autor en el muro

**Qué se decidió:** `Debate` incorpora `isAnonymous` como booleano con `false` por defecto. El servicio solo acepta booleanos y normaliza la ausencia del campo a `false`. El router devuelve `isAnonymous` en cada debate y, cuando es `true`, fuerza `authorEmail: null`; el frontend muestra “Publicado por Anónimo”. En los debates no anónimos, el autor visible es la parte local del correo (`admin@querencia.es` se muestra como `admin`). La casilla “Publicar como anónimo” solo existe en el diálogo de administración.

**Por qué:** el anonimato debe ser real también en la respuesta HTTP, no solo un cambio visual. Ocultar el dominio reduce ruido en la tarjeta sin perder la referencia del autor. Mantener el flag como booleano evita estados ambiguos y no requiere migración para los debates existentes, que pasan a valer `false`.

**Estado:** vigente. Desde D-53 el campo se llama `authorName` y contiene solo el alias.

## D-20 — Redirección posterior a la autenticación

**Qué se decidió:** el formulario de login de `index.html` y el callback de Google redirigen a `muro.html`, no a `diario.html`. Tras un registro correcto, el frontend intenta iniciar sesión con las mismas credenciales y, si la cuenta ya está activa, entra al muro. Si el backend la mantiene pendiente de verificación, se muestra el aviso y no se crea una sesión ficticia. El login usa `skipAuthRedirect` para que un `401` de credenciales no borre la sesión ni recargue la landing antes de mostrar el error.

**Por qué:** el muro es la entrada principal de la plataforma. El registro no puede garantizar una sesión válida porque `UserModel` exige verificar el correo; intentar el login automático cubre el caso de cuentas activas y deja explícito el caso pendiente sin debilitar la verificación.

**Estado:** vigente.

## D-21 — Lectura profunda en modal para reflexiones largas

**Qué se decidió:** las tarjetas cuyo `content` supera los 250 caracteres se muestran con un recorte de 250 caracteres y puntos suspensivos, acompañadas de un botón “Leer más”. La tarjeta y el botón abren un modal centrado con backdrop oscurecido, borde y acentos dorados, fondo translúcido con `backdrop-filter` y ancho máximo de 720 px. El modal muestra título, autor, fecha y contenido completo con `textContent`, sin interpretar HTML, y se cierra con la “X”, el backdrop o `Escape`. Al abrir guarda `window.scrollY`, bloquea el scroll del documento y lo restaura al cerrar para volver al mismo punto del muro. Los clics sobre `.reactions-container` y `.debate-delete` se excluyen para no interferir con reacciones ni borrados.

**Por qué:** expandir el texto dentro de la tarjeta deformaba la cuadrícula y obligaba a desplazar el muro. El modal concentra la lectura completa sin alterar la altura de las tarjetas y conserva la estética del proyecto. La restauración del scroll evita perder la posición de lectura.

**Estado:** vigente.

## D-22 — Avisos temporales con desvanecimiento

**Qué se decidió:** `mostrarEstado` aplica la clase `is-visible` para animar opacidad y desplazamiento, y programa un `setTimeout` de 3,5 segundos para retirar los avisos de publicación, borrado o error. Tras 350 ms de transición, el elemento recibe `hidden`. Los mensajes de carga, error de carga y muro vacío se marcan como persistentes y no se autodescartan. Cada nueva llamada cancela los temporizadores anteriores.

**Por qué:** los avisos ya no se acumulan indefinidamente en la pantalla, pero los estados estructurales del muro siguen visibles mientras sean relevantes.

**Estado:** vigente.

## D-23 — Rol `editor` documentado pero no implementado (YAGNI)

**Qué se decidió:** reconocer en la documentación la posibilidad futura de un rol `editor`, pero no implementarlo en el MVP. El código solo distingue `usuario` (mostrado como “Oyente”) y `admin`; `adminMiddleware.js` autoriza exclusivamente `req.user.role === 'admin'`. No existe una interfaz, una ruta ni una asignación de rol `editor` en la API.

**Por qué:** no hay un caso de uso aprobado que requiera un rol intermedio entre oyente y administrador. Aplicar YAGNI evita permisos sin probar, condicionales adicionales y una UI que no aporta valor al MVP. Documentar la intención conserva la idea para una iteración futura sin convertirla en deuda de código.

**Estado:** vigente. `editor` no se asigna ni se comprueba en el código actual.

## D-24 — Portadas mediante URL externa en lugar de subida multipart

**Qué se decidió:** `Debate.coverImageUrl` y `VeloTrack.coverUrl` almacenan una URL `http` o `https`, recortada y limitada a 2048 caracteres. No se implementa subida física de archivos, `multipart/form-data`, `multer` ni almacenamiento propio de imágenes. El frontend usa la URL como origen de la imagen y muestra el placeholder correspondiente si falta o falla.

**Por qué:** el MVP solo necesita mostrar una portada, no gestionarla. Depender de una URL externa evita administrar binarios, permisos, cuotas, carpetas y limpieza, mantiene el backend ligero y no exige un volumen persistente en App Engine. Si en el futuro se requiere subida física, se podrá añadir un servicio de almacenamiento manteniendo la URL como contrato de la API.

**Estado:** vigente.

## D-25 — Anonimato de las publicaciones administrativas con `isAnonymous`

**Qué se decidió:** el diálogo de creación del muro, disponible solo para `admin`, ofrece la casilla “Publicar como anónimo” y envía `isAnonymous`. El backend lo persiste como booleano con `false` por defecto, lo devuelve en cada debate y, cuando es `true`, fuerza `authorEmail: null`. El frontend muestra “Publicado por Anónimo” y no recibe el correo del autor.

**Por qué:** permite que el administrador publique sin exponer su identidad, algo útil para hilos de prueba o contenidos que deben leerse sin sesgo de autor. El anonimato se aplica en la respuesta HTTP, no solo en la vista, para que el dato no se filtre. Se limita al formulario administrativo porque en el MVP solo `admin` puede publicar; no se crea un sistema de identidad anónima separado ni se permite elegir autor.

**Estado:** vigente. Desde D-53 el campo se llama `authorName` y contiene solo el alias. Ver también D-19, que detalla el contrato y la normalización del campo.

## D-26 — Last.fm para los metadatos y YouTube para el audio

**Qué se decidió:** El Archivo separa la ficha cultural del vinilo de su reproducción. Last.fm aporta título, artista, álbum, portada, etiquetas, oyentes, reproducciones, duración, resumen y enlace canónico; YouTube aporta el identificador del vídeo que permite escuchar la obra. El modelo `Vinyl` guarda ambas dimensiones en un único documento, pero las resuelve con adaptadores independientes. Las tres rutas de El Archivo exigen `authMiddleware`, de modo que solo un usuario autenticado puede provocar llamadas externas.

**Por qué:** ninguna de las dos fuentes cubre por sí sola la experiencia completa. Last.fm es una fuente cultural madura y con una API gratuita adecuada para un proyecto académico, pero no ofrece reproducción musical completa; YouTube permite escuchar la obra, pero sus metadatos no están pensados como catálogo. Separar ambas responsabilidades permite sustituir un proveedor sin rehacer el otro, mantener la ficha aunque el audio no se resuelva y proteger las cuotas gratuitas detrás de la autenticación. No se almacena audio ni se descargan vídeos: solo se persiste el identificador de once caracteres.

**Estado:** vigente para la separación entre ficha y audio; el proveedor de la ficha cambia a iTunes en D-38. La integración visual se completó en [archivo.html](../backend/frontend/archivo.html) y [archivo.js](../backend/frontend/js/archivo.js): desde el rediseño del Sprint 3, la galería consume `GET /api/archivo/discos` (antes, los cajones consumían `GET /api/archivo/cajones`), la ficha detallada consume `GET /api/archivo/disco/:id` y el tocadiscos reproduce el `youtubeVideoId` con YouTube Iframe API. Queda pendiente la verificación manual del flujo completo en navegador con una sesión real y audios disponibles.

## D-27 — MongoDB como caché persistente de El Archivo

**Qué se decidió:** cada disco se persiste en la colección de `Vinyl` y se identifica por una `catalogKey` única construida a partir del artista y el título normalizados. Antes de llamar a Last.fm, el servicio busca por esa clave. La ficha se considera vigente mientras `lastFmInfo.fetchedAt` esté dentro de `ARCHIVO_CACHE_TTL_DAYS`, que vale treinta días por defecto. La escritura se hace con `findOneAndUpdate` y `upsert` atómicos; si el refresco de una ficha caducada falla, se devuelve la copia anterior con `stale: true`.

**Por qué:** las APIs gratuitas imponen límites de peticiones y el mismo disco puede buscarse muchas veces. Una caché persistente reduce el consumo, acelera la respuesta y mantiene el catálogo legible cuando el proveedor no está disponible. La clave normalizada evita duplicados por tildes, mayúsculas o signos; el índice único resuelve las carreras entre peticiones concurrentes; el TTL largo es proporcionado porque los metadatos musicales cambian poco. La caché no se usa como excusa para relajar la validación: las entradas siguen limitándose y las respuestas conservan los indicadores `cached`, `created` y `stale`. Los detalles del contrato están en [arquitectura.md](arquitectura.md).

**Estado:** vigente. `ARCHIVO_CACHE_TTL_DAYS` y `ARCHIVO_HTTP_TIMEOUT_MS` permiten ajustar la política sin tocar código.

## D-28 — YouTube Data API como vía principal y scraping como respaldo

**Qué se decidió:** la resolución del audio intenta primero YouTube Data API si `YOUTUBE_API_KEY` está configurada. La consulta usa `part=snippet`, `type=video`, `videoCategoryId=10`, `maxResults=1` y una cadena formada por artista, título, álbum y “official audio”. Si no hay clave, la cuota está agotada o la API falla, se intenta un fallback de búsqueda sobre la página pública de YouTube, condicionado a `YOUTUBE_SCRAPING_ENABLED`. El fallback busca un `videoId` o un enlace `/watch?v=` en el HTML. Cualquier fallo de YouTube se registra y se traduce en `youtubeVideoId: null`, sin impedir que la ficha cultural se guarde.

**Por qué:** la API oficial devuelve una estructura estable y verificable, pero consume cuota y exige una clave. El scraping no consume cuota, pero depende de un HTML cambiante y puede romperse sin aviso. Usar la API como vía principal y el scraping como respaldo ofrece continuidad operativa sin convertir una página no documentada en la única dependencia. Mantener `youtubeVideoId` opcional preserva el valor principal de El Archivo, que es el catálogo, y permite que un fallo temporal de audio se resuelva en una consulta posterior. El fallback se puede desactivar por configuración para cumplir con entornos que no permitan scraping.

**Estado:** vigente. `YOUTUBE_SCRAPING_ENABLED` vale `true` por defecto y puede desactivarse sin cambios de código.

## D-29 — Validaciones de dominio compartidas

**Qué se decidió:** concentrar `isValidObjectId`, `normalizeVinylId`, `resolveUserId` y `normalizeHttpUrl` en `validation.js`, y `DAY_IN_MILLISECONDS` en `timeConstants.js`. Cada servicio pasa su propia clase de error para conservar los mensajes y el estado HTTP.

**Por qué:** Diario, Muro, El Velo y El Archivo habían copiado las mismas comprobaciones. La duplicación ya había producido diferencias de mensajes y riesgo de divergencia. La inyección de la clase de error mantiene la traducción de cada router sin acoplar la validación a un dominio concreto.

**Estado:** vigente. Cubierto por `validation.test.js`.

## D-30 — El Archivo por adaptadores, caché y mapeador

**Qué se decidió:** dejar `archivoService.js` como orquestador y separar errores (`archivoErrors.js`), transporte HTTP con timeout (`httpJsonClient.js`), Last.fm (`lastfmClient.js`), YouTube (`youtubeClient.js`), política de caché (`archivoCache.js`) y respuesta pública (`vinylMapper.js`).

**Por qué:** el servicio mezclaba construcción de URLs, fetch, normalización, TTL, refresco y mapeo. La separación permite probar cada pieza con dobles, sustituir un proveedor sin tocar la caché y mantener el contrato HTTP sin cambios. `archivoService.js` sigue exportando las clases de error para no romper routers ni pruebas.

**Estado:** vigente. La suite de El Archivo cubre caché, refresco, `upsert`, errores HTTP, JSON malformado y timeout.

## D-31 — Errores codificados, proyección pública y arranque separado

**Qué se decidió:** `userModel.js` lanza errores con `code` y `getAll()` devuelve solo `email role status createdAt`; `server.js` traduce los códigos a `401`, `404`, `409` o `503`, revierte el registro si falla el correo, escapa el HTML de verificación, serializa los valores del callback OAuth y exporta `{ app, start }`. `database.js` propaga el fallo de conexión y `mailer.js` exige `BACKEND_URL`.

**Por qué:** los mensajes de error genéricos impedían distinguir credenciales inválidas de fallos internos y la lista de usuarios exponía el hash de contraseña y el token de verificación. El arranque separado permite importar la app en pruebas y comprobaciones sin abrir un puerto. La reversión del registro evita usuarios huérfanos cuando el correo no se puede enviar.

**Estado:** vigente. `npm start` conserva el entrypoint de App Engine y `node -e "require('./server')"` no tiene efectos secundarios.

## D-32 — Módulos compartidos del frontend y DOM seguro

**Qué se decidió:** extraer `youtubeApi.js` (carga única de la Iframe API), `constants.js` (`VINYL_MIME` y `TIME_ZONE`), `modal.js` (trampa de foco), `apiError.js` (`ApiError`) y `diario.js` (módulo que vivía inline). `admin.js` y `auth.js` construyen sus nodos con `createElement`/`textContent` y codifican el correo en la URL de borrado. El MIME de arrastre se unifica en `application/x-querencia-vinilo`.

**Por qué:** había tres copias del cargador de YouTube y dos MIME distintos para el mismo arrastre, lo que podía romper el dock global según el módulo que iniciara el evento. La interpolación de correos en `innerHTML` permitía inyección de HTML desde un dato de usuario. La extracción del Diario reduce el HTML y permite revisar el módulo como una unidad.

**Estado:** vigente. Los trece módulos pasan la comprobación de sintaxis; la verificación manual de arrastre, modales y Diario sigue pendiente.

## D-33 — Estrategia conservadora de sesión durante el refactor

**Qué se decidió:** no cambiar la estrategia de sesión en el Sprint 3. Se mantiene el `Map` en memoria y se documenta la limitación y la alternativa JWT en D-05 y en el Pull Request.

**Por qué:** el refactor debía preservar el comportamiento del MVP y no invalidar sesiones existentes. La migración a JWT requiere una historia propia, una prueba de despliegue multiinstancia y una decisión sobre revocación y expiración. Forzarla dentro del refactor habría mezclado un cambio funcional con la reorganización interna.

**Estado:** aplicada durante el Sprint 3; el debate se cierra en el Sprint 4 con D-45.

## D-34 — Portada en la galleta central del vinilo, no como *picture disc*

**Qué se decidió:** la portada del disco cargado se muestra en la galleta central (*center label*), recortada en círculo, y no cubriendo todo el plato como un *picture disc*. La galleta ocupa el 38 % del diámetro del vinilo: la proporción de la galleta clásica de un LP, cercana a un tercio, algo ampliada para que la portada se reconozca. A su alrededor queda el vinilo negro con surcos y brillos. Sin disco cargado, la galleta muestra el sello de Querencia.

**Por qué:**

1. *Percepción física del giro.* Una portada que cubre todo el plato apenas deja ver el movimiento: muchas carátulas tienen fondos lisos o simétricos y parecen quietas aunque giren. Los surcos negros con reflejos hacen visible la rotación a 33⅓ RPM, la aceleración y la frenada, y dan una referencia clara del avance del brazo fonocaptor desde el borde hasta la galleta.
2. *Integridad de la carátula.* El eje metálico (*spindle*) atraviesa el centro y el brazo pasa por encima del disco. En un *picture disc* ambos tapan o recortan partes de la portada, a menudo el título o la cara del artista. En la galleta solo la cubre el eje, en el centro, y el brazo nunca llega a ella.
3. *Contraste visual.* El anillo negro separa la imagen del borde estroboscópico del plato y del halo de luz ambiental, que toma su color de la misma portada. Sin esa separación, la carátula, el estroboscopio y el halo se confundían en una sola mancha de color.

**Estado:** vigente. Implementado en [archivo.html](../backend/frontend/archivo.html) (`.deck-label`) y [turntableDeck.js](../backend/frontend/js/turntableDeck.js); el mini tocadiscos de móvil usa la misma galleta.

## D-35 — Catálogo plano en `GET /api/archivo/discos` en lugar de cajones agrupados

**Qué se decidió:** sustituir `GET /api/archivo/cajones`, que agrupaba los vinilos en el servidor por género o artista, por `GET /api/archivo/discos`, que devuelve una lista plana `{ total, generos, discos }` ordenada por artista y título. Cada disco incluye el año de publicación y la respuesta incluye el recuento por género. La agrupación y el filtrado se hacen en el cliente. La ruta antigua se retira y responde `404`.

**Por qué:** la galería de portadas necesita una lista, no grupos. Mantener los cajones obligaba al cliente a aplanarlos, como ya hacía `vinylPicker.js`, y cada cambio de filtro repetía la consulta. Con una sola respuesta, el filtrado por género es inmediato y el resultado del buscador se fusiona en su sitio sin volver a pedir el catálogo. El año se calcula en el servidor para no enviar la ficha completa de Last.fm. Retirar la ruta en lugar de mantener las dos evita un contrato duplicado sin consumidores: los únicos clientes eran `archivo.js` y `vinylPicker.js`, migrados en el mismo cambio.

**Estado:** vigente. Cubierto por `archivoRouter.test.js` y `archivoService.test.js`.

## D-36 — Física del plato propia y luz ambiental con respaldo

**Qué se decidió:** modelar el giro del plato con un módulo propio y puro, `turntableMotion.js`, aplicado con `requestAnimationFrame` y `transform: rotate()`, sin bibliotecas de animación. ColorThief se importa bajo demanda desde un CDN solo cuando se carga un disco con portada; cualquier fallo devuelve el color latón de Querencia.

**Por qué:** una animación CSS `@keyframes spin` no permite detener el disco en el ángulo alcanzado ni frenarlo con inercia: al pausar, salta o se congela de golpe. Un modelo de velocidad con aceleración y frenada lineales reproduce el comportamiento de un plato real con pocas líneas y se puede probar sin navegador. Una biblioteca de animación añadiría peso a la página por una sola animación. ColorThief solo es útil cuando hay una portada que leer; cargarlo bajo demanda no penaliza la carga inicial, y el respaldo garantiza que el plato nunca quede sin luz si la portada no admite lectura de color o el CDN no responde.

**Estado:** vigente. Cubierto por `turntableMotion.test.js`; con `prefers-reduced-motion` el plato no gira.

## D-37 — Pruebas del frontend con jsdom fuera de la carpeta pública

**Qué se decidió:** probar los módulos ES del frontend con Jest y `jest-environment-jsdom`, transformándolos con `@babel/plugin-transform-modules-commonjs` solo en las pruebas. Las suites (`archivoCatalog.test.js`, `turntableMotion.test.js` y `archivoView.test.js`) viven en `backend/`, junto al resto, y no en `backend/frontend/`.

**Por qué:** hasta el Sprint 3 el frontend de El Archivo solo se verificaba a mano, y el rediseño tocaba la galería, el buscador y el tocadiscos a la vez. jsdom permite cargar el HTML real de la página con la API y YouTube simulados y comprobar la vista completa sin navegador ni red. La transformación con Babel evita convertir el frontend a CommonJS o añadir un empaquetador. `backend/frontend/` se sirve con `express.static`, de modo que una prueba guardada allí quedaría publicada.

**Estado:** vigente. Las dependencias son solo de desarrollo y no afectan al despliegue.

## D-38 — iTunes Search API como proveedor principal de metadatos y Last.fm como respaldo desacoplado

**Qué se decidió:** la ficha de cada disco de El Archivo sale de la API pública de búsqueda de iTunes, el catálogo de Apple Music. [itunesClient.js](../backend/itunesClient.js) busca álbumes por consulta libre o por artista y título, elige el que mejor encaja y prefiere un álbum completo a un sencillo; para las fichas antiguas exige una coincidencia exacta de canción o álbum. [metadataProvider.js](../backend/metadataProvider.js) usa iTunes en todas las búsquedas y refrescos y solo recurre a Last.fm si `ARCHIVO_LASTFM_ENABLED` está activo y la clave responde. El adaptador de Last.fm se conserva sin cambios de interfaz. Los datos se siguen guardando en el subdocumento `lastFmInfo`, con el identificador de iTunes en `mbid` (`itunes:<colección>` o `itunes:song:<pista>`), para no cambiar el modelo ni el contrato HTTP.

**Por qué:** la clave de Last.fm quedó bloqueada con `error 33` en todos los métodos y la plataforma ya no concede claves nuevas sin suscripción. iTunes no necesita clave ni impone una suscripción, de modo que la búsqueda deja de depender de un secreto con restricciones de cuota. Además clasifica mejor: aporta un género principal para cada disco, la fecha de publicación, la duración exacta de cada pista y portadas que se pueden pedir a cualquier tamaño (300 y 600 px en la galería). Con Last.fm, los 29 discos de la base de datos aparecían como «Sin clasificar», ninguno tenía año y 15 no tenían portada; tras la migración, 28 tienen género, año, duración y portada. Mantener Last.fm como respaldo opcional permite volver a usarlo si se dispone de una clave válida, sin acoplar el resto del servicio a ningún proveedor.

**Estado:** vigente. La interfaz no muestra referencias a Last.fm: el enlace de la ficha solo aparece cuando apunta a Apple Music. iTunes limita el número de consultas por minuto; la caché de treinta días (D-27) y el espaciado del script de migración absorben ese límite.

## D-39 — Configuración y secretos fuera del código y de las respuestas

**Qué se decidió:** `server.js` carga `backend/.env` con `path.join(__dirname, '.env')`, de modo que la configuración no depende de la carpeta desde la que se arranca el servidor. Cuando falta o se rechaza una clave externa, el router responde `503` con un mensaje genérico («La búsqueda externa no está disponible en este momento») y registra el detalle solo en el log del servidor; el frontend tampoco muestra el texto interno de un `503`. `.gitignore` bloquea `.env` y `.env.*` en la raíz y en `backend/`, salvo `.env.example`, que declara los nombres sin valores. El workflow de CI escribe `LASTFM_API_KEY` y `YOUTUBE_API_KEY` en el `app.yaml` generado a partir de los secretos del repositorio.

**Por qué:** arrancar el servidor desde la raíz del repositorio dejaba sin cargar `backend/.env`, y el error resultante («`LASTFM_API_KEY` no está configurada») llegaba tal cual al navegador, revelando el nombre de una variable interna. Bloquear todas las variantes de `.env` evita subir por error una copia local, y llevar las claves del despliegue a los secretos de GitHub impide que aparezcan en el repositorio o en el historial.

**Estado:** vigente. Desde D-38 la búsqueda no necesita ninguna clave; `LASTFM_API_KEY` solo se usa si el respaldo de Last.fm está habilitado. Los secretos `LASTFM_API_KEY` y `YOUTUBE_API_KEY` todavía no están dados de alta en el repositorio: hasta entonces el despliegue recibe valores vacíos.

## D-40 — Portada de la ficha precargada fuera del DOM y descartada por apertura

**Qué se decidió:** la ficha de El Archivo no asigna la URL de la portada directamente a la imagen visible. La de 600 px se descarga en un `Image` independiente y solo se pinta en `#discoCover` cuando ha cargado; si falla, se prueba una vez la de 300 px. Cada apertura y cada cierre de la ficha vacían `src` y `srcset`, muestran la funda neutra e incrementan un contador, de modo que un `onload` o un `onerror` de una apertura anterior se ignora. Mientras llega la portada grande, la ficha reutiliza la miniatura de 300 px que la galería ya tenía cargada.

**Por qué:** al reutilizar una única imagen y cambiar solo su `src`, el navegador seguía mostrando el *bitmap* del disco anterior hasta decodificar el nuevo, y al cambiar rápido de disco una carga lenta podía terminar después de la siguiente apertura. Precargar fuera del DOM garantiza que solo se pinta una portada completa y del disco correcto; el contador aplica a la imagen la misma protección que `detailRequestId` da a la petición de la ficha. La miniatura de la galería ya está en la caché del navegador, así que se muestra sin esperar a la red.

**Estado:** vigente desde el Pull Request #65. Las pruebas de regresión de [archivoView.test.js](../backend/archivoView.test.js) simulan la carga de la imagen para reproducir el cambio rápido de disco.

## D-41 — Ajustes móviles acotados a consultas de 480 px

**Qué se decidió:** los arreglos de maquetación en móvil se aplican solo dentro de consultas `@media (max-width: 480px)`, o en las consultas móviles que cada vista ya tenía, sin modificar las reglas de escritorio. En los menús de navegación, los enlaces se ajustan de línea alineados a la izquierda y con `white-space: nowrap`, para que ninguna etiqueta se parta ni quede fuera de la pantalla. Las rejillas de una columna usan `minmax(0, 1fr)` en lugar de `1fr`, para que un texto sin saltos no ensanche la columna. Las tablas anchas se desplazan dentro de su propia tarjeta con un ancho mínimo, en lugar de comprimir las columnas. Los controles táctiles miden al menos unos 30 px de alto.

**Por qué:** la revisión de la Issue #67 encontró que el Muro desbordaba hasta 619 px por el texto del vinilo enlazado en una rejilla `1fr`, y que El Velo cortaba los enlaces centrados por los dos lados. Limitar cada ajuste a una consulta móvil permite corregirlos sin rehacer las hojas de estilo y comprobar que a 1440×900 las medidas no cambian. Las vistas guardan los estilos en su propio `<style>`, así que cada una repite la misma pauta en lugar de compartir una regla común.

**Estado:** vigente. El Archivo ya seguía esta pauta desde el rediseño del Sprint 3 (#63) y no se ha modificado. En el acceso, el relleno de la tarjeta está en línea en el HTML y la consulta móvil necesita `!important` para recortarlo.

## D-42 — Cola de escucha en el cliente, persistida en `localStorage`

**Qué se decidió:** el estante de escucha de El Archivo es una cola que vive solo en el navegador. [listeningShelf.js](../backend/frontend/js/listeningShelf.js) la modela sin tocar el DOM (`createListeningQueue`: `add`, `remove`, `move`, `shift` y `sync`) y la guarda en `localStorage` con la clave `querencia_estante`. Cada entrada conserva solo `_id`, título, artista, portada y `youtubeVideoId`, de modo que un disco en espera puede sonar aunque el catálogo todavía no haya llegado. Al cargar el catálogo, `sync` retira los discos que ya no existen y refresca sus datos. Solo entran discos con audio, sin duplicados y con un máximo de 12. Un disco que sube al plato sale del estante, y al recibir el estado `ENDED` de YouTube, `archivo.js` reproduce el primero de la cola.

En escritorio, la columna del tocadiscos sigue siendo `sticky`, pero su `top` se calcula con `fitStickyDeck` a partir de la altura real de la columna: 106 px si el tocadiscos y el estante caben en la ventana, o un valor menor (incluso negativo) para que en pantallas bajas se fije por su borde inferior y no quede cortada.

**Por qué:** la cola es una preferencia de escucha de la sesión, no un dato del archivo compartido. Guardarla en el navegador evita un modelo, un endpoint y una migración en MongoDB, y mantiene el estante disponible aunque la API tarde en responder. Separar el modelo del pintado permite probar las reglas de la cola sin navegador, igual que `turntableMotion.js`. El ajuste del `top` es necesario porque, con el estante, la columna supera los 660 px y en una ventana de 768 px de alto el borde inferior quedaba fuera.

**Estado:** vigente. La cola no se sincroniza entre navegadores ni dispositivos. Las pruebas siguen D-37 y viven en `backend/` y no en `backend/frontend/`, que se sirve como contenido público.

## D-43 — El Velo en reposo responde `200` y solo revela la última pieza a quien la escuchó

**Qué se decidió:** cuando no hay pieza para hoy, `GET /api/velo/today` responde `200` con `{ resting: true, lastListening }` en lugar de `404`. `lastListening` es la última entrega anterior a hoy (`VeloRepository.findLatestBefore`): si el usuario reflexionó sobre ella incluye `releaseDate`, `participated: true`, `title`, `artist`, `coverUrl` y el `vinyl` enlazado; si no, solo `releaseDate` y `participated: false`; si no hubo entregas o la consulta falla, `null`. `POST /api/velo/today/reflect` sigue respondiendo `404` sin pieza, y `velo.js` sigue tratando un `404` de `today` como reposo.

**Por qué:** que no haya canción es parte del ritmo de El Velo, no un error, y el `404` dejaba dos errores en la consola del navegador en cada visita. Devolver la última entrega en la misma respuesta evita una segunda petición y que la vista cambie después de pintarse. La regla de revelado es la misma que la de la pieza del día: el título solo se conoce tras escuchar y reflexionar, de modo que el reposo no puede servir para levantar el velo de una pieza que el usuario no escuchó. Por eso, a quien no la escuchó solo se le muestra la fecha.

**Estado:** vigente desde la Issue #71. Cubierto por `veloRouter.test.js`, `veloService.test.js`, `veloTrackModel.test.js` y `veloView.test.js`.

## D-44 — Administración de usuarios en un router propio, sin autoborrado y con confirmación integrada

**Qué se decidió:** las rutas `GET /api/admin/dashboard`, `GET /api/users` y `DELETE /api/users/:email` salen de `server.js` a `adminRouter.js` (`createAdminRouter`), con el repositorio de usuarios y los middlewares inyectados, igual que los routers de dominio. El listado devuelve solo `email`, `role` y `status`. El borrado responde `409` cuando el correo coincide, sin distinguir mayúsculas, con el del administrador que hace la petición. En el panel, las acciones destructivas se confirman en un diálogo propio y los resultados se avisan dentro de la página, sin `confirm()` ni `alert()`. Tras la revisión del PR #74: al borrar una cuenta se cierran sus sesiones abiertas (`revokeSessionsFor`, inyectada como `revokeSessions`), un correo vacío responde `400`, y borrar a otro administrador sigue permitido, pero con un aviso propio en el diálogo.

**Por qué:** las rutas definidas en `server.js` no tenían pruebas y no se podían probar sin montar la aplicación completa; con la inyección se prueban con dobles, como `veloRouter.js`. Devolver el documento de Mongoose exponía `_id` y cualquier campo que se añadiera a la proyección. Un administrador que borra su propia cuenta deja Querencia sin acceso de administración, porque no hay un mecanismo para crear el primero (RF-10); la comprobación vive en el backend porque ocultar el botón no basta. Los diálogos nativos rompen la estética de la aplicación, no se pueden maquetar y bloquean la página. Las sesiones viven en memoria, así que sin cerrarlas un oyente borrado seguiría autenticado con su token hasta reiniciar el servidor. Bloquear el borrado de otros administradores impediría retirar una cuenta comprometida; como nadie puede borrar la suya, siempre queda al menos un administrador.

**Estado:** vigente desde la Issue #73. Cubierto por `adminRouter.test.js`, `adminView.test.js` y `authMiddleware.test.js`. Las rutas y sus respuestas `401` y `403` no cambian.

## D-45 — Sesiones en MongoDB con token opaco y caducidad de 7 días

**Qué se decidió:** guardar las sesiones en la colección `sessions` de MongoDB y retirar el `Map` en memoria. Al iniciar sesión, [sessionService.js](../backend/sessionService.js) genera un token con `crypto.randomBytes(32)` y [sessionModel.js](../backend/sessionModel.js) guarda solo su hash SHA-256, junto con el correo, el rol y la fecha de caducidad. La sesión dura 7 días desde el inicio y usarla no la prolonga. Un índice TTL borra las caducadas y, además, cada petición comprueba la fecha. Cerrar sesión borra ese token; eliminar una cuenta borra todos los suyos, y lo hace antes de borrar la cuenta. Se descarta JWT y se retira `jsonwebtoken`, que ningún archivo usaba.

**Por qué:** el `Map` perdía las sesiones con cada despliegue o reinicio, no servía si App Engine repartía las peticiones entre varias instancias y no caducaba nunca (D-05). La propuesta de MongoDB con un índice TTL surgió en la [Discussion #53](https://github.com/JoseJavierML/Querencia/discussions/53). Pesa sobre todo la revocación: un JWT sin estado seguiría siendo válido tras cerrar sesión o eliminar la cuenta, salvo que se mantuviera una lista de tokens revocados. MongoDB ya forma parte del proyecto, así que no añade infraestructura. `Math.random()` no es adecuado para generar credenciales; `crypto` sí. Con solo el hash guardado, una copia de la base no permite suplantar a nadie. La fecha se comprueba al leer porque el borrado del índice TTL no es inmediato. Las sesiones se cierran antes de borrar la cuenta para que, si ese paso falla, la cuenta siga existiendo y se pueda reintentar.

**Limitaciones:** hay una consulta más por cada petición con sesión. El rol se copia al iniciar sesión: si se cambia a mano en la base de datos, no se aplica hasta que la persona vuelva a entrar. Los tokens anteriores a este cambio responden `401` y obligan a iniciar sesión una vez.

**Estado:** vigente desde el Sprint 4 ([PR #80](https://github.com/JoseJavierML/Querencia/pull/80)). Sustituye a D-05 y cierra el debate de D-33. Cubierto por `sessionService.test.js`, `authMiddleware.test.js`, `adminRouter.test.js` y `sessionPersistence.test.js`, que arranca el servidor contra una MongoDB real.

## D-46 — Límite de intentos de acceso, IP real en App Engine y CORS restringido

**Qué se decidió:** contar los inicios de sesión fallidos en la colección `loginattempts` de MongoDB y responder `429`, con `Retry-After`, al superar 5 por cuenta y red o 50 por red en 15 minutos. Un acceso correcto pone la cuenta a cero; una cuenta sin verificar o un error interno no gastan intentos. [clientIp.js](../backend/clientIp.js) toma la IP de `X-Appengine-User-IP` y solo dentro de App Engine. CORS admite únicamente el origen de `BACKEND_URL` (`http://localhost:PORT` si no está definida). La contraseña aleatoria de las cuentas de Google sale de `crypto.randomBytes(32)`.

**Por qué:** sin límite se podían probar contraseñas de forma indefinida. Los contadores van a MongoDB por lo mismo que las sesiones (D-45): en memoria se perderían con cada despliegue y cada instancia llevaría su cuenta. El intento se suma antes de comprobar la contraseña, en una sola operación, para que una ráfaga simultánea no se cuele. El límite por red es mucho más alto porque en la universidad muchas personas comparten IP. Las IPv6 se agrupan por su prefijo `/64`, que es lo que controla cada usuario. App Engine conserva el `X-Forwarded-For` que envía el cliente y añade sus entradas al final: con `trust proxy` en `true`, Express leería la primera, que se puede inventar. Por eso se usa la cabecera que escribe la propia plataforma y `trust proxy` queda en 2 saltos como respaldo. La web y la API comparten origen (D-11), así que restringir CORS no le afecta.

**Limitaciones:** un ataque repartido entre muchas redes contra una sola cuenta no se bloquea. Un límite global por cuenta lo evitaría, pero permitiría que cualquiera dejara fuera a otra persona a propósito. El registro tiene su propio límite (D-48).

**Estado:** vigente desde el Sprint 4 ([PR #81](https://github.com/JoseJavierML/Querencia/pull/81)). La base guarda un hash de cada clave, nunca la IP ni el correo. Cubierto por `loginLimiter.test.js`, `loginAttemptModel.test.js` y `accessSecurity.test.js`.

## D-47 — Registro abierto, sin filtro por dominio de correo

**Qué se decidió:** mantener el registro abierto a cualquier correo y retirar la variable `ALLOWED_DOMAINS`, `domainLogic.js` con su prueba y la ruta `POST /api/prueba/dominio`.

**Por qué:** ese código venía de la prueba técnica del Sprint 1 (PR #34) y solo lo usaba su propia ruta. El registro nunca aplicó el filtro, aunque el `README.md` presentaba la variable como obligatoria. Antes de retirarlo se comprobó que no aparece en la especificación, en el frontend ni en la configuración del despliegue. Dejarlo mantenía una ruta pública sin uso y una documentación que no describía la aplicación.

**Estado:** vigente desde el Sprint 4. El código sigue en el historial (`129fa70`). Si alguien conserva `ALLOWED_DOMAINS` en su `backend/.env`, puede borrarla: no tiene efecto.

## D-48 — Límite de 50 altas por red cada 24 horas

**Qué se decidió:** `POST /api/registro` admite 50 altas por red cada 24 horas y después responde `429`, con `Retry-After` y `code: 'TOO_MANY_SIGNUPS'`, sin crear la cuenta ni enviar el correo. [signupLimiter.js](../backend/signupLimiter.js) usa los contadores de `loginattempts` y la IP de [clientIp.js](../backend/clientIp.js), igual que el inicio de sesión (D-46), pero con una clave distinta: agotar las altas no impide entrar.

**Por qué:** el registro es abierto (D-47) y cada alta envía un correo de verificación. Gmail admite 500 correos al día por cuenta, así que sin límite cualquiera podría agotar la cuota y dejar sin registro a los demás. Con 50, una clase entera puede registrarse desde la misma red y una sola red no se acerca a la cuota. Solo cuentan las altas que terminan en una cuenta nueva: un correo ya registrado, un error interno o un correo que no se pudo enviar devuelven su hueco. El alta se anota antes de crear la cuenta, para que una ráfaga simultánea no supere el límite.

**Limitaciones:** un ataque repartido entre muchas redes no se bloquea y podría agotar la cuota de correo. Quien comparta una red que ya ha llegado al límite tiene que esperar o entrar con Google, que no envía correo. Los contadores están en MongoDB, no en memoria, así que un despliegue no los reinicia.

**Estado:** vigente desde el Sprint 4. Cubierto por `signupLimiter.test.js` y `accessSecurity.test.js`.

## D-49 — Verificación automática tras cada despliegue, sin vuelta atrás automática

**Qué se decidió:** añadir la ruta pública `GET /api/health`, que devuelve `{ status, commit, db }`, y un job que comprueba la aplicación publicada después de cada despliegue. Si la comprobación falla, el workflow queda en rojo y la versión desplegada sigue en producción.

**Por qué:** que `gcloud app deploy` termine bien no demuestra que la aplicación funcione, y hasta ahora se comprobaba a mano. Una respuesta `200` tampoco demuestra que sea la versión nueva, así que se compara el commit exacto. App Engine no recibe el repositorio Git: el workflow lo pasa en `COMMIT_SHA`. Los despliegues van de uno en uno para que cada verificación compruebe su propia versión.

**Qué expone la ruta:** el commit, que ya es público en GitHub, y si la base de datos responde. No incluye el motivo de un fallo, cadenas de conexión, recuentos ni versiones de dependencias.

**Limitaciones:** la verificación no inicia sesión, no envía correos y no prueba Google, así que esos recorridos siguen siendo manuales. No se vuelve sola a la versión anterior, porque un fallo puede venir de MongoDB o de la red y no del código nuevo. Mientras se corrige, los usuarios ven la versión desplegada.

**Estado:** vigente desde el Sprint 4. Cubierto por `healthRouter.test.js`, `sessionPersistence.test.js`, que prueba la ruta con una MongoDB real, y `verificarDespliegue.test.js`.

## D-50 — Catálogo ampliado con discos comprobados y una carga que solo añade

**Qué se decidió:** ampliar El Archivo con 120 discos, de 31 a 151 en producción. La lista está en [catalogoVinilos.js](../backend/scripts/catalogoVinilos.js), con el identificador de la canción en iTunes y el del vídeo de YouTube de cada disco. [cargarCatalogo.js](../backend/scripts/cargarCatalogo.js) pide las fichas a iTunes por lotes e inserta solo los discos que faltan. Por defecto simula; guarda con `--aplicar`. Los géneros «Raíces», «Europa» e «Iberia» de iTunes pasan al filtro «Músicas del mundo».

**Por qué:** buscar 120 discos uno a uno gasta 100 unidades de la YouTube Data API por búsqueda y supera la cuota diaria de 10.000. Además, el primer resultado puede ser una versión, un directo o un vídeo que no permite incrustarse. Con los identificadores fijados, cada vídeo se comprueba antes y la carga no consulta YouTube. Sin la agrupación, cada uno de esos géneros abriría su propio filtro en la galería.

**Por qué no `seed:vinilos` en producción:** ese script está pensado para poblar una base vacía. También repasa los discos iniciales: actualiza su fecha de último acceso, puede refrescar las fichas caducadas y crearía «Tercer Cielo», que no está en producción. `cargarCatalogo.js` no modifica ningún disco guardado y repetirlo no añade nada. Reconoce los que ya están por su `catalogKey`, por el identificador de iTunes o por artista y título.

**Limitaciones:** un vídeo puede retirarse o dejar de permitir la incrustación después de la comprobación, hecha el 22/12/2026. La carga no corrige los discos que ya estaban guardados.

**Estado:** vigente desde el Sprint 4 ([PR #85](https://github.com/JoseJavierML/Querencia/pull/85)). Probado en una MongoDB local con una copia de los 31 discos y cargado en producción el 22/12/2026: 120 insertados, 0 fallidos y los 31 anteriores sin cambios. Cubierto por `catalogoVinilos.test.js`.

## D-51 — Punto final en los títulos

**Qué se decidió:** todos los títulos escritos en la aplicación acaban en punto: el `<title>` de cada página, el encabezado principal y los títulos de secciones, estados y modales. No llevan punto los botones, las etiquetas de los campos, los contadores, las cejas («Entre entregas», «Comunidad») ni los títulos que vienen de la base de datos, como los de discos, canciones, debates y ecos.

**Por qué:** la marca es «Querencia.», con punto, y es lo primero que se lee en todas las páginas. Los demás títulos no lo llevaban, salvo el «Hoy.» del Diario, así que el punto parecía un detalle suelto del logotipo. Extenderlo tiene tres efectos:

- **Identidad.** Las seis páginas comparten el mismo rasgo tipográfico, que se reconoce sin añadir colores, iconos ni otra fuente.
- **Cierre.** Un título con punto se lee como una frase breve y terminada. Encaja con una aplicación que pide leer y escuchar despacio.
- **Diferencia con los controles.** Lo que acaba en punto nombra un lugar o un estado; lo que no, se pulsa o se rellena. «Eliminar oyente.» es el título del diálogo y «Eliminar cuenta» el botón que lo ejecuta.

**Por qué no en los textos de la base de datos:** el título de una canción o de un debate es de su autor. Añadirle un punto al mostrarlo cambiaría una cita y podría duplicar el que ya tenga.

**Alternativas:** dejar el punto solo en la marca, que mantenía la incoherencia, o añadirlo con CSS (`::after`). Con CSS no aparecería en el `<title>` ni al copiar el texto, y habría que excluir uno a uno los títulos que vienen de la base de datos.

**Limitaciones:** un título nuevo escrito desde JavaScript depende de quien lo escriba: la prueba automática recorre los encabezados de los HTML, no todos los que se crean en el navegador.

**Estado:** vigente desde el Sprint 4 (PR [#88](https://github.com/JoseJavierML/Querencia/pull/88)). Cubierto por `viewTitles.test.js`.

## D-52 — Las cuatro vistas principales empiezan por «El»

**Qué se decidió:** las cuatro vistas se llaman **El Muro**, **El Diario**, **El Velo** y **El Archivo**. Sustituyen a «Muro de Debates» y «Diario Íntimo». El nombre es el mismo en el título de la página, la navegación, el encabezado principal, los accesos desde otras vistas y los mensajes que las mencionan. Como título lleva punto (D-51); dentro de una frase va sin él y con mayúscula: «Reflexión publicada en El Muro».

**Por qué:** convivían dos formas de nombrar. «El Velo» y «El Archivo» eran nombres propios; «Muro de Debates» y «Diario Íntimo» eran descripciones. Además, El Muro se presentaba con otro nombre en su encabezado, «Ecos de la Comunidad», y el Diario solo con «Hoy.».

- **Simetría.** Los cuatro nombres tienen la misma forma, artículo y sustantivo, y se leen como partes de un mismo conjunto.
- **Tono.** El artículo los convierte en lugares: se entra en El Archivo o se escribe en El Diario. Va con el tono editorial del proyecto mejor que el nombre de una función.
- **Identidad.** Un único nombre por vista evita que la navegación diga una cosa y el encabezado otra, y también sirve para la documentación y la memoria.
- **Espacio.** Los nombres son más cortos. En un móvil de 390 px la navegación ocupaba dos líneas y ahora cabe en una. Por debajo de 380 px se reduce la separación para que también quepa.

**Qué se conserva:** «Ecos de la comunidad» abre el subtítulo de El Muro y «Hoy» queda como línea previa en El Diario, con un valor descriptivo que el nombre ya no da.

**Alcance:** solo cambia el texto visible. Las URLs (`muro.html`, `diario.html`, `velo.html`, `archivo.html`), la API, los modelos y las claves de la base de datos son los mismos, así que ningún enlace guardado deja de funcionar. La documentación de los sprints anteriores conserva los nombres que tenían entonces.

**Limitaciones:** «El Muro» y «El Diario» explican menos que los nombres anteriores a quien entra por primera vez. Lo compensan el subtítulo y los textos de cada vista.

**Estado:** vigente desde el Sprint 4 (PR [#88](https://github.com/JoseJavierML/Querencia/pull/88)). Cubierto por `viewTitles.test.js` y `veloView.test.js`.

## D-53 — La API de El Muro no devuelve correos

**Qué se decidió:** los debates dejan de incluir `authorEmail` y llevan `authorName`, con la parte del correo anterior a la arroba. Si la cuenta ya no existe vale `la Administración`, y en los debates anónimos es `null`. Se aplica igual sin sesión, con un usuario normal y con un administrador, tanto al listar como al crear.

**Por qué:** `GET /api/debates` es público. La tarjeta solo enseñaba el alias, pero la respuesta contenía el correo completo de la cuenta administradora y cualquiera podía leerlo sin iniciar sesión. El recorte se hacía en el navegador y tiene que hacerse en el servidor.

**Por qué cambiar el nombre del campo:** `authorEmail` con un alias dentro sería engañoso, y quitarlo deja claro que el correo ya no forma parte del contrato. Solo lo usaba `muro.js`, para escribir «Abierto por…». Los permisos de crear y borrar dependen del rol de la sesión y no de este campo, así que no hace falta añadir ningún indicador de autoría.

**Alcance:** se revisaron las demás rutas. Reaccionar y borrar no devuelven datos del autor. El Velo identifica las reflexiones con el id del usuario y exige sesión. La lista de usuarios, que sí incluye correos, es solo para administradores. El inicio de sesión devuelve a cada persona únicamente el suyo.

**Limitaciones:** el alias sigue siendo parte del correo, y quien conozca el dominio puede deducir el resto. Evitarlo exigiría un nombre público propio en cada cuenta. El correo estuvo expuesto en la respuesta hasta este cambio.

**Estado:** vigente desde el Sprint 4 (PR [#89](https://github.com/JoseJavierML/Querencia/pull/89)). Cubierto por `debateRouter.test.js`.

## D-54 — Contenido editorial de El Muro y programación diaria de El Velo hasta el 15/01/2027

**Qué se decidió:** preparar 9 debates para El Muro y una pista diaria de El Velo del 22/12/2026 al 15/01/2027, 25 en total. Están en [contenidoEditorial.js](../backend/scripts/contenidoEditorial.js) y los carga [cargarContenido.js](../backend/scripts/cargarContenido.js), que por defecto simula y guarda con `--aplicar`.

**Por qué ampliar El Muro:** tenía 3 debates, todos de noviembre. Los nuevos tratan temas que no estaban: los discos que se rechazan al principio, el prejuicio, los poemas cantados, la música sin letra, dónde se escucha, el acento, los cantes de ida y vuelta, la intimidad y la escucha a ciegas. Ocho parten de un disco de El Archivo y todos acaban con una pregunta. Los firma la cuenta administradora que ya firmaba los anteriores: no se crean perfiles ni opiniones de oyentes ficticios. Los datos (años, autores y premios) se contrastaron con fuentes.

**Por qué una pista diaria:** desde el 20/11/2026 El Velo no tenía ninguna. El Velo sigue sin obligación de publicar cada día y su estado de reposo se mantiene (D-43); este es un tramo concreto, el de las fiestas y la vuelta a clase, con una escucha disponible en cualquier visita.

**Criterio de las canciones:** salen del catálogo de El Archivo (D-50), así que reutilizan su portada y un vídeo ya comprobado, y cada pista queda enlazada a su disco. Ningún artista se repite en los 25 días, no vuelve ninguna canción de noviembre y se alternan cante, guitarra, rock andaluz, nuevo flamenco, rumba, flamenco y jazz, mestizaje y flamenco actual. El Muro no habla de ninguna canción que vaya a sonar, para no dar pistas.

**Cabecera de El Velo:** decía que la canción «no llega cada día sino cuando merece su tiempo», y durante este tramo no sería cierto. Ahora describe la escucha sin hablar de la frecuencia, así que vale igual durante el tramo y después. El texto de reposo, «El Velo no publica cada día», se mantiene porque solo aparece cuando no hay pista.

**Carga:** usa los servicios de la aplicación, con sus validaciones y la zona horaria de Madrid. Solo añade: respeta los debates con el mismo título, las fechas que ya tienen pista y las canciones que ya están en otra fecha, y omite los días pasados. No crea cuentas.

**Limitaciones:**

- El Muro no permite programar publicaciones, así que los 9 debates salen a la vez, con la fecha real de la carga.
- La lista de pistas está en un repositorio público: quien la busque puede saber qué canción toca cada día.
- Un vídeo puede retirarse antes de su fecha. Todos se volvieron a comprobar el 22/12/2026.

**Estado:** vigente. Preparado en el PR [#90](https://github.com/JoseJavierML/Querencia/pull/90) y cargado en producción el 22/12/2026: El Muro pasa de 3 a 12 debates y El Velo de 10 a 35 pistas. Los registros anteriores no cambiaron. Cubierto por `cargarContenido.test.js` y `veloView.test.js`. Desde D-55 los debates se pueden programar y el calendario se gestiona desde el panel.

## D-55 — El contenido se gestiona desde el panel

**Qué se decidió:** los discos de El Archivo, el calendario de El Velo y los debates de El Muro se crean, corrigen y programan desde `admin.html`. Los scripts de carga quedan para poblar una base nueva o hacer una ampliación grande.

**Por qué:** corregir un vídeo equivocado o dejar un debate para el jueves exigía escribir un script, abrir un pull request y ejecutarlo contra producción. Son tareas de edición y no deberían pasar por la terminal.

**Permisos:** todas las rutas nuevas cuelgan de `/api/admin` en [cmsRouter.js](../backend/cmsRouter.js), que comprueba la sesión y el rol una sola vez, en la entrada. Una prueba recorre todas las rutas registradas y falla si alguna responde algo distinto de `401` sin sesión o `403` a un oyente.

**El Archivo:**

- **iTunes** se consulta desde el servidor, con el mismo cliente, los mismos géneros (D-50) y el mismo tiempo máximo que la búsqueda pública. El resultado elegido rellena el formulario, pero no guarda nada: todos los campos se pueden corregir antes.
- **Género.** Solo se admite uno de los filtros de la galería. Si iTunes devuelve otro, la ficha queda sin clasificar y el panel muestra el género original para ayudar a elegir.
- **Vídeo.** Se prueba en el propio formulario, con el reproductor de YouTube. Guardar un vídeo sin probar o que ha fallado pide confirmación. Si el título del vídeo no se parece al de la canción, se avisa sin impedir el guardado: muchos vídeos correctos llevan otro título.
- **Duplicados.** Se comparan artista y título normalizados (`catalogKey`), y el índice único cubre dos altas simultáneas.
- **Por completar** reúne las fichas sin portada, vídeo, álbum o año y las que tienen un género fuera de los filtros.
- **Ficha revisada.** Guardar desde el panel pone fecha en `curatedAt`, y la caché ya no refresca esa ficha con los datos del proveedor. Sin esto, la corrección se perdería al caducar.
- **Borrado.** Si el disco está en El Velo, El Diario o El Muro, el servidor responde `409` con el recuento y solo borra con `?confirmar=1`. Los ecos, los debates y las pistas se conservan y pierden el enlace.

**El Velo:**

- **Calendario.** Un mes en cuadrícula, con el «hoy» de Madrid. Los discos se arrastran a un día o se eligen al pulsarlo, que es la vía para móvil y teclado.
- **Días ocupados.** Sustituir pide confirmación, y mover una pista a un día ocupado propone intercambiarlas.
- **Lo ya escuchado no cambia.** No se pueden tocar los días pasados ni una pista con reflexiones, porque se escribieron para esa canción. La condición va en la propia consulta a MongoDB, así que también se cumple si la reflexión llega mientras se decide. Desde el PR [#97](https://github.com/JoseJavierML/Querencia/pull/97) se aplica igual a editar y reordenar «La cola de El Velo» y a la corrección de un disco, que hasta entonces se la saltaban.
- **Sustituir crea una pista nueva** en lugar de editar la anterior: el identificador distingue qué canción se escuchó (Issue #60).
- **Correcciones.** Las pistas guardan una copia de los datos del disco. Al corregir un disco se actualizan las suyas de hoy en adelante, salvo las que ya tienen reflexiones.
- **Aviso.** El panel avisa si quedan menos de 7 días seguidos programados a partir de mañana.

**El Muro:**

- **Campos.** `status` vale `borrador` o `publicado`, y `publishedAt` es opcional. Un debate programado es uno publicado con fecha futura: aparece solo, sin ninguna tarea periódica.
- **Debates anteriores.** Los 12 que ya había no tienen esos campos y se sirven como publicados. No hace falta migrar nada. Un estado desconocido no se publica.
- **API pública.** `GET /api/debates` filtra en la consulta, no en el navegador, y tampoco se puede reaccionar a un debate que aún no es público. Se mantiene `authorName` sin correo (D-53).
- **Hora.** Se escribe y se muestra en hora de Madrid. El servidor exige una fecha con zona horaria.

**Alternativas descartadas:**

- **Guardar solo la fecha, sin estado:** un borrador necesitaría una fecha inventada muy lejana.
- **Un gestor de contenidos externo:** otra cuenta, otro panel y otra base de datos para tres tipos de contenido.
- **Subir portadas:** exige almacenamiento propio. Las de iTunes ya son públicas.

**Limitaciones:**

- No hay historial de cambios: lo borrado solo se recupera de una copia de la base de datos.
- Sustituir e intercambiar son varias escrituras sin transacción. Si una falla, el servicio devuelve las pistas a su sitio, pero un corte del servidor en ese instante podría dejar una fuera del calendario.
- Si el vídeo de hoy falla después de la primera reflexión, ya no se puede cambiar desde el panel: el día termina con esa pista.
- Que el vídeo se reproduzca no garantiza que sea la canción correcta: hay que escucharlo.
- «Por completar» no detecta un vídeo equivocado en una ficha completa. Es el caso de «Lágrimas Negras». Desde D-56 lo señala la revisión de enlaces.

**Estado:** vigente desde el Sprint 4 (PR [#92](https://github.com/JoseJavierML/Querencia/pull/92)). Cubierto por `catalogAdminService.test.js`, `veloCalendarService.test.js`, `cmsRouter.test.js`, `cmsPersistence.test.js`, `debateModel.test.js`, `debateService.test.js`, `madridTime.test.js`, `youtubeTester.test.js` y `adminContent.test.js`.

## D-56 — Salud operativa en el panel y revisión de enlaces

**Qué se decidió:** el panel tiene una sección Salud con las sesiones abiertas, los límites de acceso, el estado del contenido y la última revisión de vídeos y portadas. La revisión se lanza desde ahí, y una tarea de GitHub Actions comprueba cada semana el catálogo del repositorio.

**Por qué:** todo esto ya estaba en la base de datos, pero solo se podía mirar con un script. Además, un vídeo puede retirarse en cualquier momento, y hasta ahora solo se sabía cuando alguien lo intentaba escuchar.

**Qué no se enseña:** `GET /api/admin/salud` devuelve recuentos, sin correos, IP, tokens ni hashes. Si una parte falla, llega vacía y el resto se muestra igual.

**Sesiones:**

- Se pueden borrar las caducadas, cerrar las propias menos la actual y cerrar todas las de una cuenta. La sesión desde la que se pide nunca se cierra.
- MongoDB ya retira las caducadas por su cuenta (D-45). El botón solo adelanta esa limpieza.
- El correo de la cuenta va en el cuerpo de la petición y no en la dirección, para que no quede en el registro.

**Límites de acceso:** los contadores solo guardaban un hash, así que no se sabía si uno era de una cuenta, de una red o de altas. Ahora guardan también el tipo (`kind`). Sigue sin poderse saber de quién es cada uno, a propósito (D-46). Se listan los que llegan al 80 % de su límite. Los contadores anteriores a este cambio no tienen tipo y no aparecen, pero vencen en 24 horas como mucho.

**Revisión de enlaces:**

- **Vídeos.** Se consultan en oEmbed, la API pública de YouTube, que no necesita clave ni gasta cuota. Un `400` o un `404` es un vídeo que no existe, un `401` no se puede incrustar y un `403` es privado.
- **Portadas.** Se piden solo las cabeceras. Cualquier respuesta que no sea correcta, o que no sea una imagen, es un fallo.
- **Aviso por título.** Si el título del vídeo no contiene al menos la mitad de las palabras del disco, se marca «Por revisar». No es un fallo, porque el vídeo funciona. Es la misma regla que usa el probador del formulario.
- **Sin comprobar.** Un corte, un `429` o un error de YouTube se reintenta una vez y, si sigue, no se cuenta como fallo: no se sabe.
- **Carga.** Seis peticiones a la vez, 8 segundos por petición y 90 segundos en total. Solo puede haber una revisión en marcha.
- **Informe.** Se guarda solo el último, en un único documento. Cada incidencia abre la ficha del disco, y las ya corregidas se señalan.

**Tarea semanal:** [vigilar-enlaces.yml](../.github/workflows/vigilar-enlaces.yml) ejecuta [vigilarEnlaces.js](../backend/scripts/vigilarEnlaces.js) los lunes y también a mano. No usa secretos ni entra en la base de datos: revisa los 120 discos del catálogo del repositorio y deja el resultado en el resumen de la ejecución. Si algo falla, queda en rojo.

**Alternativas descartadas:**

- **Revisar la base de datos desde GitHub Actions:** habría que darle la credencial de producción a otra tarea. El panel ya revisa los 151 discos.
- **YouTube Data API:** da más detalle, pero necesita clave y comparte cuota con las búsquedas de El Archivo.
- **Corregir los enlaces de forma automática:** un cambio de vídeo sin escucharlo es justo el error que se quiere evitar.

**Limitaciones:**

- La tarea semanal no ve los 31 discos que solo están en la base de datos, ni los cambios hechos desde el panel. Para esos hay que pulsar «Revisar ahora».
- oEmbed no indica si un vídeo está bloqueado en un país.
- Un vídeo equivocado con un título parecido no se detecta.
- GitHub desactiva las tareas programadas de un repositorio público tras 60 días sin actividad. Se vuelven a activar desde la pestaña Actions.

**Estado:** vigente desde el Sprint 4 (PR [#93](https://github.com/JoseJavierML/Querencia/pull/93)). Primera revisión, el 23/12/2026 y en solo lectura: los 151 vídeos y las 150 portadas de producción responden, y quedan por revisar los tres discos ya conocidos. Cubierto por `linkChecker.test.js`, `linkAuditService.test.js`, `linkAuditModel.test.js`, `operationsService.test.js`, `operationsRouter.test.js`, `vigilarEnlaces.test.js`, `loginAttemptModel.test.js`, `sessionPersistence.test.js` y `adminContent.test.js`.

## D-57 — Aplicación instalable y El Diario sin conexión

**Qué se decidió:** Querencia se puede instalar como aplicación y sus vistas se abren sin red. En El Diario se puede seguir escribiendo: los ecos se guardan en el dispositivo y se envían, una sola vez, cuando vuelve la conexión.

**Por qué:** El Diario es para escribir en el momento, y ese momento puede ser un metro o un avión. Antes, un fallo de red al guardar dejaba el texto solo en la pantalla y se perdía al cerrar la pestaña.

**Service Worker:**

- **La red va siempre primero.** La copia guardada solo se usa si la red falla. Así un despliegue se ve al momento, y dos seguidos no dejan a nadie en una versión antigua.
- **Solo guarda el esqueleto:** páginas, estilos, scripts e iconos. No interviene en `/api/`, en los envíos ni en otros dominios, así que ninguna respuesta con datos de una cuenta llega a la caché.
- **El panel no se guarda.** `admin.html` necesita el servidor para todo. Sin red se enseña `offline.html`.
- **La versión sale del contenido** de los archivos y la calcula el servidor. No hay que acordarse de subir un número en cada despliegue. Al activarse una versión se borran las cachés de las anteriores.
- **La página pide la versión nueva en cada visita.** Chromium aplaza esa búsqueda mientras el Service Worker sigue en marcha. En la prueba no la había hecho después de 20 segundos.

**ETag por contenido:** App Engine publica todos los archivos con fecha de 1980, y el ETag de Express se calcula con la fecha y el tamaño. Un cambio que ocupara lo mismo daba el mismo ETag, y el navegador podía quedarse con el archivo anterior. Ahora el ETag es un hash del contenido y no se envía la fecha.

**Sincronización:**

- **Primero en el dispositivo y después al servidor.** Cada eco lleva un `clientRequestId` aleatorio. Un índice único por usuario impide guardar dos veces el mismo, aunque lleguen dos envíos a la vez. El repetido recibe `200` con el eco que ya existe.
- **Fecha de escritura.** Un eco enviado más tarde manda también `writtenAt`, para que conserve el momento en que se escribió. Si es futura, vale la hora del servidor.
- **Qué se conserva.** Un corte, un `401`, un `429` o un error del servidor dejan el eco en la cola. Si el servidor lo rechaza por su contenido, vuelve al editor o se señala en la lista con el motivo.
- **Sesión caducada.** El Diario ya no salta a la pantalla de acceso. Avisa y ofrece volver a entrar, y lo escrito sigue en pantalla y en el dispositivo.

**Equipos compartidos:** cerrar sesión borra la cola y los borradores de todas las cuentas de ese navegador. Si queda algo sin enviar, antes pide confirmación. Además, cada cuenta solo ve lo suyo.

**Cierre de sesión del panel:** el botón de `admin.html` borraba el token del navegador, pero no cerraba la sesión en el servidor. Ahora todas las vistas usan la misma función.

**CSP:** el proyecto no envía ninguna, así que no hay nada que bloquee el registro. Si se añade, necesitará `worker-src 'self'` y `manifest-src 'self'`.

**Alternativas descartadas:**

- **Servir primero lo guardado:** es más rápido, pero tras un despliegue enseña una vez la versión antigua.
- **Guardar también los ecos ya enviados:** permitiría leerlos sin red, a cambio de dejar el diario completo en el dispositivo.
- **Background Sync:** enviaría con la pestaña cerrada, pero solo existe en Chromium y necesitaría el token dentro del Service Worker.
- **Workbox:** otra dependencia para algo que ocupa menos de 60 líneas.

**Limitaciones:**

- Sin red solo se ven los ecos pendientes. El Muro, El Velo y El Archivo se abren, pero su contenido necesita conexión.
- Los ecos pendientes se envían al abrir El Diario con conexión, no con la aplicación cerrada.
- Lo guardado en el dispositivo no está cifrado. Si la sesión caduca y nadie la cierra, sigue ahí.
- Cerrar sesión sin red borra lo local, pero no puede avisar al servidor. Esa sesión vence sola a los 7 días como máximo (D-45).
- Las tipografías vienen de Google Fonts. Sin red dependen de la caché del navegador y, si no están, se usa una letra del sistema.

**Estado:** vigente desde el Sprint 4 (PR [#94](https://github.com/JoseJavierML/Querencia/pull/94)). Cubierto por `frontendAssets.test.js`, `diaryOutbox.test.js`, `diarySync.test.js`, `logoutFrontend.test.js`, `diarioFrontend.test.js`, `diaryService.test.js`, `diaryRouter.test.js`, `diaryModel.test.js`, `cmsPersistence.test.js` y `verificarDespliegue.test.js`.

## D-58 — Avisos diarios de El Velo por Web Push

**Qué se decidió:** quien quiera puede activar en El Velo un aviso al día, solo si hay pista. Llega por Web Push, el sistema de notificaciones del navegador. Es opcional, por dispositivo y se apaga en el mismo sitio.

**Por qué:** El Velo cambia cada día y no había forma de saberlo sin entrar. El correo no servía: la cuenta de Gmail tiene un cupo diario que ya comparten las altas (D-48).

**Sin claves no pasa nada:** el servidor necesita un par de claves VAPID. Si faltan o no forman una pareja válida, `GET /api/push/config` responde `pushEnabled: false`, el control no se enseña y el resto funciona igual. Así se despliega hasta que se carguen las claves. Los pasos están en [procesos.md](procesos.md#avisos-de-el-velo).

**Direcciones admitidas:** al suscribirse, el navegador da una dirección a la que el servidor escribirá después. Aceptar cualquiera permitiría usar el servidor para llegar a otras máquinas (SSRF). Solo valen las de los proveedores conocidos: Google, Mozilla, Apple y Microsoft, siempre con HTTPS y sin puerto ni credenciales. Una lista de direcciones prohibidas se podría esquivar con un DNS propio.

**Suscripciones:**

- Un navegador es una suscripción. Repetir el alta no crea otra, y si cambia de cuenta deja de ser de la anterior.
- Cada cuenta conserva las 10 más recientes.
- Un `404` o un `410` del proveedor la borra. También desaparece al cerrar sesión en ese dispositivo y al eliminar la cuenta.
- No se borra cuando la sesión caduca. Las sesiones duran 7 días, y con ellas se perderían los avisos cada semana. El mensaje no lleva ningún dato de la cuenta.

**Envío diario:**

- [avisar-velo.yml](../.github/workflows/avisar-velo.yml) llama cada mañana a `POST /api/push/cron/velo` con un secreto, `PUSH_CRON_SECRET`, que se compara en tiempo constante.
- Antes de enviar se anota la fecha del aviso en cada suscripción. Si dos envíos coinciden, solo uno avisa, y repetirlo no molesta a nadie.
- Un fallo temporal se reintenta una vez. Si sigue, la suscripción queda pendiente para el siguiente envío.
- `lastSentAt` solo cuenta los avisos diarios. La prueba del administrador no lo cambia.
- El aviso no dice qué suena: ni título ni artista ni portada.
- [avisarVelo.js](../backend/scripts/avisarVelo.js) hace lo mismo desde la terminal. Por defecto solo cuenta.

**Registro:** de un envío fallido se anota el proveedor y el código. La dirección no, porque con ella se podría escribir a ese navegador.

**Alternativas descartadas:**

- **`cron.yaml` de App Engine:** no puede enviar un secreto propio, solo la cabecera `X-Appengine-Cron`. Además se despliega aparte y necesita activar Cloud Scheduler en el proyecto.
- **Un temporizador en el servidor:** App Engine apaga la instancia cuando no hay visitas.
- **Enseñar qué suena en el aviso:** rompería la escucha a ciegas.

**Limitaciones:**

- En iPhone y iPad los avisos solo existen si la aplicación está instalada en la pantalla de inicio.
- La hora no es exacta: GitHub puede retrasar las tareas programadas, y las desactiva tras 60 días sin actividad en el repositorio.
- Si se cambian las claves VAPID, las suscripciones anteriores dejan de recibir avisos hasta que se vuelve a entrar en El Velo, que las renueva.
- Cerrar sesión sin conexión puede no llegar al servidor. La suscripción se borra en el siguiente envío si el navegador llegó a anularla.

**Dependencia:** `web-push` 4, sin avisos en `npm audit --omit=dev`. Cifra los mensajes y firma con VAPID. Se carga solo cuando hay algo que enviar.

**Estado:** vigente desde el Sprint 4 (PR [#95](https://github.com/JoseJavierML/Querencia/pull/95)), apagado en producción hasta que se carguen las claves. Cubierto por `pushConfig.test.js`, `pushService.test.js`, `pushRouter.test.js`, `pushPersistence.test.js`, `veloNotices.test.js`, `avisarVelo.test.js`, `frontendAssets.test.js`, `logoutFrontend.test.js`, `adminRouter.test.js`, `sessionPersistence.test.js` y `veloView.test.js`.

## D-59 — Los debates se gestionan solo desde el panel

**Qué se decidió:** El Muro queda para leer y reaccionar, igual para todos los roles. Publicar, editar, programar y borrar debates se hace en la sección «El Muro.» de `admin.html`. Matiza D-15 y D-16 y sustituye la interfaz de D-17.

**Por qué:** desde D-55 había dos formas de publicar y borrar, y la de El Muro era la peor. No guardaba borradores, no programaba y no dejaba editar. Además eran dos formularios y dos juegos de rutas que mantener a la par.

**Qué se retira:**

- El botón flotante, el diálogo de creación, las papeleras y sus estilos.
- `POST /api/debates` y `DELETE /api/debates/:id`, que ahora responden `404`, y las funciones `crearDebate` y `eliminarDebate` de `api.js`. Antes se comprobó que no las usaba ninguna otra vista, ni la verificación del despliegue, ni los scripts de carga.
- El cierre de sesión propio de `muro.js`, `velo.js` y `archivo.js`, que repetía el de `auth.js`.
- El enlace «Olvidé mi contraseña» de la portada, que no llevaba a ningún sitio.
- Dos mensajes de `index.html` que escribían en la consola la respuesta del inicio de sesión, con el token incluido, y la de registro.
- Un botón de Google que no existía en la página pero conservaba su código. El acceso con Google es un enlace y no cambia.

**Qué se mantiene:**

- `debateService.js` no pierde nada: lo usan `/api/admin/debates` y `cargarContenido.js`.
- El cierre de sesión de El Diario, que antes borra los ecos guardados en el dispositivo (D-57).
- La cola de El Velo en el panel. Admite pistas con audio que no están en El Archivo, y la verificación del despliegue usa su ruta.

**Alternativa descartada:** poner en El Muro un acceso directo al panel. La insignia de perfil ya lleva a él.

**Limitación:** no hay recuperación de contraseña. Quien la olvide solo puede entrar con Google, si su cuenta usa ese mismo correo.

**Estado:** vigente desde el Sprint 4 (PR [#98](https://github.com/JoseJavierML/Querencia/pull/98)). Cubierto por `muroView.test.js`, `indexView.test.js`, `logoutFrontend.test.js`, `debateRouter.test.js` y `cmsRouter.test.js`.

## D-60 — El Mapa sitúa cada disco por la procedencia de sus artistas

**Qué se decidió:** El Archivo tiene una sección plegable, El Mapa, con un mapa de España y una línea temporal. Los dos filtran la galería que ya existía y se combinan con el género.

**Qué significa un punto:** la provincia donde nació el artista o donde se formó el grupo. No es el sitio donde se grabó el disco ni la escena donde hizo carrera. Por eso Kiko Veneno aparece en Girona, porque nació en Figueres. La página lo explica junto al mapa.

**Por qué la procedencia:** ni el modelo `Vinyl` ni el catálogo guardan un lugar, y iTunes tampoco lo da. Tampoco hay en el repositorio una fuente del lugar de grabación. El de nacimiento o formación está publicado para casi todos los artistas.

**De dónde sale cada dato:**

- **Territorio:** `origenesArtistas.js` tiene una línea por artista con su provincia, su municipio y el enlace a la fuente. Cubre 79 de los 82 artistas del repositorio. El Mapa enseña esas fuentes al elegir una provincia.
- **Municipio dudoso:** si las fuentes no coinciden en el municipio, queda solo la provincia.
- **Sin confirmar:** Elbicho, La Barbería del Sur y Los Evangelistas quedan «Sin ubicar», con el motivo anotado en el archivo.
- **Año:** es el que ya tenía la ficha, el de la tienda de iTunes. En una reedición o un recopilatorio puede ser posterior al original.

**Por qué en un archivo y no en la base de datos:** cada dato se revisa en un pull request, con su fuente al lado, y no hay que modificar ningún disco de producción. Los discos se clasifican por artista en cada consulta, también los que se den de alta después.

**Por qué dentro de El Archivo:** una quinta vista sobrecargaba la cabecera a 360 px. Además, la galería ya resuelve la ficha, el tocadiscos y el estante.

**API:** `GET /api/mapa` es pública y de solo lectura. Devuelve datos del catálogo y de los artistas, nunca de los usuarios (D-53).

**Mapa propio:** la silueta es un SVG dibujado por la propia aplicación. No hay teselas, librerías ni peticiones a otros servidores.

**Alternativa descartada:** pedir la procedencia a Wikidata al dar de alta un disco. Los nombres se repiten y un error quedaría publicado sin que nadie lo revisara.

**Limitaciones:**

- Un artista nuevo aparece «Sin ubicar» hasta que alguien añade su línea.
- Los discos de artistas de fuera de España no tienen punto. Se eligen en la lista, por país.
- Un disco de varios artistas cuenta en cada una de sus provincias, así que la suma de los puntos puede superar el total.
- El Mapa necesita conexión, como el resto de El Archivo.

**Estado:** vigente desde el Sprint 4 (PR [#99](https://github.com/JoseJavierML/Querencia/pull/99)). Cubierto por `origenesArtistas.test.js`, `mapaService.test.js`, `mapaRouter.test.js`, `archivoCatalog.test.js` y `archivoView.test.js`.

## D-61 — Un vínculo documentado y una afinidad calculada nunca se presentan igual

**Qué se decidió:** la ficha de cada disco tiene una sección, «Si te gustó este disco...», con un grafo y una lista de discos relacionados. Cada relación es de uno de estos tres tipos:

| Tipo | Qué significa | De dónde sale |
|---|---|---|
| Vínculo documentado | Los artistas colaboraron, compartieron grupo, son familia o uno influyó en el otro | `vinculosArtistas.js`, con su fuente, o un disco de El Archivo que firman juntos |
| Mismo artista | Comparten a quien firma | El catálogo |
| Afinidad calculada | Coinciden al menos dos datos: género, estilo, época o procedencia | Los datos de los dos discos |

**Por qué separarlos:** que dos discos sean de la misma década y del mismo género no quiere decir que uno influyera en el otro. La página lo explica, la respuesta de la API lleva el tipo en cada relación y la línea del grafo es distinta en el trazo, no solo en el color.

**Vínculos documentados:** son 139, entre 70 de los 82 artistas del repositorio: 82 colaboraciones, 33 influencias, 16 grupos en común y 8 familias. Cada uno se resume en una frase y enlaza el artículo de Wikipedia en español donde consta, consultado el 23/12/2026. Lo que un artículo no decía con claridad se quedó fuera.

**Cómo se calcula la afinidad:** el género suma 3 puntos; el estilo, la procedencia y la década, 2 cada uno, y estar a cinco años o menos en décadas distintas, 1. Hacen falta dos coincidencias, porque con una se parecerían casi todos los discos. Un dato que falta no coincide con otro que falta. A igualdad de puntos va primero el más cercano en el tiempo.

**Límites:** seis documentados, cuatro del mismo artista y seis afinidades. En los documentados y en las afinidades solo entra un disco por artista, para que un nombre con muchos discos no ocupe la lista entera.

**API:** `GET /api/archivo/:id/relacionados` es pública y de solo lectura. Responde `400` si el identificador no es válido y `404` si el disco no existe. No devuelve datos de usuarios (D-53). El resto de `/api/archivo` sigue pidiendo sesión.

**Grafo propio:** es un SVG con botones HTML encima, sin librerías. La lista dice lo mismo con palabras y no depende del grafo.

**Alternativa descartada:** pedir artistas parecidos a Last.fm. Añadiría una llamada externa por ficha y no explica por qué dos artistas se parecen.

**Limitaciones:**

- El vínculo es entre artistas, no entre esas dos grabaciones.
- Una sola fuente respalda cada vínculo, y Wikipedia puede contener errores.
- Doce artistas no tienen vínculos documentados con otros del catálogo, así que en sus discos solo aparecen los otros dos tipos.
- La afinidad depende de los datos de iTunes: un género mal clasificado o la fecha de una reedición también cuentan.

**Estado:** vigente desde el Sprint 4 (PR [#100](https://github.com/JoseJavierML/Querencia/pull/100)). Cubierto por `vinculosArtistas.test.js`, `relacionadosService.test.js`, `relacionadosRouter.test.js` y `archivoView.test.js`.

## D-62 — Conexión siempre cifrada, cabeceras de seguridad y contraseñas de 8 caracteres

**Qué se decidió:** App Engine responde a cualquier petición por `http` con un `301` a `https`. Todas las respuestas llevan una política de contenido (CSP) y las cabeceras `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` y `Cross-Origin-Opener-Policy`. Las cuentas nuevas necesitan una contraseña de 8 caracteres como mínimo y 72 bytes como máximo.

**Conexión:** la redirección está en `app.yaml`, que escribe [ci.yml](../.github/workflows/ci.yml), y actúa antes de que la petición llegue a la aplicación. La tarea diaria de avisos ya llamaba por `https`.

**Política de contenido:** [securityHeaders.js](../backend/securityHeaders.js) admite los scripts propios, los de YouTube y ColorThief, y los que están escritos en las páginas, por la huella de su contenido. Un script inyectado no se ejecuta. Las huellas se calculan al arrancar: después de cambiar un script en línea hay que reiniciar el servidor local. Las dos páginas que genera el servidor, la vuelta de Google y la verificación del correo, solo ejecutan su propio script y no se guardan en caché.

**Contraseñas:** el mínimo se comprueba en el servidor y el formulario avisa antes de enviar. bcrypt no lee más allá de 72 bytes. Las cuentas que ya existen no cambian.

**Acceso:** el aviso de cuenta sin verificar solo aparece con la contraseña correcta, y una cuenta que no existe tarda lo mismo en responder. Si alguien entra con Google en una cuenta pendiente, la cuenta se activa y la contraseña del registro deja de valer, porque la pudo elegir otra persona.

**Registro de actividad:** ya no se escriben los correos de quien se registra, los enlaces de verificación ni los códigos que devuelve Google.

**Limitaciones:**

- `style-src` necesita `'unsafe-inline'`, porque las páginas usan atributos `style`.
- Las portadas de los debates pueden venir de cualquier servidor.
- El registro sigue avisando de que un correo ya tiene cuenta.
- El token de la sesión sigue en `localStorage`.

**Estado:** vigente desde el Sprint 4 (PR [#101](https://github.com/JoseJavierML/Querencia/pull/101)). Cubierto por `securityHeaders.test.js`, `redactUrl.test.js`, `accessSecurity.test.js`, `userModel.test.js` y `verificarDespliegue.test.js`.
