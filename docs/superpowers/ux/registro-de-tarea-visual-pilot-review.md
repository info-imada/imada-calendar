# IMADA · Piloto v3 para revisión visual

27 de noviembre de 2026. La [galería de cuatro generaciones](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v3/index.html) presenta diseño original, v1, v2 y v3. Conserva las referencias verificables de Revvio. Las imágenes viven fuera del repositorio.

| Superficie | Cambio de experiencia respecto a v2 | Evidencia |
| --- | --- | --- |
| Calendario | Las cuatro vistas son visibles. El título identifica el módulo. Horas, responsable y cliente tienen posiciones consistentes. El título ocupa hasta dos líneas y se consulta completo en detalle. | [Calendario móvil](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v3/v3/chromium-calendar-light-390.png) |
| Nueva actividad | Trabajo, Programación y Asignación organizan la tarea. Tipo y prioridad se apilan en teléfono. Recurrencia se configura junto a las fechas. El pie explica qué falta para guardar. | [Editor móvil](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v3/v3/chromium-activity-light-390.png) |
| Administración | Cada país tiene el mismo encabezado al abrir o cerrar. Crear equipo permanece visible dentro del país. Eliminar país se separa en su menú contextual, seguido de confirmación. | [Territorios](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v3/v3/chromium-settings-light-390.png) |
| Equipo | Identidades compactas, nombres completos en detalle y planificación relevante. Búsqueda, estado, orden y página se conservan al cerrar usuario. | [Equipo escritorio](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v3/v3/chromium-team-light-1440.png) |

## Fallos investigados y corregidos

El menú de eliminación se monta de forma asíncrona. La prueba espera la aparición del menuitem antes de activarlo, manteniendo las expectativas sobre confirmación y acción protegida. La navegación de tablet falló tras envolver todo el shell en Drawer. El disparador de Sheet encontraba el contexto del Drawer más cercano. El Drawer quedó limitado a su dock y contenido, y el Sheet recuperó su contexto propio. El navegador verificó Escape y restauración de foco en ambos.

El retorno de Registro a Agenda perdió la consulta porque el router reemplazaba el estado del historial. Los filtros ahora se guardan en sessionStorage por ruta y query de la pestaña, con suscripción mediante useSyncExternalStore. El recorrido comprobó la búsqueda restaurada tras pasar por Historial y volver. El borrador del editor sigue perteneciendo a la actividad abierta.

## Recorridos ejecutados

En Chromium, a 390 y 1440 px, se creó una actividad, se rechazó un horario inválido, se corrigió y se guardó. Se encontró la actividad mediante búsqueda, se abrió el detalle y se siguió el enlace permitido a Registro. Se abrió Historial y se regresó a Agenda conservando la búsqueda.

En los mismos tamaños se creó un equipo dentro de Panamá, se editó su nombre y se comprobó el resultado. En Equipo se buscó la persona sintética pendiente, se abrió Configuración, se asignó Técnico con alcance País y se confirmó la operación protegida. Al cerrar se conservó la búsqueda. Los datos creados para estos recorridos se retiraron de la base sintética y las huellas de las colecciones comparadas se recuperaron. [Resultados de los recorridos](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v3/resultados/results.json)

Más recupera el foco al cerrar con Escape. El rail de tablet abre su Sheet y restaura foco al cerrar. La preferencia de colapso de escritorio se almacena correctamente. Las capacidades existentes gobiernan los destinos. [Verificación de navegación](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v3/resultados/navigation.json)

## Evaluación y pruebas

Se revisaron las composiciones renderizadas de teléfono, tablet y escritorio. En v3 se prioriza descubrir vistas sobre reducir la altura inicial. El editor admite valores largos usando una columna en teléfono. La lista jerárquica distingue la identidad del país de sus operaciones y las filas de Equipo mantienen el detalle completo a una pulsación.

Chromium y WebKit recorrieron cuatro superficies, ambos temas y once anchos entre 320 y 2560 px, incluidos todos los tamaños solicitados. Se registraron 176 escenarios sin overflow horizontal, errores de ejecución o fallos HTTP. Las huellas de las colecciones se mantuvieron durante ese barrido. Axe registró cero infracciones en los 32 escenarios seleccionados. [Chromium](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v3/resultados/chromium.json) · [WebKit](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v3/resultados/webkit.json)

Pasaron 496 Vitest y quedaron 11 integraciones omitidas por la configuración de ejecución. Pasaron TypeScript, ESLint, build de producción y git diff --check. Se verificaron los recorridos de interacción en claro y oscuro con ambos motores, reduced motion, descarte, errores, foco, pie a altura reducida y zoom nativo Chromium al 200 %. Las referencias de Revvio y las adaptaciones concretas están en el análisis de referencia.

## Límites y decisión

El teclado físico de iPhone, VoiceOver y Safari real siguen pendientes. El barrido visual usó el conjunto histórico sintético de comparación. Los casos vacíos y de permiso denegado tienen cobertura de componentes y servidor existente, con cobertura visual manual parcial. Los recorridos de guardado cambiaron la hora, conservaron las fechas iniciales y usaron los valores predeterminados de cliente y asignación. La selección exhaustiva de todas las combinaciones de fecha, técnico y alcance requiere más escenarios.

El modelo de Equipo continúa entregando el conjunto autorizado completo. La paginación limita las filas renderizadas. Una paginación de servidor queda como tarea técnica posterior.

La rama es codex/registro-tarea-uiux-mobile-first con HEAD 7153e79 y cambios locales de esta revisión y las anteriores. next-env.d.ts coincide con la copia preservada al iniciar v3. Los archivos de backend, Prisma, logo, credenciales y despliegue conservan sus versiones.

El piloto queda listo para revisión visual del responsable. La recomendación es evaluar las cuatro superficies y sus recorridos en la galería antes de extender el lenguaje a los demás módulos.

---

# IMADA · Revisión del piloto v2

27 de noviembre de 2026. Cuatro superficies disponibles para decisión visual. La [galería local de tres generaciones](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/index.html) permite cambiar pantalla, tema y ancho, abrir originales a resolución completa y consultar cuatro referencias sintéticas de Revvio. La galería y las imágenes están fuera del repositorio.

## Recorrido y decisiones

| Pantalla | Problema observado en v1 | Qué cambia al usar v2 | Evidencia renderizada |
| --- | --- | --- | --- |
| Agenda en Calendario | Cabecera, selector de vistas permanente, búsqueda, total y una caja por día competían antes de la primera actividad. | En teléfono el nombre de la vista abre Agenda, Mes, Semana o Técnicos. Nueva actividad permanece al lado. Búsqueda y Filtros preceden los registros. El número de día, el intervalo y el título permiten localizar una visita. El estado lleva etiqueta y la prioridad se lee como texto. Al volver de un detalle se conserva la consulta. Tablet recupera las cuatro vistas visibles. | [Tres generaciones a 390 px](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/comparativa-agenda.png) |
| Nueva actividad | Una tarjeta por grupo, la descripción abierta y dos fechas separadas de sus horas hacían más difícil leer la programación. | Un solo lienzo con título, tipo y prioridad visibles. El resumen Añadir descripción abre el único texto opcional del primer bloque. Inicio y Fin tienen una fila cada uno con fecha y hora. Todo el día pertenece a Horario. Cliente, país, equipo y técnico forman una sección. Guardar sigue en el pie al desplazar el cuerpo. | [Editor a 390 px](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/v2/chromium-activity-light-390.png) · [Error de intervalo](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/interacciones/chromium-editor-validacion-light-390.png) |
| Administración | Cada territorio exponía todas sus acciones. Dos papeleras próximas podían corresponder al equipo o al país. | El directorio muestra los países y el número de equipos. Inicialmente abre el primero. Al abrir otro país, sus equipos aparecen subordinados y Agregar equipo hereda ese país. El botón Eliminar país nombra el objeto. Editar y eliminar cada equipo permanecen en su fila y conservan las confirmaciones existentes. | [Territorios a 390 px](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/v2/chromium-settings-light-390.png) · [Creación contextual en Panamá](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/interacciones/chromium-territorio-equipo-contextual-light-390.png) |
| Equipo y accesos | El listado montaba todas las personas, ocultaba el filtro más frecuente en un selector y combinaba listas de roles y alcances por separado. | El estado se elige directamente. La búsqueda y la ordenación operan sobre todas las personas autorizadas antes de paginar. La tabla muestra doce filas, el intervalo actual y anterior/siguiente. Cada rol conserva su alcance. En móvil se reorganizan las mismas celdas. Cerrar el detalle conserva filtro, orden y página. | [Directorio a 1440 px](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/v2/chromium-team-light-1440.png) · [Activos con rol](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/interacciones/chromium-equipo-con-roles-light-1440.png) |

Se recomienda la composición v2 para revisión. En teléfono la decisión es reconocer la vista actual en el selector y abrirlo para cambiarla. En territorios se sacrifica la comparación simultánea de todos los equipos para que el país y sus acciones queden inequívocamente asociados. En escritorio la tabla mantiene columnas comparables y la campana comparte ubicación con las utilidades de la barra lateral. El shell responde a tamaño y permisos, con una presentación de página optativa.

## Revisión visual y verificación

- Para las comparativas se usó la misma cuenta sintética y el conjunto de 88 actividades, 229 personas, tres países y cinco equipos. Las huellas de los datos operativos coincidieron al inicio y al final del barrido. Los títulos y correos son fixtures. El entorno protegido bloquea la carga del dotenv de producción.
- Revisadas las cuatro pantallas renderizadas a sus tamaños principales y a 820 px, además de la comparación del editor en oscuro. A 390 × 844 el primer registro de Agenda comienza a 229 px, frente a 307 px en v1 y aproximadamente 473 px en el diseño anterior. En el mismo espacio, el usuario ya ve el trabajo, su horario y el cliente. El menú de otras vistas requiere un toque.
- Se corrigió el texto del selector de orden que mostraba su valor interno, se dio al buscador el ancho disponible en teléfono y se distinguió Eliminar país. La fecha tiene un nombre completo para lectores de pantalla. El control circular de foco del editor conserva el mecanismo de Base UI y añade nombres a sus dos controles expuestos en WebKit.
- Chromium y WebKit recorrieron 320, 390, 768, 820, 1024, 1440, 1920 y 2560 px, los cuatro pilotos y ambos temas. **128 capturas**, cero desbordamientos horizontales de documento y cero errores de ejecución o respuestas HTTP de error recogidas en esa matriz. Los modos de calendario y las aperturas contextuales también se probaron en los recorridos de interacción. [Chromium](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/resultados/chromium.json) · [WebKit](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/resultados/webkit.json)
- Axe ejecutó las reglas WCAG A/AA seleccionadas en 32 escenarios: cuatro familias, dos temas, 390 y 1440 px, dos motores. Cero infracciones detectadas. Se verificaron activación de filtros con Enter, Escape, retorno de foco, cierre con confirmación, búsqueda, selector de vista, selección de país, cambio de página y orden, apertura de usuario y movimiento reducido. [Interacciones Chromium](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/resultados/chromium-interactions.json) · [Interacciones WebKit](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/resultados/webkit-interactions.json)
- Zoom **nativo Chromium al 200 %** comprobado con la API de pestañas: de 1440 a 720 px CSS, DPR de 1 a 2, las cuatro familias sin desbordamiento. En WebKit pasó el reflujo a 720 px; las ocho sondas independientes que aplicaban zoom mediante CSS devolvieron factor 1. Zoom nativo de Safari, VoiceOver y teclado de iPhone físico quedan pendientes. La prueba de viewport a 390 × 460 verificó la posición del botón Guardar. [Resultado de zoom](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/resultados/zoom-chromium.json)
- Vitest con React Testing Library: **496 aprobadas y 11 omitidas** por configuración aislada. Hay cobertura de consulta fuera de página, reapertura con otra actividad, error en descripción plegada, confirmación de descarte, borrador al cambiar de ancho y acciones sin duplicar. Pasaron TypeScript, ESLint, build de producción con webpack y `git diff --check`. Playwright se ejecutó para el piloto; las suites integrales con escritura y la regresión de todos los módulos no se repitieron. [Vitest](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/resultados/unit-review.log) · [Build](/Users/anyelobg/Documents/apps/IMADA/revision-piloto-v2/resultados/build-review.log)

## Alcance y aprobación

La ruta de Equipo entrega el directorio autorizado completo en `TeamWorkspaceModel.members`, sin contrato de página remota. La paginación v2 reduce las filas montadas. Una reducción del tamaño de la respuesta requeriría un contrato de servidor distinto. El borrador se conserva durante la edición y la confirmación; no se añadió persistencia del texto tras recargar el navegador.

La rama local es `codex/registro-tarea-uiux-mobile-first`, HEAD `7153e79`. La revisión está en el árbol de trabajo con los cambios previos. El archivo generado por Next coincide con la copia conservada antes del trabajo UI/UX. No se crearon commits, despliegues ni escrituras en registros operativos reales.

La decisión pendiente del responsable es aprobar la selección de vistas en móvil, la agrupación del editor, la relación país/equipos y la consulta del directorio, incluidas sus adaptaciones en tablet. Las demás páginas quedan fuera de esta iteración.

## Anexo histórico · Piloto v1

27 de noviembre de 2026. La dirección recomendada reúne los controles por tarea y adelanta el contenido. Retoma de Revvio la relación entre cabecera, acción principal, colección y detalle. La base visual es IMADA, con el JPEG oficial, verde `#7CBB3B`, Manrope y DM Sans.

El diseño anterior obligaba a recorrer varios niveles de filtros antes de ver un dato, mostraba dos cierres en el editor, separaba el total del título en Equipo y colocaba Agregar equipo fuera de su país. Con la misma cuenta y datos sintéticos, el primer resultado de Agenda a 390 × 844 pasó de **473 px a 307 px** desde el borde superior, 166 px antes.

| Piloto | Cambios implementados | Antes | Después |
|---|---|---|---|
| Calendario móvil | Título y CTA juntos, vistas en una fila, búsqueda y filtros en una sola barra. El panel de Agenda agrupa vista Lista/Por estado, filtros rápidos y resto de filtros. El día y las filas se leen en una colección con límites visibles. | [390 claro](/tmp/imada-pilot/before/chromium-calendar-light-390.png) | [390 claro](/tmp/imada-pilot/after/chromium-calendar-light-390.png) · [390 oscuro](/tmp/imada-pilot/after/chromium-calendar-dark-390.png) · [Filtros](/tmp/imada-pilot/after/chromium-agenda-filtros-light-390.png) |
| Nueva actividad | Editor único entre tamaños. Cierre en cabecera, Guardar persistente, inicio y fin juntos, selectores que envuelven etiquetas largas y avanzada desplegable. Confirmación de descarte y validación originales. | [390 claro](/tmp/imada-pilot/before/chromium-activity-light-390.png) | [390 claro](/tmp/imada-pilot/after/chromium-activity-light-390.png) · [Error de rango](/tmp/imada-pilot/after/chromium-editor-validacion-light-390.png) · [390 × 460](/tmp/imada-pilot/after/chromium-editor-altura-reducida-light-390.png) |
| Administración móvil | Secciones directas y una acción principal en Territorios. Cada país contiene sus equipos y ofrece creación con el país preseleccionado. Editar y eliminar usan los controles y confirmaciones existentes. | [390 claro](/tmp/imada-pilot/before/chromium-settings-light-390.png) | [390 claro](/tmp/imada-pilot/after/chromium-settings-light-390.png) · [390 oscuro](/tmp/imada-pilot/after/chromium-settings-dark-390.png) · [Nuevo equipo en Panamá](/tmp/imada-pilot/after/chromium-territorio-equipo-contextual-light-390.png) |
| Equipo y accesos | Total junto al título, búsqueda y filtros dentro de la colección, columnas para identidad, estado, roles, alcance y disponibilidad. Representación táctil con las mismas filas. | [1440 claro](/tmp/imada-pilot/before/chromium-team-light-1440.png) | [1440 claro](/tmp/imada-pilot/after/chromium-team-light-1440.png) · [Roles visibles](/tmp/imada-pilot/after/chromium-equipo-con-roles-light-1440.png) · [820 oscuro](/tmp/imada-pilot/after/chromium-team-dark-820.png) |

La [galería comparativa](/tmp/imada-pilot/index.html) permite elegir las cuatro pantallas, ambos temas y los seis anchos. Los originales se guardaron a 2× fuera de Git. Se revisaron las superficies principales en móvil y escritorio, junto al rail y el editor en tablet.

## Evidencia y verificación

| Verificación | Resultado y evidencia |
|---|---|
| Chromium | 48 capturas antes y 48 después. Las cuatro familias a 320, 390, 768, 820, 1024 y 1440 px, claro y oscuro. Sin desbordamiento horizontal del documento. [Mediciones antes](/tmp/imada-pilot/before/chromium.json) · [Después](/tmp/imada-pilot/after/chromium.json) |
| WebKit | 24 capturas después. Cuatro familias a 390, 820 y 1440 px con ambos temas, sin desbordamiento. Hubo un aviso intermitente de precarga de Administración en WebKit durante el barrido. La navegación y los flujos seleccionados pasaron en la prueba de interacción. [Mediciones](/tmp/imada-pilot/after/webkit.json) |
| Interacción | Pasó en ambos motores y temas. Cambio de vistas, filtros por teclado, búsqueda vacía y borrar, validación de rango sin POST, borrador al redimensionar, descarte y retorno de foco, pie a altura reducida, país preseleccionado, búsqueda y detalle de usuario. [Chromium](/tmp/imada-pilot/after/chromium-interactions.json) · [WebKit](/tmp/imada-pilot/after/webkit-interactions.json) |
| Accesibilidad | Axe registró 0 infracciones en ocho combinaciones de pantalla y tema. Contraste de 7.10:1 en el CTA y 4.73:1 al pulsar. Se verificó foco de filtros y editor, Escape, activación con teclado, movimiento reducido y reflujo a 720 px equivalente al ancho disponible de una ventana de 1440 px al 200 %. [Resultados axe](/tmp/imada-pilot/after/axe.json) |
| Pruebas técnicas | 494 Vitest aprobadas, 11 omitidas según la configuración aislada. TypeScript, ESLint, build Next de producción con webpack y `git diff --check` correctos. [Vitest](/tmp/imada-pilot/unit-final.log) · [Build](/tmp/imada-pilot/build-final.log) |

El piloto se probó contra la instancia IMADA local con fixtures sintéticos. Se comprobó la interacción de validación sin guardar una actividad. La corrección del botón Borrar búsqueda estabiliza su posición durante la pulsación. En Equipo, el buscador conserva su ancho junto a Filtros en tablet. Se conservaron las pruebas de actualización de Agenda y finalización de jornada de la iteración anterior.

## Alcance de esta revisión

Quedan fuera de la comprobación manual los lectores de pantalla, el zoom nativo del navegador y el teclado de un iPhone físico. La altura reducida de 460 px verifica el pie del editor en navegador y no demuestra el comportamiento de todos los teclados del sistema. Axe y las pruebas de contraste cubren las pantallas y estados inspeccionados. No se repitió la suite completa de integración de la iteración anterior.

La rama sigue en `codex/registro-tarea-uiux-mobile-first` con HEAD `7153e79`. El piloto está en el árbol de trabajo y conserva las modificaciones anteriores, incluido `next-env.d.ts`. El logo fuente, las acciones de dominio, el esquema, los contratos de red y la configuración de despliegue conservan sus archivos.

## Decisión para el responsable

Se recomienda una sola composición porque el contraste decisivo está entre el diseño anterior y el piloto funcional. La aprobación solicitada cubre la identidad y el shell, el orden de Agenda, las secciones del editor, la jerarquía de territorios y la tabla de Equipo. Con esta revisión termina el piloto. La aplicación al resto de módulos queda supeditada a esa decisión.
