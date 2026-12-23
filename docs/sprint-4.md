---
type: Sprint
title: Sprint 4
description: Seguridad del acceso, sesiones persistentes, limpieza y verificación automática del despliegue.
timestamp: 2026-12-23
---

# Sprint 4

## Estado general

El sprint está en curso. Los siete cambios previstos están hechos, junto con la ampliación de El Archivo, la revisión de títulos y nombres de vista, la retirada del correo del autor en la API de El Muro, el contenido nuevo de El Muro y El Velo, la gestión de contenidos y la salud operativa desde el panel, la aplicación instalable con El Diario sin conexión, los avisos de El Velo, apagados hasta cargar sus claves, la retirada de los controles duplicados, el mapa de El Archivo con su línea temporal y los discos relacionados de cada ficha. Faltan la revisión manual en producción y el cierre.

Empezó reforzando la aplicación que ya había y después amplió el panel de administración. Parte del cierre del Sprint 3, con 28 suites y 392 tests después de fusionar el [#75](https://github.com/JoseJavierML/Querencia/pull/75), que evita que El Velo guarde una reflexión en la pista del día siguiente (Issue #60).

## Cambios

| Orden | PR | Qué cambia | Suite después |
|---|---|---|---|
| 1 | [#79](https://github.com/JoseJavierML/Querencia/pull/79) | Dependencias de producción sin avisos de seguridad en `npm audit` | 28 suites / 392 tests |
| 2 | [#80](https://github.com/JoseJavierML/Querencia/pull/80) | Sesiones en MongoDB, con el token guardado como hash y 7 días de duración (D-45) | 30 / 416 |
| 3 | [#81](https://github.com/JoseJavierML/Querencia/pull/81) | Límite de intentos de inicio de sesión, IP real en App Engine y CORS restringido (D-46) | 33 / 452 |
| 4 | [#82](https://github.com/JoseJavierML/Querencia/pull/82) | En El Archivo, elegir el disco que ya suena no lo corta (Issue #76) | 33 / 462 |
| 5 | [#83](https://github.com/JoseJavierML/Querencia/pull/83) | La prueba del Diario admite imports de varias líneas | 33 / 474 |
| 6 | [#84](https://github.com/JoseJavierML/Querencia/pull/84) | Límite de altas por red (D-48), retirada de `ALLOWED_DOMAINS` (D-47) y documentación al día | 33 / 485 |
| 7 | [#86](https://github.com/JoseJavierML/Querencia/pull/86) | `GET /api/health` y verificación automática del despliegue (D-49) | 35 / 507 |
| 8 | [#85](https://github.com/JoseJavierML/Querencia/pull/85) | 120 discos nuevos para El Archivo, cargados en producción: de 31 a 151 (D-50) | 36 / 518 |
| 9 | [#88](https://github.com/JoseJavierML/Querencia/pull/88) | Títulos con punto final (D-51) y cuatro vistas con «El»: El Muro, El Diario, El Velo y El Archivo (D-52) | 37 / 535 |
| 10 | [#89](https://github.com/JoseJavierML/Querencia/pull/89) | La API de El Muro devuelve el alias del autor y nunca su correo (D-53) | 37 / 539 |
| 11 | [#90](https://github.com/JoseJavierML/Querencia/pull/90) | 9 debates nuevos para El Muro y una pista diaria para El Velo hasta el 15/01/2027, cargados en producción (D-54) | 38 / 550 |
| 12 | [#92](https://github.com/JoseJavierML/Querencia/pull/92) | Discos de El Archivo, calendario de El Velo y debates de El Muro desde el panel (D-55) | 45 / 761 |
| 13 | [#93](https://github.com/JoseJavierML/Querencia/pull/93) | Salud operativa en el panel y revisión semanal de vídeos y portadas (D-56) | 51 / 849 |
| 14 | [#94](https://github.com/JoseJavierML/Querencia/pull/94) | Aplicación instalable y El Diario sin conexión, con sincronización sin duplicados (D-57) | 55 / 944 |
| 15 | [#95](https://github.com/JoseJavierML/Querencia/pull/95) | Avisos diarios opcionales de El Velo por Web Push (D-58) | 61 / 1070 |
| 16 | [#96](https://github.com/JoseJavierML/Querencia/pull/96) | Corrección de la tarea diaria de avisos, que App Engine rechazaba con `411` | 61 / 1070 |
| 17 | [#97](https://github.com/JoseJavierML/Querencia/pull/97) | La cola de El Velo tampoco deja cambiar una pista que ya tiene reflexiones (D-55) | 61 / 1078 |
| 18 | [#98](https://github.com/JoseJavierML/Querencia/pull/98) | Los debates se gestionan solo desde el panel y se retira código duplicado o sin uso (D-59) | 63 / 1080 |
| 19 | [#99](https://github.com/JoseJavierML/Querencia/pull/99) | El Mapa y la línea temporal de El Archivo, con la procedencia de cada artista y su fuente (D-60) | 66 / 1119 |
| 20 | [#100](https://github.com/JoseJavierML/Querencia/pull/100) | Discos relacionados en cada ficha, con los vínculos documentados separados de las afinidades (D-61) | 69 / 1156 |
| 21 | [#101](https://github.com/JoseJavierML/Querencia/pull/101) | Conexión siempre cifrada, cabeceras de seguridad y contraseñas de 8 caracteres (D-62) | 71 / 1189 |

## Decisiones

Están explicadas en [decisiones.md](decisiones.md):

- **D-45:** las sesiones van a MongoDB. Un despliegue ya no las cierra, y cerrar sesión o eliminar una cuenta las revoca en todas las instancias.
- **D-46:** 5 inicios de sesión fallidos por cuenta y red, y 50 por red, cada 15 minutos. CORS solo admite el origen propio.
- **D-47:** el registro queda abierto a cualquier correo. `ALLOWED_DOMAINS` no se usaba y se retira.
- **D-48:** 50 altas por red cada 24 horas, porque cada una envía un correo.
- **D-49:** cada despliegue se verifica de forma automática, sin vuelta atrás automática.
- **D-50:** el catálogo se amplía con discos comprobados y una carga que solo añade.
- **D-51:** los títulos acaban en punto, como la marca. Los botones y los datos guardados, no.
- **D-52:** las cuatro vistas empiezan por «El». Solo cambia el texto visible, no las rutas.
- **D-53:** la API de El Muro devuelve el alias del autor y nunca su correo.
- **D-54:** 9 debates nuevos en El Muro y una pista diaria en El Velo del 22/12/2026 al 15/01/2027.
- **D-55:** los discos, el calendario de El Velo y los debates se gestionan desde el panel, sin scripts.
- **D-56:** el panel enseña sesiones, límites de acceso y contenido, y revisa los vídeos y las portadas. Una tarea semanal revisa el catálogo del repositorio.
- **D-57:** la aplicación se instala y se abre sin red. Los ecos escritos sin conexión se guardan en el dispositivo y se envían una sola vez. Las respuestas de la API nunca se guardan en la caché.
- **D-58:** un aviso al día, opcional y solo si hay pista. El servidor solo escribe a proveedores push conocidos, y sin claves VAPID todo queda apagado.
- **D-59:** los debates se publican y se borran solo desde el panel. El Muro queda para leer y reaccionar.
- **D-60:** El Mapa sitúa cada disco por la procedencia de sus artistas, con su fuente. Lo que no se puede confirmar queda «Sin ubicar».
- **D-61:** los discos se relacionan por vínculos documentados, con su fuente, o por afinidades calculadas, y nunca se presentan igual.
- **D-62:** la aplicación solo se usa por `https`, todas las respuestas llevan cabeceras de seguridad y las contraseñas nuevas tienen 8 caracteres como mínimo.

## Protección de `main`

Desde el 22/12/2026, `main` solo admite cambios con el check «Pruebas y Validación (CI)» en verde. La regla se aplica también a los administradores, y no se permite el force push ni borrar la rama.

## Verificación del despliegue

Después de desplegar, el job «Verificación del Despliegue» comprueba la aplicación publicada:

1. `GET /api/health` devuelve el commit que se acaba de desplegar y confirma que MongoDB responde.
2. Las seis páginas y todos sus scripts, módulos y estilos responden `200`.
3. El Service Worker y el manifest llegan con sus cabeceras, y no falta ningún archivo de los que se guardan para usar la aplicación sin conexión.
4. Las rutas privadas responden `401` sin sesión.
5. El Muro responde `200` con una lista JSON.
6. El Mapa responde `200`, sus recuentos suman el total y no contiene ningún correo.
7. Los discos relacionados responden `200` sin ningún correo, y `400` si el identificador está mal escrito.
8. Una ruta inexistente responde `404`.
9. CORS admite el origen propio y rechaza uno ajeno.
10. La portada lleva sus cabeceras de seguridad y `http` pasa a `https`.

**Si algo falla, el workflow queda en rojo, pero no hay vuelta atrás automática.** La versión desplegada sigue en producción hasta que se corrige con otro pull request o se cambia de versión a mano en App Engine. El detalle está en [procesos.md](procesos.md#despliegue-continuo).

## Revisión manual pendiente

La verificación automática no inicia sesión, no recibe correos y no pasa por Google. Esto se comprueba a mano en producción y todavía está sin hacer:

- [ ] Registrarse con un correo real, recibir el mensaje, abrir el enlace y entrar.
- [ ] Entrar con Google.
- [ ] Iniciar sesión antes de un despliegue y comprobar que sigue abierta después.
- [ ] El Diario: guardar, leer y borrar un eco, y adjuntar un vinilo.
- [ ] El Muro, El Velo y El Archivo: abrir y cerrar los modales, usar el dock y elegir dos veces el mismo disco.
- [ ] Ver los debates nuevos de El Muro y responder a la pista del día en El Velo.
- [ ] Repetir lo básico en un móvil, incluida la navegación en una línea.
- [ ] Abrir el panel con una cuenta de administrador y corregir los tres discos pendientes: «Lágrimas Negras» (tiene el vídeo de otra canción), «La Marca» y «El primer rayo de luz (Tangos)».
- [ ] Programar un debate y comprobar que aparece en El Muro a su hora.
- [ ] Instalar la aplicación en un móvil, escribir un eco en modo avión y comprobar que llega una sola vez al recuperar la conexión.
- [ ] Cargar las claves VAPID y `PUSH_CRON_SECRET`, activar los avisos en un móvil y en un ordenador, ver llegar la prueba y el aviso diario, y abrir El Velo al pulsarlos ([pasos](procesos.md#avisos-de-el-velo)).
- [ ] Recorrer El Mapa y la línea temporal en un móvil.
- [ ] Abrir una ficha en un móvil y saltar de un disco a otro desde el grafo y desde la lista.
- [ ] En Salud, lanzar la primera revisión de enlaces y comprobar los recuentos.

## Riesgos y limitaciones

- Un ataque repartido entre muchas redes no lo frenan los límites de acceso ni de altas (D-46, D-48).
- Quien comparta una red que ya llegó al límite de altas tiene que esperar o entrar con Google.
- Si la verificación falla, los usuarios siguen viendo la versión desplegada mientras se corrige (D-49).
- La tarea semanal solo revisa los 120 discos del repositorio. Los otros 31 y los cambios hechos desde el panel se revisan pulsando «Revisar ahora» (D-56).
- Los ecos sin enviar se guardan sin cifrar en el dispositivo hasta que se sincronizan o se cierra sesión (D-57).
- La hora de los avisos no es exacta, porque GitHub puede retrasar la tarea diaria (D-58).
- No hay recuperación de contraseña (D-59).
- El Mapa indica de dónde es el artista, no dónde se grabó el disco. Los artistas nuevos salen «Sin ubicar» hasta que se añade su fuente (D-60).
- Los vínculos documentados son entre artistas, no entre grabaciones, y cada uno se apoya en una sola fuente (D-61).

## Trabajo abierto

- Hacer la revisión manual y corregir lo que aparezca. De ella depende pasar `RF-02`, la confirmación por correo, a «hecho».
- Mantener al día el tablero de DoneTonic.
- Resolver o descartar `RF-08` y `RF-10`, que siguen pendientes en [requisitos.md](requisitos.md).
- Escribir la retrospectiva al cerrar el sprint.
