# QA — Auditoría UI/UX Calendar / IMADA

**Fecha:** 30/09/2026
**Tipo:** exploración browser read-only y verificación técnica
**Entorno:** `http://localhost:3000`
**Base de datos:** no se modificó; la lectura compartida presentó MariaDB `45028`
**Estado:** parcial por bloqueo de entorno; Fase 1B cerrada con fix mínimo y reauditoría read-only

## Evidencia visual

Las capturas se emitieron inline durante la sesión de auditoría y no se persistieron como binarios adicionales.

| ID | Superficie | Viewport |
|---|---|---:|
| EVID-CALENDAR-DESKTOP-LIGHT | Calendar / Agenda | 1440×900 |
| EVID-CALENDAR-MOBILE-LIGHT | Calendar / Agenda | 390×844 |
| EVID-ACTIVITY-FORM-MOBILE | Nueva actividad | 390×844 |
| EVID-ACTIVITY-DETAIL-MOBILE | Detalle de actividad | 390×844 |
| EVID-CALENDAR-TABLET-WEEK | Calendar / Semana | 768×1024 |
| EVID-CALENDAR-DESKTOP-DARK | Calendar / Técnicos | 1440×900 |
| EVID-WORK-LOGS-MOBILE | Registro de tarea | 320×568, 375×812, 430×932 |
| EVID-WORK-LOGS-TABLET | Registro de tarea / historial | 768×1024, 1024×768 |
| EVID-WORK-LOGS-DESKTOP | Registro de tarea / historial | 1280×800 |
| EVID-TEAM-MOBILE | Equipo | 430×932 |

## Rutas inspeccionadas

| Ruta | Resultado |
|---|---|
| `/calendar` | PASS visual parcial |
| `/calendar?view=month` | PASS visual parcial |
| `/calendar?view=week` | PASS visual parcial |
| `/calendar?view=technician` | PASS visual parcial |
| `/activities` | Redirección a Calendar Agenda |
| `/activities/[activityId]` | PASS visual parcial; discrepancia de estado observada |
| `/work-logs` | PASS read-only intermitente: historial 51 filas y detalle `work_logs.id=71`; BLOCKED para estabilidad por MariaDB `45028`/`errno 1203` |
| `/team` | PASS visual parcial |
| `/settings` | PASS visual parcial |
| `/login` | PASS visual |
| `/access-pending` | No concluyente con sesión activa |
| `/change-password` | No concluyente con sesión activa |
| bandeja de notificaciones | PASS estado vacío; sin datos |
| `/e2e-action-probe` | 404 protegido; fuera de UX |

## Matriz responsive

Se midieron `320×568`, `375×812`, `390×844`, `430×932`, `768×1024`, `820×1024`, `1023×768`, `1024×768`, `1280×800` y `1440×900`.

- No se observó overflow horizontal en Calendar.
- `<768`: bottom navigation.
- `768–1023`: sidebar compacto de 80 px.
- `>=1024`: sidebar de 240 px.
- El salto de 1023 a 1024 es visible y está registrado como UX-002.
- El formulario de actividad móvil mantiene scroll interno.

## Teclado y foco

Con `Tab` nativo del navegador, el foco recorrió Agenda, Nueva actividad, Hoy, Mis actividades, Sin asignar y Pendientes en la vista móvil. La muestra fue positiva, pero no sustituye una revisión completa de todos los diálogos y formularios.

## Touch y accesibilidad física

La comprobación de targets se realizó mediante emulación de navegador. No se utilizó un dispositivo físico ni lector de pantalla; por tanto, estos puntos quedan `NO VERIFICADOS`, no `PASS`.

## Consola y servidor

- Advertencia de transformación JSX desactualizada.
- Error de aplicación: `Calendar shared work-log summary unavailable`.
- Error de infraestructura en log de desarrollo: MariaDB `SqlError 45028`; causa anidada `ER_TOO_MANY_USER_CONNECTIONS` (`errno 1203`).
- El proceso local llegó a 32 sockets MariaDB con tres vías de pool independientes; Fase 1B dejó límites explícitos `2/0` y cache global HMR en el código, sin alterar infraestructura.

## Fase 1B — cierre read-only

| Control | Resultado |
|---|---|
| Work Logs inicial | PASS intermitente; error boundary accionable cuando el servidor rechaza conexiones |
| Historial | PASS con 51 registros cuando la lectura conecta |
| Shared record `71` | PASS: `Completada`, `IMADA`, `1 min`, detalle read-only |
| Activity → Work Log | PASS: deep link explícito `control_horario:71`; CTA `Ver registro` |
| UX-004 | PASS en tests: `status=null` ya no se presenta como `Registro en curso`; queda `Registro disponible` |
| Mutaciones | NONE |
| Datos / schema | sin cambios |

El estado final sigue siendo `AUDIT PARTIAL` hasta que infraestructura confirme y estabilice el límite de conexiones. La corrección de presentación y el ajuste de lifecycle están cubiertos por la suite automatizada, pero no se ejecutó una operación de negocio para probarlos.

## Seguridad de la auditoría

Durante la sesión no se ejecutaron:

- submit de creación/edición;
- cambios de estado;
- start, save, finish o complete;
- uploads o presign;
- acciones de email/outbox;
- acciones del endpoint E2E;
- DML, DDL, migraciones, seeds o resets;
- cambios de roles, permisos, contraseña o sesión operativa.

## Resultado QA

`AUDIT PARTIAL` — La evidencia visual y los tests automatizados están disponibles, pero el read model de Work Logs y varias validaciones dependientes de datos/entorno requieren una ejecución posterior con MariaDB estable y Node 22 disponible.
