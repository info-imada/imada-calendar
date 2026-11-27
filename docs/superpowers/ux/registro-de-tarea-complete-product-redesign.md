# IMADA · Revisión de producto y documentos

Rama local `codex/registro-tarea-uiux-mobile-first`, base `7153e79`, candidato de implementación `2b5c201`. La composición emplea el logo IMADA, el primario `#7CBB3B` y las primitivas de Base UI del proyecto. El patrón de diálogo proporcional, las cabeceras compactas y la separación entre navegación y acciones siguen el [análisis del código de Revvio](registro-de-tarea-revvio-reference-analysis.md).

[Galería integral con filtros](/Users/anyelobg/Documents/apps/IMADA/revision-integral/index.html) · [Revisión anterior](/Users/anyelobg/Documents/apps/IMADA/revision-producto/index.html)

## Cobertura por superficie

| Ruta o superficie | Trabajo visible en la rama | Comprobación y alcance |
| --- | --- | --- |
| Registro | Territorio, actividad opcional y acción de inicio en un mismo formulario. Acceso contextual con rótulo en móvil. Cronómetro prominente, datos del trabajo y evidencia separados. El editor espera a que esté lista la interacción y conserva los campos modificados al refrescar la misma jornada. El aviso de completado distingue jornadas independientes y vinculadas. | Componentes y navegador. Dos solicitudes Calendar concurrentes, carga privada, borrador, finalización, completado, historial y descarga. |
| Historial | Búsqueda con envío explícito para conservar el foco al escribir y evitar un cambio de URL por tecla. Resumen de criterios activos. Jerarquía diferenciada entre tabla y lista móvil. | Pruebas de consulta, filtros, cursor y exportación. Capturas de tabla, lista y detalle. |
| Calendario | Agenda, Mes, Semana y Técnicos visibles en pestañas. Crear, editar y recurrencia en editor adaptativo. Detalle con lugar y acción de trabajo junto al horario y responsable. Comentarios e historial como listas. | Navegación por las cuatro vistas, creación, edición, cancelación, recurrencia, acceso directo con autorización y retorno del registro contextual. Cobertura de componentes para comentarios y estados. |
| Equipo | Colección con búsqueda, orden y estado. Roles agrupados por alcance y edición separada del directorio. | Asignación y revocación de alcance en navegador, formularios y perfil en componentes y capturas. |
| Administración | Países, equipos, clientes, ubicaciones y roles. Diálogo corto para país, equipo y cliente. Panel para la configuración de roles, que necesita más espacio. Confirmaciones separadas de las acciones de alta. | Componentes de catálogo, apertura y cierre de países y clientes por teclado. Alta real de país, equipo, cliente y ubicación en datos sintéticos. Capturas de ubicaciones, roles y nuevo equipo. Quedan otras mutaciones por comprobar individualmente en navegador. |
| Acceso | Composición abierta en móvil y panel de ancho contenido en escritorio para login, recuperación, cambio obligatorio y acceso pendiente. | Login, logout, acceso pendiente, rechazo de suspendidos y recuperación con proveedor sintético. Captura de cambio obligatorio. |
| Notificaciones y estados | Popover de escritorio con título y contenido navegable. Drawer en teléfono. Acción de lectura masiva cuando hay pendientes, feedback de carga, error y bandeja vacía. | Componentes, capturas y Axe. |
| Informe | A4 con logo derivado del original, fecha, estado y documento. Resumen por pares, trabajo realizado, vista previa de evidencias y pie numerado. | Descarga autenticada y PDF de correo en el mismo flujo sintético. Examen de páginas renderizadas. |

## PDF y almacenamiento

El límite anterior de 3 MiB descartaba los JPEG grandes antes de leerlos. El pipeline actual resuelve las claves privadas por documento y fuente, solo consulta referencias incluidas en el modelo, y limita la lectura a 20 MiB por imagen y 50 MiB acumulados de originales procesados. Cada respuesta se corta a 3,5 s y se destruye el stream incluso si se interrumpe. La fase de evidencias tiene un presupuesto de 12 s y limita la transformación a un máximo de 3 s de procesamiento por imagen. El decoder limita la entrada a 40 millones de píxeles, verifica formato y dimensiones y procesa una sola página. La vista JPEG resultante respeta la orientación EXIF y se ajusta sin deformación a 1600 px. Los originales siguen en el almacenamiento privado. Se probaron JPEG, PNG y WebP. HEIC depende del decoder instalado y no se calificó con un archivo de cámara.

La galería incluye nombre, tamaño y acceso autenticado. Los vídeos se identifican como archivos enlazados. Los originales faltantes, el fallo temporal de lectura, los originales demasiado grandes y los formatos sin transformación tienen mensajes diferenciados. Un fallo de incrustación utiliza el respaldo de vista no disponible. La galería empieza con la primera fila de evidencias y repite la identificación de sección cuando continúa en otra página.

Descarga y correo usan `renderWorkLogDocument`, el modelo `WorkLogDocumentView` y la plantilla 3. La descarga proyecta explícitamente el detalle autorizado al modelo común, conservando cliente y territorio. El correo toma su modelo del snapshot del outbox. La fecha de jornada se mantiene como fecha civil, incluso para snapshots anteriores serializados como medianoche UTC. La descarga consulta el estado autorizado al momento de pedirla. El escenario sintético comprueba ambas salidas para el mismo registro y sus dos JPEG de más de 6 MiB, uno girado a vertical por EXIF. El recorrido compara el texto visible del par descarga/correo para el mismo estado del registro. Los canales pueden generar bytes distintos. La prueba no contactó R2 ni Resend productivos.

[Descarga con dos originales grandes](/Users/anyelobg/Documents/apps/IMADA/revision-integral/descarga-chromium.pdf) · [Adjunto recibido](/Users/anyelobg/Documents/apps/IMADA/revision-integral/correo-chromium.pdf) · [Informe de cinco páginas](/Users/anyelobg/Documents/apps/IMADA/revision-integral/informe-varias-paginas.pdf) · [Objetos faltantes y almacenamiento no disponible](/Users/anyelobg/Documents/apps/IMADA/revision-integral/prueba-dos-originales-incidencias.pdf)

## Límites de la revisión

La revisión visual y sus capturas cubren las familias de páginas de producto, con escenarios concretos de formularios y permisos. No equivalen a verificar todas las combinaciones de rol, datos y viewport. La lectura asistida y el teclado virtual en hardware físico siguen pendientes. Los flujos Calendar concurrentes están probados entre solicitudes Calendar. La exclusión coordinada contra un inicio simultáneo de PHP no forma parte de esta comprobación. No se modificaron flags en el repositorio, se trabajó con el harness sintético existente y no se desplegó.

## Archivos principales

- Registro e historial en `src/features/work-logs/work-log-form.tsx`, `work-log-timer.tsx`, `work-log-filters.tsx` y `work-log-history.tsx`.
- Detalle y navegación en `src/features/activities/activity-detail-panel.tsx`, `src/components/layout/app-shell.tsx` y `src/features/work-logs/quick-work-log-action.tsx`.
- Formularios y estados en `src/components/product/forms.tsx`, `src/features/administration/administration-page.tsx`, `src/features/authentication/auth-frame.tsx` y `src/features/notifications/notification-inbox.tsx`.
- Documento en `src/lib/work-logs/document.ts`, `src/lib/work-logs/pdf.ts`, `src/lib/storage/r2.ts` y el derivado `public/imada-logo-document.jpg`. Sharp está fijado en la versión ya presente como dependencia opcional del framework.
- Regresión en `e2e/specs/isolated-authenticated.spec.ts`, `e2e/specs/uiux-responsive.spec.ts`, `playwright.config.ts` y las suites unitarias de Registro y documentos.

## Resultados de la revisión anterior

- Vitest general con 503 aprobadas y 11 opt-in omitidas. Diez de las omitidas pasaron por separado en suites aisladas: siete de MariaDB, una de concurrencia de roles, una de historial compartido y una de bcrypt. La prueba de inbox exclusiva del esquema de desarrollo quedó omitida. La bandeja se comprobó con componentes, navegador y Axe.
- Diez pruebas documentales cubren la forma común de datos, fotografías grandes, JPEG, PNG, WebP, vídeo, paginación y fallos de lectura.
- TypeScript, ESLint, Prisma validate/generate, build Turbopack y `git diff --check` correctos. El entorno del build aislado usa Node 22. Se preservó `next-env.d.ts`.
- Reflujo entre 320 y 2560 px en las rutas principales, con temas claro y oscuro, revisión manual de las jerarquías y capturas adicionales de editores. Zoom nativo 200 % comprobado en Chromium para Calendario, Actividades, Equipo y Administración. A 320 px se comprobó reflujo a ancho equivalente al 400 % en una ventana de referencia de 1280 px.
- Axe sin hallazgos en 16 escenarios seleccionados, incluidos los popovers y diálogos revisados. Navegación de teclado, Escape, restauración de foco en el panel tablet y movimiento reducido comprobados en escenarios concretos.
- Playwright final con 32 aprobadas, 16 Chromium y 16 WebKit. En ambos motores se verificó que el PDF de correo y el de descarga tienen el mismo texto visible para el mismo registro, dos JPEG incrustados además del logo y la misma versión de plantilla. La prueba de jornada compartida comprueba los datos guardados antes de finalizar. [Registro de Playwright](/Users/anyelobg/Documents/apps/IMADA/revision-integral/resultados/whole-final.log)

## Cierre del candidato

### Experiencia y catálogo

- El inicio móvil usa una sección abierta, con ayuda antes de la acción que indica qué falta seleccionar. Las cuentas vinculadas reciben la instrucción de iniciar en Control Horario cuando la escritura compartida está desactivada. El historial y las jornadas existentes siguen disponibles según sus permisos.
- La toolbar de Semana mantiene búsqueda y filtros en una fila a 768, 820, 1024 y 1280 px. El filtro sigue accesible por Drawer o Popover según el ancho.
- El directorio conserva búsqueda, filtros, orden, paginación y posición de consulta tras cerrar el perfil. El modelo de servidor sigue entregando el directorio autorizado completo. Las mediciones de primer listado y búsqueda son locales y dependen del tamaño de los fixtures.
- El escenario administrativo crea y elimina país, crea, edita y elimina equipo, prueba cancelar y confirmar una operación destructiva, crea y edita un cliente y lo desactiva, y crea, edita y desactiva una ubicación. Crea un rol personalizado, concede un permiso, verifica el acceso de su titular y después retira el permiso y comprueba el 403 en su sesión. La suite también cubre asignaciones por país, equipo y global, y un DENY explícito. El contrato carece de edición de país.
- La integración de notificaciones usa el mismo esquema desechable que la regresión de MariaDB. Comprueba el destinatario, la lectura individual y masiva, el intento de lectura desde una cuenta ajena y la unicidad del outbox. La interfaz conserva el estado no leído si falla la mutación y permite repetirla. Se comprobó el error y la recuperación al recargar la bandeja.

### HEIC y presupuesto del documento

Se generó un HEIC válido por Apple ImageIO a partir de una imagen sintética cuadrada. Sharp leyó el contenedor, sus dimensiones (1024 × 1024) y el códec HEVC. El binario de Sharp 0.34.5 con libvips 8.17.3 rechazó la decodificación en Linux ARM64 con Node 22.23.4, al igual que el runtime local macOS. La detección de metadatos HEIF no demuestra que se pueda descomprimir HEVC. El PDF renderizado muestra «Formato sin vista previa» y un enlace autenticado. El visor web conserva su enlace al original si el navegador no logra mostrarlo. La orientación EXIF se verificó en JPEG. Se usó un HEIC válido de perfil principal generado localmente y queda pendiente una colección de perfiles de cámara reales.

Un entorno con libvips y un decodificador HEVC compatible podría convertir las imágenes dentro del mismo pipeline con verificación de formato real, límite de píxeles, timeout y memoria acotada. Eso requiere validar el binario exacto y las condiciones de distribución en el destino. Una derivada en la subida evita transformar la misma imagen por cada descarga o correo, pero requiere generación tras confirmar la carga, almacenamiento privado por adjunto, limpieza y autorización equivalente al original. No se introdujeron esos cambios de infraestructura en el candidato. [Instalación de Sharp](https://sharp.pixelplumbing.com/install/) · [Soporte HEIC](https://sharp.pixelplumbing.com/api-output/#heif)

El ensayo local de dos JPEG, 14 760 862 bytes en total, produjo 995 305 bytes de PDF en 133 ms. El proceso pasó de 234,6 a 288,9 MB de RSS y registró un pico de 282 096 KiB. La medición incluye el proceso de prueba y excluye la red de S3. El intento de HEVC en el contenedor identificado duró 2 ms, con 62,2 MB de RSS al inicio y 63,8 MB al terminar en el respaldo. [Métricas JPEG](/Users/anyelobg/Documents/apps/IMADA/revision-integral/cierre-documento-metrics.json) · [PDF HEIC renderizado](/Users/anyelobg/Documents/apps/IMADA/revision-integral/informe-cierre-heic-1.png)

### Convivencia y aprobación

Calendar consulta el vínculo histórico bajo su bloqueo de usuario antes de insertar una jornada nativa. Una identidad vinculada no puede crear una segunda fila por el camino nativo, ni con actividad ni sin ella. Si las escrituras compartidas están desactivadas, la persona vinculada inicia en Control Horario. Si existe una actividad y el entorno aislado ya tiene la escritura compartida habilitada, se usa el flujo compartido existente. Este cambio no requiere una migración. No coordina una activación de identidad concurrente con PHP ni certifica que PHP productivo use la misma exclusión que Calendar.

| Estado | Resultado |
| --- | --- |
| IMPLEMENTACIÓN LOCAL COMPLETA | Candidato implementado dentro del contrato existente. La edición de país sigue como brecha funcional. |
| REGRESIÓN AISLADA VALIDADA | Sí, en los escenarios descritos abajo. |
| APROBACIÓN VISUAL DEL RESPONSABLE | Pendiente. |
| PREPARADO PARA DESPLIEGUE | Pendiente de aprobación visual, validación de capacidades del runtime de destino y comprobación de infraestructura por separado. |
| CONVIVENCIA PRODUCTIVA VALIDADA | No. Verificación únicamente en el entorno sintético. |

### Evidencia del cierre

- 36 pruebas Playwright aprobadas, 18 en Chromium y 18 en WebKit. Se incluyeron S3 y correo sintéticos, acciones de catálogo y revocación real de acceso, reflujo entre 320 y 2560 px y toolbar de Semana en cuatro anchos. [Resultado E2E](/Users/anyelobg/Documents/apps/IMADA/revision-integral/resultados/cierre-e2e.log)
- 504 Vitest aprobadas y 11 opt-in omitidas en la suite general. Las 11 se ejecutaron por separado con éxito en sus destinos sintéticos, nueve de integración MariaDB, una de historial compartido y una de bcrypt. El ensayo HEIC se ejecutó con su fixture externo y produjo un original enlazado. [Resultados técnicos](/Users/anyelobg/Documents/apps/IMADA/revision-integral/resultados)
- TypeScript, ESLint, Prisma validate/generate, build y `git diff --check` correctos. La comprobación Axe estabilizada obtuvo cero hallazgos en 16 escenarios. [Axe](/Users/anyelobg/Documents/apps/IMADA/revision-integral/accesibilidad.json)
- El directorio de prueba midió 533 usuarios sintéticos en Chromium y 546 en WebKit. Primera página visible en 336 y 76 ms. Búsqueda y aparición del resultado en 5 y 7 ms. Son mediciones de una ejecución local, no estimaciones para producción. [Mediciones WebKit](/Users/anyelobg/Documents/apps/IMADA/revision-integral/measurements.json)
- Una segunda instancia local, con escrituras compartidas desactivadas, confirmó que la cuenta vinculada no puede iniciar por la interfaz y conserva el historial. Las pruebas unitarias también bloquean ambos inicios alternativos del servidor. [Captura de solo lectura](/Users/anyelobg/Documents/apps/IMADA/revision-integral/chromium-work-logs-linked-readonly-390.png)
- Se inspeccionaron las capturas móvil, tablet y escritorio, los PDF de descarga y correo y las páginas de HEIC, PNG, múltiples páginas e incidencias de almacenamiento fuera del repositorio. Quedan pendientes dispositivos físicos, lectores de pantalla de sistema y el runtime productivo exacto. [Galería final](/Users/anyelobg/Documents/apps/IMADA/revision-integral/index.html)

## Pasada integral final de UI/UX · 27 de noviembre de 2026

Esta revisión parte de `bbc986e` y conserva la implementación y las correcciones funcionales consolidadas en `2b5c201`. No se reinició el producto. La nueva evidencia está en [la galería integral final](/Users/anyelobg/Documents/apps/IMADA/revision-final-ux/index.html), fuera de Git.

### Decisiones visibles

- Se elimina el límite global de 120 rem y los máximos encadenados de las cuatro páginas operativas. Las tablas, colecciones y secciones comparten el ancho útil del shell. Los formularios de pocas entradas y las pantallas de credenciales conservan una medida de lectura proporcionada. Las cabeceras sitúan acción e identidad en una fila desde tablet cuando hay espacio.
- Registro deja de ser un bloque de 36 rem en una página ancha. Instrucción y operación se relacionan en dos columnas desde tablet; en teléfono siguen una secuencia vertical. Territorio/equipo aparece antes de la actividad opcional. La ayuda explica qué falta y el botón permanece junto a los campos. La jornada activa reserva más espacio a datos y evidencias, con resumen lateral y acciones persistentes. No se cambia el lifecycle.
- Historial agrupa búsqueda, filtros progresivos y actualización/exportación en una toolbar adaptable desde tablet. Los filtros de escritorio abren un Popover; el patrón táctil sigue en Drawer. Permanecen los filtros activos, limpieza, cursor, tabla y lista móvil. No cambia su consulta.
- Territorios aprovecha escritorio con dos columnas de grupos país/equipos; la subordinación y el alta contextual permanecen visibles. Clientes separa identidad/acciones de ubicaciones desde 1024 px y permite buscar por nombre, código o ubicación, ignorando acentos; incorpora estado y limpieza de una consulta vacía.
- Roles usa categorías en dos columnas de escritorio. Se elimina la repetición visible de «No editable» en cada fila, manteniendo esa información en las descripciones accesibles y los controles deshabilitados. Cada cambio sigue requiriendo confirmación del servidor.
- País, equipo, cliente y rol reutilizan los esquemas existentes para validar antes de enviar. Los errores se presentan junto al campo, preservan los valores y enfocan la primera corrección. El servidor conserva su validación y su autoridad. Los formularios de actividades, usuarios y contraseñas mantienen sus errores, descarte y estados pendientes existentes.
- Los tabs de línea usan un indicador de marca sin el borde de botón redundante. El logo utiliza el mismo componente `BrandMark` en autenticación y shell, con el JPEG original y su proporción. Autenticación elimina la superficie decorativa alrededor del formulario. Navegación conserva Registro → Calendario → Equipo → Administración y los permisos efectivos.

### Cobertura por ruta y superficie

| Ruta o familia | Revisión y cambio | Comprobación actual | Evidencia |
| --- | --- | --- | --- |
| `/work-logs` · Registrar | Inicio directo sin actividad, territorio/equipo, jornada activa, evidencias y acciones persistentes | Componentes; inicio simultáneo, guardado, finalización y completado sintéticos; revisión visual móvil/tablet/escritorio | `chromium-registro-*`, `chromium-jornada-activa-*`, `jornada-activa-*` |
| `/work-logs` · Historial/detalle | Toolbar, filtros, tabla/lista, cursor, evidencia, PDF y retorno | Componentes y recorrido completo en ambos motores | `chromium-historial-*`, `historial-*`, `detalle-registro-*`, `descarga-*` |
| `/calendar` | Agenda/Mes/Semana/Técnicos, ancho útil, controles y navegación temporal | Las cuatro vistas a 390/820/1440; toolbar a 768/820/1024/1280; filtros y retorno | `calendar-*`, `chromium-agenda-*` |
| Actividades · crear/editar/detalle | Formulario sin contenedor interior de ancho duplicado; tabs coherentes, comentarios y cronología | Crear, editar, cancelar y recurrencia; borrador/descarte/errores en componentes; lectura de detalle y pestañas en navegador | `activity-*`, `chromium-nueva-actividad-*` |
| `/team` · directorio/perfil/acceso | Ancho operativo, búsqueda/filtro/orden/paginación, roles y alcances sin cambios de contrato | Directorio de cientos de fixtures, abrir/cerrar conservando consulta; asignación/revocación, DENY y pérdida de acceso | `team-*`, `chromium-equipo-*` |
| `/settings` · Territorios/equipos | Jerarquía en dos columnas de escritorio; formularios compactos y errores junto al campo | Crear/eliminar país; crear/editar/eliminar equipo; cancelar/confirmar destrucción | `settings-Territorios-*`, `chromium-territorios-*`, `settings-country-validation-*` |
| `/settings` · Clientes/ubicaciones | Búsqueda nueva, filtro de estado, composición adaptable y errores | Crear/editar/desactivar cliente; crear/editar/desactivar ubicación; búsqueda y limpieza en componentes | `chromium-clientes-*`, `settings-ubicaciones-*`, `settings-customer-validation-*` |
| `/settings` · Roles/permisos | Categorías escaneables, estado textual, solo lectura y validación de rol | Crear rol, conceder/retirar permiso y comprobar 403 de su titular; GLOBAL/COUNTRY/TEAM/DENY | `chromium-roles-*`, `settings-Roles y permisos-*`, `settings-nuevo-rol-*` |
| `/login`, `/recover-password`, `/change-password`, `/access-pending` | Marca compartida, formulario abierto, labels y feedback existentes | Acceso/salida, recuperación sintética, rotación/reutilización/expiración, suspensión y acceso pendiente | `login-*`, `recover-password-*`, `change-password*`, `access-pending*` |
| Inbox, carga, vacío, error, 404 | Primitivas existentes y nueva coherencia de marca/tabs; no se añade lógica de notificación | Componentes, integración inbox de dos usuarios, escenarios de teclado y Axe | `notificaciones-*`, `not-a-real-page-*`, registros de pruebas |
| `/`, `/dashboard`, `/activities`, acceso profundo de actividad | Aliases protegidos conservados; sin páginas duplicadas | Deep link, autenticación y rechazo tras revocación en Playwright | `integral-e2e-final.log` |
| `/e2e-action-probe` | Superficie técnica protegida; no es una página del producto | No se añade a navegación ni se rediseña | Sin cobertura visual de producto |

Los formularios inspeccionados incluyen actividad/recurrencia, registro y evidencias, filtros de historial, identidad/rol/alcance/overrides/estado/credenciales de usuario, país/equipo/cliente/ubicación/rol y sus confirmaciones, login/recuperación/cambio de contraseña. Se preservaron los que ya resolvían correctamente la interacción; no se reescribieron solo para producir cambios.

### Resultados de esta versión

- **Vitest: 506 aprobadas, 11 omitidas opt-in.** Las omitidas se ejecutaron por separado: ocho de MariaDB/inbox, una de concurrencia de asignaciones, una de historial compartido y una de bcrypt, todas aprobadas en aislamiento. No se cuentan las omitidas como PASS de la suite general.
- **Playwright: 36/36**, 18 Chromium y 18 WebKit. Incluye nuevas comprobaciones de ancho útil de las cuatro páginas a partir de 1280 px, errores visibles/foco en los formularios de país/cliente y los recorridos funcionales existentes. Las operaciones se restringieron al esquema con marcador sintético, S3 compatible local y correo falso.
- **TypeScript, ESLint, Prisma validate/generate, build y `git diff --check`: correctos.** `next-env.d.ts` conserva exactamente su contenido previo. No se incorporan dependencias nuevas ni se modifican Server Actions, Prisma, APIs, permisos, flags, almacenamiento, PDF ni integración PHP en esta pasada.
- **Documentos: 11 pruebas aprobadas** con el HEIC externo sintético opt-in. Se volvieron a renderizar los PDF de dos JPEG originales de más de 6 MiB y el PDF descargado del recorrido con S3/correo. Se inspeccionaron las páginas. En esta ejecución, los dos originales sumaron 14.760.862 bytes; el PDF de prueba pesó 995.306 bytes y el render tardó 143 ms. RSS del proceso de prueba: 225.984.512 → 284.786.688 bytes; pico 278.112 KiB. No son métricas del runtime productivo.
- **Responsive:** 320, 360, 375, 390, 414, 430, 600, 767, 768, 820, 1023, 1024, 1279, 1280, 1440, 1728, 1920 y 2560 px. Oscuro a 320/390/820/1440/2560, capturas adicionales de composición claro/oscuro a 390/820/1440/2560 y formularios/detalles en los dos motores. El directorio WebKit final contenía 605 usuarios sintéticos; primera página 72 ms y búsqueda 11 ms en esta máquina.
- **Accesibilidad:** Axe sin infracciones en 32 escenarios seleccionados de claro/oscuro. La primera medición de contraste se inició durante la estabilización de CSS/tema; la sonda de estilos y la ejecución con fuentes, red y pintura estables se conservaron en los resultados. Se verificaron Escape, retorno de foco, foco del campo inválido y controles táctiles en escenarios concretos. Esto no certifica WCAG completo. No se repitió zoom nativo 200 % en esta pasada; su evidencia pertenece a la revisión anterior. El reflujo a 320 px sí se ejecutó de nuevo.

Los resultados iniciales con fallos se conservan junto a los finales: el código interno `all` se corrigió en la UI; se preservaron los nombres accesibles de Filtros; se corrigió el espacio de la descripción accesible de permisos. La expectativa de 120 rem se actualizó porque esa restricción se eliminó expresamente. La prueba nueva de errores de país se ejecutó fallando antes de implementar la validación y pasó después.

### Revisión visual y límites

La galería conserva capturas anteriores y actuales a tamaños equivalentes. El esquema sintético acumuló registros entre ejecuciones; no se presentan como una comparación exacta de píxeles o datos idénticos. Se revisaron las composiciones representativas de Registro, jornada activa, Historial tablet, cuatro vistas del calendario, formulario de actividad, Territorios, Clientes, Roles, perfiles, autenticación y PDF. Una captura transitoria del logo antes de decodificar no se utilizó como evidencia de un fallo persistente: se comprobó el recurso cargado y se repitieron las capturas principales esperando su decodificación.

El inicio independiente funciona dentro de Registro para cuentas y territorios autorizados de Calendar. Las identidades históricas conservan la protección de convivencia: no se ofrece un inicio nativo alternativo cuando la escritura compartida no está habilitada. No se resuelve exclusión distribuida PHP/Calendar desde la presentación. Sigue pendiente un mecanismo atómico utilizado por ambos sistemas y su validación productiva. No se activaron flags ni escrituras compartidas productivas.

HEIC/HEVC sigue dependiendo de un decoder que el binario previsto no incluye. El original mantiene su enlace privado autorizado y el PDF informa la limitación; no se declara conversión HEIC universal. Editar país sigue siendo una brecha de contrato, sin endpoint improvisado. No se comprobaron Safari físico, iPhone real, VoiceOver ni TalkBack. No hubo usuarios piloto humanos en esta pasada.

**Implementación local:** consolidada para las superficies revisadas. **Regresión aislada:** aprobada. **Aprobación visual del responsable:** pendiente. **Preparado para despliegue:** no autorizado; requiere revisión visual y condiciones operativas. **Convivencia productiva validada:** no. No se realizó push ni deploy.

### Estado Git de la pasada integral

Código y pruebas consolidados en `ac50901` (`feat(ui): unify adaptive workspaces and catalog form feedback`), sobre `bbc986e`, en `codex/registro-tarea-uiux-mobile-first`. La documentación de esta revisión se conserva en un commit local posterior. Los artefactos, imágenes, PDF y logs permanecen en `../revision-final-ux`, fuera del repositorio. La comprobación adicional de jornada activa creó y canceló una jornada exclusivamente del administrador sintético, con motivo auditado; no se dejó abierta. No hay cambios en `next-env.d.ts`, dependencias, backend, Prisma, credenciales ni configuración de publicación.
