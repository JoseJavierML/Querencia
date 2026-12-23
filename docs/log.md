# Cronología

## 2026-12-23 — Conexión cifrada y cabeceras de seguridad

Pull Request #101, rama `fix/seguridad-web`. Sale de una revisión de seguridad de la aplicación publicada (D-62).

- **Conexión.** Quien entra por `http` pasa a `https` antes de enviar nada.
- **Cabeceras.** Todas las respuestas llevan una política de contenido y las demás cabeceras de seguridad.
- **Contraseñas.** Las cuentas nuevas necesitan 8 caracteres como mínimo. Las que ya existen no cambian.
- **Acceso.** El aviso de cuenta sin verificar solo sale con la contraseña correcta. Entrar con Google en una cuenta pendiente la activa y anula la contraseña del registro.
- **Registro de actividad.** Ya no guarda correos, enlaces de verificación ni códigos de Google.
- **Verificación del despliegue.** Comprueba las cabeceras y el paso de `http` a `https`.

No cambia ningún dato de producción ni se añaden dependencias. Se revisó en Chromium con los datos en memoria: las siete páginas cargan sin que la política bloquee nada, suena un disco de El Archivo, El Velo abre YouTube, Spotify, Vimeo y SoundCloud, el Service Worker se instala y un script inyectado no se ejecuta.

Se añaden 2 suites y 33 tests. La suite queda en 71 suites y 1189 tests.

## 2026-12-23 — Discos relacionados en cada ficha

Pull Request #100, rama `feat/grafo-influencias-recomendaciones`. La ficha de un disco lleva a otros de El Archivo y explica por qué (D-61).

- **Si te gustó este disco...** Un grafo y una lista con las mismas relaciones. Se filtran por tipo y se puede saltar de un disco a otro sin cerrar la ficha.
- **Tres tipos.** Vínculo documentado, mismo artista y afinidad calculada. Se distinguen por el texto y por el trazo de la línea, y la página avisa de que una afinidad no es una influencia.
- **Vínculos.** Son 139, entre 70 de los 82 artistas del repositorio, cada uno con el artículo donde consta. Con los 151 discos de producción, 134 tienen al menos uno.
- **API.** `GET /api/archivo/:id/relacionados` es pública y de solo lectura. La verificación del despliegue comprueba la respuesta, que no trae correos y que rechaza un identificador mal escrito.
- **El Mapa en producción.** De los 151 discos, 142 están en España, 6 fuera y 3 «Sin ubicar».

No cambia ningún dato de producción ni se añaden dependencias. Se revisó en Chromium a 1440, 390 y 360 px con los datos en memoria, con ratón, tacto y teclado, y también con un fallo del servidor y su reintento. Se comprobó que El Mapa, El Muro, El Diario, El Velo y el panel siguen cargando. Falta probarlo en un móvil real.

Se añaden 3 suites y 37 tests. La suite queda en 69 suites y 1156 tests.

## 2026-12-23 — El Mapa y la línea temporal de El Archivo

Pull Request #99, rama `feat/mapa-sonoro-linea-temporal`. Los discos de El Archivo se pueden recorrer por la procedencia de sus artistas y por década (D-60).

- **El Mapa.** Una sección plegable de El Archivo, con un punto por provincia. Al elegir uno se filtra la galería y se ven los artistas con el enlace a la fuente.
- **Línea temporal.** Una barra por año, agrupadas en décadas. Se combina con la procedencia y con el género.
- **Procedencia.** Es el lugar de nacimiento del artista o de formación del grupo, no el de grabación. Tienen fuente 79 de los 82 artistas del repositorio. Los otros tres quedan «Sin ubicar».
- **API.** `GET /api/mapa` es pública y de solo lectura. La verificación del despliegue comprueba que responde, que sus recuentos cuadran y que no trae ningún correo.
- **Documentación.** Se añade `RF-MU-11`, que faltaba en `requisitos.md`: los debates se gestionan solo desde el panel (D-59).

No cambia ningún dato de producción. Se revisó en Chromium a 1440, 390 y 360 px con los datos en memoria, con ratón, tacto y teclado, y también sin conexión. Se comprobó que El Muro, El Diario, El Velo y el panel siguen cargando. Falta probarlo en un móvil real.

Se añaden 3 suites y 39 tests. La suite queda en 66 suites y 1119 tests.

## 2026-12-23 — Los debates se gestionan solo desde el panel

Pull Request #98, rama `chore/limpieza-admin-duplicados`. Desde que el panel publica, edita y programa debates, los controles de administración de El Muro sobraban (D-59).

- **El Muro.** Se retiran el botón flotante, el diálogo de creación y las papeleras. Todos los roles ven lo mismo: leer y reaccionar.
- **API.** `POST` y `DELETE /api/debates` responden `404`. El servicio se mantiene, porque lo usan el panel y la carga de contenido.
- **Portada.** El inicio de sesión escribía en la consola del navegador la respuesta del servidor, con el token incluido, y el registro la suya. También se quita el enlace «Olvidé mi contraseña», que no hacía nada.
- **Cierre de sesión.** El Muro, El Velo y El Archivo usan el de `auth.js`. El Diario conserva el suyo, que borra antes lo guardado en el dispositivo.
- **El Velo.** El texto del estado en reposo invitaba a responder en El Muro, que no admite respuestas. Ahora dice «Lee otras escuchas y reacciona con calma.».

Se revisó en Chromium a 1440, 390 y 360 px, con el servidor real y los datos en memoria en lugar de MongoDB: entrada, registro, enlace de Google hasta su redirección, reacciones, cierre de sesión en las tres vistas y el ciclo completo de un debate en el panel. No se probó el acceso con una cuenta de Google real.

Se añaden 2 suites y 2 tests en total: entran 13 y se quitan los 11 de las rutas retiradas. La suite queda en 63 suites y 1080 tests.

## 2026-12-23 — Las pistas ya escuchadas de El Velo no cambian

Pull Request #97, rama `fix/velo-cola-reflexiones`. El calendario del panel no deja tocar una pista con reflexiones (D-55), pero «La cola de El Velo» solo bloqueaba las pasadas. Si se editaba la pista de hoy, las reflexiones ya escritas quedaban bajo otra canción.

- **Editar.** `PUT /api/velo/tracks/:id` responde `409` con `TRACK_HEARD`, el mismo error que el calendario. En la tabla, esas pistas aparecen como «Ya escuchada», sin botón de editar.
- **Otros dos puntos.** Al buscar el mismo hueco se encontraron dos más: reordenar la cola y corregir un disco de El Archivo, que cambiaba también la pista de hoy aunque ya tuviera reflexiones. Ahora los dos la respetan.
- **Simultaneidad.** La condición va en la consulta a MongoDB, así que también se cumple si la reflexión llega mientras se guarda.

Se añaden 8 tests, uno de ellos contra una MongoDB real. La suite queda en 61 suites y 1078 tests. No se ha revisado si en producción se editó antes alguna pista ya escuchada.

## 2026-12-23 — Corrección de la tarea diaria de avisos

Pull Request #96, rama `fix/aviso-velo-post-sin-cuerpo`. Al comprobar producción tras el #95 se vio que App Engine rechaza con `411` un `POST` sin `Content-Length`, como el que enviaba `avisar-velo.yml`. El servidor local sí lo acepta, por eso no se había visto. Ahora la petición lleva `Content-Length: 0`. No llegó a afectar a nadie, porque los avisos siguen apagados. La suite no cambia: 61 suites y 1070 tests.

## 2026-12-23 — Avisos diarios de El Velo

Pull Request #95, rama `feat/web-push-velo`. Quien quiera puede recibir un aviso al día cuando haya pista en El Velo, sin gastar el cupo de correo (D-58).

- **El Velo.** Un control discreto al final de la página activa o desactiva los avisos en ese dispositivo. Un administrador puede enviarse una prueba.
- **Servidor.** Cinco rutas bajo `/api/push`. Solo se admiten direcciones de Google, Mozilla, Apple y Microsoft.
- **Envío.** Una tarea diaria de GitHub Actions y un script con simulación por defecto. Nadie recibe dos avisos el mismo día, aunque se repita.
- **Limpieza.** Se borran las suscripciones que el proveedor da por muertas, las del dispositivo al cerrar sesión y las de una cuenta eliminada.
- **Sin claves.** En producción faltan las claves VAPID, así que el control no aparece y la tarea diaria termina sin hacer nada.

Se probó en local con un Chrome real y claves de usar y tirar: alta, prueba y aviso diario llegaron cifrados por el proveedor de Google hasta el Service Worker, y una suscripción anulada se borró en el envío siguiente. Falta ver la notificación en pantalla en un dispositivo real, porque el Chrome automatizado no las enseña. El control se revisó a 1440, 390 y 360 px, con claves y sin ellas.

Se añaden 6 suites y 126 tests. La suite queda en 61 suites y 1070 tests. `web-push` es una dependencia nueva de producción, sin avisos de seguridad.

## 2026-12-23 — Aplicación instalable y El Diario sin conexión

Pull Request #94, rama `feat/pwa-offline-diario`. Querencia se puede instalar, sus vistas se abren sin red y El Diario deja seguir escribiendo (D-57).

- **Instalación.** Manifest, iconos con la «Q.» de la marca y página «Sin conexión.».
- **Service Worker.** Red primero. Solo guarda páginas, estilos, scripts e iconos, nunca la API ni el panel.
- **El Diario.** Cola de ecos pendientes, borrador que se guarda solo, sincronización automática y manual, y aviso si la sesión caduca, sin salir de la página.
- **Sin duplicados.** `POST /api/diario` admite `clientRequestId` y `writtenAt`. De diez envíos simultáneos del mismo eco se guarda uno.
- **Cerrar sesión.** Borra lo que haya en el dispositivo y avisa antes si queda algo sin enviar. El botón del panel no cerraba la sesión en el servidor y ahora sí.
- **ETag.** App Engine fecha todos los archivos en 1980, así que un cambio que ocupara lo mismo no se notaba. Ahora el ETag sale del contenido.
- **Errores de red.** Las vistas enseñaban «Failed to fetch» y ahora lo explican en español.

Se revisó en Chromium, en local y contra la base de pruebas, a 1440, 390 y 360 px: escribir sin red, recargar, volver a tener conexión, sesión caducada y cierre de sesión con ecos pendientes, sin errores en la consola con conexión. El panel carga sus cinco secciones sin incidencias. También se simularon dos despliegues seguidos: la versión nueva entró en menos de un segundo y la anterior se borró. Falta instalarla en un móvil real.

Se añaden 4 suites y 95 tests. La suite queda en 55 suites y 944 tests. `fake-indexeddb` es una dependencia nueva, solo de desarrollo.

## 2026-12-23 — Salud operativa y revisión de enlaces

Pull Request #93, rama `feat/vigilante-enlaces-salud`. El panel tiene una quinta sección, Salud (D-56).

- **Sesiones.** Cuántas hay abiertas y de qué rol. Se pueden borrar las caducadas, cerrar las propias menos la actual y cerrar todas las de una cuenta.
- **Límites de acceso.** Bloqueos activos, contadores cerca del límite y cuánto les queda, sin decir de quién son.
- **Contenido.** Discos, días seguidos programados en El Velo, borradores y debates programados.
- **Enlaces.** «Revisar ahora» comprueba los vídeos y las portadas de todos los discos, guarda el último informe y lleva de cada incidencia a su ficha.
- **Tarea semanal.** Un workflow revisa cada lunes el catálogo del repositorio, sin secretos ni acceso a producción.

La primera revisión de producción, en solo lectura, no encontró ningún enlace caído entre los 151 vídeos y las 150 portadas. Los tres avisos son los discos que ya se conocían: «Lágrimas Negras», «La Marca» y «El primer rayo de luz (Tangos)». Los 120 discos del repositorio tampoco dieron ninguna incidencia.

La sección se revisó en local a 1440, 390 y 360 px, con un vídeo y una portada rotos a propósito en la base de pruebas y con un bloqueo provocado por seis intentos fallidos. Falta verla en producción con una cuenta de administrador.

Se añaden 6 suites y 88 tests. La suite queda en 51 suites y 849 tests.

## 2026-12-23 — Discos, calendario y debates desde el panel

Pull Request #92, rama `feat/cms-editorial`. `admin.html` pasa a tener cuatro secciones: Oyentes, El Archivo, El Velo y El Muro. El contenido se crea, corrige y programa ahí, sin scripts (D-55).

- **El Archivo.** Alta, edición y borrado de discos, búsqueda en iTunes, prueba del vídeo antes de guardar, aviso de duplicados y lista «Por completar».
- **El Velo.** Calendario mensual con arrastrar y soltar, y con clic o teclado como alternativa. Avisa si quedan menos de 7 días seguidos programados.
- **El Muro.** Borradores y publicación programada en hora de Madrid. Los 12 debates anteriores se siguen viendo igual, sin migrar datos.
- **API.** 14 rutas nuevas bajo `/api/admin`, todas con sesión y rol de administrador. La verificación del despliegue comprueba tres de ellas sin sesión.

Se revisó en local, contra la base de pruebas, a 1440, 390 y 360 px: sin desbordamiento horizontal ni errores en la consola. Se probaron en el navegador el arrastre, el intercambio, el teclado, la prueba de vídeos y el ciclo completo de un debate, comprobando en cada paso que la API pública no lo enseñaba antes de tiempo.

Los tres discos antiguos pendientes («Lágrimas Negras», «La Marca» y «El primer rayo de luz (Tangos)») no se han tocado: quedan para corregirlos desde el panel. La revisión en producción con una cuenta de administrador sigue pendiente.

Se añaden 7 suites y 211 tests. La suite queda en 45 suites y 761 tests.

## 2026-12-22 — Contenido de El Muro y El Velo cargado en producción

Rama `docs/contenido-cargado`. `cargarContenido.js --aplicar` publicó los 9 debates y programó las 25 pistas, sin fallos (D-54). El Muro pasa de 3 a 12 debates y El Velo de 10 a 35 pistas, con una por día hasta el 15/01/2027.

- **Datos anteriores.** Los 3 debates y las 10 pistas que ya estaban son idénticos a la copia hecha antes de cargar, y una segunda simulación no encontró nada que añadir.
- **API pública.** `GET /api/debates` devuelve los 12 debates y ningún correo (D-53).
- **Pendiente.** Falta verlo en producción con una sesión iniciada, dentro de la revisión manual.

## 2026-12-22 — Contenido para El Muro y El Velo hasta el 15/01/2027

Pull Request #90, rama `feat/contenido-muro-velo`. [contenidoEditorial.js](../backend/scripts/contenidoEditorial.js) reúne 9 debates y 25 pistas, una por día desde el 22/12/2026, y [cargarContenido.js](../backend/scripts/cargarContenido.js) los carga sin tocar lo que ya hay (D-54).

- **El Muro.** Temas que no estaban, casi todos a partir de un disco de El Archivo. Los firma la cuenta administradora, como los anteriores.
- **El Velo.** Pistas del catálogo ya comprobado, sin repetir artista en los 25 días. La cabecera deja de decir que la canción «no llega cada día» y ya no habla de la frecuencia.
- **Carga.** Simulada contra producción sin escribir y ensayada en la base de pruebas. Se ejecuta en producción después del despliegue.

[cargarContenido.test.js](../backend/scripts/cargarContenido.test.js) suma 1 suite y 11 tests. La suite queda en 38 suites y 550 tests.

## 2026-12-22 — El Muro deja de exponer correos

Pull Request #89, rama `fix/ocultar-correo-muro`. `GET /api/debates` es público y devolvía en `authorEmail` el correo completo de la cuenta administradora, aunque la tarjeta solo enseñara el alias. Ahora el servidor recorta el correo y devuelve `authorName`: el alias, `la Administración` si la cuenta ya no existe o `null` si el debate es anónimo (D-53). En pantalla no cambia nada.

Se comprobó con los debates de producción, en solo lectura: ninguna arroba en la respuesta y las mismas firmas en las tarjetas.

Se añaden 4 pruebas en [debateRouter.test.js](../backend/debateRouter.test.js), sin sesión, con un usuario normal y con un administrador. La suite queda en 37 suites y 539 tests.

## 2026-12-22 — Títulos con punto y cuatro vistas con «El»

Pull Request #88, rama `feat/titulos-y-vistas`. Solo cambia texto visible: las rutas, la API y los datos son los mismos.

- **Títulos.** Los `<title>`, los encabezados y los títulos de secciones, estados y modales acaban en punto, como «Querencia.» (D-51). Quedan fuera los botones, las etiquetas, los contadores y los títulos que vienen de la base de datos.
- **Vistas.** «Muro de Debates» pasa a «El Muro» y «Diario Íntimo» a «El Diario», junto a «El Velo» y «El Archivo» (D-52). El nombre es el mismo en la navegación, el encabezado y los mensajes. «La Cola del Velo» del panel pasa a «La cola de El Velo.».
- **Móvil.** La navegación pasa de dos líneas a una a 390 px. Por debajo de 380 px se reduce la separación entre enlaces para que también quepa a 360.

Se revisó en local, con datos fijos, a 1440, 390, 375 y 360 px: ninguna vista tiene desbordamiento horizontal ni parte los nombres. La revisión manual en producción sigue pendiente.

[viewTitles.test.js](../backend/viewTitles.test.js) suma 1 suite y 17 tests. La suite queda en 37 suites y 535 tests.

## 2026-12-22 — Catálogo ampliado cargado en producción

Rama `docs/catalogo-cargado-archivo`. `cargarCatalogo.js --aplicar` insertó los 120 discos en producción, sin fallos, y El Archivo pasó de 31 a 151 (D-50). Los 31 anteriores son idénticos a la copia hecha antes de cargar, y una segunda simulación no encontró nada que insertar. Uno de ellos conserva el género «Iberia», con su propio filtro, porque la carga no modifica los discos guardados.

## 2026-12-22 — Ampliación del catálogo de El Archivo

Pull Request #85, rama `feat/ampliar-catalogo-archivo`. [catalogoVinilos.js](../backend/scripts/catalogoVinilos.js) añade 120 discos de 81 artistas, de 1974 a 2025, en la línea de los que ya había: cante y toque de raíz, rock andaluz, nuevo flamenco, rumba, flamenco y jazz, mestizaje y flamenco actual con pop, rock y electrónica.

- **Datos comprobados.** Cada disco guarda el identificador de su canción en iTunes y el de un vídeo de un canal oficial de YouTube. Los 120 vídeos se comprobaron con la YouTube Data API (públicos, visibles en España y con *embed*) y sonaron en el reproductor incrustado.
- **Carga.** [cargarCatalogo.js](../backend/scripts/cargarCatalogo.js) pide las fichas a iTunes por lotes y no consulta YouTube, porque buscar los discos uno a uno superaría la cuota diaria. Solo inserta los que faltan y no modifica los guardados. Por defecto simula; con `--aplicar` guarda. `npm run seed:vinilos` también la incluye (D-50).
- **Géneros.** iTunes devuelve en español «Músicas del mundo», «Raíces», «Europa» e «Iberia». Ahora caen en el filtro «Músicas del mundo» en lugar de abrir otros nuevos.

La carga se probó en una MongoDB local con una copia de los 31 discos guardados: entraron los 120, los anteriores no cambiaron y repetirla no añadió nada.

La suite suma 1 suite y 11 tests, y queda en 36 suites y 518 tests.

## 2026-12-22 — Verificación automática del despliegue

Pull Request #86, rama `ci/verificacion-despliegue`.

- **Salud.** `GET /api/health` devuelve el commit en marcha y si MongoDB responde, con [healthRouter.js](../backend/healthRouter.js).
- **Verificación.** Después de cada despliegue, [verificarDespliegue.js](../backend/scripts/verificarDespliegue.js) comprueba la versión, las páginas con sus scripts, las rutas privadas, el Muro, una ruta inexistente y CORS. Si falla, el workflow queda en rojo, sin vuelta atrás automática (D-49).
- **GitHub Actions.** `checkout` y `setup-node` pasan a la versión 7 y `auth` a la 3, porque las anteriores usaban Node.js 20, ya retirado. El check obligatorio conserva su nombre.
- **Documentación.** Se crea [sprint-4.md](sprint-4.md), y `RNF-05` y `PRO-03` pasan a «hecho».

La suite suma 2 suites y 22 tests, y queda en 35 suites y 507 tests.

## 2026-12-22 — Límite de altas y limpieza del Sprint 4

Rama `chore/limpieza-sprint-4`.

- **Registro.** `POST /api/registro` admite 50 altas por red cada 24 horas y después responde `429`, con [signupLimiter.js](../backend/signupLimiter.js) (D-48). Usa los contadores y la IP del límite de acceso.
- **Dominios.** Se retiran `ALLOWED_DOMAINS`, `domainLogic.js` con su prueba y `POST /api/prueba/dominio`, que el registro nunca usó (D-47).
- **Vinilos.** `npm run seed:vinilos` deja de exigir `LASTFM_API_KEY`: la ficha sale de iTunes, que no necesita clave.
- **Documentación.** El `README.md` y [procesos.md](procesos.md) describían los cajones de El Archivo, que se sustituyeron en el Sprint 3 (D-35). También se corrigen las respuestas de El Velo, los datos antiguos de integración continua y los recuentos.

La retirada de `domainLogic.test.js` resta 1 suite y 4 tests, y el límite de altas suma 1 suite y 15 tests. La suite queda en 33 suites y 485 tests.

## 2026-12-22 — La prueba del Diario admite imports de varias líneas

Rama `test/diario-imports`, a partir del comentario de `JoseManuelR2` en el PR #61. [diarioFrontend.test.js](../backend/diarioFrontend.test.js) quitaba los `import` de `diario.js` línea a línea, así que uno repartido en varias dejaba código suelto y un error poco claro. Ahora los quita enteros, conserva la numeración de las líneas y, si encuentra uno que no reconoce, falla indicando cuál es. No cambia el código de la aplicación.

La suite pasa con 33 suites y 474 tests.

## 2026-12-22 — El disco del plato no se corta al elegirlo otra vez

Rama `fix/archivo-disco-en-curso`, Issue #76 (la abrió `sdiaz23uclm`). En El Archivo, volver a elegir el disco que ya sonaba lo cargaba desde cero. Ahora [archivo.js](../backend/frontend/js/archivo.js) mira antes cómo está: si suena no hace nada, si está en pausa sigue donde iba y si ha terminado empieza de nuevo. Vale para la portada, la ficha, el estante y el arrastre. Si ese disco también espera en el estante, conserva su turno y suena otra vez al terminar. Después de un error de YouTube, elegirlo de nuevo lo vuelve a cargar.

[archivoView.test.js](../backend/archivoView.test.js) suma 10 pruebas, y el cambio se comprobó también en el navegador con el reproductor real de YouTube. La suite pasa con 33 suites y 462 tests.

## 2026-12-22 — Seguridad de acceso

Pull Request #81, rama `feat/seguridad-acceso`. `POST /api/login` limita los intentos fallidos con [loginLimiter.js](../backend/loginLimiter.js) y [loginAttemptModel.js](../backend/loginAttemptModel.js): 5 por cuenta y red, y 50 por red, cada 15 minutos. [clientIp.js](../backend/clientIp.js) obtiene la IP real en App Engine sin fiarse de lo que envíe el cliente. CORS deja de admitir cualquier origen y se limita al de `BACKEND_URL`. La contraseña aleatoria de las cuentas creadas con Google se genera con `crypto.randomBytes(32)` en lugar de `Math.random()`; los usos que quedan de `Math.random()` son del frontend y no afectan a la seguridad (D-46).

La suite pasa con 33 suites y 452 tests.

## 2026-12-22 — Sesiones en MongoDB

Rama `feat/sesiones-mongodb`. Las sesiones dejan el `Map` en memoria de [authMiddleware.js](../backend/authMiddleware.js) y pasan a MongoDB, con [sessionModel.js](../backend/sessionModel.js) y [sessionService.js](../backend/sessionService.js) (D-45, que cierra D-05). El token se genera con `crypto.randomBytes(32)`, la base guarda solo su hash SHA-256 y cada sesión caduca a los 7 días. Cerrar sesión o eliminar una cuenta la revoca en todas las instancias. Se retira `jsonwebtoken`, que no usaba ningún archivo. La idea surgió en la Discussion #53.

[sessionPersistence.test.js](../backend/sessionPersistence.test.js) arranca el servidor contra una MongoDB real y comprueba la caducidad, el cierre de sesión, el borrado de una cuenta, los tokens alterados o del formato anterior y que la sesión sobrevive a un reinicio. La suite pasa con 30 suites y 416 tests.

## 2026-12-22 — Dependencias de producción sin avisos

Pull Request #79, rama `chore/dependencias-seguridad`. `npm audit --omit=dev` señalaba 6 paquetes: `mongoose` y `mongodb` (críticos), `body-parser` (alto) y `nodemailer`, `qs` y `semver` (moderados). `npm audit fix --omit=dev` los actualiza dentro de los rangos de `package.json` y deja 0 avisos en producción. Jest y las demás herramientas de pruebas no cambian de versión.

## 2026-12-08 — Panel de administración: fusión y despliegue del PR #74

El PR #74 se fusiona en `main` (`1f3eb46`) y cierra la Issue #73. El pipeline de `main` pasa las pruebas y despliega en App Engine con éxito, así que el panel rediseñado y el cierre de sesiones al borrar una cuenta quedan en producción. Es la última fusión del Sprint 3, con 28 suites y 386 tests.

## 2026-12-08 — Panel de administración: revisión del PR #74

La revisión del PR #74 señaló cuatro puntos y los cuatro se atienden en la misma rama. `DELETE /api/users/:email` cierra ahora las sesiones abiertas de la cuenta borrada con `revokeSessionsFor`, de [authMiddleware.js](../backend/authMiddleware.js): las sesiones viven en memoria y, sin esto, un oyente borrado seguía autenticado con su token. Un correo vacío responde `400`. La métrica «Oyentes» pasa a llamarse «Cuentas», porque también cuenta a los administradores. Borrar a otro administrador sigue permitido, para poder retirar una cuenta comprometida, pero el diálogo lo avisa con su propio texto (D-44). Hay 6 pruebas nuevas en [adminRouter.test.js](../backend/adminRouter.test.js), [adminView.test.js](../backend/adminView.test.js) y [authMiddleware.test.js](../backend/authMiddleware.test.js), y la suite pasa con 28 suites y 386 tests.

## 2026-12-05 — Panel de administración: auditoría y rediseño

Issue #73, rama `feat/mejora-vista-admin`. `admin.html` era la única vista que no había pasado por el rediseño. La auditoría en local a 1440×900, 390×844 y 360×800, con un administrador, dos oyentes y dos pistas temporales que se borraron al terminar, encontró métricas sin respaldo («Seguro», «tiempo real»), un correo de administrador escrito en el HTML, un `MutationObserver` que añadía clases a lo que pintaba `admin.js`, `confirm()` y `alert()` nativos, el rol en crudo y sin el estado de verificación, ningún reintento al fallar la carga y, en móvil, el botón «Eliminar» y las acciones de la cola escondidos tras un desplazamiento lateral. Además, `DELETE /api/users/:email` permitía al administrador borrar su propia cuenta, y ninguna vista enlazaba con el panel.

Las rutas de usuarios y administración pasan de `server.js` a [adminRouter.js](../backend/adminRouter.js): el listado expone solo `email`, `role` y `status`, y el borrado de la cuenta propia responde `409` (D-44). [admin.html](../backend/frontend/admin.html) y [admin.js](../backend/frontend/js/admin.js) comparten la barra de navegación del resto de vistas, muestran cuatro métricas reales, listan los oyentes como tarjetas con su rol y su verificación, confirman los borrados en un diálogo propio y avisan dentro de la página. La lista y la cola tienen estados de carga, vacío y error con reintento, el panel comprueba el acceso antes de cargar y, en móvil, cada pista de la cola se lee como una tarjeta. Para un administrador, la insignia de perfil de [auth.js](../backend/frontend/js/auth.js) enlaza con el panel.

[adminRouter.test.js](../backend/adminRouter.test.js) y [adminView.test.js](../backend/adminView.test.js) suman 32 pruebas; 19 de las 21 de la vista fallan con la versión anterior. La suite pasa con 27 suites y 380 tests. En el navegador, los tres tamaños quedan sin desbordamiento horizontal ni errores en consola. La propia auditoría destapó un fallo de la versión nueva que se corrigió antes de cerrar: los botones con `display: inline-flex` ignoraban el atributo `hidden`.

## 2026-12-05 — Diario: el borrador se conserva al volver del historial

Pull Request #61, rama `fix/conservar-borrador-diario`, que cierra la Issue #59. Al consultar un eco del historial y volver al editor, [diario.js](../backend/frontend/js/diario.js) vaciaba el título, el texto y el vinilo del borrador: `mostrarEditor` limpiaba el selector de vinilo y el botón de volver borraba los tres campos. Se eliminan esas limpiezas y el borrador solo se vacía tras guardar con éxito. [diarioFrontend.test.js](../backend/diarioFrontend.test.js) añade ocho pruebas que cargan el módulo real con un DOM simulado: navegación, visitas repetidas, borrado de la entrada leída, guardado y errores. Sobre `main`, con el PR #68 ya fusionado, la suite pasa con 23 suites y 313 tests.

## 2026-12-02 — El Velo: estado entre entregas y pulido de la vista

Issue #71, rama `feat/velo-estado-reposo`. El Velo no publica cada día a propósito, pero cuando no había pieza la vista se reducía a una tarjeta con «El velo permanece cerrado» y un enlace al muro. La auditoría en local a 1440×900, 390×844 y 360×800, con y sin pieza activa, encontró además textos que prometían «una canción al día» y pedían volver «mañana», dos errores en consola por el `404` de `GET /api/velo/today`, el campo de la reflexión enfocado al cargar con un salto de la página hasta él, el contador «0 / 5000» partido en dos líneas en móvil y el halo de la portada revelada sobresaliendo a 360 px.

Sin pieza, `GET /api/velo/today` responde ahora `200` con `{ resting: true, lastListening }` (D-43). `VeloRepository.findLatestBefore` y `getLastListening` en [veloService.js](../backend/veloService.js) buscan la última entrega anterior a hoy; [veloRouter.js](../backend/veloRouter.js) solo incluye título, artista, portada y vinilo si el usuario reflexionó sobre ella, y en otro caso solo la fecha.

[velo.html](../backend/frontend/velo.html) y [velo.js](../backend/frontend/js/velo.js) sustituyen el vacío por «El velo descansa»: una tarjeta en dos columnas que explica la pausa, recuerda la última escucha (o la fecha de la última entrega, con el nombre velado) y ofrece tres caminos: El Archivo, el Diario Íntimo y el Muro de Debates. La cabecera deja de prometer una canción diaria, la tarjeta de carga solo aparece si la respuesta tarda más de 0,45 s, el campo de la reflexión se enfoca sin desplazar la página y solo con puntero fino, y en móvil se corrigen el contador y el halo de la portada.

[veloView.test.js](../backend/veloView.test.js) prueba la vista con jsdom en reposo, a ciegas y revelada (9 de sus 11 pruebas fallan con la vista anterior), y las suites del router, el servicio y el repositorio cubren el nuevo contrato. La suite pasa con 23 suites y 322 tests en su rama, y con 25 suites y 348 tests al combinarla con `main`. En el navegador, en local y con datos temporales que se borraron al terminar, los cuatro casos (reposo sin participación, reposo con la última escucha, a ciegas y revelada) se vieron sin errores en consola; el estado de error solo se probó con jsdom. El desborde horizontal del menú en móvil lo corrige el PR #68, ya fusionado; con su ajuste, la vista no se desplaza en horizontal en ninguno de los tres tamaños.

## 2026-12-02 — El Archivo: estante de escucha bajo el tocadiscos

Rama `feat/estante-cola-tocadiscos`. Bajo el tocadiscos aparece un estante de madera oscura con canto de latón donde esperan turno los discos que se quieren escuchar después. Cada funda muestra su orden (`1.º`, `2.º`…), su título y tres controles: adelantar, retirar y retrasar. Vacío, el estante indica cómo llenarlo.

Un disco llega al estante arrastrando su portada desde la galería, con el botón «+» de la funda o con «Añadir al estante» en la ficha. Si ya está en espera, no se duplica: la funda existente parpadea y un aviso lo indica. Las fundas se reordenan arrastrándolas dentro del estante, con una línea de latón que marca el hueco de destino, o con las flechas. Pulsar una funda o arrastrarla al plato la pone a sonar y la saca del estante, y cuando termina el disco que suena sube el primero de la cola. La cola se guarda en `localStorage` con la clave `querencia_estante`.

El modelo de la cola vive en [listeningShelf.js](../backend/frontend/js/listeningShelf.js) y no depende del DOM. En escritorio, la columna del tocadiscos ya era `sticky`; ahora `archivo.js` ajusta su `top` para que el tocadiscos y el estante quepan juntos en la ventana. Se añaden [listeningShelf.test.js](../backend/listeningShelf.test.js) y diez casos en [archivoView.test.js](../backend/archivoView.test.js); la suite pasa con 24 suites y 331 tests al combinarla con `main` (D-42).

## 2026-12-02 — Vistas web corregidas en móvil

Issue #67, rama `fix/vistas-movil`. Se revisaron todas las vistas a 390×844 y 360×800, con y sin sesión, abriendo los modales, los formularios y los menús. El Muro desbordaba hasta 619 px: la rejilla de debates usaba `1fr` y el texto sin saltos del vinilo enlazado ensanchaba la columna. En El Velo, los enlaces del menú, centrados y sin ajuste de línea, quedaban cortados por los dos lados. En el acceso, el relleno en línea de la tarjeta dejaba los campos en unos 165 px a 360 px de ancho.

Las correcciones son reglas en `@media (max-width: 480px)` (o en las consultas móviles que ya existían) sin tocar las reglas de escritorio: la rejilla del Muro pasa a `minmax(0, 1fr)`; la navegación de Muro, Diario, El Velo y administración se ajusta de línea sin partir etiquetas; el acceso y el panel de administración recortan el relleno lateral; la tabla de la cola del Velo se desplaza dentro de su tarjeta con un ancho mínimo de 40 rem; el selector de vinilos coloca la etiqueta y la ayuda en dos filas, y los controles pequeños (borrar un eco, «Leer más», «Eliminar», enlaces del menú y «Olvidé mi contraseña») ganan área táctil. El Archivo no necesitó cambios.

Tras los cambios, ninguna vista tiene `scrollWidth` mayor que `clientWidth` a 390 ni a 360 px, y a 1440×900 las medidas de los controles no cambian. La suite pasa con 22 suites y 305 tests (D-41).

## 2026-12-02 — El Archivo: la ficha ya no muestra la portada del disco anterior

Pull Request #65, rama `fix/archivo-portada-ficha`. Al cerrar la ficha de un disco y abrir otro enseguida, durante unos milisegundos se veía la portada del anterior hasta que terminaba de cargar la nueva: la ficha reutilizaba la misma imagen y solo cambiaba su `src`.

[archivo.js](../backend/frontend/js/archivo.js) descarga ahora la portada de 600 px en una imagen fuera del DOM y solo la pinta cuando ha cargado; si falla, prueba una vez la de 300 px. Al cerrar la ficha y antes de rellenar la de otro disco, `clearDiscoCover` vacía `src` y `srcset`, oculta la imagen y muestra la funda neutra. Mientras llega la portada grande se reutiliza como vista previa la miniatura de 300 px que la galería ya tenía cargada. Un contador incremental por apertura y cierre descarta cualquier `load` o `error` tardío de un disco anterior, igual que `detailRequestId` ya hacía con la petición de la ficha.

[archivoView.test.js](../backend/archivoView.test.js) añade tres pruebas de regresión con una imagen simulada cuya carga se completa a voluntad: abrir un disco, cerrarlo y abrir otro antes de que cargue la primera portada; la vista previa de la galería, y el respaldo de 300 px. Las tres fallan con el código anterior. La suite pasa con 22 suites y 305 tests, y el cambio se comprobó también en el navegador con la descarga de portadas ralentizada.

## 2026-12-02 — El Archivo: iTunes Search API como proveedor de metadatos

Pull Request #64, rama `fix/archivo-busqueda-itunes`. La búsqueda real de El Archivo fallaba: la clave de Last.fm del entorno respondía `error 33` («Pro Required») no solo en `track.search`, sino también en `album.search`, `artist.search`, `album.getinfo`, `track.getInfo` y `artist.getinfo`, y Last.fm ya no permite crear claves nuevas sin suscripción. Una clave inventada devuelve `error 10`, de modo que la clave era válida pero estaba bloqueada para todos los métodos.

El nuevo adaptador [itunesClient.js](../backend/itunesClient.js) consulta la API pública de búsqueda de iTunes, que no necesita clave, y traduce cada álbum o canción al mismo formato que producía Last.fm: el modelo `Vinyl`, la caché y la respuesta `{ disco, cached, created, stale }` no cambian. [metadataProvider.js](../backend/metadataProvider.js) decide el proveedor: iTunes es el principal en las búsquedas y en el refresco de fichas, y Last.fm queda como respaldo desactivado salvo que `ARCHIVO_LASTFM_ENABLED` lo habilite. Si Last.fm responde `error 33`, se deja de consultar durante una hora.

El script [migrarDiscosItunes.js](../backend/scripts/migrarDiscosItunes.js) (`npm run migrar:itunes`) rehízo con iTunes las fichas antiguas de MongoDB. De 29 discos, 28 encontraron una coincidencia exacta de artista y título y recibieron género, año, duración, portada de 600 px y enlace a Apple Music; el restante conserva sus datos con un enlace de búsqueda en Apple Music. La segunda ejecución no modifica nada. La interfaz deja de mostrar cualquier referencia a Last.fm: el enlace de la ficha solo aparece si lleva a Apple Music y los mensajes de error hablan del catálogo musical.

En la misma rama se corrige la configuración: `server.js` carga `backend/.env` con una ruta fija, los fallos de configuración responden `503` con un mensaje genérico, `.gitignore` bloquea `.env` y `.env.*` en la raíz y en `backend/`, y el workflow inyecta `LASTFM_API_KEY` y `YOUTUBE_API_KEY` desde los secretos del repositorio. La suite pasa con 22 suites y 302 tests.

## 2026-12-02 — Rediseño de El Archivo: galería de portadas y tocadiscos 33⅓

Issue #62 y Pull Request #63, rama `feat/rediseno-archivo-tocadiscos`. Antes de tocar el código se tomó una línea base de El Archivo con capturas a 1440×900 y 390×844 y con Lighthouse: Performance 97 en escritorio y 90 en móvil, CLS de 0,115 y 0,063, LCP móvil de 3,4 s y dos errores `404` del favicon. Para escuchar un disco hacían falta dos clics, o desplazarse y dos toques en móvil, donde el arrastre no funcionaba.

El backend sustituye `GET /api/archivo/cajones` por `GET /api/archivo/discos`, que devuelve `{ total, generos, discos }` ordenado por artista y título, con el año de publicación extraído por `extractReleaseYear`. `api.js` expone `listarCatalogoArchivo`, y `vinylPicker.js` y `seedVinyls.js` leen el nuevo catálogo.

La vista cambia los cajones por una galería de portadas en carga diferida, con título, artista, género y año, el vinilo que asoma al pasar el ratón, filtros por género, estados de carga, vacío y error con reintento, y el botón «Poner en el tocadiscos» en cada tarjeta y en la ficha. El tocadiscos se rehace con plinto de madera, plato estroboscópico, vinilo con surcos, galleta con la portada (D-34), brazo con aguja y luz ambiental con ColorThief. El giro sigue un modelo propio a 33⅓ RPM con aceleración de 1,2 s y frenada de 1,9 s (D-36). En móvil, un mini tocadiscos fijo permite pausar cuando el plato queda fuera de la pantalla. El buscador (#58), la ficha y la reproducción por YouTube (#55) no cambian de comportamiento.

La vista se verificó en el navegador en los dos tamaños y se repitió Lighthouse. Los saltos de maquetación restantes se corrigieron reservando espacio para la cabecera de sesión, los filtros, las fundas de espera y el texto del tocadiscos, y colocando los botones de la ficha antes del contenido de Last.fm. Resultado final: Performance 100 y 98, CLS de 0,005 y 0,028, CLS del flujo «ficha → reproducir» en móvil de 0,208 a 0,002, LCP móvil de 1,8 s y ningún error propio en consola. Se añaden pruebas del frontend con jsdom (D-37) y la suite pasa de 16 suites y 222 tests a **20 suites y 277 tests pasados**. La búsqueda real contra Last.fm no se pudo comprobar en local porque la clave del entorno responde `error 33` a `track.search`; el buscador se verificó con respuestas simuladas.

## 2026-11-28 — Buscador de El Archivo

Rama `feat/buscador-archivo`. El Archivo deja de depender solo de los cajones para encontrar un disco. `api.buscarArchivo` envía `POST /api/archivo/buscar` con una consulta libre, o con artista y título cuando llegan los dos juntos, y reutiliza la sesión del resto de la API. `archivo.html` añade el formulario encima del conmutador «Por género» / «Por artista», con estados de carga, resultado, vacío y error, y un reintento que repite la última consulta.

El disco devuelto se registra en el mapa de vinilos y se muestra con la misma portada que un disco de cajón: el clic abre la ficha existente y el arrastre lo coloca en el tocadiscos. Si la respuesta indica `created` o `cached`, los cajones se refrescan sin tapar la estantería con el estado de carga. Los mensajes usan el `message` del servidor cuando existe. No se modifica el contrato HTTP ni el backend. La interfaz se comprobó en el navegador con respuestas simuladas de la API: consulta vacía, resultado con ficha y tocadiscos, ausencia de resultados, fallo de Last.fm y el conmutador de cajones, también en un ancho móvil. La búsqueda real contra Last.fm, con sesión y claves, queda para la prueba manual de la pull request.

## 2026-11-22 — Sprint 3: refactor de validaciones, El Archivo y endurecimiento de la API

Rama `refactor/sprint-3`. Se completa el refactor interno del MVP sin añadir funcionalidades nuevas. T1 crea `backend/validation.js` y `backend/timeConstants.js` y sustituye las copias de `normalizeVinylId`, `resolveUserId`, `normalizeHttpUrl` e `isValidObjectId` en Diario, Muro, El Velo y El Archivo. T2 descompone `archivoService.js` en `archivoErrors.js`, `httpJsonClient.js`, `lastfmClient.js`, `youtubeClient.js`, `archivoCache.js` y `vinylMapper.js`; el servicio queda como orquestador y conserva el contrato `{ disco, cached, created, stale }`.

T3 endurece la autenticación y los errores: `userModel.js` usa errores codificados y `getAll()` proyecta solo `email role status createdAt`; `server.js` revierte el registro si falla el correo, separa `401` de `500`, escapa el HTML de verificación, serializa el callback OAuth, responde `404` y errores JSON bajo `/api`, y exporta `{ app, start }` sin efectos secundarios al importar. `database.js` propaga el fallo de conexión, `mailer.js` exige `BACKEND_URL` y `httpErrors.js`/`htmlUtils.js` concentran utilidades. En el frontend, `apiError.js` tipa los errores y `api.js` lee JSON o texto sin asumir el cuerpo.

T4 modulariza el frontend: `youtubeApi.js` unifica la carga de YouTube, `constants.js` comparte `VINYL_MIME` y la zona horaria, `modal.js` concentra la trampa de foco, `diario.js` sale del script inline de `diario.html`, y `admin.js`/`auth.js` construyen sus nodos con `textContent`. El MIME de arrastre queda unificado en `application/x-querencia-vinilo`.

T5 actualiza `README.md`, `docs/index.md`, `docs/arquitectura.md`, `docs/procesos.md`, `docs/decisiones.md`, `docs/requisitos.md`, `docs/sprint-2.md` y crea `docs/sprint-3.md`. La suite queda en **16 suites y 222 tests pasados** con `cd backend && npm test`. No se ejecutan comandos Git en la sesión. Queda pendiente la verificación manual en navegador del arrastre, los modales y el Diario extraído, y el despliegue en App Engine no se ha vuelto a probar.

## 2026-11-06 — El Archivo: vinilos transversales y tocadiscos global (Tarea 7)

Rama `feature/archivo-frontend`. Se cierra la épica **La Discoteca Interactiva (El Archivo)** con la Tarea 7: los vinilos cacheados dejan de vivir solo en su sección y se enlazan con el Muro, el Diario y El Velo. `Debate`, `DiaryEntry` y `VeloTrack` incorporan un `vinylId` opcional con `ref: 'Vinyl'`; los servicios validan que el disco exista, los repositorios pueblan la ficha pública y los routers añaden `vinyl` y `vinylId` solo cuando hay vínculo. `backend/vinylResponse.js` centraliza los campos de `populate` y el resumen público del vinilo, y `server.js` inyecta `VinylRepository` en los tres servicios.

El frontend añade tres piezas compartidas. `css/vinilos.css` reúne los estilos del selector, el mini-vinilo y el dock; `js/vinylPicker.js` construye un buscador que reutiliza `GET /api/archivo/cajones?agrupar=artista` y filtra en cliente por título, artista, álbum o género; `js/vinylPlayer.js` pinta el mini-vinilo y un tocadiscos global que carga la YouTube Iframe API bajo demanda, reproduce por clic o arrastre y avisa cuando el vinilo no tiene audio. El selector se monta en el diálogo administrativo del Muro, en la cola del Velo y en el formulario del Diario; los mini-vinilos aparecen en las tarjetas y el modal del Muro, en la lectura del Diario y en el estado revelado de El Velo. El estado ciego de El Velo no revela el vinilo.

En Muro y El Velo el vínculo lo decide un administrador; en el Diario cada usuario adjunta un vinilo a su propio eco. Las respuestas sin vinilo conservan el contrato anterior para no romper el frontend ni las pruebas. Se actualizan `docs/sprint-2.md`, `docs/arquitectura.md` y `docs/requisitos.md` para cerrar la épica y documentar la relación transversal. No se añaden pruebas automatizadas de interfaz ni se ejecuta la suite completa en esta sesión; la verificación manual en navegador con MongoDB, una sesión real y audios de YouTube disponibles sigue pendiente.

## 2026-11-06 — El Archivo: frontend de cajones, ficha Last.fm y tocadiscos

Rama `feature/archivo-frontend`. Se integra El Archivo en el frontend con `backend/frontend/archivo.html` y `backend/frontend/js/archivo.js`. La vista mantiene la estética oscura, dorada y glassmorphism de Querencia y organiza la colección en cajones con portadas superpuestas mediante sombras, `z-index` y transformaciones. Al cargar la página se consulta `GET /api/archivo/cajones` con `api.listarCajonesArchivo(agrupacion)`; el conmutador «Por género» / «Por artista» repite la consulta con `?agrupar=genero` o `?agrupar=artista`. La interfaz incluye estados de carga, archivo vacío, error y reintento, además de un resumen del número de discos y cajones.

Un clic simple sobre una portada abre un modal con la carátula y la ficha de Last.fm. `api.obtenerDiscoArchivo(id)` consulta `GET /api/archivo/disco/:id` y el diálogo muestra título, artista, álbum, género, sinopsis, etiquetas, oyentes, reproducciones, duración, fecha de publicación y enlace a Last.fm. Los datos externos se insertan con `textContent`; el modal se cierra con la «X», el fondo o `Escape`, atrapa el foco mientras está abierto y lo devuelve a la portada de origen. Si la consulta falla, conserva los datos básicos de la tarjeta y ofrece un reintento.

Los vinilos son `draggable="true"` y usan los eventos nativos `dragstart`, `dragover`, `drop` y `dragend`. Al soltar un disco en el plato del tocadiscos fijo, `archivo.js` extrae su `youtubeVideoId`, carga la YouTube Iframe API en un reproductor oculto, inicia la reproducción y activa la animación `@keyframes spin` sobre el vinilo. El tocadiscos permite pausar y reanudar, muestra el título y el artista, avisa cuando un disco no tiene audio y mantiene el foco visual en el plato mientras se arrastra una portada. La navegación de Muro, Diario, El Velo y el panel de administración incorpora el enlace a `archivo.html`.

Se actualizan `README.md`, `docs/index.md`, `docs/sprint-2.md`, `docs/arquitectura.md`, `docs/requisitos.md` y `docs/decisiones.md` para reflejar los cajones, la ficha detallada, el flujo de arrastre y la integración con YouTube. No se añaden pruebas automatizadas de interfaz; la verificación manual del flujo completo en navegador con una sesión real queda pendiente.

## 2026-11-06 — El Archivo: backend, modelo de vinilos y caché musical

Rama `feature/archivo-interactivo`. Se añade el backend de El Archivo, la discoteca interactiva de Querencia. El modelo `Vinyl` vive en `backend/vinylModel.js` y se apoya en `VinylRepository`; guarda título, artista, álbum, portada, género normalizado, `youtubeVideoId`, un subdocumento `lastFmInfo` y una `catalogKey` única calculada desde artista y título. El servicio `archivoService.js` implementa el flujo cache-aside: consulta MongoDB antes de las APIs externas, refresca con Last.fm cuando la ficha supera el TTL, resuelve el audio con YouTube Data API y usa el scraping como respaldo configurable. Un `upsert` atómico y el índice único de `catalogKey` evitan duplicados concurrentes.

El router `archivoRouter.js` expone `GET /api/archivo/cajones`, `GET /api/archivo/disco/:id` y `POST /api/archivo/buscar`, todos protegidos por `authMiddleware`. La respuesta de búsqueda es `{ disco, cached, created, stale }` con `201` si crea y `200` si reutiliza la caché. Los errores de dominio se traducen a `400`, `404`, `502`, `503` o `504`. `server.js` monta el router en `/api/archivo` y `.env.example` declara las claves de Last.fm y YouTube, el TTL y el timeout.

Se añaden pruebas de modelo, repositorio, servicio y router con dobles de red y de base de datos. `README.md`, `docs/arquitectura.md`, `docs/requisitos.md` y `docs/decisiones.md` documentan el modelo, el flujo de caché, los requisitos, los límites de cuota y las decisiones D-26, D-27 y D-28. La integración visual de El Archivo queda pendiente. La ejecución completa de la nueva suite todavía no se ha verificado localmente.

## 2026-11-05 — Actualización documental intermedia del Sprint 2

Rama `docs/progreso-sprint2`. Se actualiza la documentación de progreso sin cambiar el código de producción. `sprint-2.md` deja de ser un stub y registra los PBIs ya integrados de Diario (aislamiento por usuario), Muro (roles, UI administrativa, modal de lectura y reacciones semánticas) y El Velo (escucha ciega y cola administrativa), además del trabajo abierto. `requisitos.md` incorpora las filas de El Velo y del rol `editor` como decisión YAGNI, y actualiza la suite a 11 suites y 169 tests. `arquitectura.md` añade una sección de modelos de Mongoose (`Debate` y `VeloTrack`) y reorganiza los endpoints por dominio. `decisiones.md` registra D-23 (YAGNI del rol editor), D-24 (portadas por URL externa sin multipart) y D-25 (anonimato administrativo con `isAnonymous`), y corrige el estado de D-05 y D-07. `README.md` presenta las tres experiencias del MVP y su estado actual; `index.md` y `procesos.md` se alinean con el Sprint 2.

La suite se mantiene en **11 suites y 169 tests pasados** (`npm test -- --runInBand`); esta actualización no modifica el código de producción.

## 2026-11-05 — El Velo (escucha ciega diaria) y cola musical administrativa

Rama `feature/velo-escucha-ciega`. Se añade El Velo, una pista diaria que permanece oculta hasta que el usuario envía su reflexión. El modelo `VeloTrack` guarda `releaseDate`, `audioUrl`, `title`, `artist`, `coverUrl` y un array de reflexiones con `userId`, `text` y `createdAt`; `releaseDate` es único y se normaliza a medianoche UTC a partir del día calculado en `Europe/Madrid`. De este modo solo puede existir una pista por fecha y el “día actual” no depende de la zona horaria del proceso.

El backend incorpora `GET /api/velo/today` y `POST /api/velo/today/reflect` con `authMiddleware`. Mientras el usuario no haya participado, el primer endpoint devuelve exclusivamente `{ audioUrl }`; cuando ya existe una reflexión suya, devuelve los metadatos y todas las voces. La segunda ruta recorta el texto, exige entre 1 y 5000 caracteres, impide un segundo envío con `409` y registra la reflexión con una actualización atómica que filtra por `reflections.userId: { $ne: userId }`. El muro de voces usa `text`, `userId` e `isMine`, sin exponer correos.

La administración de la cola se resuelve con `POST /api/velo/tracks`, `GET /api/velo/tracks` y `PUT /api/velo/tracks/:id`, todos protegidos por `authMiddleware` e `isAdminMiddleware`. El listado devuelve el estado `past`, `today` o `future` y el número de reflexiones; la edición bloquea las pistas pasadas y devuelve `409` si la nueva fecha ya está ocupada. `admin.html` y `admin.js` añaden la sección “La Cola del Velo”, con formulario de alta, edición y tabla de estados.

El frontend añade `velo.html` y `velo.js`. El estado ciego solo monta el reproductor y el textarea; no inserta título, artista ni portada. El estado revelado muestra la portada, los metadatos, el reproductor y el muro de reflexiones, con la propia marcada como “Tu reflexión” y las demás numeradas como “Voz 01”, “Voz 02”, etc. El reproductor usa `<audio controls>` para archivos directos y transforma enlaces conocidos de YouTube, Spotify, SoundCloud, Vimeo y Bandcamp en iframes embebibles. `api.js` centraliza `obtenerVeloDelDia`, `reflexionarVelo`, `crearPistaVelo`, `listarPistasVelo` y `actualizarPistaVelo`. La navegación de muro, diario y administración incorpora el enlace a El Velo.

La suite queda en **11 suites y 169 tests pasados** (`npm test -- --runInBand`), con pruebas nuevas de esquema, repositorio, servicio, contrato HTTP, capado de la respuesta y permisos administrativos.

## 2026-11-02 — Modal de lectura profunda y avisos temporales

La expansión en línea del muro se sustituye por un modal de lectura profunda. Las tarjetas de más de 250 caracteres conservan el recorte con `...` y el botón “Leer más”; al pulsarlo, o al hacer clic en la tarjeta, se abre un diálogo centrado de 720 px como máximo sobre un backdrop oscurecido. El modal usa fondo translúcido con `backdrop-filter`, bordes y acentos dorados, muestra título, autor, fecha y contenido completo con `textContent`, se cierra con la “X”, el backdrop o `Escape` y restaura el scroll previo. Los clics en reacciones y papelera no abren la lectura.

Los avisos de `mostrarEstado` incorporan una transición CSS de opacidad y desplazamiento y un `setTimeout` de 3,5 segundos para desaparecer. Los estados de carga, error de carga y muro vacío se mantienen visibles. Cada nueva llamada cancela los temporizadores anteriores.

## 2026-11-01 — Scrollbar del formulario, autor anónimo y redirección al muro

Se pule el diálogo de creación del muro. En el formulario, solo el `<textarea>` usa el scrollbar fino dorado del Diario (`scrollbar-width`, `::-webkit-scrollbar`, track transparente sobre el fondo oscuro y thumb dorado), de modo que desaparece la barra blanca nativa. El contenedor `.admin-dialog` deja de limitar su altura y de tener `overflow-y`; no introduce scroll propio. Las reflexiones de más de 250 caracteres se muestran colapsadas con `...` y “Leer más”, y la tarjeta o el control alternan el texto completo con “Mostrar menos”. Este comportamiento se sustituyó después por el modal de lectura profunda.

El modelo `Debate` incorpora `isAnonymous` como booleano con `false` por defecto. El servicio solo acepta booleanos y normaliza la ausencia del campo; el router devuelve el flag y fuerza `authorEmail: null` cuando la reflexión es anónima. En el muro, el autor no anónimo se muestra sin el dominio del correo (`admin@querencia.es` → `admin`) y el anónimo como “Publicado por Anónimo”. El diálogo de administración añade una casilla “Publicar como anónimo” con checkbox personalizado en dorado.

El login de `index.html` y el callback de Google redirigen ahora a `muro.html`. El registro intenta iniciar sesión automáticamente para entrar al muro; si la cuenta sigue pendiente de verificación, muestra el aviso correspondiente sin crear una sesión ficticia.

La suite queda en **8 suites y 117 tests pasados** (`npm test -- --runInBand`), con pruebas nuevas para el flag de anonimato en modelo, servicio y router, incluida la ocultación de `authorEmail`.

## 2026-11-01 — Rediseño UX del muro, borrado y portadas por URL

Sobre la rama `feature/RF-MVP-muro-admin-seed` se retira el botón de creación del flujo normal del muro. En su lugar, `muro.js` construye un botón flotante fijo en la esquina inferior derecha con el mismo icono de lápiz del Diario y un diálogo modal para publicar. Ambos nodos, junto con la papelera de cada tarjeta, solo se insertan en el DOM cuando `obtenerUsuarioActual()` devuelve rol `admin`; un oyente no tiene ningún punto de entrada de administración.

El backend incorpora `DELETE /api/debates/:id` con `authMiddleware` e `isAdminMiddleware`. `DebateRepository.deleteById` valida el `ObjectId` y usa `findByIdAndDelete`; el servicio traduce la ausencia del debate a `DebateNotFoundError` y el router responde `200` con `{ deleted: true, _id }` o `404`. El frontend añade `api.eliminarDebate(id)`, muestra una papelera por tarjeta solo a administradores y recarga el muro tras confirmar el borrado.

El modelo `Debate` incorpora `coverImageUrl` opcional, recortado y limitado a 2048 caracteres. El servicio exige `http` o `https`, el formulario del diálogo incluye un campo de URL y la tarjeta renderiza esa imagen como portada, con el placeholder existente como respaldo si falta o falla. El seed incluye una portada de Camarón de la Isla y Paco de Lucía, completa la portada si el debate ya existía sin ella y carga `backend/.env` por ruta absoluta para poder ejecutarse desde la raíz.

La suite queda en **8 suites y 111 tests pasados** (`npm test -- --runInBand`), con pruebas nuevas para el campo de portada, el borrado en modelo, servicio y router, y los permisos del endpoint.

## 2026-11-01 — UI de administración, reacciones semánticas y seed del muro

Rama `feature/RF-MVP-muro-admin-seed`. El muro pasa de seis reacciones a tres etiquetas semánticas exactas: `profundo` (“Profundo”), `melancolico` (“Melancólico”) y `rompeEsquemas` (“Rompe esquemas”). `debateConstants.js` centraliza claves y etiquetas; `debateRouter.js` devuelve `label`, `count` y `reactedByMe`; el modelo mantiene cada reacción como un array de `ObjectId` y el toggle sigue resolviéndose con `$pull` y `$addToSet`. Las claves retiradas `intimo`, `inquietante` y `tecnologico` dejan de exponerse y no se ejecuta una migración destructiva.

En el frontend, `muro.js` construye el botón “Crear nueva reflexión” y su formulario solo cuando `obtenerUsuarioActual()` devuelve rol `admin`; para un oyente no existen nodos del panel en el DOM. El formulario usa `api.crearDebate(title, content)` y el backend mantiene la autorización real con `authMiddleware` e `isAdminMiddleware`. `muro.html` solo añade los estilos del panel, con glassmorphism oscuro y acentos dorados, sin iconos ni emojis.

Se añade `seedDebate.js` y el comando `npm run seed`. El seed crea un debate sobre el duende, Camarón de la Isla y el consumo musical inmediato, es idempotente por título y resuelve el autor con `SEED_AUTHOR_EMAIL`, el primer administrador o un autor técnico si la base está vacía. Se registran las decisiones D-17 y D-18 y se actualizan D-14 y D-16. La suite queda en **8 suites y 97 tests pasados** (`npm test -- --runInBand`).

## 2026-11-01 — MVP del Muro de Debates (RF-MVP-Muro)

Rama `feature/RF-MVP-muro-debates`. Se añade el modelo `Debate` con título, contenido, autor, fecha generada por el servidor y seis reacciones del alma (`rompeEsquemas`, `profundo`, `melancolico`, `intimo`, `inquietante`, `tecnologico`) almacenadas como arrays de `ObjectId` de `User`. El repositorio resuelve el toggle con `$pull` y `$addToSet`, de modo que cada usuario puede votar o retirar su voto sin duplicados. Se incorporan `POST /api/debates` con `authMiddleware` e `isAdminMiddleware`, `GET /api/debates` público con autenticación opcional y `POST /api/debates/:id/react` protegido. Se registran las decisiones D-14, D-15 y D-16.

En el frontend, `muro.html` elimina las tarjetas estáticas y carga el muro desde la API mediante `api.listarDebates()`; `muro.js` renderiza las tarjetas con las clases CSS existentes, conserva el placeholder de portada y el efecto de aura, y conecta cada reacción con `api.reaccionarDebate(id, reaction)`, enviando el token de `localStorage`. Se mantienen intactos el diseño, el canvas y los estilos de scroll. La suite queda en **8 suites y 93 tests pasados** (`npm test -- --runInBand`), 43 de ellos nuevos para el muro.

## 2026-11-01 — Icono de nueva entrada en la vista de lectura

Se sustituye el botón de texto “← Volver” del Diario Íntimo por un botón circular con icono de lápiz, situado junto a la papelera en la esquina superior derecha de la lectura. Ambos comparten la clase `reading-action` y, por tanto, el mismo tamaño, hover y foco; el lápiz usa el dorado de la web y la papelera conserva el rojo reservado a la acción destructiva. El botón conserva el `id="backToEditorBtn"`, de modo que el manejador existente sigue funcionando; además, limpia el título y el texto antes de devolver al editor. No se modifican IDs estructurales ni la lógica de borrado.

## 2026-11-01 — Corrección de scroll en el Diario Íntimo

Se ajusta el CSS de `diario.html` para que la lista “Tus Ecos” tenga scroll independiente con `flex: 1`, `min-height: 0` y `overflow-y: auto`, sin desplazar el resto de la interfaz. El `<textarea>` del editor y la vista de lectura también limitan su altura y gestionan su propio scroll. Se unifica un estilo de scrollbar fino en tono dorado para la lista, la lectura y el editor. No se modifican IDs, clases estructurales ni el JavaScript.

## 2026-10-31 — Ampliación del Diario Íntimo: título, lectura y borrado

Rama `feature/RF-MVP-frontend-diario`. Se completa el PBI con `title` opcional de máximo 50 caracteres en `DiaryEntry` y en la API, lectura del eco completo al pulsarlo y borrado mediante `DELETE /api/diario/:id`. El repositorio ejecuta `findOneAndDelete({ _id, userId })`, por lo que solo elimina ecos del usuario autenticado; un eco inexistente o ajeno devuelve `404`. En el frontend, la barra lateral muestra el título o un extracto de 40 caracteres, y el formulario envía `{ text, title }` mediante `api.crearEntradaDiario`. Se añaden pruebas de modelo, servicio y router: 5 suites y 50 tests pasados, 40 de ellos del diario.

## 2026-10-31 — Frontend del Diario Íntimo (RF-MVP-Diario-Frontend)

Rama `feature/RF-MVP-frontend-diario`. Se registra la decisión D-11 sobre el consumo de la API con rutas relativas. `diario.html` carga el historial “Tus Ecos” con `api.listarDiario()` y guarda entradas con `api.crearEntradaDiario(text)`; `api.js` centraliza `POST/GET /api/diario` y reutiliza `fetchAutenticado`, que añade el token de `localStorage` y gestiona el `401`. Se comprueba la sintaxis de los módulos y la suite Jest sigue en 5 suites y 31 tests; la prueba funcional completa requiere una sesión real en el navegador.

## 2026-10-30 — Backend del Diario Íntimo (RF-MVP-Diario)

Rama `feature/RF-MVP-backend-diario`. Se registran las decisiones D-08, D-09 y D-10; se añade el esquema `DiaryEntry`, el servicio `diaryService`, los endpoints `POST/GET /api/diario` protegidos por `authMiddleware` y 21 pruebas unitarias con dobles de repositorios y autenticación. La suite completa queda en 5 suites y 31 tests pasados.

## 2026-10-19 — Corrección de la cabecera y del cierre de sesión

Commit `328caa0`, integrado en `main` por el merge `9ba45d1`. El mensaje indica que completa la cabecera dinámica y corrige la lógica de logout.

## 2026-10-18 — Corrección del logger para App Engine

Commit `c21ac1f`, integrado en `main` por el merge `56a6e38`. El mensaje indica que elimina la escritura en la carpeta `logs` para evitar un fallo en Google App Engine.

## 2026-10-18 — Dependencia de producción

Commit `832cc3f`, integrado en `main` por el merge `f3cee83`. El mensaje indica que añade `jsonwebtoken` para solucionar el despliegue en App Engine.

## 2026-10-17 — Estado de usuario en la cabecera

Commit `71f43c3`, integrado en `main` por el merge `8dd7a8e`. El mensaje indica que implementa el estado de usuario en la cabecera y el logout global.

## 2026-10-15 — Prueba técnica del Sprint 1

Commit `129fa70`, integrado en `main` por el merge `b50bd18`. Añade el endpoint y las pruebas de validación de dominio.

## 2026-10-10 — CI/CD y despliegue

Commit `27b848b`, integrado en `main` por el merge `9907494`. El mensaje indica que unifica el pipeline de pruebas y despliegue continuo hacia GCP.

## 2026-10-02 — Confirmación de cuenta por correo

Commits `91a0501` y `40d9447`, integrados en `main` por el merge `d2627f7`. Implementan la verificación por correo y actualizan sus pruebas.

## 2026-10-02 — OAuth de Google

Commits `8dcaaae` y `1f76998`, integrados en `main` por los merges `e426025` y `b960093`. Implementan la estrategia OAuth y el botón de inicio de sesión.

## 2026-09-25 — Inicio del repositorio

El historial muestra el commit inicial `7f69f68`. Los detalles de PR y la confirmación de integración se deben comprobar en la pestaña Pull requests de GitHub: **Por verificar**, porque `gh` no tenía una sesión autenticada.
