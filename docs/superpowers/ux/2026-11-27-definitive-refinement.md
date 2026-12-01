# Registro de Tarea IMADA · Revisión definitiva local

La rama local `codex/imada-refinamiento-definitivo` deriva de `d81e219feea86ff7454b01e9e3eadd47306fec0d` y conserva los cambios pendientes con los que empezó la pasada. El candidato y la documentación están en el worktree. La galería reside fuera del repositorio en `../revision-definitiva-2026-11-27/index.html` respecto a su raíz.

Se reutilizaron las primitivas Base UI y los componentes de producto. La composición de filtros se contrastó con `mobile-filters-drawer.tsx` de Revvio, incluidos scroll propio, encabezado corto y área segura. La lista de resultados usa la presentación dual del paginador y mantiene una única consulta por colección.

## Inventario de superficies

| Ruta | Superficie y componente | Problema y corrección | Prueba y evidencia |
| --- | --- | --- | --- |
| `/work-logs` | Inicio y registro rápido · `WorkLogForm` | Inicio directo por territorio para personas autorizadas. Actividad opcional, ayuda mínima y acción inmediata. El estado histórico distingue el bloqueo de permisos y enlaza al portal documentado. | Jornada independiente y vinculada, guardado, finalización y completado en los recorridos con datos aislados. Segunda instancia local con escrituras deshabilitadas y prueba de historial disponible. |
| `/work-logs` | Jornada activa, adjuntos, detalle y PDF · `WorkLogForm`, `WorkLogDetail` | Se conservan el cronómetro y las operaciones existentes. La jornada compartida de solo lectura enlaza a Control Horario. Descarga asincrónica y acceso a evidencias conservados. | PDF descargado y adjunto del correo en la galería. Playwright conserva la página, verifica los dos canales y deniega un usuario ajeno. |
| `/work-logs?tab=history` | Historial, búsqueda y filtros · `WorkLogHistory` y `WorkLogFilters` | Veinte filas por consulta, cursores, rango visible, dos paginadores, retorno al inicio de resultados y pestaña persistente en URL. El buscador espera la hidratación para conservar el primer Enter. | Fixture de 22 filas, avance inferior, retroceso superior, recarga, filtros y capturas en escritorio. |
| `/calendar` | Agenda y filtros · `AgendaView` y `FilterBar` | Controles de presentación independientes. Filtros agrupados en popover o drawer, reinicio visible al estar activos, búsqueda conservada. | Capturas de Agenda y sus filtros en claro/oscuro. Selección de país, reinicio, Escape y cierre táctil. |
| `/calendar` | Mes, Semana, Técnicos · `CalendarWorkspace` | Navegación temporal y flexibilidad de filtros. Técnicos comparte una agenda diaria agrupada con el diseño compacto y evita columnas vacías. En Semana se conserva la selección de intervalos en escritorio. | Las cuatro vistas, fecha, búsqueda, filtros y formularios en móvil, tablet y escritorio. |
| `/calendar?activityId=…` y `/activities/*` | Nueva actividad, edición, detalle, recurrencia, comentarios y cronología | El resumen acotado del calendario ya no impide abrir un enlace autorizado anterior a la ventana. La consulta puntual conserva controles territoriales y permisos efectivos. | Regresión con una actividad fuera de las 250 de la vista general. Alta, edición, cancelación, recurrencia, enlace profundo y revocación efectiva. |
| `/team` | Directorio, alta, perfil, roles, permisos · `TeamWorkspace` | Búsqueda y orden desde URL, veinte personas del ámbito autorizado por página y paginadores sincronizados. Se conservan perfil, contexto, invitaciones y confirmaciones. | Directorio sintético de más de 520 personas, paginación superior e inferior, buscar, filtrar, ordenar, regresar del perfil y revocar permisos. |
| `/settings` | Países, equipos, clientes, ubicaciones, roles · `AdministrationPage` | Clientes con consulta real de veinte y popover/drawer compartido. Páginas locales para territorios y equipos cuando crecen. Ubicaciones conservan su paginación por cliente y roles la selección de matriz. | Casos sintéticos para altas, ediciones, confirmaciones, catálogos y dos páginas de clientes. Diálogos y errores inline en la galería. |
| `/login`, `/recover-password`, `/change-password`, `/access-pending` | Autenticación · `AuthFrame` | Una composición sin card para todos los flujos. Recuperación directa, botón Enviar enlace y portal histórico cuando la operación local está deshabilitada. | Capturas antes/después, credenciales correctas e incorrectas, sesión revocada, activación de un solo uso, CID y recuperación nativa/histórica. |
| Shell, 404, estados de carga y bandeja | `AppShell`, `BrandMark`, `NotificationInbox` | Logo único en la cabecera de sidebar y rail. Tooltips Base UI con nombres accesibles independientes. Se preservan Sonner, el foco en overlays, skeletons y estados restringidos. | Hover, teclado, Escape, retorno de foco, dos paginadores de inbox, ancho reducido y 404. |

## Límites de alcance

- Agenda pagina la ventana cargada por Calendario, de hasta 250 actividades, más una consulta puntual para un enlace autorizado. No calcula un total histórico fuera de esa ventana. Las vistas temporales mantienen los límites actuales del modelo.
- Clientes y Equipo consultan en servidor. Ubicaciones, comentarios, cronologías y catálogos pequeños de selección paginan localmente sobre los datos ya cargados por entidad. El conteo ordena según la colación MariaDB con identificador estable como desempate.
- Las capturas comparativas anteriores proceden de la revisión previa. Las cuentas y nombres sintéticos pueden variar. No se validaron VoiceOver, Safari físico, ni un dispositivo con teclado virtual físico. El reflujo 200 %/400 % usa anchos CSS equivalentes.
- Las operaciones de escritura y correos de prueba se ejecutaron en MariaDB, almacenamiento y proveedor sintéticos. No se activaron escrituras compartidas en producción y los tests no demuestran exclusión atómica contra el portal PHP desplegado.
- Sin cambios de esquema, migraciones, configuración Vercel, push, merge o despliegue. El archivo generado `next-env.d.ts` conserva su contenido inicial.

## Verificación del candidato

| Comprobación | Resultado |
| --- | --- |
| Vitest | 551 aprobadas. 14 omitidas por depender de opt-ins. |
| Opt-ins | 14 casos separados aprobados en MariaDB sintética, incluidos recuperación, permisos, inbox, historial compartido y bcrypt Laravel/Node. |
| Anchos y temas | Chromium y WebKit de 320 a 2560 px, alturas reducidas, claro y oscuro. Seis rutas comprobadas además con reflujo equivalente a 200 % y 400 %. |
| Convivencia | En ambos motores y con escrituras deshabilitadas se ejercitó la cuenta histórica sin jornada, la jornada compartida activa y el cambio de contraseña gestionado externamente. El cronómetro de solo lectura evita mostrar un reinicio que la persona no puede usar. |
| Axe | Superficies principales, overlays de filtros y variantes de lista diaria. Revisión adicional específica de las cuadrículas de Mes y Semana. |
| Build y estáticas | Build de producción Node 22.23.5, TypeScript, ESLint, Prisma validate y `git diff --check`. |

La auditoría de accesibilidad de las cuadrículas de React Big Calendar detectó estructura ARIA incompleta en encabezados y filas. Se conservó la cuadrícula para navegación por intervalos y se habilitó la lista diaria con controles semánticos en escritorio. La alternativa pasó las comprobaciones Axe en claro y oscuro. No se declara una certificación WCAG para las cuadrículas. El tooltip de Notificaciones se comprobó visualmente y el control conserva su nombre independiente, según la [guía de Base UI](https://base-ui.com/react/components/tooltip#usage-guidelines).

Las primeras ejecuciones encontraron que un enlace autorizado fuera de la ventana podía perder su actividad y que WebKit podía mostrar el texto de búsqueda de Historial antes de que React aceptara el primer envío. Ambos casos quedaron cubiertos por la regresión de navegador. La prueba de tooltip comprueba el popup visual y el nombre del botón por separado.

Archivos centrales de esta pasada: `src/app/(app)/team/page.tsx`, `src/app/(app)/settings/page.tsx`, `src/features/work-logs/work-log-history.tsx`, `src/components/product/collection-pagination.tsx`, `src/components/product/page.tsx`, `src/features/calendar/calendar-workspace.tsx`, `src/features/agenda/agenda-view.tsx`, `src/features/authentication/auth-frame.tsx` y `src/components/layout/app-shell.tsx`. Las nuevas pruebas de interfaz y alcance están en `e2e/specs/uiux-responsive.spec.ts`.
