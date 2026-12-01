# Registro de Tarea IMADA · Segunda fase

Se retomó `codex/imada-refinamiento-definitivo` en `d81e219feea86ff7454b01e9e3eadd47306fec0d`, con 74 archivos versionados modificados y los archivos nuevos de las pasadas anteriores. El informe y la galería del 27 de noviembre se conservaron como referencia. Se mantuvieron la composición sin card de autenticación, los contratos de credenciales y sesiones, los controles de convivencia, los filtros compartidos, y la paginación ya implementada en Historial, Equipo, Clientes y Notificaciones.

## Accesibilidad de Calendario

React Big Calendar 1.20.0 emitía `rowgroup` y `row` en `DateContentRow` aunque sus hijos son contenedores de posición, eventos y botones de desbordamiento. En Mes también declaraba una tabla que incluía esos hijos. En Semana reaprovechaba encabezados de columna sin el padre de fila requerido. Además, los eventos mensuales no participaban en la tabulación y los eventos temporales no activaban su callback de selección con Enter o Espacio.

El parche versionado de pnpm corrige los puntos de renderizado de las dos entradas que usa el proyecto, CommonJS y ESM. Los contenedores visuales conservan su presentación y dejan de anunciar una tabla incompleta. Los eventos son controles con foco y activación de teclado, identificables por título, fecha y horario. Los botones de fecha del mes tienen un nombre completo en español. Se mantienen las cuadrículas visuales, el avance temporal, selección de intervalos con puntero y el formulario de creación para operar con teclado. La alternativa «Lista diaria» sigue disponible. La agenda de Técnicos conserva grupos por persona y añade «Comparar horarios» para ver juntos los tramos del día, incluidas las coincidencias.

## Inventario de colecciones y formularios

| Superficie | Carga, alcance y estado revisado |
| --- | --- |
| Registrar y jornada activa | Inicio por territorio con vínculo opcional, ejecución desde el mismo módulo, borrador, terminar, completar, evidencia y PDF. En coexistencia, el estado histórico dirige al portal y el historial conserva acceso de lectura. |
| Historial de jornadas | Veinte registros por ventana en el servidor, combinación de fuentes por cursor, dos controles sincronizados, búsqueda confirmada, filtros persistentes y retorno desde el detalle. |
| Agenda | Lista y tablero sobre la ventana operativa de hasta 250 actividades. Lista pagina localmente ese conjunto. El enlace puntual carga la actividad autorizada fuera de la ventana. La búsqueda general fuera de esa ventana sigue siendo una limitación del modelo. |
| Mes, Semana y Técnicos | Navegación temporal. Sin una paginación de filas que corte los eventos del período. Filtros secundarios en popover o drawer. |
| Actividades y formularios | Creación, edición, recurrencia y estado con los controles existentes. Comentarios e historial interno consultan veinte registros en servidor cuando se abre su pestaña. Lectura de la actividad y de auditoría comprobadas en cada consulta. Se preservan los dos paginadores, los skeletons iniciales y el reintento. |
| Equipo, perfiles, roles y alcances | Directorio de veinte por consulta, con autorización territorial, estado, búsqueda, orden y página. Roles y excepciones del perfil se mantienen como editores de un registro. |
| Clientes y ubicaciones | Veinte clientes por consulta. Cada cliente incluye un máximo de veinte ubicaciones y el total. Las páginas posteriores consultan solo ese cliente, con la autorización de Administración. Se mantienen creación, edición, cambio de estado y feedback. |
| Territorios y equipos | Paginación local de catálogos utilizados también para seleccionar entidades. El volumen y la autorización se revisaron sin fragmentar los selectores de reasignación. |
| Roles y permisos de Administración | Catálogo de roles como selector y matriz de un rol por vez, agrupada por categoría. Confirmaciones y validación del servidor se conservan. |
| Notificaciones | Paginación de servidor acotada al destinatario, consulta separada del contador, foco restaurado y Escape. Tooltip Base UI y nombre accesible independientes. |
| Login, recuperación, cambio, activación y acceso pendiente | Mantienen el marco común sin card. Estados inline de error y carga, enlaces de un solo uso y flujo de sesión sin recarga verificados por las pruebas de autenticación. |
| Shell, evidencia, carga y vacío | Sidebar con logo oficial, ayuda contextual con nombre de control independiente, navegación por roles y PDF sin abandonar la vista. Las evidencias de una jornada son una colección del registro, con las restricciones de adjuntos existentes. |

Archivos principales: `patches/react-big-calendar@1.20.0.patch`, `src/features/calendar/calendar-workspace.tsx`, `src/features/activities/activity-entries.tsx`, `src/lib/activities/read-model.ts`, `src/features/administration/administration-page.tsx`, `src/app/actions/administration.ts` y `src/app/(app)/settings/page.tsx`.

La auditoría visual de filtros conservó el patrón existente y la distinción entre vista y filtros. La investigación se concentró en los defectos pendientes, reusando en formularios las validaciones, Sonner, confirmaciones, estado pendiente y feedback inline que ya estaban implementados.

## Reproducción y verificación local

- La primera ejecución después de arrancar Docker encontró el bucket ausente en S3Mock. Se recreó exclusivamente `fixture` en el servidor aislado de loopback. Ambas pruebas de adjuntos, incluida la jornada compartida, se repitieron contra ese almacenamiento.
- Se comprobó una sesión nueva que entra con retorno a `/work-logs`, selecciona Panamá e inicia una jornada sin actividad. Chromium y WebKit verifican que el navegador no entra a Calendario y que existe exactamente una jornada activa sin vínculo. Una segunda instancia con escrituras históricas desactivadas verificó por separado que el acceso histórico ofrece el portal y el historial.
- Además de los escenarios de la suite, se ejercitó el cierre de filtros con Escape, Tab dentro del diálogo, retorno del foco y clic exterior en escritorio. En móvil se verificó el cierre explícito. WebKit expone los sentinelas del proveedor al lector como botones, por lo que los sentinelas internos reciben un nombre según su destino. Se conserva el control de foco de Base UI.
- En el formulario de recuperación por enlace, la instrucción para introducir el correo solo aparece desde la pantalla de solicitud. Se inspeccionaron en navegador también activación, acceso pendiente, recuperación, cambio de contraseña y sidebar colapsado.

## Resultados del candidato local

| Verificación | Resultado observado |
| --- | --- |
| Vitest general | 551 aprobadas y 14 omitidas por configuración. |
| Opt-in aislado para esas 14 pruebas | 12 de MariaDB, 1 de historial compartido y 1 de bcrypt aprobadas en sus ejecuciones respectivas. |
| Playwright | 52 aprobadas con build de producción local, 26 en Chromium y 26 en WebKit. Las pruebas incluyen acceso, recuperación, invitación, revocación, catálogos, adjuntos sintéticos y descarga de PDF, además del inicio independiente y las nuevas consultas paginadas. |
| Responsive | Las rutas operativas se comprobaron entre 320 y 2560 px en 18 anchos claros, con controles adicionales en oscuro, tablet y alturas reducidas. |
| Axe | 112 escenarios de UI y 4 del modo de convivencia de solo lectura, sin infracciones detectadas en los perfiles WCAG A/AA evaluados. El teclado, Escape, foco al cerrar y clic exterior se probaron también en navegador. |
| Herramientas de código | TypeScript, ESLint, `prisma validate`, `git diff --check` y build de producción con Node 22.23.5 completados. |

La [galería local](../../../../revision-segunda-fase-2026-11-30/index.html) contiene 454 capturas de QA, el PDF sintético, resultados Axe y comparativas de Mes, Semana y Técnicos. Algunas comparativas usan fixtures diferentes. Los dispositivos físicos y lectores de pantalla reales quedan pendientes. Las regresiones de escritura usaron MariaDB, almacenamiento y correo sintéticos.

La ventana de 250 actividades de Agenda sigue limitando la búsqueda general. Se verificó la apertura de actividades autorizadas desde un enlace directo fuera de esa ventana. Territorios y equipos conservan su paginación local por su uso compartido como catálogo de selección.

La rama continúa en `d81e219feea86ff7454b01e9e3eadd47306fec0d`. El worktree contiene esta fase y los cambios previos, con 80 archivos versionados modificados, 22 nuevos y el índice vacío. La revisión y la distribución de evidencias permanecen locales.
