# Estado actual de Calendar y Control Horario IMADA

**Fecha de análisis:** 3 de septiembre de 2026  
**Alcance:** código versionado en `master`, esquema Prisma, configuración versionada y lectura no mutante de la base MySQL compartida.  
**Excluye:** cambios de código, migraciones, despliegues, borrado de datos y exposición de credenciales.

## 1. Contexto breve

**Calendar** es la aplicación operativa de IMADA para planificar actividades, organizar el calendario técnico, administrar usuarios y controlar permisos por país/equipo. Está construida con Next.js App Router, React, TypeScript, Prisma 7 y MySQL/MariaDB.

El módulo **Registro de tarea** se añadió a Calendar para registrar el trabajo realmente ejecutado: inicio y fin con hora de servidor, cliente/ubicación, referencia de máquina, descripción, adjuntos R2, PDF, correo, exportación Excel e integración opcional con una actividad planificada.

La base MySQL que usa Calendar es también la de la aplicación Laravel histórica **Control Horario**. Sin embargo, ambas aplicaciones usan actualmente conjuntos de tablas distintos para las entidades que comparten funcionalmente. Esa duplicación explica por qué Calendar no muestra los registros históricos de Control Horario.

## 2. Resumen ejecutivo

| Área | Estado actual | Conclusión |
| --- | --- | --- |
| Agenda y actividades Calendar | Operativa sobre tablas `calendar_*` | Módulo propio y aislado de Laravel. |
| Registro de tarea Calendar | Implementado de extremo a extremo | Lee/escribe `calendar_work_logs`, que está vacía. |
| Historial histórico Laravel | Contiene datos reales | Está en `work_logs` y Calendar no lo consulta. |
| Usuarios y credenciales Laravel | Existen y están activos | Calendar no los usa para autenticarse. |
| Roles Laravel | `admin` y `tecnico` con asignaciones reales | Calendar mantiene RBAC independiente. |
| Clientes y ubicaciones Laravel | Existen | Calendar usa sus propias tablas de catálogo, actualmente vacías. |
| Adjuntos R2 legacy | Existen | Calendar solo conoce adjuntos ligados a su propia tabla vacía. |
| Autenticación Zoho | Sigue activa en el código | Debe retirarse según la decisión de producto vigente. |
| Pruebas unitarias | 223 aprobadas, 1 omitida | Buena cobertura local; no prueba la integración cruzada Laravel/Calendar. |

## 3. Arquitectura actual

```text
Navegador
   │
   ▼
Calendar (Next.js 16 / Server Components / Server Actions)
   │
   ├── NextAuth: Zoho OAuth + credenciales locales Calendar
   ├── RBAC Calendar: roles, permisos, scopes y overrides propios
   ├── Actividades, agenda, calendario y auditoría: tablas calendar_*
   └── Registro de tarea: calendar_work_logs y calendar_work_log_attachments
   │
   ▼
MySQL compartido
   │
   ├── Laravel Control Horario: users, roles, contacts,
   │   client_locations, work_logs y work_log_attachments
   └── Calendar: calendar_users, calendar_roles,
       calendar_activities, calendar_work_logs, etc.
```

La conexión a MySQL está implementada mediante Prisma y el adaptador MariaDB. El esquema `prisma/schema.prisma` usa modelos con `@@map("calendar_…")`, lo que permite coexistir con las tablas Laravel sin renombrarlas ni modificarlas.

## 4. Cómo funciona actualmente el módulo Registro de tarea

### 4.1 Acceso y navegación

- Ruta principal: `/work-logs`.
- La opción **Registro de tarea** aparece en el sidebar desktop y navegación móvil cuando el usuario tiene `worklog:read`, `worklog:create` o `worklog:update` efectivo.
- La pantalla integra dos pestañas: **Registrar** e **Historial**.
- Una actividad puede abrir el flujo con `?activity=<activityId>`; un registro existente se abre con `?workLog=<workLogId>`.

### 4.2 Flujo de jornada

1. El técnico selecciona un país/equipo permitido o parte de una actividad planificada.
2. `startWorkLog` obtiene la hora del servidor, registra zona horaria, calcula la fecha local de trabajo y crea una jornada `IN_PROGRESS`.
3. Una clave única nullable (`activeKey`) impide dos jornadas activas del mismo usuario Calendar.
4. El técnico puede guardar borradores incompletos; el primer borrador puede encolar una notificación.
5. El inicio puede reiniciarse una sola vez durante una ventana de dos minutos.
6. `finishWorkLog` fija la hora final del servidor, calcula duración y mueve el registro a `COMPLETION_PENDING`.
7. `completeWorkLog` exige los campos obligatorios, libera `activeKey` y cambia el estado a `COMPLETED`.

Estados internos de Calendar:

| Estado | Significado |
| --- | --- |
| `IN_PROGRESS` | Jornada iniciada; admite borrador y, dentro de la ventana, reinicio. |
| `COMPLETION_PENDING` | Hora final congelada; quedan datos administrativos para completar. |
| `COMPLETED` | Registro cerrado y listo para documento, exportación y correo final. |

### 4.3 Datos, adjuntos y comunicaciones

- Cliente, ubicación, referencia/modelo, ubicación libre y descripción se validan con Zod.
- Los adjuntos admitidos son JPEG, PNG, WEBP, HEIC, MP4, MOV y WEBM; máximo cinco archivos de 100 MB.
- El navegador sube directamente a Cloudflare R2 con URL prefirmada; las claves R2 no llegan al cliente.
- Antes de vincular un adjunto, Calendar verifica el objeto mediante `HEAD` en R2.
- Los adjuntos se sirven con autorización de sesión, propietario/scope y URL temporal firmada.
- El outbox `EmailNotification` encola avisos de borrador, completado y actualización administrativa.
- PDF y Excel se generan desde el read model de Calendar.

### 4.4 Autorización

Las Server Actions calculan permisos efectivos en servidor. Los permisos del módulo son:

- `worklog:read`
- `worklog:create`
- `worklog:update`
- `worklog:finish`
- `worklog:complete`
- `worklog:admin-update`
- `worklog:delete`

La lectura combina propietario y scope territorial. La eliminación exige permiso de borrado y condición de administrador global. Las mutaciones sensibles se ejecutan dentro de transacciones y escriben `AuditLog`.

## 5. Integración actual con Agenda y Calendario

La integración existe, pero solo dentro de las tablas propias de Calendar:

- `Activity.workLog` define un vínculo opcional uno a uno entre `calendar_activities` y `calendar_work_logs`.
- El detalle de una actividad muestra **Crear registro** si no hay vínculo y el usuario dispone de `worklog:create`.
- Si ya existe, presenta **Abrir registro** y el estado del trabajo ejecutado.
- El cambio de estado de la actividad es explícito: iniciar/completar una jornada no altera automáticamente la actividad.
- Al borrar una actividad, el vínculo se libera con `SET NULL`, preservando el registro Calendar.

Esto es correcto para registros creados por Calendar, pero no integra los registros que Laravel ya posee porque no hay un adaptador, enlace ni consulta hacia `work_logs` legacy.

## 6. Inventario de datos verificado en la base compartida

Lectura realizada el 3 de septiembre de 2026, sin escritura:

| Entidad | Tabla Laravel | Filas | Tabla Calendar | Filas | Estado |
| --- | --- | ---: | --- | ---: | --- |
| Usuarios | `users` | 8 | `calendar_users` | 2 | Duplicado y desalineado. |
| Credenciales | `users.password` | 8 hashes bcrypt | `calendar_user_credentials` | 0 | Calendar no puede usar las contraseñas legacy. |
| OAuth Zoho | — | — | `calendar_accounts` | 2 | Integración todavía persistida. |
| Roles | `roles` + `model_has_roles` | admin: 5; tecnico: 8 | `calendar_user_role_assignments` | 3 | Dos fuentes de autorización. |
| Clientes | `contacts` | 1 | `calendar_customers` | 0 | Laravel contiene el catálogo efectivo. |
| Ubicaciones | `client_locations` | 1 | `calendar_customer_locations` | 0 | Laravel contiene el catálogo efectivo. |
| Registros | `work_logs` | 11 | `calendar_work_logs` | 0 | Causa directa del historial vacío. |
| Adjuntos | `work_log_attachments` | 39 | `calendar_work_log_attachments` | 0 | Evidencia histórica no está visible en Calendar. |
| Actividades | — | — | `calendar_activities` | 0 | Módulo listo, sin datos actuales. |

Estados observados en el historial Laravel:

- `completed`: 10 registros.
- `completion_pending`: 1 registro.

Calendar usa los mismos conceptos funcionales pero con valores de enum en mayúsculas. Para interoperar, necesita una capa de normalización explícita y bidireccional; no debe asumirse compatibilidad por coincidencia textual.

## 7. Autenticación y usuarios: estado actual

### Calendar

- Usa NextAuth con sesión JWT.
- Ofrece Zoho OAuth si hay variables configuradas y un provider de credenciales locales.
- Busca el usuario en `calendar_users` y valida `calendar_user_credentials.passwordHash`.
- Requiere `accessStatus = ACTIVE` y alguna asignación de rol Calendar para acceso operativo.
- Conserva bloqueo de intentos fallidos y obligación de cambio de contraseña temporal.

### Laravel Control Horario

- Mantiene usuarios en `users`.
- Los ocho usuarios existentes tienen hash bcrypt y están activos.
- Maneja roles con Spatie: `admin` y `tecnico`.
- Tiene campos propios de zona horaria y cambio obligatorio de contraseña.

### Consecuencia

Aunque ambas aplicaciones apunten a la misma base MySQL, no comparten identidad ni autorización. Un usuario de Control Horario no puede usar automáticamente su contraseña actual en Calendar, salvo que exista por separado en `calendar_users` con una credencial Calendar.

## 8. Riesgos y brechas actuales

### Críticos

1. **Dos fuentes de verdad para el mismo dominio.** Usuarios, roles, clientes, ubicaciones, registros y adjuntos están duplicados conceptualmente.
2. **Historial no integrado.** Los registros existentes de Control Horario no son visibles ni exportables desde Calendar.
3. **Cambios cruzados invisibles.** Una jornada creada o modificada en Laravel no aparece en Calendar, y una creada en Calendar no es consumida por Laravel.
4. **Autenticación no unificada.** Calendar conserva Zoho y credenciales locales distintas de las credenciales que los técnicos ya usan.

### Relevantes

5. **Permisos desalineados.** Laravel y Calendar mantienen roles independientes; un mismo correo puede recibir decisiones diferentes.
6. **Catálogos separados.** Calendar podría crear clientes o ubicaciones inexistentes para Laravel si empieza a poblar su catálogo propio.
7. **Enlaces actividad-registro incompletos.** Laravel no conoce el vínculo de Calendar y no existe metadata Calendar para registros legacy.
8. **Documentación desactualizada.** Parte de `.ai/` sigue describiendo Postgres/Dokploy o Zoho como comportamiento vigente, mientras el código usa MySQL/MariaDB y el producto quiere retirar Zoho.
9. **Versión de Node inconsistente.** El proyecto declara Node `22.x`; la última suite se ejecutó con Node `24.18.0`. Las pruebas pasaron, pero esa ejecución no sustituye la verificación con la versión soportada.

## 9. Dirección de arquitectura acordada

La dirección acordada para la siguiente fase es:

```text
Laravel como fuente canónica
  ├── users, contraseñas, estado y roles base
  ├── contacts y client_locations
  ├── work_logs y work_log_attachments
  └── Laravel y Calendar pueden crear/editar jornadas compatibles

Calendar como extensión operativa
  ├── actividades, agenda, calendario y auditoría
  ├── permisos granulares y scopes territoriales
  ├── notificaciones, PDF, Excel y UX responsive
  └── metadata de vínculo Activity ↔ work_log legacy
```

Principios necesarios:

- Laravel debe ser canónico para identidad, contraseña, estado y roles `admin`/`tecnico`.
- Calendar debe autenticar mediante el hash legacy, sin copiar ni almacenar contraseñas.
- Calendar debe consultar y mutar `work_logs`/`work_log_attachments` mediante un repositorio tipado y autorizado.
- La relación opcional entre una actividad Calendar y una jornada Laravel debe vivir en una tabla de extensión Calendar con unicidad sobre ambos lados.
- Los registros legacy históricos sin país/equipo explícito deben mostrarse al propietario y a administradores globales; no debe inferirse territorio únicamente desde una zona horaria.
- No se deben agregar foreign keys desde Laravel hacia Calendar que puedan romper las operaciones de la aplicación histórica.

## 10. Retiro pendiente de Zoho

El código y esquema aún contienen Zoho en los siguientes ámbitos:

- provider de NextAuth;
- Prisma adapter y tabla `calendar_accounts`;
- provisionamiento automático y correos de bienvenida;
- formulario de login, selector de método de acceso y logo público;
- UI y acciones de gestión de usuarios;
- variables `ZOHO_CLIENT_ID` y `ZOHO_CLIENT_SECRET`;
- pruebas, documentación activa e historial técnico.

La retirada segura requiere respaldo previo de las dos cuentas OAuth existentes, cambio a autenticación Laravel por credenciales, validación de login y, solo tras una ventana de verificación, eliminación de código, dependencias y almacenamiento OAuth obsoleto.

## 11. Verificación realizada para este informe

| Comprobación | Resultado |
| --- | --- |
| Estado de Git al iniciar | Limpio. |
| Lectura de esquema, rutas, acciones y read models | Completada. |
| Consulta no mutante de tablas y conteos MySQL | Completada. |
| `pnpm test` | 65 archivos: 64 aprobados, 1 omitido; 224 pruebas: 223 aprobadas, 1 omitida. |
| `git diff --check` antes de crear este informe | Sin errores. |

Advertencia de entorno observada durante pruebas: pnpm reportó Node 24.18.0 mientras `package.json` fija `22.x`.

## 12. Próximos pasos recomendados

1. Aprobar el diseño de unificación y retiro de Zoho antes de tocar código o datos.
2. Crear un respaldo restaurable de MySQL y un reporte de preflight con los conteos anteriores.
3. Implementar primero una fase compatible y no destructiva: identidad legacy, repositorios legacy y tabla de vínculo de jornadas.
4. Validar en producción que Laravel y Calendar leen y escriben el mismo registro de trabajo.
5. Retirar Zoho de código y configuración tras probar el login con usuarios legacy.
6. Eliminar tablas Calendar duplicadas únicamente después de confirmar que siguen vacías o tras una migración específica de cualquier dato nuevo.
7. Actualizar `.ai/`, documentación de despliegue y variables de entorno para reflejar la arquitectura final.

## 13. Referencias principales

- `prisma/schema.prisma`
- `src/lib/auth.ts`
- `src/lib/work-logs/read-model.ts`
- `src/app/actions/work-logs.ts`
- `src/lib/work-logs/policy.ts`
- `src/lib/storage/r2.ts`
- `src/lib/activities/read-model.ts`
- `src/features/activities/activity-detail-panel.tsx`
- `src/features/work-logs/`
- `src/components/layout/app-shell.tsx`
- `.ai/ARCHITECTURE.md`, `.ai/DATABASE.md`, `.ai/PERMISSIONS.md` y `.ai/API_GUIDE.md`

> Los documentos `.ai/` son referencia contextual. Ante diferencias, el esquema, las migraciones y el código de servidor vigente deben prevalecer.
