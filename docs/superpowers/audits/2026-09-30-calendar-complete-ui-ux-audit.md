# Auditoría UI/UX integral de Calendar / IMADA

**Fecha:** 30/09/2026
**Alcance:** auditoría visual, funcional y responsive de solo lectura
**Aplicación:** Calendar / IMADA
**Rama:** `master`
**Estado:** `AUDIT PARTIAL`

> Esta entrega documenta el estado observado. No es una especificación de rediseño ni un plan de implementación. Las recomendaciones futuras son conceptuales y no implican cambios aprobados.

## 1. Resumen ejecutivo

La aplicación tiene una base visual coherente y un conjunto de primitives compartidos que ya cubren los patrones principales: shell, cabecera, barras de filtros, drawers responsivos, estados de carga/error, badges y vistas alternativas de datos. Las rutas principales de calendario, equipo, administración y autenticación son navegables y no presentaron overflow horizontal en las dimensiones inspeccionadas.

La experiencia todavía no alcanza el nivel de cierre esperado por cuatro motivos principales:

- El flujo de Registro de tarea no pudo validarse completamente porque la lectura compartida falló con MariaDB `45028` al recuperar el pool.
- El cambio entre 768 y 1024 px produce un salto importante de navegación: sidebar compacto de 80 px frente a sidebar completo de 240 px.
- El detalle de una actividad mostró una combinación de estado `Completada` con el indicador `Registro en curso` en una de las lecturas, mientras otra lectura mostró `Registro completado`; debe verificarse la consistencia del read model.
- El entorno de validación no tiene Node 22 ni una suite E2E versionada y operativa; la verificación automatizada se ejecutó con Node 24 y el navegador real se utilizó para inspección manual.

No se detectaron problemas P0 durante esta fase. Se registran 16 hallazgos: 5 P1, 8 P2 y 3 P3.

## 2. Modelo mental actual del producto

El producto se presenta como una aplicación operativa con cuatro áreas principales:

1. **Calendario:** agenda, mes, semana y técnicos.
2. **Registro de tarea:** selección de actividad, jornada, evidencia e historial.
3. **Equipo:** usuarios, roles, alcance y disponibilidad.
4. **Administración:** territorios, clientes y roles.

El modelo es entendible en desktop. En móvil la navegación inferior conserva las áreas principales, pero la relación entre una actividad y su Registro de tarea depende de la acción contextual de cada registro y no pudo comprobarse de extremo a extremo por el fallo de la fuente compartida.

## 3. Arquitectura de información observada

| Área | Ruta observada | Resultado UX | Observaciones |
|---|---|---|---|
| Agenda | `/dashboard` | Carga | Funciona como entrada operativa; visualmente es un alias/variante de agenda. |
| Calendario | `/calendar` | Carga | Incluye Agenda, Mes, Semana y Técnicos. |
| Actividades | `/activities` | Redirección | Redirige a `/calendar?view=agenda`; es una duplicación conceptual de navegación. |
| Actividad | `/activities/[activityId]` | Carga contextual | Se abre como panel/drawer y permite acceder al registro asociado. |
| Registro | `/work-logs` | Bloqueado por entorno | Se observó error de lectura compartida MariaDB `45028`. |
| Equipo | `/team` | Carga | Listado compacto y filtrable. |
| Administración | `/settings` | Carga | Tabs de Territorios, Clientes y Roles. |
| Autenticación | `/login` | Carga | Branding IMADA visible; no se enviaron credenciales. |
| Acceso pendiente | `/access-pending` | Redirección con sesión | No se pudo evaluar el estado anónimo desde la sesión activa. |
| Cambio de contraseña | `/change-password` | Redirección con sesión | No se modificó contraseña ni se ejecutó el formulario. |
| Notificaciones | bandeja del shell | Carga | Estado vacío correcto; no había notificaciones recientes. |
| Interna | `/e2e-action-probe` | 404 protegido | Se mantiene fuera del alcance UX de producto. |

## 4. Intención de diseño frente a implementación y navegador

La documentación de producto y los cambios presentes en el árbol apuntan a una experiencia mobile-first, con primitives compartidos, drawers en pantallas estrechas, filtros progresivos, estados legibles y soporte claro para light/dark. El código actual implementa parte importante de esa intención:

- existe un shell común con sidebar desktop y navegación móvil;
- los formularios de actividad utilizan un panel responsive;
- calendario y actividades comparten componentes de vistas y badges;
- existen view models y formateadores de presentación;
- existen estados de carga, error y vacío en varias áreas.

La inspección del navegador confirma la dirección general, pero también muestra fricciones que los tests unitarios no cubren: cargas perceptiblemente lentas, saltos de layout en breakpoints, densidad de filtros en móvil y falta de evidencia funcional del Registro por el bloqueo de base de datos.

## 5. Auditoría del sistema visual

### 5.1 Primitives y patrones existentes

Se identificaron y reutilizan los siguientes patrones:

- `PageContainer`, `PageHeader` y cabeceras operativas.
- `OperationalToolbar` / `FilterBar`.
- `StatSummary`.
- `ResponsiveSheet`, `ConfirmActionDialog` y paneles de detalle.
- `FormSection` y acciones de formulario.
- `ResponsiveDataView`.
- `EmptyState`, `ErrorState` y `LoadingState`.
- `StatusBadge`, `PriorityBadge` y `UserAvatar`.

La base es adecuada para una futura convergencia visual. El principal riesgo no es la ausencia de componentes, sino la coexistencia de variantes por módulo y la diferencia de densidad entre páginas.

### 5.2 Tipografía, color y estados

Los estados de actividad visibles en navegador se presentan con etiquetas naturales como `Completada`. El tema claro y oscuro se cargó correctamente y el contraste general resulta legible. El problema residual es la consistencia del estado asociado al Registro de tarea cuando la información proviene de la lectura compartida.

### 5.3 Branding y presentación legacy

La interfaz normaliza muchos datos de cliente a `IMADA`, pero se observaron textos de prueba e históricos con referencias visibles a `Control Horario`, por ejemplo en el título y descripción de una actividad de validación. Esto debe tratarse como contenido/metadata de la prueba, no como prueba suficiente de que toda la capa de presentación esté limpia.

## 6. Auditoría de navegación

### Resultado

La navegación desktop es clara a partir de 1024 px y la navegación inferior es reconocible por debajo de 768 px. Entre 768 y 1023 px aparece un sidebar compacto de 80 px con iconos, que reduce contexto para usuarios inexpertos y genera una transición brusca al llegar a 1024 px.

### Fricciones

- `/activities` no es una pantalla independiente: redirige al calendario.
- `/dashboard` y Agenda comparten concepto, pero la jerarquía de entrada no queda formalmente diferenciada.
- El shell cambia significativamente entre 1023 y 1024 px.
- El Registro de tarea depende de la lectura de actividad y del read model compartido; su validación quedó bloqueada por entorno.

## 7. Auditoría por ruta

### `/calendar`

**Resultado:** carga y navegación visual correcta.

Incluye Agenda, Mes, Semana y Técnicos. En escritorio se observan cabecera, botón de nueva actividad, filtros y contenido. En móvil se muestran tabs, filtros rápidos, búsqueda y navegación inferior sin overflow.

**Pendiente:** revisar densidad y prioridad de filtros en 320–430 px; la carga inicial puede permanecer en skeleton durante varios segundos.

### `/calendar?view=month`

**Resultado:** carga.

La grilla mensual es legible y muestra dos actividades. Debe validarse con títulos largos y más de una actividad por día para confirmar el comportamiento de `+N más` y el tap target en móvil.

### `/calendar?view=week`

**Resultado:** carga.

La semana muestra horario operativo de 07:00 a 19:00 y ofrece `Ver día completo`. Esto reduce la carga frente a una grilla de 24 horas. En tablet la grilla conserva muchos ejes simultáneos y necesita una revisión de lectura en pantallas de 768–1023 px.

### `/calendar?view=technician`

**Resultado:** carga.

Se observaron columnas de técnicos y una columna `Sin asignar`. El patrón es útil en desktop, pero no se pudo completar la validación del patrón alternativo en móvil mediante una jornada con datos compartidos.

### `/activities` y detalle

**Resultado:** redirección y panel contextual.

El detalle muestra estado, prioridad, horario, técnico, cliente, descripción, histórico y la acción `Ver registro`. La acción contextual observada apuntaba a `/work-logs?record=control_horario%3A71`.

**Riesgo:** el detalle combinó `Completada` con `Registro en curso` en una lectura y `Registro completado` en otra. La discrepancia necesita verificación con una lectura estable.

### `/work-logs`

**Resultado:** parcial/bloqueado por entorno.

La pantalla llega a renderizar el shell y el encabezado `Registro de tarea`, pero la consulta compartida falla con `No fue posible cargar el Registro de tarea`. El log de desarrollo registra `SqlError 45028: pool failed to retrieve a connection from pool`.

No se puede clasificar la densidad final, historial, detalle, export, adjuntos, start/save/finish/complete ni la lectura de `work_logs` como PASS mientras esa fuente no esté disponible.

### `/team`

**Resultado:** carga.

Se muestran usuarios, estado, rol, alcance y disponibilidad en una lista compacta. Se observaron filtros de búsqueda y estado. La pantalla es funcionalmente comprensible; falta validar exhaustivamente drawer de edición y alternativa móvil con contenido abundante.

### `/settings`

**Resultado:** carga.

Se observan tabs `Territorios`, `Clientes` y `Roles`, con Panamá y Soporte Técnico Panamá. El patrón jerárquico es claro, aunque requiere pruebas de contenido largo y estados vacíos por tab.

### `/login`

**Resultado:** carga.

Se observan branding IMADA, email, contraseña, botón de acceso y enlace de activación. No se introdujeron credenciales ni se ejecutó login en esta auditoría.

### `/access-pending` y `/change-password`

**Resultado:** no concluyente.

Con sesión activa ambas rutas redirigieron al calendario. La inspección de código confirma protección/flujo condicionado, pero el estado anónimo no se validó para no alterar sesión ni credenciales.

### Bandeja de notificaciones

**Resultado:** carga del estado vacío.

La bandeja mostró `Notificaciones`, `Todo al día`, `Marcar todas como leídas` deshabilitado y `No tienes notificaciones recientes.`. No había datos para validar badge, lectura, navegación o permisos por usuario.

### `/e2e-action-probe`

**Resultado:** protegido.

La ruta devolvió 404 sin operación válida. Se clasifica como `INTERNAL / OUT OF PRODUCT UX SCOPE`.

## 8. Flujos críticos

### Flujo 1: actividad → Registro de tarea

**Observado:** desde el detalle existe `Ver registro` con referencia explícita a la fuente compartida.

**Fricción:** `/work-logs` no pudo recuperar el read model por MariaDB `45028`; por lo tanto no se validaron selección precargada, cliente, ubicación, start, save, finish, complete ni retorno contextual.

**Conclusión:** flujo diseñado y parcialmente visible, pero no aceptable como validado end-to-end en este entorno.

### Flujo 2: actividad nueva

**Observado:** el botón `Nueva actividad` abre un drawer móvil con campos de título, descripción, fechas, cliente, país, equipo, tipo, prioridad y técnico.

**Fricción:** a 430 px el drawer ocupa toda la pantalla y mantiene un área interna desplazable; la acción final queda lejos del primer contexto. El patrón es correcto, pero requiere revisión de densidad y sticky actions.

### Flujo 3: navegación de calendario

**Observado:** Agenda, Mes, Semana y Técnicos son accesibles desde tabs.

**Conclusión:** flujo comprensible, con oportunidad de mejorar la continuidad de contexto al cambiar de vista y la representación móvil de Semana/Técnicos.

## 9. Auditoría mobile

Dimensiones comprobadas: `320×568`, `375×812`, `390×844` y `430×932`.

### Fortalezas

- No se observó overflow horizontal en Calendar.
- La navegación inferior aparece en móvil.
- La vista Agenda ofrece agrupación por fecha y filas tapables.
- Nueva actividad utiliza drawer responsive.
- El foco de teclado avanza por controles visibles.

### Problemas

- En cargas iniciales algunas dimensiones permanecieron en skeleton varios segundos antes de mostrar contenido.
- Los filtros rápidos y tabs ocupan una fracción relevante del viewport de 320–430 px.
- El formulario de actividad conserva un scroll interno largo y requiere una acción final más persistente.
- No se pudo validar el patrón móvil final de historial/adjuntos de Registro por el error de base de datos.

## 10. Auditoría tablet

Dimensiones comprobadas: `768×1024`, `820×1024`, `1023×768` y `1024×768`.

### Fortalezas

- No se observó overflow horizontal.
- En 768–1023 px el sidebar compacto deja más ancho para el contenido.
- En 1024 px el shell pasa al sidebar de 240 px y el contexto de labels mejora.

### Problemas

- El cambio 1023→1024 es abrupto y afecta navegación, ancho de contenido y densidad.
- Semana y Técnicos siguen siendo grids densos para una tablet en orientación horizontal.
- La lectura de calendario es aceptable, pero la jerarquía entre toolbar, filtros y grilla puede ser más clara.

## 11. Auditoría desktop

Dimensiones comprobadas: `1280×800` y `1440×900`.

### Resultado

El shell de 240 px, la cabecera y la composición de Calendar funcionan. La Agenda muestra dos actividades y las vistas Mes/Semana/Técnicos son alcanzables. El espacio disponible se aprovecha mejor que en tablet, aunque el producto todavía puede reducir filtros y metadata repetida.

## 12. Dark mode y light mode

Ambos temas fueron alternados desde la UI y se verificó el cambio de fondo y foreground en el documento. La lectura de texto y estados es correcta en las pantallas comprobadas.

No se realizó una auditoría pixel-perfect de todos los estados hover, focus, disabled y error en ambos temas; queda como validación futura cuando el entorno de Registro esté operativo.

## 13. Accesibilidad observada

### Evidencia positiva

- Los campos tienen labels visibles.
- Los diálogos/paneles tienen roles accesibles.
- La navegación por Tab llegó a Agenda, Nueva actividad y filtros rápidos.
- No se detectaron elementos con tamaño menor a 44 px en la muestra de Calendar móvil.
- El foco se mantuvo visible en la interacción comprobada.

### Límites

- La comprobación táctil fue emulación de navegador; no equivale a un dispositivo físico.
- No se completó una auditoría con lector de pantalla.
- No se verificó toda la matriz de estados disabled/error/loading por ruta.

## 14. Formularios

El formulario de actividad sigue una secuencia mental razonable: qué, cuándo, dónde y asignación. Los campos principales aparecen en una columna en móvil y en dos columnas cuando el ancho lo permite.

Hallazgo principal: el drawer tiene un scroll interno significativo y la acción de guardar no queda siempre en el primer campo de visión. En formularios operativos conviene mantener visibles los controles de cierre y mostrar opciones avanzadas progresivamente.

## 15. Calendario específico

| Vista | Estado | Evaluación |
|---|---|---|
| Agenda | PASS visual | Clara y usable; filtros rápidos densos en móvil. |
| Mes | PASS visual | Grilla legible; falta validar overflow de eventos. |
| Semana | PASS visual parcial | Horario operativo útil; tablet todavía densa. |
| Técnicos | PASS visual parcial | Buena lectura desktop; patrón móvil no concluyente. |
| Nueva actividad | PASS visual parcial | Drawer correcto; scroll interno/acciones a revisar. |
| Detalle | PASS visual parcial | Contexto rico; inconsistencia de estado observada. |

## 16. Registro de tarea específico

La pantalla y los componentes existen, pero la validación browser real quedó bloqueada por el read model compartido. La aplicación muestra un error explícito y permite reintentar, lo cual es mejor que un estado silencioso, pero el flujo operativo no puede considerarse validado.

Debe verificarse en un entorno con conexión MariaDB estable:

- actividad precargada;
- fuente explícita y no inferida por formato de ID;
- start/save/finish/complete sobre la misma fila;
- historial y detalle;
- adjuntos y sus estados;
- PDF, email, export y notificaciones.

## 17. Notificaciones

La bandeja de notificaciones es visible desde el shell y presenta un estado vacío claro. En esta sesión no existían registros para evaluar badge, permisos, enlaces, leído/no leído o marcar todo.

La auditoría de eventos no debe inferirse desde el estado vacío. Se requiere fixture o datos de desarrollo controlados para comprobar:

- actividad creada/actualizada/reasignada;
- cambio de estado/cancelación/comentarios;
- recordatorios;
- Registro de tarea iniciado/completado/actualizado por admin;
- alta, rol y acceso.

## 18. Candidatos a consolidación

No se recomienda crear un nuevo sistema visual paralelo. Los candidatos naturales son:

- mantener `PageHeader`, `FilterBar` y `ResponsiveSheet` como primitives de referencia;
- converger variantes de toolbar de Calendar, Team y Work Logs;
- reutilizar `ResponsiveDataView` para alternar lista desktop y cards móviles;
- centralizar el tratamiento de loading/error/empty;
- conservar los view models de presentación y evitar que componentes de UI consulten fuentes legacy directamente.

Estas son observaciones arquitectónicas de UX, no cambios ejecutados.

## 19. Inventario de ruido visual

- filtros visibles en más de una fila en vistas operativas estrechas;
- metadata repetida entre cabecera, fila y detalle;
- grids de Semana/Técnicos con muchos ejes simultáneos en tablet;
- drawer de actividad con scroll interno largo;
- salto de navegación de sidebar compacto a completo;
- posible duplicación conceptual entre Dashboard, Agenda y `/activities`.

## 20. Matriz responsive

| Breakpoint | Shell | Calendar | Formularios | Resultado |
|---|---|---|---|---|
| 320×568 | bottom nav | Agenda vertical | drawer fullscreen | Sin overflow; alta densidad relativa. |
| 375×812 | bottom nav | Agenda vertical | drawer fullscreen | Sin overflow; carga inicial lenta en algunas lecturas. |
| 390×844 | bottom nav | Agenda vertical | drawer fullscreen | Navegable; filtros compiten con contenido. |
| 430×932 | bottom nav | Agenda vertical | drawer fullscreen | Mejor espacio; scroll interno del formulario. |
| 768×1024 | sidebar 80 px | grilla/tablet | panel responsive | Sin overflow; contexto reducido. |
| 820×1024 | sidebar 80 px | grilla/tablet | panel responsive | Sin overflow; densidad de semana/técnicos. |
| 1023×768 | sidebar 80 px | grilla/tablet | panel responsive | Punto previo al salto de layout. |
| 1024×768 | sidebar 240 px | grilla desktop | dialog/sheet | Cambio abrupto respecto a 1023. |
| 1280×800 | sidebar 240 px | desktop | desktop | Correcto visualmente. |
| 1440×900 | sidebar 240 px | desktop | desktop | Correcto; espacio disponible aprovechable. |

## 21. Registro de hallazgos

| ID | Prioridad | Categoría | Hallazgo | Evidencia | Impacto |
|---|---:|---|---|---|---|
| UX-001 | P1 | PERFORMANCE / ENVIRONMENT | Calendar puede permanecer en skeleton varios segundos durante la carga inicial en viewports pequeños. | EVID-CALENDAR-MOBILE-LIGHT; mediciones 320–430. | Percepción de lentitud y duda sobre si la pantalla funciona. |
| UX-002 | P1 | RESPONSIVE | El shell salta de sidebar 80 px a 240 px entre 1023 y 1024. | Matriz responsive; `app-shell`. | Cambio brusco de contexto y densidad. |
| UX-003 | P1 | PERFORMANCE / ENVIRONMENT | Work Logs no recupera el read model por MariaDB `45028`, pool sin conexiones. | EVID-WORK-LOGS-MOBILE; `next-development.log`. | Bloquea la validación del flujo principal de Registro. |
| UX-004 | P1 | FLOW | Detalle de actividad mostró `Completada` junto a `Registro en curso` en una lectura y `Registro completado` en otra. | EVID-ACTIVITY-DETAIL-MOBILE; lecturas posteriores. | Puede inducir a iniciar o continuar un trabajo ya completado. |
| UX-005 | P1 | INFORMATION ARCHITECTURE | `/activities` redirige a Calendar Agenda en lugar de exponer una superficie diferenciada. | Crawl de rutas. | Aumenta ambigüedad sobre dónde gestionar actividades. |
| UX-006 | P2 | INFORMATION ARCHITECTURE | `/dashboard` y Agenda comparten semántica operativa. | Crawl de rutas; `dashboard/page.tsx`. | Posible duplicación mental. |
| UX-007 | P2 | NAVIGATION | Sidebar compacto de 80 px en tablet oculta labels a usuarios inexpertos. | Medición 768–1023. | Menor descubribilidad. |
| UX-008 | P2 | VISUAL HIERARCHY | Agenda móvil muestra tabs, filtros rápidos, búsqueda y filtros secundarios antes del listado. | EVID-CALENDAR-MOBILE-LIGHT. | El contenido operativo pierde prioridad. |
| UX-009 | P2 | FORM UX | Nueva actividad usa drawer fullscreen con scroll interno largo. | EVID-ACTIVITY-FORM-MOBILE; `scrollHeight 1302 / client 754`. | Mayor fricción para completar y guardar. |
| UX-010 | P2 | RESPONSIVE | Semana/Técnicos conservan una grilla densa en tablet; el patrón móvil específico no está demostrado. | EVID-CALENDAR-TABLET-WEEK; EVID-CALENDAR-DESKTOP-DARK. | Lectura y navegación más costosas. |
| UX-011 | P2 | PERFORMANCE / ENVIRONMENT | Work Logs móvil solo muestra error de carga en el entorno actual. | EVID-WORK-LOGS-MOBILE. | No permite valorar la alternativa de historial móvil. |
| UX-012 | P2 | VISUAL HIERARCHY | Texto de actividad de prueba muestra referencias legacy visibles a Control Horario. | EVID-ACTIVITY-DETAIL-MOBILE. | Confunde el nombre del producto con metadata de integración. |
| UX-013 | P2 | FLOW | La bandeja de notificaciones solo pudo verificarse en estado vacío. | EVID-CALENDAR-DESKTOP-LIGHT. | Badge, lectura, permisos y enlaces quedan sin evidencia. |
| UX-014 | P3 | COMPONENT SYSTEM | Se observan variantes de toolbar y estados por módulo que conviene comparar antes de ampliar el sistema. | Inspección de componentes/rutas. | Riesgo de divergencia visual futura. |
| UX-015 | P3 | PERFORMANCE / ENVIRONMENT | Consola avisa de JSX transform desactualizado. | `tab.dev.logs`. | Ruido de diagnóstico; no bloquea la UX actual. |
| UX-016 | P3 | ACCESSIBILITY | No fue posible probar interacción táctil física ni lector de pantalla. | Registro QA. | Evidencia de accesibilidad incompleta, no fallo confirmado. |

## 22. Top 10 de problemas UX

1. Restaurar una conexión estable al read model de Work Logs y repetir el flujo completo.
2. Resolver la discrepancia visual entre estado de actividad y estado de Registro.
3. Suavizar la transición del shell entre 1023 y 1024 px.
4. Reducir la carga inicial visible en móvil y comunicar mejor el estado de carga.
5. Dar más prioridad al listado de Agenda frente a filtros secundarios en 320–430 px.
6. Mantener la acción principal del formulario de actividad accesible durante el scroll.
7. Definir el rol de `/activities` frente a `/calendar` y `/dashboard`.
8. Validar una alternativa móvil real para Semana y Técnicos.
9. Repetir la auditoría de Work Logs con adjuntos, historial, PDF, export y notificaciones disponibles.
10. Completar la matriz real de notificaciones con datos controlados y permisos por usuario.

## 23. Quick wins frente a temas estructurales

### Quick wins conceptuales

- normalizar textos de cliente y eliminar referencias legacy en contenido de presentación cuando no sean necesarias;
- priorizar búsqueda y mover filtros secundarios a un control progresivo en móvil;
- mantener acciones principales visibles en drawers;
- alinear copy y estados del detalle de actividad con el estado real del Registro.

### Temas estructurales

- estrategia responsive del shell 768–1024;
- definición de IA entre Dashboard, Agenda y Activities;
- read model compartido estable para Registro de tarea;
- patrón móvil específico para Semana/Técnicos;
- validación real de notificaciones, adjuntos y documentos.

## 24. Principios de diseño para futuras fases

1. Una tarea principal visible por pantalla.
2. Contenido operativo antes que filtros secundarios.
3. El shell debe conservar contexto en tablet.
4. Los estados deben provenir de una única fuente de presentación.
5. La actividad y el Registro deben sentirse como un solo flujo.
6. Mobile no debe ser desktop comprimido.
7. Los errores de infraestructura deben ser explícitos, accionables y distinguibles de errores de usuario.
8. No ampliar la superficie de notificaciones hasta validar destinatarios, permisos y enlaces.

## 25. KEEP / IMPROVE / RESTRUCTURE

| Módulo | KEEP | IMPROVE | RESTRUCTURE |
|---|---|---|---|
| Calendar | Tabs de vistas, navegación por fecha, estados legibles | Densidad móvil y tablet, filtros | Diferenciar Agenda/Dashboard/Activities si el producto lo requiere |
| Activity detail | Panel contextual, CTA Ver registro | Consistencia de estados y copy | Mantenerlo como puente explícito al Registro |
| Work Logs | Separación Registrar/Historial, feedback de error | Flujo completo y evidencia | Read model estable antes de ajustes visuales finales |
| Team | Lista compacta, filtros y scope visible | Responsive con datos abundantes | Una sola experiencia para crear/editar usuario |
| Settings | Tabs por dominio | Estados vacíos y acciones contextuales | Jerarquía de administración si crecen los catálogos |
| Notifications | Bandeja y estado vacío | Badge, permisos, read/read-all y enlaces | No crear un centro complejo en esta fase |
| Shell | Sidebar/bottom nav y theme toggle | Transición tablet | Mantener un solo shell responsive |

## 26. Fases futuras recomendadas (conceptuales)

Estas fases no constituyen un plan aprobado ni se implementan en esta auditoría:

1. **Estabilización de entorno:** resolver MariaDB/pool y repetir Work Logs.
2. **Consistencia del flujo:** verificar estados y navegación actividad → Registro.
3. **Convergencia responsive:** revisar shell tablet, filtros y patrones móviles de calendario.
4. **Validación operativa:** probar historial, adjuntos, PDF, export y notificaciones con datos controlados.
5. **Accesibilidad ampliada:** lector de pantalla, teclado completo, focus traps y dispositivo físico.
6. **Consolidación visual:** eliminar variantes redundantes después de contar con evidencia de uso.

## 27. Riesgos y bloqueos

- **CRÍTICO para validación, no para datos:** el pool MariaDB no pudo recuperar conexiones; el error observado fue `45028`. No se ejecutaron mutaciones.
- **Entorno:** el proyecto declara Node 22, pero el runtime disponible fue Node `24.18.0`. No se encontró un binario Node 22 utilizable.
- **Cobertura:** no existe una suite E2E versionada y operativa que pueda reportarse como PASS; los scripts E2E residuales no se ejecutaron como evidencia.
- **Sesión:** access-pending y change-password no pudieron observarse en estado anónimo sin cambiar la sesión.
- **Hardware:** touch físico y lector de pantalla no se probaron.

## 28. No objetivos explícitos de la auditoría visual inicial

- La auditoría visual inicial no modificó código de producto. La corrección técnica posterior de Fase 1B está documentada en la sección 31.
- No se modificó Prisma, esquema, migraciones ni configuración.
- No se crearon ni actualizaron registros.
- No se enviaron emails.
- No se ejecutaron start, save, finish, complete, uploads ni acciones del probe.
- No se hizo commit, push ni deploy.
- No se creó una nueva especificación visual ni un plan de implementación.

## 29. Verificación técnica

La verificación se ejecutó después de crear esta documentación con el runtime disponible, Node `24.18.0`:

| Comando | Resultado |
|---|---|
| `pnpm exec tsc --noEmit` | PASS |
| `pnpm lint` | PASS |
| `pnpm test -- --run` | PASS: 94 archivos; 371 tests; 3 skipped |
| `pnpm build` | PASS |
| `git diff --check` | PASS |

Vitest emitió la nota conocida sobre navegación a otro `Document`; no se trató como fallo de producto. El build dejó `next-env.d.ts` modificado; se conserva porque el árbol ya estaba sucio y no se revirtió ningún cambio ajeno.

## 30. Estado final

### `AUDIT PARTIAL`

La auditoría visual y de rutas principales está documentada con evidencia de navegador en los breakpoints inspeccionados. No puede declararse `AUDIT COMPLETE` porque Work Logs, notificaciones con datos, estado anónimo, touch físico, lector de pantalla y ejecución Node 22/E2E versionado no quedaron verificables en este entorno.

**PRODUCT CODE MODIFIED:** la auditoría visual inicial no modificó código; Fase 1B añadió únicamente el helper de lifecycle de pools y el formatter/regresiones de UX-004, documentados en la sección 31. El worktree ya contenía cambios previos; se preservaron.
**DATA MUTATIONS:** ninguna.
**COMMIT / PUSH / DEPLOY:** ninguno.

## 31. Fase 1B — cierre operativo (read-only)

### 31.1 Alcance y seguridad

Esta sección cierra la investigación operativa solicitada después de la auditoría visual inicial. Se mantuvieron las restricciones de seguridad de la fase:

- no se ejecutaron INSERT, UPDATE, DELETE, DDL, migraciones, seeds ni resets;
- no se ejecutaron start, save, finish, complete, cancel, uploads, presign, envíos de email ni acciones del probe;
- no se alteraron tablas Laravel, tablas Calendar, datos legacy, permisos ni configuración de producción;
- no se hizo commit, push ni deploy.

### 31.2 MariaDB 45028 — reproducción y causa raíz

La reproducción se hizo primero con un `SELECT` parametrizado read-only sobre `work_logs`, y después se observó el mismo fallo durante la lectura de `/calendar` y `/work-logs`.

| Señal | Evidencia |
|---|---|
| Error externo | `ER_TOO_MANY_USER_CONNECTIONS`, `errno 1203`, `SQLState 42000` |
| Error del driver | `ER_GET_CONNECTION_TIMEOUT`, `errno 45028`, `SQLState HY000` |
| Mensaje de pool | `pool failed to retrieve a connection from pool` |
| Ruta afectada | `/work-logs` y el resumen compartido invocado por `/calendar` |
| Comportamiento | falla intermitente; algunas lecturas históricas completaron y otras quedaron en error boundary |
| Estado de datos | no hubo escrituras ni pérdida de datos observada |

La causa no es únicamente de UI. Calendar tenía tres vías de acceso independientes al mismo servidor: el pool implícito del adapter Prisma, el pool del reader legacy y el pool del adapter Control Horario. Los dos pools explícitos usaban los defaults del driver (`connectionLimit=10` y mínimo idle implícito); el proceso local llegó a mostrar 32 sockets TCP establecidos hacia MariaDB. La atribución exacta de cada socket a un módulo no se instrumentó, por lo que no se afirma una correspondencia uno-a-uno, pero el patrón es consistente con sobreasignación de pools y duplicación potencial durante HMR.

El límite efectivo de usuario sigue siendo una condición de infraestructura que debe confirmar el administrador de MariaDB. El código no puede garantizar disponibilidad mientras el servidor rechace conexiones existentes.

### 31.3 Fix mínimo aplicado al lifecycle de conexión

Se aplicó únicamente el fix de lifecycle permitido por la fase:

- `src/lib/database/mariadb-pool-config.ts` centraliza límites seguros por defecto (`connectionLimit=2`, `minimumIdle=0`) y permite ajustes explícitos server-side mediante `CALENDAR_MARIADB_POOL_LIMIT` y `CALENDAR_MARIADB_POOL_MINIMUM_IDLE`;
- `src/lib/prisma.ts` aplica esos parámetros al connection string del adapter Prisma;
- `src/lib/legacy-control-horario/reader.ts` y `src/lib/control-horario/connection.ts` reutilizan cache en `globalThis` durante HMR y regeneran el pool únicamente si cambia la URL/configuración;
- los pools propios mantienen cierre al cambiar de configuración y el helper de tests mantiene `closeLegacyReaderForTests()`;
- no se cambió el servidor MariaDB, `max_user_connections`, credenciales, schema, migraciones ni datos.

El fix reduce la demanda por proceso, pero no sustituye la acción de infraestructura: deben liberarse/revisarse las conexiones del usuario y confirmarse un límite operativo suficiente antes de volver a declarar disponibilidad estable.

### 31.4 UX-004 — raíz y corrección

El registro `work_logs.id=71` se leyó correctamente en Registro de tarea como:

- cliente `IMADA`;
- fecha `24/09/2026`;
- estado `Completada`;
- duración `1 min`;
- enlace de detalle `record=control_horario:71`.

En la actividad enlazada, `controlHorarioWorkLogLink` demostraba que existía un registro, pero `loadSharedWorkLogSummaries()` devolvía un mapa vacío cuando el reader compartido recibía `SqlError 45028`. El view model conservaba el vínculo con `status=null`. Tanto Agenda como Calendario interpretaron cualquier estado distinto de `COMPLETED` como activo, produciendo el texto incorrecto `Registro en curso`. El detalle no mostraba el estado, aunque conservaba correctamente el CTA `Ver registro`.

La corrección no cambia reglas de negocio ni el CTA: `formatWorkLogIndicator()` distingue explícitamente `COMPLETED`, estados activos, `CANCELLED`, desincronización y `status=null`. En el último caso muestra `Registro disponible`, que deja claro que existe un enlace consultable sin afirmar que la jornada siga abierta. Se reutiliza en Agenda, Calendario y detalle.

### 31.5 Matriz real Activity → Registro

| Estado de actividad | Vínculo | Estado del Registro | CTA esperado |
|---|---:|---|---|
| pendiente o en curso | no | — | `Iniciar registro` si la capacidad server-side lo permite |
| pendiente o en curso | sí | `IN_PROGRESS` o `COMPLETION_PENDING` | `Continuar registro` |
| completada | sí | `COMPLETED` | `Ver registro` |
| cualquier estado | sí | `CANCELLED` | `Ver registro` |
| cualquier estado | sí | no disponible temporalmente | `Ver registro` + `Registro disponible` |
| cualquier estado | sí | desincronizado | `Ver registro` + `Registro desincronizado` |
| completada | no | — | no se inventa ningún Registro enlazado |

La fuente del origen continúa siendo explícita (`control_horario:71` / `calendar:<id>`); no se infiere por el formato numérico del ID.

### 31.6 Reauditoría read-only de Work Logs

Después del fix se reinició el servidor local para no reutilizar el pool Prisma anterior y se inspeccionó `/work-logs` sin acciones mutantes.

| Viewport | Resultado observado | Overflow |
|---:|---|---:|
| 320×568 | error boundary reproducible cuando MariaDB rechaza conexiones; copy y CTA `Reintentar` visibles | no |
| 375×812 | historial visible como lista; filtros progresivos; bottom navigation; 51 registros | no |
| 768×1024 | lista compacta; sidebar icon-only; 51 registros y detalles | no |
| 1024×768 | tabla de escritorio; filtros secundarios detrás de `Filtros` | no |
| 1280×800 | tabla completa; cliente, técnico, referencia, duración, estado y acciones | no |

En móvil, el historial se observó con fecha, cliente, estado, referencia, técnico, duración y `Ver detalle`; en desktop, la tabla mostró las mismas columnas con `Detalles`. El detalle de `71` permaneció explícitamente read-only y mostró inicio, finalización, técnico, ubicación, descripción y estado `Completada`. No se subieron ni descargaron archivos en esta fase.

La lectura no puede declararse estable hasta que infraestructura libere/ajuste el límite de conexiones. El reinicio del proceso elimina los sockets del proceso local, pero no puede liberar conexiones de otros procesos o clientes del usuario MariaDB.

### 31.7 Estado actualizado del registro de issues

Se preservan UX-001…UX-016. Se actualiza su interpretación operativa así:

| Issue | Estado Fase 1B |
|---|---|
| UX-003 / UX-011 | causa raíz confirmada; mitigación de pool aplicada; disponibilidad final sigue bloqueada por `max_user_connections` del entorno |
| UX-004 | corregido en presentación y cubierto por regresiones; queda pendiente repetir con reader estable para eliminar el estado temporal `Registro disponible` |
| UX-012 | la capa de presentación sigue normalizando `IMADA — Control Horario` a `IMADA`; no se modifican datos legacy |
| UX-013 | sin datos de notificaciones; no se ejecutaron mutaciones para fabricarlos |
| UX-015 | sigue siendo advertencia de entorno, no regresión introducida |
| UX-016 | sigue no verificado en hardware físico/lector de pantalla |

No se añadió un UX-017 separado: el problema de conexiones es la ampliación técnica de UX-003/UX-011, con causa y tratamiento documentados arriba.

### 31.8 Verificación de código de Fase 1B

Runtime disponible: Node `24.18.0`; el proyecto declara Node `22.x` y no se encontró un binario Node 22 utilizable.

| Comando | Resultado |
|---|---|
| `pnpm exec vitest run src/lib/database/mariadb-pool-config.test.ts` | PASS: 2 tests |
| tests focalizados Agenda/Calendario/formatters/reader/config | PASS: 44 tests |
| `pnpm test -- --run` | PASS: 95 archivos; 376 tests; 3 skipped |
| `pnpm exec tsc --noEmit` | PASS |
| `pnpm lint` | PASS |

La prueba completa emitió únicamente la nota conocida de navegación a otro `Document`; no hubo fallos de producto.

### 31.9 Estado Fase 1B

## `AUDIT PARTIAL`

La causa de MariaDB 45028 y la raíz de UX-004 quedaron demostradas; se aplicó el fix mínimo permitido, se cubrió con tests y Work Logs se inspeccionó en móvil, tablet y desktop cuando la lectura estuvo disponible. La fase no puede elevarse a `AUDIT COMPLETE` porque el límite MariaDB continúa rechazando conexiones, Node 22 no está disponible, no hay datos de notificaciones para una validación read-only completa, y touch físico/lector de pantalla permanecen fuera del entorno.

**DATA MUTATIONS:** NONE
**PRODUCTION MUTATIONS:** NONE
**COMMIT:** NONE
**PUSH:** NONE
**DEPLOY:** NONE
