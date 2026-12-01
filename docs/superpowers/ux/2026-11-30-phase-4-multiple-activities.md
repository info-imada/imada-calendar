# Fase 4. Múltiples actividades por jornada

## Modelo y alcance

Una jornada conserva su identidad, inicio, finalización, territorio, propietario y estado. Cada trabajo registrado es una fila existente del modelo `Activity`, con cliente, referencia, tipo, prioridad, estado y descripción propios. `Activity.journeyId` permite que una jornada nativa tenga varios trabajos registrados. Una actividad tiene un solo destino para este vínculo. El ID de un borrador se conserva al reintentar el alta. Un reintento tras guardar devuelve la misma actividad y no repite la auditoría.

`WorkLog.activityId` sigue identificando una actividad de Calendario vinculada al iniciar la jornada. Su sincronización de estado y sus reglas de desvinculación se conservan. La vista agrega ambos tipos de relación sin duplicar la jornada. Los trabajos registrados directamente se crean con el estado existente `COMPLETED` y el técnico y territorio de la jornada. La ventana del evento va del inicio registrado al instante de captura. No constituye una medición de la duración individual. La operación no habilita programación en nombre de otro usuario.

## Autorización e integridad

El editor exige sesión, propiedad de la jornada, permiso territorial y permisos efectivos de lectura y edición de actividades y actualización de jornada. Una denegación explícita de creación impide registrar un trabajo. El servidor fija el técnico y el territorio. La edición no dispone de una operación de reasignación. El formulario de Calendario tampoco permite mover de territorio o reasignar un trabajo ya registrado en una jornada. Las acciones de alta, edición y confirmación de evidencia toman el mismo bloqueo de jornada que usa la finalización. Las referencias de catálogos se verifican antes de guardar.

Cada archivo de un trabajo se enlaza al trabajo y a su jornada. La reserva requiere ambos identificadores, y la confirmación comprueba tamaño, tipo y presencia del objeto privado. La ruta de descarga verifica que el archivo pertenezca a esa jornada y requiere acceso a la actividad. Las reservas sin confirmación no se muestran ni se incrustan. El límite de cinco se aplica por actividad registrada. Las evidencias generales y las de la actividad vinculada al inicio conservan su flujo previo a esta fase.

Una jornada independiente con trabajos completados puede cerrarse con los datos registrados por actividad. Las jornadas sin trabajos registrados y las iniciadas con un vínculo preexistente conservan los campos requeridos de la jornada. Historial muestra una fila, permite buscar títulos, referencias y descripciones de las actividades visibles y conserva la paginación por cursor. El PDF y la instantánea de correo incluyen la relación y el grupo de evidencias de cada actividad. Se conservan los límites de transformación de imágenes y los enlaces privados.

## Migración y convivencia

`20261130160000_work_log_activities` agrega dos columnas nulas, índices y claves externas únicamente en tablas Calendar. El histórico no necesita backfill. El registro que ya estaba vinculado por `WorkLog.activityId` se sigue leyendo en esa columna. Las tablas Laravel y la tabla puente histórica conservan su contrato. Las filas nativas de origen importado quedan fuera de la operación nueva.

Prisma aplicó la migración en `imada_qa_disposable` y confirmó que no quedaban migraciones pendientes en la repetición. Para producción hace falta restaurar una copia representativa y medir ALTER TABLE antes de autorizar un cambio. Se conserva el bloqueo de escrituras históricas. El [procedimiento de transferencia](2026-11-30-historical-transfer-runbook.md) y el [checklist de preproducción](2026-11-30-production-preflight.md) detallan los pasos pendientes.

## Seguimiento de navegación RSC

La traza anterior mostraba un fallback al entrar a Historial en WebKit. El recorrido consultaba el estado persistido y forzaba `page.goto` antes de esperar la respuesta visual de completado, mientras la acción ejecutaba `router.refresh()` en Calendario. La repetición usa «Ver registro completado». Se comprobó `performance.timeOrigin` antes y después del enlace, con el mismo documento en Chromium y WebKit. La repetición dirigida de los dos recorridos no registró el aviso.

El detalle al cambiar solo los parámetros de `/work-logs` utiliza el estado de pestaña sincronizado con el registro solicitado. Esto conserva el acceso desde una jornada activa que se completa en la misma pantalla.

## Entorno y datos

`localhost:3000/login` responde con el proceso de desarrollo original. Su configuración de base y almacenamiento no corresponde a los contenedores de QA. Se conserva ese proceso y la configuración original. La prueba autenticada y las migraciones de esta fase utilizaron exclusivamente el candidato compilado en `127.0.0.1:39261`, MariaDB y S3Mock en loopback, y correo temporal en memoria. No se aplicó DDL a la conexión original.

El ensayo de transferencia comprobó un manifiesto sintético y su digest sin ejecutar la aplicación real. Las integraciones existentes comprueban transferencia y recuperación sintéticas.

## Evidencias y estado

La auditoría previa sirve de [base visual](../../../../revision-e2e-2026-11-30/index.html). Las capturas, PDF y trazas de la fase se conservan fuera de Git. El HEAD de partida es `d81e219feea86ff7454b01e9e3eadd47306fec0d` en `codex/imada-refinamiento-definitivo`. El candidato conserva el worktree previo.

Ver [informe final de regresión](2026-11-30-phase-4-regression.md).

Axe encontró durante la revisión dos sentinelas de foco sin nombre accesible en el Sheet de detalle de WebKit. Se reutilizó el etiquetado existente de IMADA en el componente compartido `SheetContent`, conservando su funcionamiento original. También se retiró el resumen sin contenido del PDF y del detalle cuando toda la información se registró por actividad. La galería incluye la revisión de las 16 superficies de la fase anterior y las comparativas de esta fase.
