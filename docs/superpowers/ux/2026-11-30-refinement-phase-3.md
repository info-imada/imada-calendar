# Registro de Tarea IMADA · Fase 3

Se continuó en `codex/imada-refinamiento-definitivo`, HEAD `d81e219feea86ff7454b01e9e3eadd47306fec0d`, sobre los 80 archivos versionados modificados y los 22 archivos nuevos de la fase 2. La renovación usa los componentes ShadCN/Base UI y los tokens de IMADA que ya estaban instalados.

## Cambios por superficie

| Superficie | Cambio |
| --- | --- |
| Navegación | Sidebar reducido de 240 a 208 px, grupos Operación y Gestión y acceso a seguridad en modo expandido, rail y dock. En móvil, la cabecera deja espacio para las acciones y se elimina el segundo acceso rápido a Registrar dentro de su propia ruta. |
| Registro | Composición de inicio con territorio y actividad opcional, ayudas vinculadas al CTA, columna móvil y dos campos en tablet. La jornada activa prioriza estado y cronómetro. La disponibilidad histórica se comunica en contexto. |
| Historial | Clientes, referencias y técnicos largos se muestran completos en la lista compacta. Duraciones tabulares y encabezados legibles en escritorio. Si el archivo histórico de una cuenta de IMADA no responde, la pantalla conserva los registros locales e informa la disponibilidad parcial. |
| Calendario | Agenda consulta y pagina coincidencias en servidor a partir de la búsqueda. Mes, Semana y Técnicos cargan las fechas visibles. El calendario abre en la fecha actual y los estados de error permiten reintentar. Comparar horarios distingue coincidencias entre intervalos sin inferir conflictos por color. Se conservan Enter, Espacio, Escape y el retorno del foco. |
| Equipo | Mayor jerarquía para el total, correos y nombres largos en móvil, distribución de columnas y edición en panel con agrupación por identidad y acceso. Se conservan scopes, paginación y confirmaciones. |
| Administración | Filas de Clientes con acciones y ubicaciones en una jerarquía que cambia con el ancho. La matriz de un rol permite mostrar todos, permitidos o no permitidos. Se mantienen los grupos de permisos y la confirmación antes de cambiar un rol. |
| Notificaciones | Ajuste del tamaño de lectura, contraste de no leídas y separación de filas, con sus dos paginadores y navegación al recurso. |
| Login, cuenta pendiente, activación, recuperación y cambio | Marco único, encabezado alineado con el formulario y controles táctiles. Una cuenta transferida usa el mismo ciclo de credenciales de IMADA que una cuenta nativa. |

Se revisaron `layout/mobile-primary-nav.tsx`, `shared/mobile-form-surface.tsx` y `shared/page-summary.tsx` del checkout de Revvio. Se adaptaron la separación de módulos y utilidades, los objetivos táctiles y la prioridad de contenido por dispositivo a las primitivas existentes de IMADA. Los componentes de Radix, animación y dominio de Revvio quedaron en su propio proyecto.

## Independencia y compatibilidad histórica

| Operación | Cuenta nativa o transferida | Cuenta histórica pendiente |
| --- | --- | --- |
| Login, sesión y cambio de credencial | Credencial IMADA y sesión ligada a la versión local. Cambiar o restablecer revoca la sesión anterior. | Validación de credenciales PHP mantenida para convivencia. Escritura de contraseña histórica condicionada por su contrato previo. |
| Recuperación e invitación | Proveedor de correo existente. Token de un solo uso, digest, expiración, límite de emisión y respuesta pública genérica. La transferencia invalida las recuperaciones anteriores. | Se mantiene la compatibilidad de recuperación si el contrato histórico está habilitado. |
| Registro de jornada | `calendar_work_logs`, permisos territoriales y exclusión local. Una actividad con registro compartido previo sigue ocupada. | Las altas compartidas siguen condicionadas por el flag actual. El flujo de alta independiente sigue bloqueado mientras exista capacidad de operar en PHP. |
| Historial, adjuntos y PDF | Lector histórico conservado por vínculo con la misma identidad y descarga sujeta a las reglas previas. | Datos y referencias de origen conservados. |
| Administración y tickets de transición | La administración puede iniciar el reset propio de una cuenta transferida. El enlace histórico se conserva como clave de lectura. | La autoridad de credencial, apertura de sesiones y aprovisionamiento siguen gobernados por la política de coexistencia. |

La migración `20261130150000_add_imada_migrated_authority` agrega un valor al enum de `calendar_users` y conserva los existentes. Se aplicó únicamente a `imada_qa_disposable`. La herramienta `tools/credential-authority/transfer-historical.ts` trabaja una cuenta por manifiesto revisado, con digest, esquema exacto, operador y revisor. En modo de validación verifica el manifiesto sin conectarse. La aplicación transaccional requiere una decisión operativa explícita posteriormente.

El manifiesto contiene `schema`, `userId`, `expectedEmail`, `legacyUserId`, `retirementReference`, `operator` y `reviewer`. Para ensayar el manifiesto se ejecuta `pnpm exec tsx tools/credential-authority/transfer-historical.ts --manifest <archivo> --sha256 <digest>` con `CALENDAR_TRANSFER_DATABASE_URL` apuntando al esquema revisado. La ejecución se limita a un usuario y requiere `--apply` y `CALENDAR_TRANSFER_APPLY=YES`. El candidato local deja los cambios de cuentas reales pendientes de un corte coordinado.

Antes de transferir, el operador responsable de PHP debe retirar el acceso, revocar las sesiones y cerrar cualquier jornada en curso. El identificador, el correo y el enlace deben corresponder al mismo usuario, y la cuenta debe disponer de una asignación vigente de IMADA. La transacción comprueba la inactividad y ausencia de jornada histórica en la base compartida, emite una credencial aleatoria que se descarta, invalida la recuperación anterior y registra referencias de auditoría sin secretos. El usuario inicia su recuperación desde IMADA. El historial, las asignaciones y los adjuntos permanecen en sus relaciones existentes.

Volver a habilitar PHP para una identidad transferida requiere un cambio coordinado y reversión revisada de autoridad. Una comprobación entre dos aplicaciones independientes no ofrece exclusión atómica si PHP vuelve a aceptar escrituras. El alcance local de esta fase habilita la transferencia y demuestra el recorrido con datos sintéticos. La independencia de las cuentas reales queda condicionada a completar esa retirada y transferencia en el entorno correspondiente.

La consulta de archivo sigue usando `CONTROL_HORARIO_DATABASE_URL`, `LEGACY_DATABASE_URL` o la conexión compartida. `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED` y `CONTROL_HORARIO_PASSWORD_WRITE_CONTRACT` gobiernan exclusivamente la convivencia. `CONTROL_HORARIO_COMPLETION_EMAIL_OWNER` conserva la propiedad previa del correo histórico. Una cuenta transferida usa vínculo histórico solo para identificar sus registros y evidencias, incluida la lectura tras desactivar el usuario PHP. El PDF de una jornada IMADA excluye la consulta del archivo histórico.

## Búsqueda y periodos

Agenda combina texto, técnico, cliente, país, estado, prioridad, fechas y filtros rápidos en el servidor. Se aplican los permisos y los overrides DENY antes del conteo y de la paginación. Las coincidencias se ordenan de forma estable y se devuelven en páginas de veinte tanto en Lista como en Por estado. La vista inicial sin búsqueda conserva la ventana operativa anterior. El detalle por enlace valida el alcance del registro. Calendario consulta rangos acotados de hasta seis semanas y conserva eventos que cruzan sus límites.

La consulta reutiliza el contexto de permisos por solicitud para los registros serializados. Los datos de permisos y las credenciales nunca se envían al navegador.

## Evidencia del corte y de la experiencia

- Un usuario sintético con cuenta PHP inactiva recuperó el acceso por correo local, utilizó la credencial nueva, consultó su historial, descargó su PDF y su adjunto privado, e inició una jornada independiente. Playwright comprobó que la tabla histórica conservó su única jornada original.
- En una instancia con la conexión del archivo deliberadamente inaccesible se comprobaron login, acceso al formulario de contraseña, inicio de jornada y aviso de historial parcial. Ambas instancias usaron MariaDB descartable y servicios de prueba en loopback.
- Con una actividad anterior a los 250 registros iniciales se comprobó búsqueda en Agenda, apertura y retorno del foco, visualización en Mes y acceso por el alias. Otra prueba mostró páginas de 20 y 2 resultados con un registro excluido por DENY territorial.
- El proveedor del calendario dibujaba el control «+ más» con 17 px de alto en escritorio. Se amplió su área interactiva y se comprobó con el escaneo WCAG 2.2. Los dos escenarios históricos incluyen cierre de sesión desde el aviso de migración.
- La primera pasada de Playwright detectó selectores ambiguos en representaciones duplicadas por breakpoint y un recuento de correo que incluía el nuevo recorrido de transferencia. Los selectores se limitaron al control visible y la prueba de correo conservó su verificación por destinatario sintético.

## Regresión y estado de entrega

| Verificación | Resultado |
| --- | --- |
| Vitest | 555 aprobadas y 15 omitidas por configuración. Las 15 se ejecutaron por separado en aislamiento y aprobaron, incluidas transferencia, recuperación, concurrencia de asignaciones, inbox, historial compartido y bcrypt. |
| Playwright final | 56 aprobadas, 28 en Chromium y 28 en WebKit, con correo y almacenamiento sintéticos. |
| Accesibilidad | 116 escenarios Axe sin infracciones detectadas, con perfiles A/AA que incluyen WCAG 2.2. Se verificaron activación por teclado, Escape, foco y cierre de sesión desde el aviso histórico. En ambos motores, «+ más» de Mes midió 62 × 24 px y abrió el desbordamiento con Enter. |
| Responsive | 18 anchos de 320 a 2560 px en la matriz principal, tema oscuro en anchos representativos y alturas reducidas. Cero errores de JavaScript registrados por la última matriz. |
| Código y datos | TypeScript, ESLint, Prisma validate, build con Node 22.23.5 y `git diff --check` completados. El manifiesto sintético válido pasó la comprobación y el digest alterado fue rechazado. |

La [galería local](../../../../revision-tercera-fase-2026-11-30/index.html) contiene 464 capturas y ocho comparativas de la fase 2 y 3, estados móviles, tablet y escritorio, resultados Axe y PDFs sintéticos. Las comparativas usan fixtures equivalentes por escenario y pueden tener identificadores distintos. Quedan pendientes la revisión con dispositivos físicos y lectores de pantalla reales, y el corte coordinado de cuentas reales.

El HEAD continúa en `d81e219feea86ff7454b01e9e3eadd47306fec0d`, en `codex/imada-refinamiento-definitivo`. El worktree conserva el trabajo acumulado, con 89 archivos versionados modificados y 27 nuevos. El índice está vacío. La migración, pruebas de escritura y entrega de correos se limitaron al entorno sintético. Todo el candidato permanece local.
