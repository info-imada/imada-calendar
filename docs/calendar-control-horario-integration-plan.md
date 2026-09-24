# Integración directa Calendar ↔ Control Horario — auditoría técnica fase 2

> Estado: **auditoría y diseño; no implementar todavía**.
>
> Alcance de esta revisión: repositorio actual de Calendar y base local de desarrollo configurada. No se consultó ni modificó producción. No se ejecutaron migraciones, DDL, DML ni operaciones contra tablas Laravel.

## 1. Resumen ejecutivo

La arquitectura objetivo es correcta: `work_logs` debe ser la única fuente de verdad para las nuevas jornadas durante la coexistencia con Control Horario. El estado actual todavía no cumple esa regla: Calendar crea nuevas filas en `calendar_work_logs` y solo consulta `work_logs` mediante un lector legacy de solo lectura.

El cambio no puede implementarse con seguridad todavía porque la base de desarrollo activa solo contiene el namespace `calendar_*`; no contiene el esquema Laravel necesario para confirmar el DDL real ni para probar compatibilidad cruzada. No se debe compensar creando tablas Laravel simuladas ni inferir contratos no verificados.

La recomendación definitiva es un adaptador acotado de Control Horario que opere con SQL parametrizado y transacciones sobre el mismo esquema MySQL compartido. Las nuevas jornadas se deben crear en `work_logs`; una tabla de enlace exclusivamente Calendar relacionará una `calendar_activities` con el ID bigint legacy. `calendar_work_logs` queda exclusivamente como histórico transitorio hasta una reconciliación independiente y aprobada.

## 2. Evidencia y límites de la auditoría

| Fuente | Resultado | Nivel de certeza |
|---|---|---|
| `prisma/schema.prisma` y migraciones MySQL | Modelos y tablas `calendar_*` actuales | Confirmado por código y SQL |
| `src/lib/legacy-control-horario/reader.ts` | Columnas legacy que Calendar actualmente consulta | Confirmado por código; no sustituye DDL |
| `.ai/IMADA-CONTROL-HORARIO.md` | Contrato Laravel documentado | Documentación interna, pendiente de contrastar con DDL |
| Base activa de desarrollo | 30 tablas `calendar_*`; cero tablas Laravel | Confirmado mediante `information_schema` read-only |
| Repositorio Laravel | No localizado bajo `/Users/anyelobg/Documents` | Confirmado en esta máquina |

La auditoría no afirma como hecho ninguna columna, trigger, FK o enum Laravel que no haya sido confirmado por DDL real. Las secciones que dependen de ello están marcadas como bloqueadas.

## 3. Arquitectura actual

```text
Navegador
  → Next.js App Router / Server Components
  → Server Actions + Zod + permisos Calendar
  → Prisma + adaptador MariaDB
  → tablas calendar_*

Historial legacy
  → readLegacyHistory()
  → driver mariadb
  → SELECT parametrizados sobre tablas Laravel
  → combinación en memoria con calendar_work_logs
```

El lector legacy rechaza cualquier sentencia que no sea un único `SELECT` sin punto y coma. Esta barrera de aplicación es útil, pero no sustituye un usuario MySQL de solo lectura.

## 4. Arquitectura objetivo

```text
                         Un esquema MySQL/MariaDB compartido

Control Horario ────────────────────┐
                                   │
                               work_logs
                                   │
Calendar writer ───────────────────┘
  ├─ work_log_attachments
  ├─ calendar_legacy_work_log_links  (solo metadatos Calendar)
  ├─ calendar_audit_logs
  └─ calendar_email_notifications
```

Reglas:

- Nuevas jornadas: únicamente `work_logs`.
- Nuevos adjuntos de una jornada: únicamente `work_log_attachments`.
- Actividades, RBAC, auditoría, correo y metadatos: `calendar_*`.
- No crear, modificar estructuralmente ni migrar datos de tablas Laravel.
- No usar `calendar_work_logs` para nuevas jornadas una vez activado el feature flag.

## 5. Verificación de la base de desarrollo

La conexión local activa apunta a una base de Calendar aislada. La inspección read-only devolvió:

```text
30 tablas calendar_*
0 tablas no calendar_*
5 migraciones Prisma aplicadas
```

No están disponibles allí:

```text
users, roles, model_has_roles, contacts, client_locations,
work_logs, work_log_attachments
```

También se observaron cuatro `calendar_work_logs` de transición (uno completado y tres cancelados), cero adjuntos nativos y cero `calendar_legacy_identities`.

### Bloqueador

No se puede confirmar el DDL real de Control Horario ni probar una escritura compatible hasta disponer de una base de desarrollo que contenga simultáneamente el esquema Laravel real y las tablas `calendar_*`.

## 6. Esquema real de `work_logs`

**Pendiente de confirmar mediante `SHOW CREATE TABLE work_logs` en una réplica de desarrollo legacy.**

Calendar consulta actualmente estas columnas:

| Columna esperada | Uso actual en Calendar |
|---|---|
| `id` | Identificador legacy bigint serializado como string |
| `user_id` | Propietario legacy |
| `client_id` | Cliente legacy |
| `client_location_id` | Ubicación legacy |
| `work_date` | Fecha operativa |
| `timezone` | Zona capturada |
| `started_at` | Inicio |
| `ended_at` | Finalización |
| `duration_minutes` | Duración |
| `status` | Estado legacy |
| `completed_at` | Completado |
| `machine_reference` | Modelo/serie |
| `location` | Ubicación manual |
| `description` | Descripción |
| `created_at`, `updated_at` | Auditoría temporal |

El DDL debe confirmar adicionalmente tipo, nullability, defaults, `AUTO_INCREMENT`, charset, collation, FKs, índices, claves únicas, triggers, columnas generadas y acciones `ON DELETE`/`ON UPDATE`.

## 7. Esquema real de `work_log_attachments`

**Pendiente de confirmar mediante `SHOW CREATE TABLE work_log_attachments`.**

El lector actual espera:

```text
id, work_log_id, original_name, mime_type, size_bytes, reference_url, created_at
```

La documentación interna además menciona `user_id`, `upload_uuid`, `object_key` y `etag`; no se deben considerar definitivos hasta contrastarlos con DDL y datos de desarrollo.

## 8. Esquema legacy adicional pendiente

Debe obtenerse DDL real de:

```text
users
contacts
client_locations
roles
model_has_roles
```

Además deben revisarse índices, triggers y FKs dependientes de `work_logs`, por ejemplo desde `information_schema.KEY_COLUMN_USAGE`, `STATISTICS`, `TRIGGERS`, `TABLE_CONSTRAINTS` y `REFERENTIAL_CONSTRAINTS`.

## 9. Semántica de `work_logs`

La documentación interna describe estos estados:

| Estado legacy documentado | Semántica |
|---|---|
| `in_progress` | Jornada abierta; admite borrador |
| `completion_pending` | Hora de fin congelada; datos pendientes |
| `completed` | Jornada cerrada |

El lector Calendar aplica esta regla conservadora:

```text
ended_at IS NULL                         → IN_PROGRESS
ended_at no nulo + completed_at/status  → COMPLETED
ended_at no nulo sin completado          → COMPLETION_PENDING
```

Esto es una inferencia de compatibilidad, no una confirmación de comportamiento Laravel. El writer no debe implementarse hasta validar registros reales y el código Laravel o sus pruebas.

## 10. `active_key`: condición crítica

La documentación indica una clave única nullable y la convención `user:{id}` mientras una jornada está activa. Calendar actualmente usa el CUID propio del usuario como `activeKey`, lo cual no es compatible con esa convención.

Para escritura legacy, el flujo debe ser:

```text
calendar_users.id
  → calendar_legacy_identities.legacyUserId
  → active_key = "user:<legacyUserId>"
```

Pendiente de confirmar con DDL y datos reales:

- existencia de índice `UNIQUE(active_key)`;
- si incluye `completion_pending` como jornada activa;
- error exacto de colisión;
- momento exacto en que Laravel lo limpia;
- manejo de dos inicios concurrentes.

## 11. Usuarios e identidad

`calendar_legacy_identities` ya es el diseño correcto para enlazar identidades sin modificar `users` Laravel:

```text
calendar_users.id
  → calendar_legacy_identities.legacyUserId
  → users.id
```

Regla propuesta: si el usuario Calendar no tiene identidad legacy válida, `startWorkLog` debe fallar con un error de dominio explícito, por ejemplo `LEGACY_IDENTITY_REQUIRED`. Nunca se debe insertar una fila legacy con el CUID Calendar, con `user_id = NULL` ni con un usuario aproximado por nombre.

Antes de implementar se debe auditar en la réplica:

- identidades Calendar duplicadas;
- correos normalizados duplicados;
- `legacyUserId` sin usuario correspondiente;
- usuarios legacy inactivos;
- usuarios Calendar sin enlace;
- cambios de correo posteriores a la activación.

## 12. Clientes y ubicaciones

El problema de IDs es real:

```text
calendar_customers.id             ≠ contacts.id
calendar_customer_locations.id    ≠ client_locations.id
```

### Alternativas evaluadas

| Alternativa | Ventaja | Riesgo | Recomendación |
|---|---|---|---|
| A. Usar `contacts` y `client_locations` directamente en Registro de tarea | Una fuente de verdad | Requiere read model legacy específico | Recomendada para el flujo de jornada |
| B. Tablas puente de cliente/ubicación | Permite conservar catálogos Calendar | Duplicación y mantenimiento de mappings | Solo si planificación necesita catálogos Calendar independientes |
| C. Resolver al iniciar | Menos UI inmediata | Fallos tardíos, cliente ambiguo | No recomendada |

Recomendación: el formulario de Registro de tarea debe leer el catálogo legacy para cliente y ubicación, o consumir una capa de resolución que requiera un `legacyId` verificable. Calendar puede mantener clientes propios para planificación, pero nunca debe inventar un `contacts.id` al completar una jornada.

## 13. Estados: matriz de equivalencia

| Calendar actual | Legacy esperado | Estado de decisión |
|---|---|---|
| `IN_PROGRESS` | `in_progress` | Pendiente de DDL/datos reales |
| `COMPLETION_PENDING` | `completion_pending` | Pendiente de DDL/datos reales |
| `COMPLETED` | `completed` | Pendiente de DDL/datos reales |
| `CANCELLED` | No confirmado | No escribir en legacy |

Si Laravel no soporta cancelación, Calendar no debe exponer cancelación para una jornada legacy mientras esté activa la coexistencia. Guardar cancelación solo en una tabla Calendar dejaría al legacy en estado activo; borrar la fila legacy perdería evidencia. Ambas opciones son incorrectas.

## 14. Fechas, duración y zonas horarias

Contrato documentado, pendiente de validar con datos reales:

| Campo | Regla esperada |
|---|---|
| `started_at`, `ended_at`, `completed_at` | Instantes UTC generados en servidor |
| `timezone` | Zona capturada por jornada |
| `work_date` | Fecha local de inicio usando la zona capturada |
| `duration_minutes` | Calculada de servidor al finalizar |

Calendar usa `Intl.DateTimeFormat` y admite `America/Panama` y `Europe/Madrid`. El adapter debe reutilizar exactamente ese cálculo solo si coincide con `WorkLogTime` Laravel. Deben probarse cruces de medianoche, CEST/CET y registros históricos con timestamps null.

## 15. Adjuntos y R2

Calendar hoy crea metadatos en `calendar_work_log_attachments` y sube directamente a R2. El objetivo requiere que la referencia persistente de una jornada nueva sea `work_log_attachments`.

Recomendación: adapter híbrido controlado:

1. Mantener subida directa a R2 con validación de MIME, extensión, tamaño y `HEAD`.
2. Usar el namespace de objeto que confirme el contrato legacy.
3. Insertar la metadata final en `work_log_attachments` con el `work_log_id` bigint legacy.
4. Generar enlaces seguros desde Calendar sin publicar objetos.

No se debe decidir el formato de `object_key`, `reference_url` u orden de adjuntos hasta inspeccionar DDL y registros de desarrollo legacy.

## 16. Relación Activity ↔ `work_logs`

La relación actual `Activity.workLog` depende de `calendar_work_logs` y no puede enlazar directamente un bigint legacy sin cambiar diseño.

Se recomienda una tabla Calendar aditiva:

```text
calendar_legacy_work_log_links
  id
  activityId                    UNIQUE
  legacySource
  legacyWorkLogId
  previousActivityStatusId
  createdAt
  updatedAt

UNIQUE(legacySource, legacyWorkLogId)
FOREIGN KEY(activityId) → calendar_activities(id)
```

No se recomienda una FK hacia `work_logs`: Prisma no debe administrar el ciclo de vida de tablas Laravel y una FK acoplaría dos sistemas de migraciones. La existencia de `legacyWorkLogId` debe validarse en servicio al leer o mutar.

## 17. Matriz Calendar → Control Horario

| Concepto | Calendar actual | Control Horario objetivo | Estrategia |
|---|---|---|---|
| Jornada | `calendar_work_logs.id` CUID | `work_logs.id` bigint | Dejar de crear nativas; writer legacy |
| Usuario | `calendar_users.id` | `users.id` | `LegacyIdentity.legacyUserId` obligatorio |
| Cliente | `calendar_customers.id` | `contacts.id` | Catálogo legacy o mapping verificado |
| Ubicación | `calendar_customer_locations.id` | `client_locations.id` | Catálogo legacy o mapping verificado |
| Actividad | `calendar_activities.id` | Sin campo equivalente conocido | `calendar_legacy_work_log_links` |
| Inicio | `startedAt` | `started_at` | UTC de servidor |
| Fin | `endedAt` | `ended_at` | UTC de servidor |
| Fecha | `workDate` | `work_date` | Fecha local de inicio |
| Zona | `timezone` | `timezone` | Valor capturado |
| Duración | `durationMinutes` | `duration_minutes` | Calcular en servidor |
| Estado | enum Prisma | varchar/enum legacy | Mapping explícito confirmado |
| Jornada activa | `activeKey` | `active_key` | `user:<legacyUserId>` si DDL lo confirma |
| Completado | `completedAt` | `completed_at` | UTC de servidor |
| Referencia | `machineReference` | `machine_reference` | Copia validada |
| Ubicación manual | `location` | `location` | Confirmar obligatoriedad Laravel |
| Descripción | `description` hasta 10.000 | `description` | Ajustar al máximo legacy real |
| Adjuntos | `calendar_work_log_attachments` | `work_log_attachments` | Metadata legacy + R2 compatible |
| Auditoría | `calendar_audit_logs` | No equivalente requerido | Mantener Calendar |
| Correo | `calendar_email_notifications` | Cola Laravel separada | Calendar envía sus propios avisos |

## 18. Contrato conceptual del adapter

Ubicación propuesta:

```text
src/lib/control-horario/
  connection.ts
  identity-resolver.ts
  customer-resolver.ts
  work-log-reader.ts
  work-log-mapper.ts
  work-log-writer.ts
```

Contrato inicial:

```ts
type LegacyActor = {
  calendarUserId: string;
  legacyUserId: string;
  timezone: "America/Panama" | "Europe/Madrid";
};

type CreateLegacyWorkLogInput = {
  actor: LegacyActor;
  customerId?: string;
  customerLocationId?: string;
  startedAt: Date;
  workDate: string;
  activityId?: string;
};

interface ControlHorarioWorkLogGateway {
  createWorkLog(input: CreateLegacyWorkLogInput): Promise<{ id: string }>;
  saveDraft(input: unknown): Promise<void>;
  finishWorkLog(input: { id: string; endedAt: Date }): Promise<void>;
  completeWorkLog(input: unknown): Promise<void>;
  getWorkLog(id: string): Promise<unknown | null>;
  getWorkLogs(input: unknown): Promise<unknown>;
}
```

Los tipos finales solo deben fijarse tras obtener DDL y validaciones Laravel reales.

## 19. Prisma frente a SQL directo

| Alternativa | Evaluación |
|---|---|
| Modelar Laravel en Prisma | No recomendada: riesgo de que migraciones Prisma intenten gestionar tablas Laravel; relación y enum difícil de aislar |
| Driver MariaDB separado | Útil para lectura, pero una transacción separada no es atómica con Prisma Calendar |
| SQL parametrizado dentro de una transacción Prisma sobre el mismo esquema | Recomendada para mutaciones, si se confirma que ambas tablas están en el mismo schema y conexión |
| Híbrida | Lectura con gateway tipado y escritura transaccional con SQL parametrizado en Prisma | 

La escritura debe usar sentencias SQL estáticas, valores parametrizados y nombres de tablas no construidos desde input. Ningún SQL legacy debe estar repartido por Server Actions.

## 20. Estrategia transaccional

Si Calendar y Laravel comparten el mismo schema MySQL real, la operación debe ocurrir en una sola transacción de conexión:

```sql
BEGIN;
INSERT INTO work_logs (...);
INSERT INTO calendar_legacy_work_log_links (...);
UPDATE calendar_activities ...;
INSERT INTO calendar_audit_logs (...);
INSERT INTO calendar_email_notifications (...);
COMMIT;
```

Si no comparten exactamente la misma base/schema, no hay atomicidad real. En ese caso no debe activarse escritura directa hasta contar con una arquitectura de outbox/reconciliación explícita; una compensación ad hoc no es suficiente para jornadas.

## 21. Concurrencia e idempotencia

- Obtener el actor desde sesión, nunca desde input.
- Resolver `legacyUserId` en servidor.
- Crear `active_key` desde el ID legacy confirmado.
- Confiar en el índice único legacy como última barrera.
- Encapsular inicio en transacción y convertir violaciones únicas a `CONFLICT`.
- Generar una idempotency key por intención de inicio si el DDL permite persistirla en Calendar; de lo contrario deshabilitar el CTA durante la petición y manejar con seguridad el conflicto de `active_key`.
- No usar el CUID Calendar dentro de `work_logs`.
- Releer la fila legacy tras creación antes de sincronizar la actividad.

## 22. Evolución del historial

Objetivo:

```text
work_logs              → fuente primaria
calendar_work_logs     → histórico de transición, solo lectura
```

El read model debe realizar paginación estable. La mezcla actual en memoria obtiene ventanas de cada origen, ordena y recorta; es aceptable para transición pequeña, pero no para alto volumen. Tras activar escritura legacy, se recomienda:

1. consultar `work_logs` como fuente normal;
2. incorporar `calendar_work_logs` solo si no existe una equivalencia documentada;
3. mantener `source` visible como badge, no como fuente de autorización;
4. definir cursor compuesto `(started_at, source, id)` para ordenar sin saltos.

No copiar ni borrar los cuatro registros Calendar encontrados en desarrollo.

## 23. Seguridad

- Zod para todo payload.
- Sesión y permisos Calendar resueltos en servidor.
- Identidad legacy y cliente legacy resueltos en servidor.
- SQL parametrizado exclusivamente.
- Credencial legacy de mínimos privilegios: `SELECT`, `INSERT`, `UPDATE` solo sobre `work_logs` y `work_log_attachments`; sin DDL ni permisos sobre usuarios, roles o catálogos Laravel.
- `AuditLog` Calendar en la misma transacción cuando sea posible.
- R2: máximo cinco archivos, 100 MB, MIME y extensión permitidos, comprobación `HEAD` previa a vincular.
- No registrar contraseñas, URLs con credenciales ni secretos.

## 24. Feature flag y rollback

Variable propuesta:

```text
CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false
```

Comportamiento:

| Estado | Comportamiento |
|---|---|
| `false` | Lectura legacy; creación nativa actual solo mientras siga explícitamente habilitada como transición |
| `true` | Nuevas jornadas solo mediante `work_logs`; bloquear creación nativa |

Rollback: desactivar la bandera para detener nuevas escrituras Calendar hacia legacy. No borrar filas legacy ni Calendar. Control Horario permanece operativo como interfaz de contingencia.

## 25. Entorno de desarrollo requerido

Antes de implementar se necesita una base de desarrollo con:

```text
DDL Laravel real:
users, roles, model_has_roles, contacts, client_locations,
work_logs, work_log_attachments y dependencias FK

DDL Calendar:
todas las tablas calendar_* y migraciones MySQL actuales

Datos anonimizados:
usuarios activos/inactivos, clientes, ubicaciones, jornadas abiertas,
completion_pending, completed, adjuntos, zonas Panamá/Madrid
```

La copia debe ser restaurable, aislada de producción y accesible mediante credenciales sin privilegios DDL durante pruebas funcionales.

## 26. Plan de pruebas

### Unitarias

- Mapping de estado, fechas, zona y duración.
- Resolución de identidad y rechazo sin `legacyUserId`.
- Resolución de cliente/ubicación legacy.
- Normalización de errores de índice único.
- Rechazo de SQL no parametrizado o DDL legacy.

### Integración con base compartida de desarrollo

- Inicio desde Calendar crea una fila correcta en `work_logs`.
- `active_key` evita doble jornada.
- Borrador, finalización y completado actualizan las columnas exactas.
- Adjuntos se leen desde ambas apps.
- Calendar ve una actualización realizada desde Control Horario.
- Control Horario ve una actualización realizada desde Calendar.
- Fallo de link, actividad o auditoría revierte toda la transacción.

### E2E

- Usuario con identidad legacy válida.
- Usuario sin identidad legacy.
- Usuario legacy inactivo.
- Doble clic, dos pestañas y reintento.
- Panamá, Madrid, DST y cruce de medianoche.
- Acceso propietario frente a administrador.
- Actividad enlazada y override persistente.

## 27. Archivos que requerirán cambios

```text
src/app/actions/work-logs.ts
src/lib/work-logs/read-model.ts
src/lib/work-logs/policy.ts
src/lib/activities/work-log-activity-sync.ts
src/lib/activities/read-model.ts
src/lib/notifications/work-log-notifications.ts
src/lib/notifications/dispatcher.ts
src/lib/work-logs/export.ts
src/lib/work-logs/pdf.ts
src/features/work-logs/*
src/lib/control-horario/*                 (nuevo)
prisma/schema.prisma                      (solo bridge calendar_*)
prisma/migrations-mysql/*                 (solo aditiva, tras aprobación)
.env.example
docs y .ai pertinentes
```

## 28. Tablas y archivos que no deben modificarse

```text
users
roles
model_has_roles
contacts
client_locations
work_logs
work_log_attachments
migraciones Laravel
índices, constraints, triggers o datos Laravel existentes
```

No editar migraciones Prisma aplicadas ni borrar `calendar_work_logs` históricos.

## 29. Problemas de la auditoría anterior revisados

| Hallazgo | Conclusión |
|---|---|
| Test de `ActivityCombobox` fallido | El test está obsoleto: espera “Actividad opcional” y trabajo no planificado, pero la UI actual exige actividad |
| `?source=CONTROL_HORARIO` tras activar cuenta | Redirect residual; la página no consume ese parámetro |
| Historial legacy vacío silencioso | Riesgo real: falta `LEGACY_DATABASE_URL` local y el read model devuelve cero legacy sin estado visible |
| Node 24 durante tests | El proyecto declara Node `22.x`; CI y desarrollo deben usar Node 22 |
| `LEGACY_DATABASE_URL` | Mantener una credencial separada tiene sentido para lectura; para una transacción única de escritura debe apuntar al mismo schema y requerirá una política de privilegios explícita |

## 30. Decisiones pendientes y bloqueadores

1. Proveer una copia de desarrollo legacy con DDL real y datos anonimizados.
2. Confirmar DDL, índices, triggers y valores reales de `status`.
3. Confirmar semántica de `active_key` y error de colisión.
4. Confirmar soporte legacy para cancelación; hasta entonces no escribir `CANCELLED`.
5. Definir si Registro de tarea usa directamente `contacts` o mappings explícitos.
6. Confirmar el formato compatible de los adjuntos R2.
7. Confirmar que Calendar y Laravel usarán exactamente el mismo schema para permitir una transacción atómica.
8. Decidir la estrategia de reconciliación posterior para `calendar_work_logs` históricos, separada de esta integración.

## 31. Plan de implementación posterior

| Etapa | Cambio | Riesgo principal | Criterio de aceptación | Rollback |
|---|---|---|---|---|
| 1 | Preparar réplica integrada de desarrollo | Datos no representativos | DDL legacy confirmado | Restaurar snapshot dev |
| 2 | Gateway read-only y contratos tipados | Mapeos incompletos | Lectura idéntica a Laravel | Mantener lector actual |
| 3 | Resolver identidad y catálogos legacy | IDs erróneos | Rechazo seguro sin mapping | Deshabilitar flujo nuevo |
| 4 | Migración bridge `calendar_*` aditiva | Link inconsistente | Activity enlaza bigint legacy | No usar bridge |
| 5 | Writer detrás de feature flag | Incompatibilidad Laravel | Fila creada visible en Laravel | Flag `false` |
| 6 | Borrador/finalización/completado | Estados divergentes | Actualización cruzada correcta | Flag `false` |
| 7 | Adjuntos legacy compatibles | Objetos inaccesibles | Ambas UIs abren adjuntos | Deshabilitar adjuntos Calendar |
| 8 | Historial paginado estable | Duplicados transitorios | Sin registros repetidos | Mostrar fuentes separadas temporalmente |
| 9 | E2E y staging | Concurrencia | Suite verde y pruebas cruzadas | Mantener Control Horario primario |
| 10 | Producción controlada | Operación activa | Métricas y auditoría correctas | Feature flag inmediato |

## 32. Criterio arquitectónico final

```text
Nuevas jornadas
  → work_logs
  → work_log_attachments

Calendar metadata
  → calendar_legacy_work_log_links
  → calendar_audit_logs
  → calendar_email_notifications

calendar_work_logs
  → histórico de transición únicamente
```

La fase queda bloqueada, de forma segura, hasta tener el DDL real y una réplica de desarrollo con ambos esquemas. No se debe implementar un writer definitivo basándose solo en documentación o en las columnas que el lector actual selecciona.
