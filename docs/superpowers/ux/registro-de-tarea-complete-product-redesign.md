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
