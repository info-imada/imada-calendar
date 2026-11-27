# Matriz de cobertura

|Ruta|Vista/estado|Componente|Hallazgo|Cambio|Fase|Test|Evidencia|Estado|
|---|---|---|---|---|---|---|---|---|
|Global|Móvil/tablet/escritorio|AppShell|Umbrales divergentes|Navegación adaptativa|2|app-shell RTL|Pendiente|En curso|
|/calendar|Agenda/Mes/Semana/Técnicos|CalendarWorkspace, AgendaView|Densidad y contexto|Agenda táctil y rejilla desktop|3|calendar/agenda RTL|Pendiente|En curso|
|/calendar|Crear/editar/detalle/cancelar/recurrencia|ActivityFormPanel, ActivityDetailPanel|Jerarquía y formularios|Secciones y acciones contextuales|3|activity RTL|Pendiente|En curso|
|/work-logs|Registrar/vacío/activo/read-only|WorkLogForm|Acción siguiente poco clara|Jornada prioritaria|4|work-log RTL|Pendiente|En curso|
|/work-logs|Historial/filtros/detalle/PDF|WorkLogHistory, WorkLogDetail|Resumen duplicado|Lista/table y galería|4|history/detail RTL|Pendiente|En curso|
|/team|Listado/crear/usuario/roles/scopes/DENY|TeamWorkspace, ManagedUserSheet|Scopes repetidos|Identidad y acceso legibles|5|team RTL|Pendiente|En curso|
|/settings|Territorios/equipos/clientes/ubicaciones/roles|AdministrationPage|Contenedores y permisos repetitivos|Jerarquía y matriz semántica|5|administration RTL|Pendiente|En curso|
|/login|Inicial/error/activación|LoginForm, AuthFrame|Identidad y jerarquía|Acceso compacto táctil|6|login RTL|Pendiente|Pendiente|
|/recover-password|Formulario/feedback|PasswordRecoveryForm|Coherencia|AuthFrame compartido|6|recovery RTL|Pendiente|Pendiente|
|/change-password|Obligatorio/error|ChangePasswordForm|Coherencia|AuthFrame compartido|6|password RTL|Pendiente|Pendiente|
|/access-pending|Acceso limitado|AuthFrame|Estado explícito|Guía y salida|6|auth-pages RTL|Pendiente|Pendiente|
|404|Ruta inexistente|NotFound|Fallback genérico|Recuperación con enlaces|6|RTL/Playwright|Pendiente|Pendiente|
|Global|Carga/error/vacío/confirmación|Product states|Coherencia|Patrones compartidos|1/6|product RTL|Pendiente|En curso|
|Global|Notificaciones/carga/error/leída|NotificationInbox|Legibilidad/contexto|Jerarquía y links existentes seguros|6|inbox RTL|Pendiente|Pendiente|
|/, /dashboard, /activities|Aliases|Redirecciones existentes|No son páginas independientes|Preservar contratos|7|Playwright|Pendiente|Sin cambios previstos|
|/activities/[id]|Deep link autorizado|Route handler|Contrato servidor|Sin rediseño|7|Playwright aislado|Pendiente|Sin cambios previstos|
|/api/*|PDF/adjuntos/exportación/notificaciones/auth|Contratos existentes|Fuera de presentación|Verificación indirecta|7|Suites existentes|Pendiente|Sin cambios previstos|
|/e2e-action-probe|Superficie técnica protegida|ActionProbe|No visible en producto|Excluido del rediseño|7|Suites existentes|Pendiente|Excluido|

## Cierre de composición integral

| Ruta → superficie | Problema corregido | Componente | Prueba | Evidencia y estado |
| --- | --- | --- | --- | --- |
| Todas las páginas operativas | Máximos de ancho encadenados | AppShell, PageHeader y PageContainer consumidores | Playwright, 18 anchos, ambos motores; aserción de ancho útil | Galería `revision-final-ux`, verificado |
| Registro → inicio y jornada activa | Bloque estrecho y datos/acción poco relacionados | WorkLogForm | Componentes y lifecycle aislado; capturas adicionales de jornada activa | `chromium-registro-*`, `chromium-jornada-activa-*`, verificado con límites de convivencia conservados |
| Historial → herramientas | Filtros de escritorio expandían la toolbar | WorkLogFilters/History | Cursor/exportación en componentes; navegador y capturas tablet | `chromium-historial-*`, verificado |
| Administración → catálogos | Búsqueda ausente, relaciones y ancho insuficientes | AdministrationPage | CRUD sintético; búsqueda por ubicación/código y estado | `chromium-clientes-*`, `chromium-territorios-*`, verificado |
| Administración → formularios | Errores genéricos sin campo de corrección | Esquemas existentes + validación local | RED/GREEN de país; error/foco de país y cliente en Chromium/WebKit | `settings-*-validation-*`, verificado |
| Administración → roles | Columna demasiado larga y estado repetido | PermissionMatrix | Componentes; conceder/revocar y 403 efectivo en navegador | `chromium-roles-*`, verificado |
| Acceso y navegación | Placa de marca duplicada y borde adicional | BrandMark, AuthFrame, Tabs | Componentes, accesos y revisión visual | Capturas de acceso y principales, verificado |

La cobertura completa, las limitaciones y los resultados finales de esta revisión están en `registro-de-tarea-complete-product-redesign.md`. Las capturas anteriores y actuales usan el esquema sintético; sus conteos pueden diferir por nuevos escenarios acumulados.
