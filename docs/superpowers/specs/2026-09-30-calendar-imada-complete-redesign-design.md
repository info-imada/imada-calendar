# Calendar / IMADA — Especificación de rediseño integral UI/UX

**Fecha:** 30/09/2026
**Fase:** 2 — especificación de diseño
**Estado:** propuesta completa para revisión y aprobación
**Dirección seleccionada:** Calendar-first workspace
**Implementación en esta fase:** ninguna

> Este documento convierte la auditoría UI/UX de Fase 1 y el cierre operativo de Fase 1B en una dirección de diseño concreta. No es todavía un plan de implementación. No modifica código de producto, base de datos, configuración, rutas, permisos ni integraciones.

## 1. Resumen ejecutivo

Calendar / IMADA debe sentirse como un único sistema operativo de trabajo, no como tres productos separados llamados Calendario, Actividades y Registro de tarea. La unidad mental será la **actividad operativa**: se planifica, se asigna, se abre, se ejecuta mediante un Registro de tarea y se consulta después con su evidencia, comentarios e historial.

La dirección adoptada es **Calendar-first workspace**:

- `/calendar` es el espacio operativo principal y conserva Agenda, Día, Semana, Mes y Técnicos.
- Agenda es la vista inicial y la forma más rápida de responder “qué debo atender ahora”.
- `/dashboard` permanece como resumen breve de hoy y próximos pasos, sin duplicar la agenda completa.
- `/activities` permanece como ruta compatible y entrada a la lista operativa de Calendar; no será un destino principal separado.
- `/activities/[activityId]` es el detalle contextual que conecta directamente con Registro de tarea.
- `/work-logs` separa con claridad la operación activa del historial.
- Equipo, Administración y Notificaciones completan el sistema sin convertirse en centros paralelos.

La propuesta consolida primitives existentes, reduce cards y filtros visibles, define un shell continuo para móvil/tablet/escritorio y convierte Semana/Técnicos en experiencias específicas por viewport. Mantiene intactos RBAC, scopes, actividades, `work_logs`, `work_log_attachments`, notificaciones, email, PDF, adjuntos, R2, exportación y `/e2e-action-probe`.

## 2. Objetivos

1. Hacer evidente dónde está el usuario, qué puede hacer y qué sigue.
2. Conectar la actividad con el Registro de tarea sin perder cliente, ubicación, técnico ni contexto.
3. Dar prioridad al contenido operativo sobre filtros y decoración.
4. Hacer que 320 px sea un viewport de primera clase, no un desktop comprimido.
5. Resolver la transición tablet sin el salto 80 px → 240 px observado entre 1023 y 1024.
6. Mantener una acción primaria por superficie.
7. Hacer cómodos los formularios con un único scroll owner y acciones persistentes.
8. Presentar estados y textos naturales, nunca enums ni IDs internos.
9. Reutilizar y converger los componentes existentes en lugar de crear duplicados.
10. Hacer verificable el resultado mediante navegador real, estados vacíos/densos y accesibilidad básica.

## 3. No objetivos

- No cambiar rutas públicas en esta fase.
- No cambiar Prisma, migraciones, tablas Calendar o tablas Laravel.
- No cambiar la fuente de verdad: los nuevos shared work logs continúan en `work_logs` y sus adjuntos en `work_log_attachments`.
- No modificar RBAC, scopes, autorización server-side, actividad lifecycle, outbox, email, PDF, R2, export ni contratos de API.
- No crear un sistema paralelo de notificaciones.
- No convertir la bandeja en un centro de notificaciones complejo.
- No rediseñar `/e2e-action-probe`; debe permanecer protegido y fuera de la experiencia de producto.
- No resolver límites de MariaDB desde la UI.
- No iniciar todavía un E2E de producción ni una migración funcional.
- No crear `docs/superpowers/plans/...` hasta que esta especificación sea aprobada.
- No hacer commit, push ni deploy.

## 4. Evidencia de auditoría

Las decisiones se basan en:

- `docs/superpowers/audits/2026-09-30-calendar-complete-ui-ux-audit.md`.
- `docs/superpowers/qa/2026-09-30-calendar-ui-ux-audit-qa.md`.
- `docs/superpowers/specs/2026-09-24-calendar-imada-compact-ui-design.md`.
- `docs/superpowers/plans/2026-09-24-calendar-imada-compact-ui.md`.
- Código actual de `src/components/layout`, `src/components/product`, `src/features`, `src/app` y `src/lib/presentation`.

Hallazgos que condicionan el diseño:

| Evidencia | Decisión de diseño |
| --- | --- |
| `/activities` redirige a Agenda y `/dashboard` comparte semántica con Agenda | Calendar será el workspace principal; Dashboard será un resumen y Activities una entrada compatible, no tres destinos equivalentes. |
| El shell cambia abruptamente entre 1023 y 1024 px | La navegación completa se reserva para un ancho mayor; tablet mantiene un rail compacto con contexto visible. |
| Agenda móvil muestra tabs, filtros rápidos, búsqueda y filtros secundarios antes del listado | Búsqueda y contexto quedan visibles; filtros secundarios pasan a Sheet/Popover y los quick filters se reducen a chips útiles. |
| Nueva actividad tiene scroll interno largo y footer distante | Sheet con header estable, body único scrollable y `StickyFormActions` seguro para teclado y safe area. |
| Semana y Técnicos son densos en tablet | Mobile usa lista por día/técnico; tablet reduce columnas y mantiene scroll horizontal solo donde conserva legibilidad. |
| `status=null` ya no debe interpretarse como jornada activa | Se conserva `Registro disponible` como estado neutral; no se infiere `Registro en curso`. |
| Work Logs puede fallar por MariaDB 45028/errno 1203 | El error se comunica como estado recuperable y se separa del diseño; no se inventan datos ni fallback visual engañoso. |
| La bandeja solo tenía evidencia del estado vacío | Se diseña badge, leído/no leído y navegación, pero la validación con datos debe ser posterior y controlada. |
| El usuario ve `IMADA — Control Horario` en datos de prueba/históricos | La presentación normaliza a `IMADA`; nunca se modifica el dato almacenado ni el origen técnico explícito. |

### Restricción de infraestructura

Fase 1B confirmó `ER_TOO_MANY_USER_CONNECTIONS` y `ER_GET_CONNECTION_TIMEOUT` en MariaDB. Los límites y el cache HMR de pools ya fueron centralizados en código, pero el proveedor/usuario MariaDB puede continuar rechazando conexiones. La interfaz debe distinguir carga, vacío, permiso y error recuperable; no debe diseñarse suponiendo que un error de infraestructura es un estado de negocio.

## 5. Mental model del producto

| Concepto | Respuesta mental del usuario | Superficie principal |
| --- | --- | --- |
| Calendar | “¿Qué hay que hacer, cuándo y con quién?” | `/calendar` |
| Actividad operativa | “¿Qué trabajo concreto debo coordinar?” | evento, lista y detalle |
| Registro de tarea | “¿Qué trabajo estoy ejecutando y qué evidencia debo dejar?” | `/work-logs` |
| Equipo | “¿Quién puede hacerlo y con qué alcance?” | `/team` |
| Notificaciones | “¿Qué requiere mi atención?” | campana / bandeja |
| Administración | “¿Qué catálogos y accesos sostienen la operación?” | `/settings` |

La actividad es el hilo conductor. Desde cualquier representación de una actividad debe existir una acción contextual única:

| Situación | CTA principal |
| --- | --- |
| No hay registro vinculado y se puede iniciar | `Iniciar registro` |
| Existe registro activo o pendiente | `Continuar registro` |
| Existe registro finalizado | `Ver registro` |
| El vínculo existe pero la lectura temporal no está disponible | `Ver registro` + indicador `Registro disponible` |
| El vínculo está desincronizado | `Ver registro` + indicador neutral/advertencia, sin iniciar otro registro |

El origen y el ID siguen siendo explícitos internamente (`control_horario:71`, `calendar:<id>`). Nunca se infiere el origen por el formato del identificador.

## 6. Arquitectura de información

### Dirección elegida: Calendar-first workspace

`/calendar` es el centro de coordinación. Su default es `Agenda`, porque responde mejor a la pregunta inmediata y ya contiene la lista operativa, quick filters y acceso a detalle. Las vistas Mes, Semana, Técnicos y Día son modos del mismo workspace, no módulos independientes.

`/dashboard` sigue existiendo por compatibilidad y por su utilidad como resumen de entrada: “hoy”, próximas actividades, una jornada activa y accesos rápidos. No duplica filtros ni una segunda copia de la agenda. Su CTA principal es `Abrir calendario`.

`/activities` sigue resolviendo la navegación existente hacia la lista operativa de Calendar. No se añade un listado paralelo con otro modelo de estado. Si se necesita un enlace semántico directo, debe conservar el redirect actual y permitir filtros/contexto por query string.

`/activities/[activityId]` permanece como panel/detalle contextual y puede abrirse desde cualquier vista. El detalle debe poder abrir Registro de tarea mediante un deep link con actividad y referencia de fuente explícitas.

### Comparación de enfoques

| Enfoque | Ventajas | Coste/riesgo | Decisión |
| --- | --- | --- | --- |
| A. Calendar-first workspace | Unifica planificación y ejecución; reduce destinos; coincide con la estructura existente y el CTA actividad → registro; mobile puede usar lista diaria | Requiere aclarar Dashboard y compatibilidad de Activities | **Elegido** |
| B. Dashboard-first | Entrada sencilla para ejecutivos; resumen inmediato | Duplica Agenda, añade una capa antes de la operación de campo y mantiene la ambigüedad actual | Rechazado |
| C. Navegación de módulos separados | Cada área parece independiente y es fácil de delimitar | Rompe la continuidad de actividad → jornada y aumenta navegación; contradice el objetivo del producto | Rechazado |

La opción A es la recomendada porque reduce el número de decisiones iniciales, aprovecha el read model existente y hace explícito el flujo operativo completo sin migrar rutas.

## 7. Arquitectura de navegación

### Destinos principales

1. `Calendario` → `/calendar`.
2. `Registro` → `/work-logs`.
3. `Equipo` → `/team`, solo si el permiso efectivo lo permite.
4. `Más` → Administración, cuenta, tema y cierre de sesión.

Dashboard no compite como destino principal; se accede desde marca/inicio o desde el resumen inicial. Activities no aparece como entrada adicional.

### Mobile: menos de 768 px

- Bottom navigation fija con safe area, cuatro celdas como máximo: Calendario, Registro, Equipo si aplica y Más.
- Label visible en cada destino, icono consistente y `aria-current` en el activo.
- Altura mínima de 56 px más `env(safe-area-inset-bottom)`.
- La CTA contextual de actividad o Registro se coloca en una barra propia sobre la bottom nav; nunca queda tapada.
- Administración, tema, perfil y salida viven en Drawer de `Más`.

### Tablet: 768–1151 px

- Rail estable de aproximadamente 88–104 px, no el actual salto en 1024.
- Cada destino muestra icono y etiqueta corta en dos líneas cuando cabe; tooltip/aria-label ofrece el nombre completo.
- El título de módulo sigue visible en el header para reforzar contexto.
- No se expande a la sidebar de 240 px en 1024; la expansión completa se reserva para `min-width: 1152px`.
- La transición rail → sidebar se hace una sola vez en un breakpoint deliberado, sin cambiar el modelo de navegación.

### Desktop: 1152 px o más

- Sidebar de aproximadamente 240 px con etiquetas completas, identidad y acciones de cuenta.
- Ancho útil flexible; Calendar puede crecer más que formularios y ajustes.
- Header compacto con contexto de módulo, campana y acciones de cuenta necesarias.

## 8. Estrategia responsive

Se definen tres modos estructurales, no solamente clases de tamaño:

| Viewport | Modo | Cambio estructural |
| --- | --- | --- |
| 320×568, 375×812, 390×844, 430×932 | Mobile | bottom nav, lista/día, Sheet fullscreen, filtros en Drawer, CTA sticky |
| 768×1024, 820×1024, 1023×768 | Tablet | rail con labels cortas, paneles anchos, tablas/listas híbridas, calendario con pocas columnas |
| 1024×768 | Tablet ancho | continúa el rail; no hay salto de navegación |
| 1280×800, 1440×900 y más | Desktop | sidebar completa, grillas de calendario, tablas y paneles laterales |

### Reglas por ancho exacto

- **320:** una columna, títulos con wrap controlado, no más de una fila de filtros visibles; todas las acciones primarias en footer seguro.
- **375:** igual estructura, con metadata secundaria visible cuando no desplace la CTA.
- **390:** permite una fila adicional de contexto, no una segunda fila de filtros obligatoria.
- **430:** formularios aún fullscreen; se puede mostrar preview de adjuntos en dos columnas si cada touch target conserva 44 px.
- **768:** rail compacto; listas densas y paneles con ancho útil, sin asumir grilla semanal completa.
- **820:** misma estructura que 768, con más espacio para metadata y un panel secundario opcional.
- **1023:** último punto del rail; no debe anticipar el layout de sidebar completa.
- **1024:** mismo shell tablet para evitar el salto auditado.
- **1280:** sidebar completa, calendario de escritorio y tabla con columnas esenciales.
- **1440+:** más aire horizontal para workspace y contextual aside, no más cards ni más filtros.

En todos los modos: no overflow horizontal de página, no dos scroll owners en formularios, no CTA debajo de navegación, y el focus visible debe seguir siendo alcanzable después de abrir/cerrar paneles.

## 9. Shell

El shell único se compone de navegación persistente, header contextual, área de contenido y navegación inferior o rail según viewport.

- **Sidebar/rail:** un solo árbol de navegación y los mismos permisos. No se crean variantes de menú por módulo.
- **Top header:** título de módulo corto, campana y, cuando corresponda, perfil/acciones de cuenta. No repetir el `h1` completo de la página.
- **Content area:** `PageContainer` con padding responsive y max-width solo en formularios/detalles; Calendar usa todo el ancho útil.
- **Breadcrumb/contexto:** solo en detalle, formularios o rutas profundas; no añadir breadcrumbs decorativos a Calendar.
- **Tema:** light/dark mediante los tokens existentes; nunca invertir colores de forma literal.
- **Safe area:** bottom nav, footer de formularios y CTAs sticky respetan `env(safe-area-inset-bottom)`.
- **Notificaciones:** la campana permanece en el header y abre dropdown en desktop/tablet ancho o Drawer en móvil.

La evolución debe partir de `src/components/layout/app-shell.tsx`, preservando el filtro por permisos, `aria-current`, ThemeToggle, sign-out y la carga server-side de `notificationInbox`.

## 10. Page Header system

`PageHeader` será el contrato único para cabeceras de superficie. Debe admitir:

- eyebrow opcional;
- título único;
- descripción breve que puede ocultarse en mobile si repite contexto;
- breadcrumb/contexto opcional;
- una acción primaria;
- acciones secundarias discretas;
- meta compacta, nunca una segunda cabecera;
- navegación de fecha cuando la página es Calendar;
- estado contextual como una jornada activa o contador.

Reglas:

- una única acción con jerarquía `default` por página;
- no envolver la cabecera en una Card;
- no repetir título en tabs, toolbar y contenido;
- el header no debe ocupar más de la primera pantalla sin aportar operación;
- en mobile, título y CTA pueden apilarse; la descripción se reduce, no se elimina información crítica.

Fuente primaria: `src/components/product/page.tsx`. `PageToolbar` y `OperationalToolbar` evolucionan de forma compatible; no se crea una segunda familia de headers.

## 11. Global component strategy

Los componentes siguientes son contratos de consolidación. Se reutilizan los ya presentes en `src/components/product/` y `src/components/ui/`.

| Patrón | Contrato futuro |
| --- | --- |
| `PageHeader` | Título, contexto, una CTA primaria y meta compacta. |
| `ResponsiveToolbar` | Evolución compatible de `OperationalToolbar`; agrupa tabs, navegación temporal y acciones secundarias. |
| `FilterBar` | Búsqueda principal visible y filtros esenciales; no crea estado duplicado. |
| `MobileFilterSheet` | Presentación móvil de `FilterBar` con contador, aplicar/cerrar, limpiar condicional y focus management. |
| `ResponsiveDataView` | Tabla/lista desktop, lista/tarjetas mobile, mismas acciones y permisos. |
| `EmptyState` | Estado vacío con título, explicación y CTA contextual; no Card gigante. |
| `ErrorState` | Error distinguible de vacío/carga, mensaje natural y `Reintentar` cuando sea seguro. |
| `LoadingState` | Skeleton estable del contenido real, sin altura arbitraria ni skeleton indefinido. |
| `StatusBadge` | Label natural + tono semántico; nunca solo color o enum. |
| `PriorityBadge` | Prioridad legible, tono consistente y no dominante. |
| `FormSection` | Grupo semántico con variante `plain` para eliminar cards anidadas. |
| `StickyFormActions` | Footer persistente, safe-area, estado pending y último campo no oculto. |
| `ResponsiveDialog/Sheet` | Wrapper de `ResponsiveSheet`; Drawer/fullscreen en mobile/tablet, Sheet/Dialog en desktop; una lógica. |
| `DetailHeader` | Título, estado, prioridad, metadata y una CTA contextual. |
| `MetadataRow` | Etiqueta/valor compacto con wrap y semántica. |
| `MobileActionBar` | Acción primaria de campo, sobre la bottom nav cuando exista. |
| `DateNavigation` | Anterior, Hoy, siguiente y rango en un solo bloque. |
| `WorkLogIndicator` | `Registro disponible`, `Registro en curso`, `Registro pendiente`, `Registro completado` o neutral equivalente desde el formatter central. |
| `Timeline` | Lista ligera de fecha, autor, acción y detalle; no una pared de cajas. |
| `UserAvatar` | Iniciales/imagen, nombre accesible y tamaño consistente. |

No se instala otra librería visual. Se mantienen ShadCN/Base UI, Tailwind y React Big Calendar ya presentes.

## 12. Calendar como workspace principal

`CalendarWorkspace` mantiene el modelo actual de modos (`agenda`, `month`, `week`, `technician`) y el mismo `ActivityWorkspaceModel`.

### Cabecera y herramientas

Orden visual:

1. `PageHeader`: Calendario + `Nueva actividad`.
2. `ResponsiveToolbar`: vista actual, fecha/rango y contador.
3. búsqueda cuando sea útil para la vista;
4. filtros esenciales;
5. filtros avanzados en Popover/Sheet;
6. contenido.

Los filtros se preservan al cambiar de vista y fecha. Los permisos para crear, editar, mover o abrir detalle se mantienen server-side y no se derivan del estado visual del botón.

### Información siempre visible

- vista actual;
- periodo/día actual;
- búsqueda si está activa;
- contador de resultados;
- eventos/actividades legibles;
- indicador de Registro cuando exista.

## 13. Agenda

La Agenda es la default y prioriza el trabajo real.

### Mobile

Orden:

`PageHeader reducido → fecha/contexto → búsqueda → máximo dos quick filters → lista agrupada por fecha`.

Los quick filters visibles son `Hoy` y `Pendientes`; `Mis actividades`, `Sin asignar` y filtros secundarios viven en un grupo horizontal desplazable o en el Sheet según el ancho y permisos. No se muestran tabs, cinco selectores y todos los quick filters simultáneamente.

La lista usa filas con título, estado, fecha/hora, técnico y cliente. Tap en la fila abre el detalle; menú de acciones solo aparece si hay más de una acción autorizada.

### Tablet/Desktop

- búsqueda siempre visible;
- lista/estado como selector segmentado;
- país/técnico como filtros esenciales si el ancho lo permite;
- estado, prioridad, cliente y fecha en Popover;
- en desktop el estado puede ser kanban, con columnas compactas y sin card exterior innecesaria.

La lista y el kanban usan `StatusBadge`, `PriorityBadge`, `WorkLogIndicator` y `normalizeCustomerDisplayName`. El drag/drop conserva permisos y acciones actuales.

## 14. Month view

### Mobile

No se renderiza una grilla de siete columnas comprimida. Se muestra:

1. mini-calendario o encabezado de semana con selección de día;
2. indicadores de actividad por día;
3. lista cronológica del día seleccionado;
4. `+N más` cuando sea necesario, con un control accesible para abrir el resto.

Seleccionar un día actualiza la lista sin perder filtros. Seleccionar un evento abre el detalle. Títulos largos se truncan solo en la vista compacta y siempre quedan completos en detalle/tooltip accesible.

### Tablet/Desktop

La grilla completa se mantiene con celdas ligeras, eventos con título y estado, altura mínima útil y `+N más`. El overflow debe resolverse dentro de la celda o mediante popup, no en la página. El foco de teclado y el drill-down siguen disponibles.

## 15. Week view

### Mobile

La vista Semana se convierte en navegación por día: rango semanal arriba, selector de día, lista cronológica y control `Ver día completo` para fuera de horario. No se aplastan siete columnas.

### Tablet

Se muestran pocas columnas legibles, preferiblemente día seleccionado + navegación anterior/siguiente, o una grilla horizontal con scroll interno explícito si la prueba demuestra que conserva mejor el contexto. El header de día permanece sticky dentro de la superficie.

### Desktop

React Big Calendar mantiene el timeline. El rango inicial es 07:00–19:00; un control explícito muestra el día completo. Actividades antes/después del horario permanecen accesibles. Se preservan all-day, solapamientos, current-time, selección y creación por slot.

## 16. Technician view

### Mobile

Selector de técnico arriba, incluida la opción `Sin asignar`, seguido de agenda vertical diaria. No se muestran múltiples columnas de recursos.

### Tablet

Selector + una o dos columnas si el ancho lo permite; si no, un workspace del técnico seleccionado con navegación temporal. La columna `Sin asignar` nunca desaparece silenciosamente.

### Desktop

Resource calendar con columnas de técnicos, encabezados sticky y una columna `Sin asignar`. El número de recursos y eventos no debe volver ilegible la grilla; el detalle se abre de forma contextual.

## 17. Activity list

La decisión es **A: vista/lista dentro de Calendar**, con `/activities` como ruta compatible hacia esa vista. No se crea una ruta operacional paralela.

La lista es útil para búsqueda y filtros cuando el calendario temporal no es la mejor representación. Puede vivir como modo `Agenda/Lista` del workspace y compartir `ActivityWorkspaceModel`, acciones y permisos.

- Desktop: filas o tabla ligera con título, fecha/hora, estado, prioridad, técnico y cliente.
- Mobile: lista agrupada por fecha, una fila tapable y menú contextual opcional.
- Tablet: lista con metadata progresiva; no tabla comprimida.
- Acciones: una acción primaria de abrir; mover/editar/cancelar en menú según capability.

## 18. Activity detail

El detalle debe poder entenderse en un vistazo:

1. contexto/breadcrumb;
2. título;
3. estado y prioridad;
4. fecha/hora;
5. técnico y cliente;
6. una CTA de Registro contextual;
7. ubicación, descripción, adjuntos, comentarios e historial.

### Mobile

Header estable, separadores y secciones planas. Sin Card dentro de Card. La CTA `Iniciar/Continuar/Ver registro` se mantiene sticky solo mientras sea la acción operativa relevante. Comentarios e historial se cargan después del resumen o mediante tabs ligeras.

### Desktop

Contenido principal + aside contextual solo si aporta assignment, estado, Registro y metadata. El aside no repite título, cliente o fecha ya visibles. Si no aporta, se mantiene una sola columna con ancho cómodo.

La acción `Ver registro` conserva la referencia explícita de origen y no convierte un ID numérico de `work_logs` en CUID de Calendar.

## 19. Activity → Work Log

La transición conserva contexto mediante query params y modelo server-side ya existente:

`actividad → CTA contextual → /work-logs?activity=<id>&record=<source:id>`.

Al abrir Registro:

- actividad preseleccionada;
- cliente y ubicación precargados;
- referencia/modelo precargado cuando existe;
- técnico/contexto visible;
- no se vuelve a pedir información conocida;
- la mutación sigue resolviendo identidad, ownership y permisos en servidor.

Después de completar:

- feedback de éxito visible;
- actividad sincronizada según contrato actual;
- CTA `Volver a la actividad` y/o `Volver al calendario`;
- historial refrescado;
- no se crea una segunda fila ni un fallback a `calendar_work_logs` cuando shared writes están activos.

## 20. Work Logs — mental model y estructura

`/work-logs` tiene dos objetivos claramente separados:

- **Registrar:** iniciar/continuar una jornada y conservar evidencia.
- **Historial:** consultar jornadas anteriores, filtrar, exportar y abrir detalle.

Se mantienen tabs o navegación segmentada, pero la jornada activa tiene prioridad visual cuando existe. Si no existe actividad seleccionada, la pantalla de Registrar solo muestra selección de actividad y una explicación breve.

## 21. Work Log active state

Orden de prioridad:

1. estado de la jornada;
2. tiempo transcurrido o resumen de horas;
3. actividad, cliente, ubicación y técnico;
4. trabajo realizado;
5. evidencia;
6. acción permitida según lifecycle.

Acciones visibles solo según capabilities y estado real: `Guardar`, `Finalizar`, `Completar`, `Cancelar` o equivalente existente. No se inventan transiciones. Los estados se presentan como `En progreso`, `Pendiente de completar`, `Completada`, `Cancelada` y el indicador neutral `Registro disponible` cuando no hay evidencia de estado.

### Mobile

- una columna;
- cámara y adjuntar archivo cerca de Evidencia;
- cronómetro legible;
- CTA sticky sobre la bottom nav;
- campos de notas con teclado sin ocultar acciones;
- safe-area y focus restore.

### Tablet

Formulario principal + metadata lateral solo cuando no genere scroll duplicado. El estado y la CTA permanecen en el viewport inicial.

### Desktop

Formulario activo y contexto/historial relacionado en una composición compacta. No dashboard de cards. `work_logs` sigue siendo la fuente de verdad.

## 22. Work Log history

### Desktop

Tabla ShadCN/`ResponsiveDataView` con columnas esenciales: fecha, actividad/referencia, cliente, técnico, duración, estado y detalle. Exportar/actualizar son acciones secundarias.

### Mobile

Lista compacta por fila/tarjeta plana: fecha, cliente, referencia, técnico, duración, estado y `Ver detalle`. No tabla horizontal comprimida.

### Tablet

Lista con dos niveles de metadata o tabla con solo columnas esenciales según ancho; nunca forzar cinco columnas ilegibles.

Loading, vacío, error y retry son distintos. Cuando MariaDB no está disponible se muestra un error claro y accionable sin exponer SQL, `45028` ni nombres de tablas al usuario.

## 23. Attachments

Un único patrón para imagen, PDF, documento y vídeo:

- mobile: `Cámara` como CTA primaria de evidencia cuando existe capability, `Adjuntar archivo` como secundaria;
- desktop: dropzone discreta + selector de archivos;
- cada archivo: preview cuando aplica, nombre, tipo, tamaño, progreso, error/retry y eliminar;
- imágenes: thumbnail con relación de aspecto preservada;
- documentos/PDF: icono, metadata y enlace seguro;
- vídeo: icono, nombre, tamaño y enlace seguro; no descargarlo completo para preview/PDF;
- límites, MIME y ownership siguen siendo server-side.

Los shared work logs usan `work_log_attachments`; históricos Calendar permanecen legibles. La UI nunca decide el origen por el formato del ID.

## 24. Comments, history y timeline

Actividad, Registro y auditoría usan una lista ligera de eventos con:

`fecha/hora → autor → acción → detalle`.

No se usan timelines con una card por evento salvo que una evidencia táctil necesite separación. Los comentarios tienen composer y estado pending/error; no se notifica al actor innecesariamente según las reglas actuales de audiencia.

## 25. Team

Se mantiene mayoritariamente el patrón funcional actual.

- Desktop: lista/tabla compacta con avatar, nombre, email, estado, rol, scope, disponibilidad/próximas y menú.
- Mobile: filas apiladas o mini cards planas; nombre/estado primero, role/scope después, acciones en menú.
- Tablet: lista de dos niveles sin columnas microscópicas.
- Búsqueda visible; filtro de estado en Popover/Sheet.
- Crear/editar usuario usa el mismo `ResponsiveDialog/Sheet`, con una experiencia compacta de nombre, email, rol, alcance y acceso.
- RBAC, anti-escalada, scopes, permisos efectivos y estados de cuenta no se modifican.

## 26. Settings / Administración

Se conservan tabs por dominio: Territorios, Clientes y Roles.

- jerarquía de tab → lista → acción contextual;
- no se envuelven todos los catálogos en cards anidadas;
- filas de territorio/cliente/role con acción contextual;
- Drawer/Sheet en mobile/tablet, Sheet/Dialog en desktop;
- estados vacíos específicos por tab;
- confirmación de borrado y conflictos visibles;
- feedback de guardado/error y controles disabled durante pending.

La matriz de permisos se presenta como sección especializada, sin cambiar reglas ni guardas de servidor.

## 27. Notifications

La campana usa `calendar_notifications` como fuente de verdad. No se crea otra tabla ni un centro independiente.

- badge de no leídas;
- dropdown en desktop/tablet ancho;
- Drawer en mobile;
- recientes ordenadas por fecha;
- título, resumen, fecha/hora legible y enlace contextual;
- marcar una como leída y marcar todas;
- estados loading, vacío y error;
- query filtrada por `userId` server-side;
- no notificar por defecto al actor de su propia acción;
- email e in-app mantienen audiencias explícitas y no necesariamente iguales.

La actualización se limita a carga inicial desde layout/server, refresh al abrir, refresh al recuperar focus y contador ligero cada 60 segundos solo con pestaña visible. No hay polling agresivo.

## 28. Auth

Login, change password y access pending comparten `AuthFrame` y lenguaje visual:

- formulario centrado y compacto;
- branding IMADA;
- ancho cómodo en mobile;
- email y contraseña con labels, autofill y toggle de visibilidad;
- estado pending y errores inline;
- foco inicial, Escape y teclado coherentes;
- no mostrar secretos ni cambiar contratos de autenticación.

El estado anónimo de `/access-pending` y `/change-password` debe validarse en una fase QA posterior sin alterar credenciales reales.

## 29. Form system

### Mobile

- `ResponsiveSheet` en modo fullscreen para formularios operativos;
- header fijo con título y cierre;
- un body scrollable;
- footer sticky con primary action, secondary action y safe area;
- focus trap/restore de la primitiva Radix/Base UI;
- error junto a campo y resumen cuando bloquea.

### Tablet

- Drawer/Sheet ancho razonable;
- mismo body y footer, sin dos scroll owners;
- dos columnas solo para campos cortos y relacionados.

### Desktop

- Sheet lateral o Dialog para create/edit;
- formularios largos pueden usar un workspace, pero conservan header/footer y un solo scroll owner;
- ancho limitado para lectura; no ocupar todo el monitor por defecto.

### Activity form

Orden mental: **Información → Programación → Contexto → Asignación**. País, equipo y técnico conservan dependencias reales. Campos secundarios, recurrencia y opciones avanzadas se ocultan en `Collapsible` cuando no aportan a la decisión inicial. No se elimina ningún campo requerido por servidor ni se cambia el payload.

## 30. Filters

Patrón transversal:

1. búsqueda principal visible;
2. uno o dos filtros esenciales según el contexto;
3. botón `Filtros` con contador;
4. chips discretos de filtros activos;
5. `Limpiar` solo si hay filtros activos.

En Calendar los filtros disponibles son técnico, estado, cliente, país/territorio, prioridad y búsqueda. No se muestran todos simultáneamente.

- Mobile/tablet estrecho: `MobileFilterSheet` con aplicar/cerrar y estado único.
- Tablet ancho/desktop: esenciales inline; avanzados en Popover.
- Cambiar vista no elimina filtros.
- El estado de filtro no se duplica entre URL, server model y componente sin una decisión explícita del flujo actual.

## 31. Loading, error y empty

### Loading

- skeleton estable que representa la forma final;
- no reservar alturas enormes ni mostrar skeleton infinito;
- render progresivo cuando la arquitectura actual lo permita;
- botón/acción no se habilita hasta disponer de contexto necesario.

### Empty

- título natural;
- explicación breve;
- CTA contextual si el permiso lo permite;
- no card gigante ni ilustración decorativa obligatoria.

Ejemplos: `No hay actividades para este día`, `No hay jornadas con estos filtros`, `Todavía no tienes notificaciones`.

### Error

Distinguir:

- red/network;
- permiso;
- error de servidor/infraestructura;
- vacío válido.

Todos los errores técnicos se registran server-side, pero la UI muestra una explicación natural y `Reintentar` cuando es seguro. MariaDB 45028 no aparece en pantalla. La pérdida temporal del read model no debe sugerir que no existen jornadas.

## 32. Status, copy y presentación legacy

La capa única de presentación está en `src/lib/presentation/formatters.ts` y debe ser la fuente para UI, email, PDF y export.

Helpers requeridos:

- `formatActivityStatus()`;
- `formatWorkLogStatus()`;
- `formatWorkLogIndicator()`;
- `formatDate()`;
- `formatDateTime()`;
- `formatDuration()`;
- `normalizeCustomerDisplayName()`;
- normalización de títulos/texto cuando corresponda.

Labels visibles: `Planificada`, `En progreso`, `Pendiente de completar`, `Completada`, `Cancelada`, `Registro disponible`, `Registro completado` y equivalentes definidos por el modelo.

Nunca mostrar `IN_PROGRESS`, `COMPLETION_PENDING`, `COMPLETED`, `CANCELLED`, IDs técnicos, timestamps ISO ni `Control Horario` como branding. `IMADA — Control Horario` se presenta como `IMADA` sin tocar datos legacy ni el discriminator interno.

## 33. Card reduction

| Superficie | Decisión |
| --- | --- |
| Page headers y toolbars | **REMOVE CARD**; usar spacing y separator. |
| Agenda list | **REPLACE WITH ROW/LIST**; una superficie agrupadora como máximo. |
| Agenda kanban | **KEEP CARD** solo para actividad individual arrastrable; eliminar wrapper ornamental. |
| Calendar grid | **KEEP SURFACE** porque separa una interacción compleja; no cards por celda. |
| Activity detail | **REPLACE WITH SECTION/ROW**; una Card solo si separa contenido táctil importante. |
| Work Log activo | **KEEP ONE PRIMARY SURFACE**; secciones internas planas. |
| Work Log history | **REPLACE WITH TABLE/LIST**. |
| Team | **REPLACE WITH LIST/TABLE**; mini card plana únicamente en mobile si ayuda al tap target. |
| Settings | **REPLACE WITH HIERARCHICAL LIST**; cards solo para un dominio autónomo. |
| Empty/loading/error | **REMOVE CARD BY DEFAULT**; superficie mínima con CTA. |
| Notification item | **REPLACE WITH ROW**; fondo de no leído y divisor sutil. |

## 34. Visual hierarchy y spacing

Se usan tokens Tailwind y `globals.css` existentes; no se crea un design system paralelo.

### Jerarquía conceptual

- `Page title`: 24–30 px según viewport, peso semibold.
- `Section title`: 14–16 px semibold.
- `Primary content`: 14–16 px, contraste alto.
- `Metadata`: 12–14 px, contraste medio.
- `Muted`: 12–14 px, nunca la única forma de comunicar estado.
- `Status`: badge corto + texto legible.
- `Critical action`: botón destructivo/alerta con confirmación; no usar rojo decorativo.

### Escala

- padding de página: 16 px mobile, 24 px tablet, 32 px desktop cuando el espacio lo permita;
- gap de secciones: 24 px mobile, 28 px tablet, 32 px desktop;
- gap de campos: 12–16 px;
- filas operativas: mínimo 56 px mobile, 44 px desktop si no pierden legibilidad;
- controles táctiles: mínimo 44 px;
- separadores sutiles; bordes repetidos solo cuando señalan una interacción.

Calendar usa ancho completo útil. Formularios/detalles limitan ancho para lectura. No se usa el espacio extra de 1440 px para aumentar márgenes vacíos o duplicar metadata.

## 35. Tables y ResponsiveDataView

`ResponsiveDataView` debe ser la única puerta de presentación adaptable para Team, Work Logs y futuras listas de actividades.

- Desktop: `Table` ShadCN, header compacto/sticky cuando aporta, columnas alineadas, acciones en `DropdownMenu`.
- Tablet: columnas esenciales, metadata secundaria en segunda línea o panel contextual.
- Mobile: filas/cards compactas con una CTA `Ver detalle`; no scroll horizontal salvo que una interacción específica lo justifique.
- Las mismas capabilities y href se usan en ambos modos.
- No serializar `bigint` directamente a Client Components; el view model expone strings y discriminator explícito.

## 36. Light y dark

Todos los patrones deben funcionar en ambos temas:

- background: base de página;
- surface: solo para contenido que necesita agrupación;
- border: separación semántica, no decoración;
- muted: ayuda y metadata;
- status: tonos semánticos con texto y contraste suficientes.

El verde IMADA identifica acciones primarias, no todos los estados. Los estados danger/warning/success deben tener label, icono o texto además del color. No usar sombras o borders como única jerarquía.

## 37. Accessibility

Requisitos de diseño para la implementación posterior:

- un `h1` principal por superficie;
- headings semánticos en secciones;
- `Label` y descripción asociada a cada campo;
- `aria-current` en navegación;
- `aria-label` en icon-only buttons;
- focus-visible de alto contraste;
- foco inicial y restore al abrir/cerrar Dialog/Sheet/Drawer;
- Escape cierra superficies cuando corresponda;
- touch targets mínimos de 44 px;
- no comunicar estado solo por color;
- errores con `role=alert` y asociación al campo;
- dropdowns, tabs, comboboxes y drawers mediante primitives accesibles existentes;
- soporte de teclado para listas, filtros, calendar events y acciones;
- respetar `prefers-reduced-motion`;
- truncación solo con una vía accesible para leer el texto completo;
- contraste comprobado en light y dark.

Touch emulado no equivale a dispositivo físico y lector de pantalla queda como validación específica posterior.

## 38. Component consolidation

### KEEP

- `AppShell` como único shell;
- `PageContainer`, `PageHeader`, `OperationalToolbar`, `FilterBar`;
- `ResponsiveSheet`, `FormSection`, `StickyFormActions`;
- `ResponsiveDataView`, `EmptyState`, `ErrorState`, `LoadingState`;
- `StatusBadge`, `PriorityBadge`, `UserAvatar`;
- view models de Activity, Work Log e in-app notifications;
- `React Big Calendar` para desktop;
- Base UI/ShadCN existente.

### IMPROVE/CONSOLIDATE

- `OperationalToolbar` bajo alias `ResponsiveToolbar`, sin prop migration innecesaria;
- `FilterBar`/`MobileFilterSheet` como una sola lógica de filtro;
- `FormActions` bajo contrato `StickyFormActions` con safe-area y pending;
- `DetailSection`/`MetadataRow` para eliminar cards redundantes;
- `formatters.ts` como única presentación de estados, fechas, duración y cliente;
- `ResponsiveDataView` para no duplicar tabla y lista con permisos divergentes.

### NO CREAR

- segundo shell;
- segundo sistema de notificaciones;
- segundo sistema de badges/estados;
- segundo view model de Work Logs;
- segundo patrón de formularios responsive;
- design system independiente de ShadCN/Tailwind.

## 39. Keep / Improve / Restructure por módulo

| Módulo | KEEP | IMPROVE | RESTRUCTURE |
| --- | --- | --- | --- |
| Calendar | tabs, eventos, navegación temporal, permisos | filtros, densidad, mobile month/week/technician | workspace principal con modos coherentes |
| Dashboard | resumen de hoy y próximos | jerarquía y CTA a Calendar | eliminar duplicación con Agenda |
| Activities | redirect y acciones existentes | lista/quick filters/detalle | no ruta operativa paralela |
| Activity Detail | panel, status, comments/history, CTA | consistencia de estado y metadata | puente explícito al Registro |
| Work Logs | Registrar/Historial, fuente compartida, error recuperable | active state, adjuntos, sticky actions | separar operación e historial visualmente |
| Team | lista, RBAC, scope y disponibilidad | densidad y responsive create/edit | una experiencia compacta de usuario |
| Settings | tabs Territorios/Clientes/Roles | jerarquía, empty states, feedback | listas contextuales, no card grid |
| Notifications | `calendar_notifications`, campana y acciones | badge, permisos, loading/error | no centro complejo |
| Auth | guardas y contratos | marco visual, autofill, foco y errores | no cambiar autenticación |
| Shell | permisos, theme, sign-out y navegación | transición tablet, safe area, labels | un solo shell adaptable |

## 40. Issue mapping UX-001…UX-016

| Issue | Dirección de diseño | Sistema | Fase futura |
| --- | --- | --- | --- |
| UX-001 | Skeleton estable, contenido progresivo y error distinguible | `LoadingState`, route loading | verificación responsive |
| UX-002 | Rail tablet hasta 1151 px; sidebar completa después | `AppShell` | shell |
| UX-003 | Error infra claro, retry y separación de disponibilidad | `ErrorState`, Work Logs read model | estabilización/QA |
| UX-004 | `formatWorkLogIndicator`, `Registro disponible`, CTA según evidencia | presentation layer + detail | Activity/Work Logs |
| UX-005 | Activities como vista/lista compatible dentro de Calendar | IA + routing existente | Calendar/Activities |
| UX-006 | Dashboard resumen, no segunda agenda | Dashboard + PageHeader | Dashboard |
| UX-007 | Labels cortas en rail, tooltip y título de módulo | navigation | shell |
| UX-008 | búsqueda + máximo quick filters; secundarios progresivos | `FilterBar`, `MobileFilterSheet` | Agenda |
| UX-009 | Sheet con un scroll owner y footer sticky | `ResponsiveSheet`, `StickyFormActions` | Activity form |
| UX-010 | Mobile día/lista; tablet pocas columnas; desktop timeline | Calendar modes | Calendar |
| UX-011 | Historial mobile como lista, error/empty explícitos | `ResponsiveDataView` | Work Logs |
| UX-012 | Normalizar `IMADA — Control Horario` en presentación | formatters/view models | transversal |
| UX-013 | Badge, read/read-all, href seguro y permisos | notification inbox | Notifications |
| UX-014 | Consolidar toolbar, states, form y data view | product primitives | shared |
| UX-015 | Mantenerlo como warning de entorno, no cambiar UX por ello | QA/diagnostics | verificación |
| UX-016 | Criterios de teclado, focus, touch y lector de pantalla | accessibility contracts | sweep QA |

No existe un UX-017 independiente; el límite de conexiones es la ampliación técnica de UX-003/UX-011.

## 41. Infrastructure separation

El rediseño no modifica pooling, credenciales, `max_user_connections`, schema ni conexiones. Los pools de Prisma, legacy reader y adapter Control Horario ya cuentan con una mitigación de lifecycle; la capacidad final depende del proveedor/usuario MariaDB.

La UI debe:

- conservar contenido ya cargado si un refresh falla;
- mostrar `No fue posible cargar el Registro. Reintentar` en lugar de vacío engañoso;
- no ofrecer `Iniciar` si no se dispone del contexto mínimo server-side;
- no crear fallback en `calendar_work_logs` cuando shared writes están activos;
- no exponer detalles SQL.

## 42. Migration / implementation boundaries

Esta especificación solo fija dirección. La futura implementación debe respetar estos límites:

1. Evolucionar primitives existentes antes de crear nuevos archivos.
2. Mantener Server Components para carga de modelos y Client Components solo para interacción local.
3. Mantener Server Actions/API para mutaciones, permisos, ownership y validación.
4. Mantener `work_logs`/`work_log_attachments` como fuente shared y `calendar_notifications` como fuente in-app.
5. Mantener el discriminator de origen de Work Logs y IDs bigint serializados como string.
6. Mantener la normalización de presentación separada de datos almacenados.
7. No añadir Prisma/migraciones por un problema visual.
8. No tocar Laravel schema ni datos legacy.
9. No cambiar `e2e-action-probe`.
10. Cada cambio futuro debe añadir test focalizado si altera un contrato observable y evidencia visual si altera layout.

Los componentes candidatos y las rutas concretas ya existentes son la base. El plan de implementación detallará el orden después de aprobar este documento; no se define aquí para respetar la separación Fase 2 → plan.

## 43. QA expectations

La validación futura debe cubrir, con navegador real y sin mutaciones de producción:

- `/calendar` Agenda, Mes, Semana y Técnicos;
- creación/edición y detalle de actividad;
- `/work-logs` Registrar, jornada activa, Historial y detalle;
- adjuntos sintéticos con preview/progreso/error;
- `/dashboard`, `/team`, `/settings`;
- login, access pending y change password en estados autorizados;
- campana/bandeja con datos controlados, read/read-all y scopes;
- `/e2e-action-probe` solo como comprobación de guardas, fuera del rediseño.

Breakpoints obligatorios: 320×568, 375×812, 390×844, 430×932, 768×1024, 820×1024, 1023×768, 1024×768, 1280×800 y 1440×900. Validar light/dark, 0/1/muchos registros, títulos largos, descripción larga, filtros activos, loading, error, permiso insuficiente, adjuntos múltiples y keyboard focus.

Limitaciones conocidas que deben permanecer documentadas:

- Node 22 no está disponible en el entorno auditado; la verificación previa usó Node 24.18.0.
- No existe una suite E2E versionada y operativa que pueda declararse PASS en esta fase.
- Touch físico y lector de pantalla no fueron verificados.
- Work Logs y notificaciones requieren infraestructura/datos controlados para cerrar pruebas funcionales.

## 44. Riesgos

| Riesgo | Mitigación de diseño |
| --- | --- |
| La consolidación de primitives afecta muchas rutas | Compatibilidad de props, tests de primitives y revisión por fase. |
| El rail tablet no ofrece suficiente descubribilidad | Labels cortas visibles, tooltip completo, título de módulo y validación en 768/820/1023/1024. |
| La lista de Activities se interpreta como módulo nuevo | Mantener redirect y modelo de Calendar; sin datos ni acciones paralelas. |
| Datos shared no disponibles | `ErrorState` accionable y no confundir con vacío; no fallback peligroso. |
| Formularios con contenido largo | Un solo scroll owner, footer sticky y pruebas con teclado. |
| Densidad de calendario | Variantes estructurales por viewport, horario operativo y control explícito de día completo. |
| Auditoría de notificaciones incompleta | Fixtures controlados, permisos server-side y pruebas de ownership antes de declarar PASS. |
| Branding legacy en títulos históricos | Normalización solo de presentación; no modificar valores ni IDs. |

## 45. Criterios explícitos de aceptación de la especificación

La especificación se considerará lista para pasar a plan cuando:

1. La dirección Calendar-first esté elegida y justificada.
2. Dashboard, Calendar y Activities tengan roles distintos y compatibles.
3. Mobile, tablet y desktop tengan shells explícitos.
4. El salto 1023→1024 tenga una solución definida.
5. Calendar tenga contrato para Agenda, Mes, Semana, Día y Técnicos.
6. Semana mobile no sea una grilla desktop comprimida.
7. Técnicos mobile use selector + agenda vertical.
8. Agenda priorice contenido antes que filtros secundarios.
9. Activity Detail tenga una sola CTA contextual.
10. Activity → Work Log conserve el contexto y no duplique selección.
11. Work Log activo e historial estén visualmente separados.
12. Adjuntos tengan patrón por tipo y camera-first mobile.
13. Team, Settings, Notifications y Auth tengan contrato responsive.
14. Formularios tengan un único scroll owner y acciones sticky seguras.
15. Empty, loading y error estén diferenciados y unificados.
16. Estados, fechas, duración y cliente usen presentación central.
17. `status=null` conserve `Registro disponible`, nunca `Registro en curso`.
18. `Control Horario` no aparezca como branding visible.
19. Se mantengan RBAC, scopes, fuente shared, notificaciones e integraciones.
20. Se haya mapeado UX-001…UX-016.
21. Los requisitos de accesibilidad y temas light/dark estén incluidos.
22. No haya un design system paralelo ni cards anidadas por defecto.
23. Los límites de infraestructura y QA estén documentados sin mezclarlos con UI.
24. No exista todavía un plan de implementación.
25. No se haya modificado código de producto, datos, configuración ni DB.

## 46. Dirección final

**Adoptaremos Calendar-first workspace.** Calendar será el lugar donde una persona descubre y coordina una actividad; el detalle de esa actividad será el puente directo a Registro de tarea; Work Logs será la ejecución y evidencia; Team será el recurso; Notifications será el contexto accionable; Settings será la administración.

Esta dirección reduce destinos redundantes, mantiene compatibilidad con las rutas actuales, reutiliza los modelos y primitives existentes, permite experiencias mobile específicas y protege las invariantes de negocio. La siguiente etapa, solo después de la aprobación de este documento, será crear un plan de implementación por fases y luego ejecutarlo con verificación progresiva.

## 47. Estado y límites de esta entrega

### DESIGN STATUS

**COMPLETE** — la especificación cubre la arquitectura UX objetivo, los módulos auditados, los breakpoints, los contratos compartidos, el flujo Actividad → Work Log, los issues de auditoría y los límites de implementación.

### PRODUCT CODE MODIFIED

**NONE**

### DATA MUTATIONS

**NONE**

### COMMIT

**NONE**

### PUSH

**NONE**

### DEPLOY

**NONE**

### Próximo gate

Este documento debe ser revisado y aprobado antes de crear `docs/superpowers/plans/...` o modificar `src/`. La implementación no comienza con esta entrega.
