# Bundle documental del MVP

Este bundle documenta el estado comprobable del MVP de Querencia. El Sprint 2 queda funcionalmente cerrado. El Sprint 3 aplica primero un refactor interno sin funcionalidades nuevas (validaciones compartidas, descomposición de El Archivo, endurecimiento de la API y modularización del frontend), después rediseña El Archivo con una galería de portadas y un tocadiscos a 33⅓ RPM (#63), cambia el proveedor de metadatos de El Archivo a iTunes Search API / Apple Music, con Last.fm como respaldo opcional (#64), corrige la carga de la portada en la ficha del disco (#65), ajusta la maquetación de todas las vistas en móvil (#67), añade bajo el tocadiscos un estante de escucha con la cola de discos en espera (#70), da a El Velo un estado propio entre entregas (#72) y pone al día el panel de administración (#73). Diario, Muro, El Velo y El Archivo siguen integrados; la suite automatizada tiene 35 suites y 507 tests. El Sprint 4, en curso, actualiza las dependencias, guarda las sesiones en MongoDB, limita los intentos de acceso y las altas, protege `main` y verifica cada despliegue. Queda pendiente la verificación manual del flujo completo en navegador con una sesión real, además del correo real y el acceso con Google. La especificación es el PDF entregado para el proyecto; el tablero de trabajo está en [DoneTonic](https://app.donetonic.com/workspaces/1/projects/1/backlog). Para el contexto general del producto y la ejecución local, consulta el [README](../README.md).

- [log.md](log.md): cronología de commits y actualizaciones, de la más reciente a la más antigua.
- [arquitectura.md](arquitectura.md): capas, modelos de Mongoose, frontera y endpoints consolidados.
- [requisitos.md](requisitos.md): estado de cada requisito de la especificación y del MVP.
- [decisiones.md](decisiones.md): decisiones técnicas detectadas en el código y el historial.
- [procesos.md](procesos.md): flujo Git, CI y despliegue continuo.
- [sprint-1.md](sprint-1.md): hitos, evidencias y retrospectiva del primer sprint.
- [sprint-2.md](sprint-2.md): PBIs integrados y trabajo abierto del segundo sprint.
- [sprint-3.md](sprint-3.md): alcance, tareas, métricas, verificación y riesgos del refactor interno, del rediseño de El Archivo, del cambio de proveedor de metadatos, de la carga de portadas en la ficha, de la revisión de las vistas en móvil, del estante de escucha, del estado entre entregas de El Velo y del panel de administración.
- [sprint-4.md](sprint-4.md): cambios, decisiones, verificación del despliegue y trabajo abierto del cuarto sprint, en curso.
