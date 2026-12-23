# Querencia

SaaS de reflexión y debate musical diseñado para ir más allá de la escucha superficial. El MVP se organiza en cuatro experiencias complementarias:

- **El Diario:** un espacio privado donde cada usuario escribe y conserva sus escuchas, también sin conexión. Las entradas están aisladas por usuario: nadie más puede listarlas ni borrarlas.
- **El Muro:** el espacio público de reflexión musical. Los administradores publican hilos con portada opcional y anonimato; la comunidad los lee y reacciona con tres etiquetas semánticas: Profundo, Melancólico y Rompe esquemas.
- **El Velo:** una escucha ciega diaria. El usuario recibe solo el audio de la pista del día y, hasta que envía su reflexión, no ve título, artista ni portada. Después se revela la ficha completa y el muro de voces de la comunidad. Los administradores programan la cola desde el panel.
- **El Archivo:** una discoteca interactiva con una galería de portadas y un tocadiscos. El usuario busca una obra, el backend enriquece los metadatos con iTunes Search API (Apple Music), resuelve el audio con YouTube y conserva el resultado en MongoDB para que las siguientes consultas no vuelvan a consultar al proveedor y reaprovechen el audio ya resuelto.

Los Sprints 2 y 3 están cerrados. El Sprint 3 empezó con un refactor interno (validaciones compartidas, descomposición de El Archivo, endurecimiento de la API y modularización del frontend) y siguió con mejoras visibles: el rediseño de El Archivo con su tocadiscos y su estante de escucha, iTunes Search API como proveedor de metadatos, la revisión de las vistas en móvil, el estado de El Velo entre entregas y el nuevo panel de administración. El Sprint 4, en curso, refuerza la seguridad: sesiones en MongoDB, límites de intentos de acceso y de altas, y CORS restringido. También comprueba la aplicación publicada después de cada despliegue, amplía el catálogo de El Archivo y lo sitúa en un mapa y una línea temporal, relaciona unos discos con otros, unifica los títulos y los nombres de las cuatro vistas, lleva la gestión de los contenidos al panel de administración, revisa sus vídeos y portadas, permite instalar la aplicación y escribir en El Diario sin conexión y prepara los avisos diarios de El Velo. Los cuatro módulos del MVP cuentan con backend, modelo y pruebas, y están integrados en el frontend: El Diario, El Muro, El Velo y El Archivo. La suite automatizada de Jest cubre modelos, servicios, routers y utilidades; la última ejecución es de **71 suites y 1189 tests**. La aplicación está desplegada en Google App Engine. Queda pendiente la verificación manual del flujo completo en navegador con una sesión real. La documentación de progreso, requisitos, arquitectura y decisiones vive en [docs/index.md](docs/index.md); el detalle del último sprint está en [docs/sprint-3.md](docs/sprint-3.md).

Desarrollado para la asignatura Procesos de Ingeniería del Software (Curso 2026-2027).
https://querencia-511207.ew.r.appspot.com

## Tecnologías Elegidas (Justificación)
- **Backend (Node.js & Express):** Proporciona un entorno ligero y rápido para construir la API REST requerida, permitiendo mantener un ecosistema unificado en JavaScript.
- **Frontend (Vanilla JS / HTML):** Asegura una estricta separación de la capa de presentación sin la sobrecarga de compilación de *frameworks* complejos en la etapa inicial.
- **Metadatos y audio (iTunes Search API + YouTube):** iTunes Search API aporta la ficha del vinilo sin necesidad de clave, con Last.fm como respaldo opcional desactivado por defecto, y YouTube resuelve la reproducción sin asumir el coste de un catálogo musical propietario. MongoDB actúa como caché persistente para reducir llamadas y proteger las cuotas gratuitas.
- **Pruebas (Jest):** Facilita la creación de pruebas unitarias automatizadas con aserciones claras y se integra nativamente con herramientas de CI.
- **CI/CD (GitHub Actions & Google App Engine):** GitHub Actions automatiza la ejecución de los tests en cada *pull request*, mientras que Google App Engine facilita el despliegue continuo de la rama principal a una [URL pública](https://querencia-511207.ew.r.appspot.com). Después de cada despliegue, el workflow comprueba que la versión publicada es la nueva y que responde bien.

## Instrucciones de Ejecución

### 1. Configurar el entorno

Copia `backend/.env.example` a `backend/.env` y completa los valores. `BACKEND_URL` debe apuntar al origen del backend (`http://localhost:3000` en local) porque `mailer.js` construye con ella el enlace de verificación.

| Variable | Obligatoria | Uso |
|---|---|---|
| `MONGO_URI` | Sí | Cadena de conexión de MongoDB. |
| `BACKEND_URL` | Sí para el correo | Origen público o local del backend; se usa en el enlace de verificación. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Sí para OAuth | Credenciales de Google. Sin ellas, las rutas de OAuth responden `503`. |
| `EMAIL_USER`, `EMAIL_PASS` | Sí para el correo | Cuenta de Gmail que envía la verificación. |
| `PORT` | No | Puerto local; por defecto `3000`. App Engine lo inyecta. |
| `COMMIT_SHA` | No | Commit que devuelve `GET /api/health`. Lo escribe el workflow al desplegar; en local no hace falta y la ruta devuelve `local`. |
| `DIARY_MAX_TEXT_LENGTH` | No | Reduce el límite de 5000 caracteres del diario. |
| `LASTFM_API_KEY` | No | Clave del respaldo opcional con Last.fm; solo se usa si `ARCHIVO_LASTFM_ENABLED` es `true`. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | No | Claves y contacto de los avisos de El Velo. Sin ellas, los avisos quedan apagados. |
| `PUSH_CRON_SECRET` | No | Secreto de la tarea diaria que envía los avisos, de 32 caracteres como mínimo. |
| `YOUTUBE_API_KEY` | No | Activa YouTube Data API; si falta, se usa el scraping. |
| `LASTFM_API_URL`, `YOUTUBE_API_URL`, `YOUTUBE_SEARCH_URL` | No | Endpoints alternativos para pruebas o proxies. |
| `YOUTUBE_SCRAPING_ENABLED` | No | `true` por defecto; permite desactivar el fallback. |
| `ARCHIVO_CACHE_TTL_DAYS`, `ARCHIVO_HTTP_TIMEOUT_MS` | No | TTL de la caché y timeout de las llamadas externas. |

### 2. Ejecutar el proyecto en local

Para levantar el servidor y servir el frontend en tu máquina, ejecuta:
```bash
cd backend
npm install
npm start
```
La aplicación estará disponible en `http://localhost:3000`.

### 3. Ejecutar las pruebas automatizadas

Para ejecutar las pruebas unitarias de la capa lógica (que incluyen comprobaciones de error, no solo el "camino feliz"), utiliza el siguiente comando:
```bash
cd backend
npm test
```

La suite actual tiene 71 suites y 1189 tests. Casi todas sustituyen los repositorios, la autenticación y la red por dobles, sin llamadas reales a iTunes, Last.fm o YouTube. Las excepciones son `userModel.test.js`, `sessionPersistence.test.js`, `loginAttemptModel.test.js`, `linkAuditModel.test.js`, `cmsPersistence.test.js` y `pushPersistence.test.js`, que prueban los usuarios, las sesiones, los intentos de acceso, el informe de enlaces, la gestión de contenidos y las suscripciones a los avisos contra una MongoDB real: usan la base `querencia_test` del servidor indicado en `MONGO_URI` o, si no está definida, `mongodb://127.0.0.1:27017/querencia_test`. Las colecciones de usuarios y de sesiones de esa base se vacían antes de cada prueba.

## API de El Diario

El diario es privado: cada usuario autenticado solo puede crear, listar y eliminar sus propias entradas. Todas las peticiones requieren la cabecera `Authorization: Bearer <token>`.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| POST | `/api/diario` | `{ "text": "...", "title": "..." }` | `201` con `{ "_id", "text", "title", "createdAt", "userId" }`; `200` con el eco ya guardado si se repite un `clientRequestId` |
| GET | `/api/diario` | — | `200` con las entradas propias, de la más reciente a la más antigua |
| DELETE | `/api/diario/:id` | — | `200` con `{ "message": "Eco eliminado correctamente" }`; `404` si el eco no existe o es de otro usuario |

- `text` es obligatorio, se recorta con `trim` y admite entre 1 y 5000 caracteres.
- `title` es opcional, se recorta con `trim`, admite como máximo 50 caracteres y vale `''` si no se envía.
- En el historial del frontend se muestra el título o, si está vacío, un extracto de los primeros 40 caracteres del texto.
- `clientRequestId` es opcional: un identificador único del envío, de 16 a 64 letras, números o guiones. Si el usuario ya tiene un eco con ese identificador, no se crea otro.
- `createdAt` lo genera el servidor. Un eco escrito sin conexión puede indicar `writtenAt`, una fecha ISO; si es futura, vale la hora del servidor.
- `userId` es el `ObjectId` del usuario autenticado y referencia al modelo `User`.
- El borrado incluye el `userId` en la consulta: un usuario no puede eliminar ecos ajenos.
- `DIARY_MAX_TEXT_LENGTH` permite reducir el límite de caracteres; si no se define, se usan 5000.

Ejemplo de creación de una entrada:

```bash
curl -X POST http://localhost:3000/api/diario \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"text":"Primera escucha del día","title":"Mañana"}'
```

### Sin conexión

El Diario se puede usar sin red. Los ecos se guardan en el dispositivo como «Pendiente de sincronizar» y se envían al recuperar la conexión, sin duplicados. Lo que está a medio escribir se guarda solo. Al cerrar sesión se borra todo lo guardado en el dispositivo, con un aviso si queda algo sin enviar.

La aplicación se puede instalar desde el menú del navegador. El Service Worker solo guarda páginas, estilos, scripts e iconos, nunca respuestas de la API. Fuera de `localhost` necesita HTTPS. Ver D-57 en [docs/decisiones.md](docs/decisiones.md).

## El Muro

El muro es el espacio público de reflexión de Querencia. Cualquier visitante puede leer las reflexiones publicadas; para reaccionar es necesario iniciar sesión. Las reacciones no usan iconos ni emojis: son etiquetas semánticas y filosóficas que se activan y desactivan con un clic. Cada reflexión puede llevar una portada propia mediante una URL de imagen. El autor se muestra sin el dominio del correo y, si la reflexión es anónima, aparece como “Publicado por Anónimo”.

| Reacción | Clave interna | Comportamiento |
|---|---|---|
| Profundo | `profundo` | Alterna el voto del usuario |
| Melancólico | `melancolico` | Alterna el voto del usuario |
| Rompe esquemas | `rompeEsquemas` | Alterna el voto del usuario |

Cada reacción se guarda en MongoDB como un array de `ObjectId` de usuarios, no como un contador. Si el usuario vuelve a pulsar la misma reacción, su voto se retira. La API devuelve `count`, `reactedByMe` y `label` para que la interfaz muestre siempre el texto exacto.

### Roles

| Rol | Estado | Permisos en el muro |
|---|---|---|
| `oyente` | Implementado en backend como `usuario`; la interfaz lo muestra como “Oyente” | Leer y reaccionar |
| `editor` | No implementado en este MVP; reservado para trabajo futuro | Sin permisos ni UI propia |
| `admin` | Implementado | Leer y reaccionar; los debates los gestiona desde el panel |

En El Muro todos los roles hacen lo mismo: leer y reaccionar. Los debates se crean, editan, programan y borran en la sección «El Muro.» del [panel de administración](#panel-de-administración), al que un administrador llega desde su insignia de perfil. Hasta el PR #98 también se podía publicar y borrar desde la propia página (D-59). La autorización no depende del navegador: `/api/admin/debates` exige sesión y rol administrador, y responde `401` o `403` en otro caso.

Las reflexiones de más de 250 caracteres aparecen colapsadas con puntos suspensivos y un control “Leer más”. Al pulsarlo, o al hacer clic en la tarjeta, se abre un modal de lectura profunda centrado sobre un fondo oscurecido. El modal muestra la reflexión completa con el mismo lenguaje visual del muro —tonos oscuros, acentos dorados y glassmorphism—, se cierra con la “X”, con el fondo o con `Escape`, y devuelve al mismo punto de scroll. Los clics en las reacciones y en el mini-vinilo no abren la lectura.

El aviso de que una reacción no se ha podido guardar se desvanece a los 3,5 segundos. Los mensajes de carga, error de carga y muro vacío se mantienen visibles hasta que cambia el estado.

### API de El Muro

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| GET | `/api/debates` | — | `200` con las reflexiones, de la más reciente a la más antigua; público, con `reactedByMe` si hay token |
| POST | `/api/debates/:id/react` | `{ "reaction": "profundo" }` | `200` con `{ "_id", "reactions" }`; requiere sesión |

Publicar y borrar está en `/api/admin/debates` (D-59). Un debate cumple estas reglas:

- `title` es obligatorio, se recorta y admite hasta 120 caracteres.
- `content` es obligatorio, se recorta y admite hasta 5000 caracteres.
- `coverImageUrl` es opcional, se recorta y admite hasta 2048 caracteres. Solo se aceptan URLs `http` o `https`; si se omite, la tarjeta usa la portada por defecto.
- `isAnonymous` es opcional y booleano; por defecto vale `false`. Si es `true`, `authorName` se devuelve como `null` y el muro muestra “Publicado por Anónimo”.
- `authorName` es la parte del correo del autor anterior a la arroba, o `la Administración` si su cuenta ya no existe. La API no devuelve nunca el correo completo (D-53).
- Las reacciones válidas son `profundo`, `melancolico` y `rompeEsquemas`.
- `createdAt` lo genera el servidor.
- Los borradores, la edición y la publicación programada están en el [panel de administración](#panel-de-administración). `GET /api/debates` solo devuelve los debates publicados cuya fecha ha llegado.

### Redirección tras autenticación

El inicio de sesión desde `index.html` redirige a `muro.html`, igual que el callback de Google. Tras un registro, el frontend intenta iniciar sesión automáticamente y, si la cuenta ya está activa, entra al muro; si sigue pendiente de verificación, muestra el aviso correspondiente. `cerrarSesion()` vuelve a `index.html`.

### Datos de prueba

El poblado se hace en dos pasos y en este orden, porque las reflexiones del Muro se enlazan con vinilos de El Archivo:

```bash
cd backend
npm run seed:vinilos   # El Archivo: discos iniciales y catálogo ampliado
npm run seed           # El Muro: reflexiones iniciales
```

`backend/scripts/seedVinyls.js` resuelve cada disco con el servicio real de El Archivo (iTunes y YouTube) y reutiliza la caché si ya existe. Solo necesita `MONGO_URI`; si falta `YOUTUBE_API_KEY`, busca el audio con el respaldo de scraping. Al terminar, añade los 120 discos de `backend/scripts/catalogoVinilos.js`. `backend/seedDebate.js` crea tres reflexiones: la del duende y Camarón de la Isla, una sobre *Realejo Beach* de La Plazuela y otra sobre *Al tercer mundo* de Israel Fernández. Es idempotente por título: si una reflexión ya existe, no crea un duplicado y solo completa la portada o el vinilo si faltaban. Si el vinilo enlazado no está en El Archivo, la reflexión se crea sin vínculo; si no tiene portada propia, reutiliza la carátula del vinilo.

Para ampliar un catálogo que ya está en uso, como el de producción, se usa solo `cargarCatalogo.js`. Inserta los discos que faltan y no modifica los guardados, así que se puede repetir (D-50):

```bash
cd backend
node scripts/cargarCatalogo.js            # simula: indica qué añadiría, sin guardar
node scripts/cargarCatalogo.js --aplicar  # guarda los discos que faltan
```

Los debates nuevos de El Muro y la programación de El Velo hasta el 15/01/2027 se cargan con `cargarContenido.js`, que tampoco modifica nada de lo guardado (D-54):

```bash
cd backend
node scripts/cargarContenido.js            # simula: indica qué añadiría, sin guardar
node scripts/cargarContenido.js --aplicar  # publica los debates y programa las pistas
```

El poblado del Muro también puede ejecutarse con `cd backend && npm run seed`. El script requiere `MONGO_URI` en `backend/.env`. Para elegir el autor, usa `SEED_AUTHOR_EMAIL`; si no se define, reutiliza el primer usuario con rol `admin`. Si no hay ningún administrador, crea un autor técnico `seed@querencia.local` con rol `admin`, estado activo y una contraseña aleatoria que no se imprime. Ese autor es solo para datos de desarrollo y no está pensado para iniciar sesión.

## El Velo — Escucha Ciega Diaria

El Velo propone una escucha sin prejuicios. Cada fecha admite una única pista programada y, hasta que el usuario envía su reflexión, la API solo devuelve la URL del audio: ni título, ni artista, ni portada. Al enviarla, se revelan los metadatos y el muro completo de reflexiones de la comunidad.

La página `backend/frontend/velo.html` tiene tres estados:

- **Ciego:** reproductor y textarea. No se muestra ningún metadato de la pista.
- **Revelado:** portada, título, artista, fecha, reproductor y muro de reflexiones. La reflexión propia se marca como “Tu reflexión”; las demás se muestran como “Voz 01”, “Voz 02”, etc., sin exponer correos.
- **En reposo:** los días sin pista. Muestra la última escucha y enlaces a las demás vistas.

Al final de la página está el control de los [avisos](#avisos), que solo aparece si el servidor tiene sus claves.

El reproductor admite tanto archivos de audio directos como enlaces embebibles de YouTube, Spotify, SoundCloud, Vimeo y Bandcamp. Los enlaces directos usan `<audio controls>` y los embebibles se convierten a su URL de inserción.

### API de El Velo

Todas las rutas de lectura y participación requieren `Authorization: Bearer <token>`.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| GET | `/api/velo/today` | — | `200` con `{ "_id": "...", "audioUrl": "..." }` si el usuario no ha participado; `200` con la pista y las reflexiones si ya participó; `200` con `{ "resting": true, "lastListening": ... }` si no hay pista hoy |
| POST | `/api/velo/today/reflect` | `{ "text": "...", "trackId": "..." }`; `trackId` es opcional e indica la pista escuchada | `200` con la pista revelada y todas las reflexiones; `400` si el texto no es válido; `404` si no hay pista hoy; `409` si ya se había enviado una reflexión o, con `code: "TRACK_CHANGED"`, si `trackId` ya no es la pista de hoy |
| POST | `/api/velo/tracks` | `{ "releaseDate": "2026-11-06", "audioUrl": "https://...", "title": "...", "artist": "...", "coverUrl": "https://..." }` | `201` con la pista creada; solo administradores |
| GET | `/api/velo/tracks` | — | `200` con la cola ordenada por fecha, su estado (`past`, `today`, `future`) y el número de reflexiones; solo administradores |
| PUT | `/api/velo/tracks/:id` | Cualquier subconjunto de los campos anteriores | `200` con la pista actualizada; solo administradores; las pistas pasadas y las que ya tienen reflexiones son inmutables |

- `releaseDate` se normaliza a medianoche UTC a partir de la fecha administrativa. El “día actual” se calcula en `Europe/Madrid` y solo puede existir una pista por fecha gracias a un índice único.
- `audioUrl`, `title` y `artist` son obligatorios. `coverUrl` es opcional. Las URLs deben empezar por `http` o `https`.
- La reflexión se recorta, es obligatoria y admite entre 1 y 5000 caracteres. No se puede editar ni enviar dos veces para la misma pista.
- Las reflexiones se devuelven con `text`, `userId` e `isMine`; el frontend no muestra los correos.
- La autorización real está en el servidor: `POST`, `PUT` y `PATCH` de `/api/velo/tracks` exigen `authMiddleware` e `isAdminMiddleware`, y devuelven `403` a cualquier usuario que no sea administrador.

### Avisos

Desde El Velo se puede activar un aviso al día, solo si hay pista y sin decir qué suena. Es por dispositivo y usa las notificaciones del navegador (Web Push). En iPhone hace falta tener la aplicación instalada.

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/push/config` | Con sesión: si están activos y la clave pública |
| POST | `/api/push/subscribe` | Con sesión |
| DELETE | `/api/push/unsubscribe` | Con sesión |
| POST | `/api/push/test` | Administrador, a sus propios dispositivos |
| POST | `/api/push/cron/velo` | Tarea diaria, con su secreto |

Sin las claves VAPID los avisos quedan apagados y el control no aparece. Los pasos para activarlos están en [docs/procesos.md](docs/procesos.md#avisos-de-el-velo) y la decisión en D-58.

### Administración de la cola

La sección El Velo del [panel de administración](#panel-de-administración) reúne el calendario mensual y “La cola de El Velo”, con las reflexiones que ha recibido cada pista y un formulario para programar una pista que no esté en El Archivo.

## El Archivo — Discoteca Interactiva

El Archivo convierte el catálogo musical de la plataforma en una experiencia de consulta y escucha. Cada vinilo se presenta como una ficha persistente que reúne título, artista, álbum, portada, género, etiquetas y el identificador del vídeo de YouTube que permite reproducirlo. La colección se recorre en una galería de portadas con filtros por género. Un buscador trae los discos que todavía no están en ella. La ampliación del Sprint 4 añadió 120 discos a los 31 que había en producción, que ahora tiene 151.

La vista [backend/frontend/archivo.html](backend/frontend/archivo.html), apoyada en [backend/frontend/js/archivo.js](backend/frontend/js/archivo.js), reúne el buscador, la galería, el tocadiscos y el estante de escucha. Un clic en la portada abre la ficha del disco; arrastrarla hasta el plato o pulsar «Poner en el tocadiscos» inicia la reproducción. La navegación de las demás vistas y la del panel de administración incluyen el enlace a El Archivo.

### La discoteca en el navegador

- **Galería.** Al cargar la página se consulta una vez `GET /api/archivo/discos` mediante `api.listarCatalogoArchivo()`. Cada disco muestra su portada en carga diferida, el título, el artista, el género y el año. Los filtros por género se aplican en el navegador, sin repetir la consulta.
- **El Mapa y la línea temporal.** Una sección plegable sitúa los discos por la provincia donde nació el artista o se formó el grupo, con el enlace a la fuente, y los reparte por años. Los dos filtran la galería y se combinan con el género. Lo que no está confirmado aparece como «Sin ubicar» (D-60). Se puede enlazar con `archivo.html#mapa`.
- **Si te gustó este disco...** Cada ficha enseña discos relacionados en un grafo y en una lista, y se puede saltar de uno a otro. Distingue los vínculos documentados, con su fuente, de las afinidades calculadas a partir de los datos (D-61).
- **Buscador.** El formulario sobre la galería envía una consulta libre a `POST /api/archivo/buscar` mediante `api.buscarArchivo({ query })`. El mismo cliente admite `{ artist, title }` cuando se indican los dos juntos. El disco devuelto se incorpora resaltado a la galería y se comporta como el resto. Los estados de carga, vacío, error y reintento muestran el `message` del servidor cuando existe.
- **Ficha detallada (T5).** Un clic simple, sin arrastre, abre un diálogo con la carátula a un lado y la información del disco al otro. La ficha se solicita con `GET /api/archivo/disco/:id` mediante `api.obtenerDiscoArchivo(id)` y muestra título, artista, álbum, género, etiquetas, duración, año de publicación y enlace a Apple Music. La sinopsis, los oyentes y las reproducciones solo aparecen si la ficha los tiene, porque iTunes no los ofrece. El modal se cierra con la «X», el fondo o `Escape`, devuelve el foco a la portada de origen y permite reintentar si la consulta falla.
- **Tocadiscos y arrastre (T6).** Un disco llega al plato con el botón «Poner en el tocadiscos», desde su ficha o arrastrando la portada. La YouTube Iframe API lo reproduce en un reproductor oculto, y el plato gira a 33⅓ RPM con el brazo sincronizado. Se puede pausar y reanudar, y se avisa cuando un vinilo no tiene audio. Elegir otra vez el disco que ya suena no lo corta.
- **Estante de escucha (T12).** Guarda hasta 12 discos en espera, que se conservan en el navegador. Al terminar uno, suena el primero del estante.
- **Estética y accesibilidad.** La vista mantiene el fondo oscuro, el glassmorphism, los acentos dorados y las tipografías con remates de Querencia, sin emojis. Las portadas son botones accesibles por teclado, el modal atrapa el foco mientras está abierto y los datos del proveedor se insertan con `textContent`.

### Modelo de datos

El modelo `Vinyl` vive en [backend/vinylModel.js](backend/vinylModel.js) y se apoya en `VinylRepository` para encapsular las consultas. Sus campos principales son:

| Campo | Tipo | Función |
|---|---|---|
| `title` | `String` | Título de la obra, obligatorio, recortado y limitado a 200 caracteres. |
| `artist` | `String` | Intérprete o autor, obligatorio, recortado y limitado a 200 caracteres. |
| `album` | `String` | Álbum o publicación de referencia, opcional. |
| `coverUrl` | `String` | Portada externa validada; se admite una URL `http` o `https` de hasta 2048 caracteres. |
| `genre` | `String` | Género normalizado para los filtros de la galería; por defecto “Sin clasificar”. |
| `youtubeVideoId` | `String` | Identificador de once caracteres del vídeo de YouTube; puede ser nulo si el audio no se resuelve. |
| `lastFmInfo` | `Object` | Ficha cultural normalizada, sea cual sea el proveedor; conserva el nombre original para no cambiar el modelo: `mbid`, URL de la ficha, oyentes, reproducciones, duración, publicación, resumen, etiquetas, álbum y fecha de extracción. |
| `catalogKey` | `String` | Clave estable y única generada a partir de artista y título normalizados. |
| `createdAt`, `updatedAt` | `Date` | Trazabilidad de la creación y de la última actualización. |
| `lastAccessedAt` | `Date` | Último acceso al detalle del disco, útil para futuras políticas de depuración. |

La unicidad se apoya en `catalogKey`, no en el título visible. De este modo, “Camarón de la Isla” y “camaron de la isla” producen la misma clave y no generan fichas duplicadas. El campo `youtubeVideoId` se valida con una expresión regular de once caracteres y se mantiene opcional para que un fallo temporal de YouTube no impida conservar la ficha cultural del vinilo.

### Flujo de búsqueda y caché

1. El cliente envía una consulta libre (`query`) o un par `artist` y `title`. El servicio valida y normaliza los textos.
2. Si dispone de artista y título, calcula `catalogKey` y consulta MongoDB antes de llamar a ninguna API externa.
3. Si la ficha existe y su `lastFmInfo.fetchedAt` está dentro del TTL configurado, se devuelve sin consultar al proveedor y se actualiza `lastAccessedAt`. Si todavía no tiene `youtubeVideoId`, se intenta completar el audio como máximo una vez al día para no consumir cuota en cada búsqueda.
4. Si la ficha existe pero está caducada, se intenta refrescar con iTunes. Si el proveedor falla, se conserva la copia anterior y se marca la respuesta como `stale`; el catálogo sigue siendo legible aunque la API externa no esté disponible.
5. Si no existe, se busca en iTunes Search API y se elige el candidato más próximo. Si iTunes falla o no encuentra el disco y el respaldo está activado, se intenta con Last.fm.
6. El audio se resuelve primero mediante YouTube Data API, si `YOUTUBE_API_KEY` está configurada. Si no hay clave, se supera la cuota o la API falla, se intenta el fallback de búsqueda sobre la página pública de YouTube, siempre que `YOUTUBE_SCRAPING_ENABLED` esté activo.
7. El documento se guarda con `findOneAndUpdate` y `upsert` sobre `catalogKey`, de forma atómica e idempotente. Si dos peticiones compiten por el mismo disco, el índice único impide duplicados y la segunda reutiliza el documento creado por la primera.
8. La respuesta indica si el resultado vino de caché (`cached`), si se creó (`created`) y si se sirvió una copia obsoleta (`stale`).

El TTL se controla con `ARCHIVO_CACHE_TTL_DAYS` y vale 30 días por defecto. El tiempo máximo de espera de cada llamada externa se controla con `ARCHIVO_HTTP_TIMEOUT_MS` y vale 8000 milisegundos por defecto. Ninguna clave de API se envía al navegador ni se persiste en MongoDB.

### API de El Archivo

Las rutas de `/api/archivo`, menos la de discos relacionados, exigen la cabecera `Authorization: Bearer <token>`. `GET /api/mapa` y `GET /api/archivo/:id/relacionados` son públicas y no devuelven datos de usuarios.

| Método | Ruta | Cuerpo o parámetros | Respuesta |
|---|---|---|---|
| GET | `/api/archivo/discos` | Filtros opcionales `?genero=...` y `?artista=...` | `200` con `{ total, generos, discos }`. Cada disco es un resumen con su año de publicación, y `generos` trae el total de cada uno. |
| GET | `/api/archivo/disco/:id` | Identificador `ObjectId` | `200` con la ficha completa; `400` si el identificador no es válido; `404` si no existe. |
| GET | `/api/archivo/:id/relacionados` | Identificador `ObjectId` | `200` con `{ disco, relacionados }`. Cada relación lleva su `tipo` (`documentado`, `artista` o `afinidad`) y sus `motivos`; `400` si el identificador no es válido; `404` si no existe. |
| POST | `/api/archivo/buscar` | `{ "query": "..." }` o `{ "artist": "...", "title": "..." }` | `201` si crea la ficha; `200` si reutiliza la caché; `400` si la entrada no es válida; `502`, `503` o `504` si falla un proveedor externo. |
| GET | `/api/mapa` | — | `200` con `{ total, ubicados, fueraDeEspana, sinUbicar, anios, territorios, discos }`. |

La respuesta de búsqueda tiene la forma `{ disco, cached, created, stale }`. El campo `disco` contiene la ficha completa, incluida `lastFmInfo`; `cached` indica que se reutilizó un documento; `created` indica que se insertó uno nuevo; `stale` indica que se devolvió una copia caducada porque el refresco externo no fue posible.

Los discos se ordenan por artista y título con el orden alfabético español, y los géneros, de más a menos discos. La agrupación visual es cosa del cliente (D-35).

### Variables de entorno

| Variable | Obligatoria | Valor por defecto | Uso |
|---|---|---|---|
| `ARCHIVO_ITUNES_ENABLED` | No | `true` | Permite desactivar iTunes Search API, el proveedor principal, que no necesita clave. |
| `ARCHIVO_ITUNES_COUNTRY` | No | `ES` | País de la tienda en la que se busca. |
| `ARCHIVO_LASTFM_ENABLED` | No | `false` | Activa Last.fm como respaldo. |
| `LASTFM_API_KEY` | Solo con el respaldo activado | — | Clave de Last.fm. |
| `LASTFM_API_URL` | No | `https://ws.audioscrobbler.com/2.0/` | Endpoint de Last.fm. |
| `YOUTUBE_API_KEY` | No | — | Clave de YouTube Data API. Si falta, se usa el fallback de scraping. |
| `YOUTUBE_API_URL` | No | `https://www.googleapis.com/youtube/v3/search` | Endpoint de búsqueda de YouTube Data API. |
| `YOUTUBE_SEARCH_URL` | No | `https://www.youtube.com/results` | Página utilizada por el fallback de scraping. |
| `YOUTUBE_SCRAPING_ENABLED` | No | `true` | Permite desactivar el fallback de scraping. |
| `ARCHIVO_CACHE_TTL_DAYS` | No | `30` | Días de vigencia de la ficha antes de intentar refrescarla. |
| `ARCHIVO_HTTP_TIMEOUT_MS` | No | `8000` | Tiempo máximo de espera de cada llamada externa. |

### Ejemplo de uso

```bash
curl -X POST http://localhost:3000/api/archivo/buscar \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"artist":"Camarón de la Isla","title":"La leyenda del tiempo"}'
```

La primera llamada consulta iTunes y YouTube y guarda la ficha. Una segunda llamada con el mismo artista y título, dentro del TTL, devuelve el documento cacheado sin volver a consultar iTunes; si la ficha ya contiene un `youtubeVideoId`, tampoco consume YouTube. Si el audio no se pudo resolver, el servicio reintenta la búsqueda como máximo una vez al día. Cuando existe `youtubeVideoId`, el tocadiscos de `archivo.html` construye la reproducción con YouTube Iframe API usando ese identificador.

### Límites y criterios de diseño

- El scraping de YouTube es un mecanismo de respaldo, no la vía principal. Su estructura HTML puede cambiar y por eso la aplicación prioriza la API oficial y degrada a `youtubeVideoId: null` cuando no hay una resolución fiable.
- La caché evita rate-limits y reduce el coste de las APIs, pero no sustituye una política de cuotas por usuario. La autenticación obligatoria del endpoint de búsqueda es la primera barrera contra el abuso, y una ficha sin audio solo reintenta YouTube una vez al día.
- Los metadatos culturales se guardan normalizados y, si hay resumen, sin HTML; el frontend los renderiza con `textContent` para no introducir contenido no confiable.
- La subida física de carátulas no forma parte de esta iteración. Igual que en el Muro y en El Velo, la portada se referencia mediante URL externa.

## Panel de administración

`admin.html` está reservado a las cuentas con rol `admin` y tiene cinco secciones (D-55, D-56):

- **Oyentes.** Cuentas registradas, con su rol y su verificación.
- **El Archivo.** Alta, edición y borrado de discos. El buscador de iTunes rellena el formulario y el vídeo de YouTube se prueba antes de guardar. «Por completar» reúne las fichas a las que les falta algo o cuyo género no es un filtro de la galería.
- **El Velo.** Calendario mensual. Los discos se arrastran a un día o se eligen al pulsarlo. Avisa si quedan menos de 7 días seguidos programados.
- **El Muro.** Debates en borrador, programados y publicados, con vista previa. Las horas son de Madrid.
- **Salud.** Sesiones abiertas, límites de acceso, estado del contenido y revisión de enlaces. «Revisar ahora» comprueba los vídeos de YouTube y las portadas de todos los discos, y cada incidencia lleva a la ficha que hay que corregir.

Las rutas están bajo `/api/admin` y el servidor comprueba el rol en todas. La tabla completa está en [docs/arquitectura.md](docs/arquitectura.md#gestión-de-contenidos).

No se pueden cambiar los días pasados de El Velo ni una pista que ya tenga reflexiones. No hay historial de cambios: un disco o un debate borrado solo se recupera de una copia de la base de datos.

### Revisión semanal de enlaces

El workflow [vigilar-enlaces.yml](.github/workflows/vigilar-enlaces.yml) comprueba cada lunes que los vídeos y las portadas de los 120 discos del catálogo del repositorio siguen disponibles. También se puede lanzar a mano desde la pestaña Actions. No usa secretos ni toca producción, y deja el resultado en el resumen de la ejecución. Si un enlace falla, queda en rojo y dice qué disco hay que corregir en el panel.

Los discos que solo están en la base de datos se revisan desde la sección Salud. En local, `node backend/scripts/vigilarEnlaces.js` hace la misma comprobación que el workflow.

## Sprint 3: refactor y mejoras

La primera parte del Sprint 3 (T1–T5) reorganiza el MVP para reducir duplicación y separar responsabilidades, sin añadir funcionalidades. La segunda (T6–T14) rediseña El Archivo y mejora El Velo, las vistas en móvil y el panel de administración. El detalle completo está en [docs/sprint-3.md](docs/sprint-3.md).

| Tarea | Cambio principal |
|---|---|
| T1 | `backend/validation.js` y `backend/timeConstants.js` centralizan las validaciones y constantes que compartían Diario, Muro, El Velo y El Archivo. |
| T2 | `archivoService.js` queda como orquestador; errores, transporte HTTP, Last.fm, YouTube, caché y mapeo se separan en módulos con una responsabilidad cada uno. |
| T3 | `userModel.js` usa errores codificados y proyección pública; `server.js` revierte registros si falla el correo, separa `401` de `500`, escapa HTML, responde JSON en los `404` y exporta `{ app, start }`. |
| T4 | `youtubeApi.js`, `constants.js`, `modal.js`, `apiError.js` y `diario.js` eliminan duplicaciones; la tabla de usuarios y la cabecera se renderizan con `textContent`. |
| T5 | Documentación actualizada y verificación de la suite. |
| T6–T8 | El Archivo pasa de cajones a una galería de portadas, con un tocadiscos a 33⅓ RPM y pruebas del frontend con jsdom (#63). |
| T9–T10 | iTunes Search API como proveedor de metadatos (#64) y corrección de la portada en la ficha (#65). |
| T11 | Vistas en móvil sin desbordes ni navegación cortada (#68). |
| T12 | Estante de escucha con cola de discos bajo el tocadiscos (#70). |
| T13 | Estado propio de El Velo entre entregas (#72). |
| T14 | Auditoría y rediseño del panel de administración (#74). |

Verificación:

```bash
cd backend
npm test
```

Resultado: 71 suites, 1189 tests, 0 fallos. `node -e "require('./server')"` importa la app sin conectar a MongoDB ni abrir un puerto. Sigue pendiente la verificación manual del dock global, los modales y el Diario extraído. El despliegue en App Engine se ejecuta y se verifica con cada fusión en `main`.

### Sesiones

Las sesiones se guardan en MongoDB y duran 7 días desde el inicio de sesión. El navegador recibe un token aleatorio y la base conserva solo su hash SHA-256. Cerrar sesión o eliminar una cuenta las revoca en todas las instancias, y un despliegue no las cierra. Ver D-45 en [docs/decisiones.md](docs/decisiones.md).

### Límite de intentos y CORS

Tras 5 inicios de sesión fallidos en 15 minutos, la cuenta queda bloqueada para esa red y la API responde `429` con `Retry-After`. Una misma red admite 50 fallos en total. El registro admite 50 altas por red cada 24 horas, porque cada una envía un correo. Los contadores se guardan en MongoDB, así que un despliegue no los reinicia. CORS solo admite el origen de `BACKEND_URL`; en local, `http://localhost:3000`. Ver D-46 y D-48 en [docs/decisiones.md](docs/decisiones.md).

## Estado Actual (Sprint 1)
- [x] **Hito 1:** Esqueleto, backend (lógica en memoria), API, pruebas automatizadas, pipeline de Integración Continua (CI) y Despliegue Continuo (CD).
- [x] **Hito 2:** Interfaz frontend, registro e inicio de sesión, mantenimiento de sesión.
- [X] **Hito 3:** Persistencia real en base de datos y validación de roles.
- [X] **Hito 4:** Autenticación OAuth externa y confirmación por correo.

## Estado Actual (Sprint 2 — cerrado funcionalmente)

Esta lista refleja los PBIs tal como se cerraron en el Sprint 2. El Sprint 3 cambió después algunos, como los cajones de El Archivo y Last.fm como proveedor de metadatos. El Sprint 4 llevó la publicación y el borrado de debates al panel (D-59).

- [x] **RF-MVP-Diario:** backend del diario íntimo con esquema `DiaryEntry`, endpoints protegidos, aislamiento por usuario y pruebas unitarias con dobles.
- [x] **RF-MVP-Diario-Frontend:** guardado, historial “Ecos”, título opcional, lectura completa y borrado de ecos propios.
- [x] **RF-MVP-Muro:** backend del muro con reacciones `Profundo`, `Melancólico` y `Rompe esquemas`, toggle sin doble voto y creación reservada a administradores.
- [x] **RF-MVP-Muro-Frontend:** tarjetas dinámicas, reacciones autenticadas, portadas por URL y borrado visible solo para administradores.
- [x] **RF-MVP-Muro-Admin:** botón flotante con lápiz y diálogo de creación que solo se renderizan para administradores.
- [x] **RF-MVP-Muro-Autor:** autor sin dominio de correo, casilla de anonimato y ocultación del correo en la API.
- [x] **RF-MVP-Muro-Lectura:** reflexiones de más de 250 caracteres colapsadas con “Leer más”, modal de lectura completa y retorno al mismo punto del muro.
- [x] **RF-MVP-Muro-Notificaciones:** avisos del muro con desvanecimiento automático y transición suave.
- [x] **RF-MVP-Auth-Redirect:** login y callback de Google redirigen al muro; el registro intenta iniciar sesión automáticamente.
- [x] **RF-MVP-Muro-Seed:** script `seedDebate.js` con un hilo inicial idempotente, portada musical y comando `npm run seed`.
- [x] **RF-MVP-Velo:** escucha ciega diaria con `VeloTrack`, respuesta capada hasta la reflexión, revelación de metadatos y muro de reflexiones; pruebas de modelo, servicio y router.
- [x] **RF-MVP-Velo-Frontend:** estados ciego y revelado en `velo.html` y `velo.js`, reproductor para audio directo y plataformas embebibles, y muro de voces sin correos.
- [x] **RF-MVP-Velo-Admin:** panel “La cola de El Velo” en `admin.html` y `admin.js`, con alta, listado por estado, edición y bloqueo de pistas pasadas.
- [x] **RF-MVP-Archivo:** backend de El Archivo con modelo `Vinyl`, caché en MongoDB, búsqueda en Last.fm, resolución de audio en YouTube y endpoints de cajones, detalle y búsqueda.
- [x] **RF-MVP-Archivo-Cache:** upsert atómico por `catalogKey`, TTL configurable, reutilización de fichas y degradación a copia `stale` cuando Last.fm no responde.
- [x] **RF-MVP-Archivo-Docs:** documentación académica del modelo, el servicio, el flujo de caché, los requisitos y las decisiones económicas y técnicas.
- [x] **RF-MVP-Archivo-Frontend:** vista `archivo.html` con cajones agrupables por género o artista, portadas superpuestas y navegación integrada en el resto de la aplicación.
- [x] **RF-MVP-Archivo-Detalle-Frontend:** modal de ficha con carátula, sinopsis, etiquetas y métricas de Last.fm, estados de carga y error, cierre con `Escape` y retorno del foco.
- [x] **RF-MVP-Archivo-Reproduccion:** tocadiscos fijo con arrastre nativo, reproductor oculto de YouTube Iframe API, animación de giro, pausa y reanudación.
- [ ] **Pendiente de cierre:** verificación manual del flujo completo en navegador con una sesión real, correo real, URL pública y requisitos heredados del Sprint 1.

## Estado Actual (Sprint 3 — cerrado)

- [x] **T1 — Validaciones compartidas:** `validation.js`, `timeConstants.js` y pruebas de los casos límite.
- [x] **T2 — El Archivo por adaptadores:** errores, HTTP, Last.fm, YouTube, caché y mapeo separados; contrato sin cambios.
- [x] **T3 — API endurecida:** errores codificados, proyección pública, registro reversible, HTML escapado y arranque separado.
- [x] **T4 — Frontend modular:** YouTube, constantes, modales, `ApiError` y Diario extraído; DOM seguro.
- [x] **T5 — Documentación y verificación:** `docs/sprint-3.md`, documentación actualizada y verificación de la suite.
- [x] **T6–T8 — Rediseño de El Archivo:** galería de portadas, tocadiscos a 33⅓ RPM y pruebas del frontend.
- [x] **T9–T10 — Metadatos y portadas:** iTunes Search API como proveedor principal y portada correcta en la ficha.
- [x] **T11 — Vistas en móvil:** sin desbordamiento horizontal a 390 y 360 px.
- [x] **T12 — Estante de escucha:** cola de discos bajo el tocadiscos, conservada en el navegador.
- [x] **T13 — El Velo entre entregas:** pausa explicada y última escucha.
- [x] **T14 — Panel de administración:** métricas reales, confirmación integrada y cierre de sesiones al borrar una cuenta. 28 suites / 386 tests.
- [ ] **Pendiente:** verificación manual en navegador del dock global, los modales y el Diario.

## Estado Actual (Sprint 4, en curso)

- [x] **Dependencias:** `npm audit --omit=dev` sin avisos.
- [x] **Sesiones:** guardadas en MongoDB; un despliegue no las cierra.
- [x] **Acceso:** límite de intentos fallidos y de altas, y CORS restringido.
- [x] **El Archivo:** elegir el disco que ya suena no lo corta.
- [x] **Limpieza:** código sin uso retirado y documentación al día.
- [x] **Despliegue:** `GET /api/health` y verificación automática tras cada despliegue.
- [x] **Catálogo de El Archivo:** 120 discos nuevos cargados en producción, de 31 a 151.
- [x] **Títulos y vistas:** títulos con punto final y El Muro, El Diario, El Velo y El Archivo con el mismo nombre en toda la aplicación.
- [x] **Privacidad de El Muro:** la API pública devuelve el alias del autor y nunca su correo.
- [x] **Contenido hasta el 15/01/2027:** 9 debates nuevos en El Muro y una pista diaria en El Velo, cargados en producción. 38 suites / 550 tests.
- [x] **Panel editorial:** discos, calendario de El Velo y debates programados desde `admin.html`. 45 suites / 761 tests.
- [x] **Salud y enlaces:** estado de la aplicación en el panel y revisión semanal de vídeos y portadas. 51 suites / 849 tests.
- [x] **Sin conexión:** aplicación instalable y El Diario con sincronización sin duplicados. 55 suites / 944 tests.
- [x] **Avisos de El Velo:** un aviso diario opcional por Web Push, apagado hasta cargar las claves VAPID. 61 suites / 1070 tests.
- [x] **Pistas ya escuchadas:** la cola de El Velo tampoco deja cambiar una pista con reflexiones. 61 suites / 1078 tests.
- [x] **Un solo sitio para los debates:** se publican y borran en el panel, y El Muro queda para leer y reaccionar. 63 suites / 1080 tests.
- [x] **El Mapa:** los discos de El Archivo por procedencia y por década, con la fuente de cada dato. 66 suites / 1119 tests.
- [x] **Discos relacionados:** grafo y lista en cada ficha, con los vínculos documentados separados de las afinidades. 69 suites / 1156 tests.
- [x] **Conexión segura:** siempre por `https`, con cabeceras de seguridad y contraseñas de 8 caracteres como mínimo. 71 suites / 1189 tests.
- [ ] **Pendiente:** revisión manual en producción, incluido el registro con un correo real (`RF-02`). La lista está en [docs/sprint-4.md](docs/sprint-4.md).
