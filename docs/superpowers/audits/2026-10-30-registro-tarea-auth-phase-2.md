# Registro de Tarea — Fase 2: autenticación e identidades

**Fecha:** 2026-10-30
**Estado:** avance local seguro; unificación de contraseñas bloqueada por falta del contrato real de hashing Laravel.
**Alcance:** inspección estática del checkout, cambios TypeScript locales y pruebas con mocks. No se leyó `.env`, no se conectó a una base, no se consultaron usuarios ni hashes, y no se ejecutó DDL/DML, despliegue, commit o push.

## Resumen ejecutivo

La aplicación todavía no tiene una fuente única de contraseñas para cuentas históricas. Al activar una cuenta, Calendar verifica una vez el hash leído de `users.password` y crea otra credencial en `calendar_user_credentials`. En logins posteriores NextAuth verifica esa credencial local. Si PHP cambia después su contraseña, Calendar puede seguir aceptando la contraseña anterior de Calendar.

En esta fase se aplicaron dos protecciones locales que no dependen del algoritmo Laravel:

1. En cada login de una identidad enlazada con Control Horario, Calendar consulta por `legacyUserId` solamente `users.id` e `users.is_active`. Una identidad de otro origen, inactiva, inexistente o cuyo estado no se puede comprobar no obtiene sesión; el intento queda registrado y los detalles técnicos no se devuelven al usuario.
2. Cambio y restablecimiento de contraseña en Calendar quedan bloqueados para identidades enlazadas. Esto evita crear otra divergencia. Las cuentas nativas mantienen el flujo local existente.

Estas protecciones **no completan** la autenticación unificada: las cuentas enlazadas siguen validando el hash Calendar en vez de `users.password`. Por tanto, la contraseña antigua de Calendar aún puede funcionar después de un cambio de contraseña en PHP. No se implementó el verificador Laravel ni se conectó a la base porque el repositorio no contiene evidencia suficiente del algoritmo/configuración desplegados.

## Diagnóstico verificado en el código

### Login y autorización

- NextAuth usa el proveedor Credentials, valida email/contraseña y busca `calendar_users` junto con `calendar_user_credentials`, `calendar_legacy_identities` y asignaciones. La verificación de password normal usa `bcryptjs.compare` sobre `passwordHash` de Calendar ([`auth.ts`](../../../src/lib/auth.ts:17), [`password.ts`](../../../src/lib/password.ts:10)).
- El login limita intentos a cinco fallos dentro de quince minutos y registra resultado en `calendar_login_attempts` ([`login-attempts.ts`](../../../src/lib/login-attempts.ts:5)).
- Una cuenta nativa necesita estado Calendar activo y una asignación para establecer sesión; la sesión pendiente puede entrar al flujo limitado `PENDING`.
- El código de elegibilidad también considera suficiente una `LegacyIdentity` para el estado de sesión `ACTIVE`, aunque no haya `roleAssignment` ([`auth.ts`](../../../src/lib/auth.ts:24), [`access-policy.ts`](../../../src/lib/access-policy.ts:5)). La activación no crea esa asignación. Permisos y scopes funcionales siguen siendo responsabilidad del RBAC Calendar. Antes del rollout definitivo debe confirmarse que el comportamiento de sesión “identidad enlazada sin rol” es el modo histórico deseado.
- No se concede `ADMIN` por encontrar el rol Laravel `admin`: la activación conserva el rol externo como referencia/solicitud y no crea una asignación privilegiada. La autoridad efectiva sigue siendo el RBAC Calendar ([`activation.ts`](../../../src/lib/legacy-control-horario/activation.ts:1), [`legacy-activation.ts`](../../../src/app/actions/legacy-activation.ts:70)).

### Activación e identidad

- `activateLegacyAccount` normaliza el email, comprueba lockout y consulta `users` por email. La consulta devuelve hasta dos resultados y rechaza la ambigüedad en vez de elegir uno ([`reader.ts`](../../../src/lib/legacy-control-horario/reader.ts:426)).
- En activación se comprueba `is_active`, se verifica `users.password`, se conserva el ID legacy en `calendar_legacy_identities` y se crea una fila `calendar_user_credentials` con un hash nuevo. El proceso es transaccional en las tablas Calendar, pero la lectura del usuario legacy ocurre fuera de esa transacción ([`legacy-activation.ts`](../../../src/app/actions/legacy-activation.ts:28)).
- La identidad guarda `source`, `legacyUserId` y `legacyEmail`; hay unicidad por usuario Calendar, por origen/ID y por origen/email ([`schema.prisma`](../../../prisma/schema.prisma:114)). El ID estable, y no el email mutable, debe ser la clave para verificar una identidad ya enlazada.
- La política de hash existente solo normaliza el prefijo `$2y$` a `$2b$` en memoria y luego llama a bcryptjs. Esto prueba lo que hace el código actual, **no** qué algoritmo usa la instalación Laravel real ([`reader.ts`](../../../src/lib/legacy-control-horario/reader.ts:216), [`password.ts`](../../../src/lib/password.ts:14)).

### Cambio y restablecimiento de contraseña

- Antes de esta fase, `changePassword` actualizaba únicamente `calendar_user_credentials.passwordHash`.
- El reset administrativo generaba un password temporal, actualizaba la misma tabla Calendar y enviaba el password efímero; no escribía en `users.password`.
- Ahora ambas operaciones rechazan una cuenta con `legacyIdentity` con el código interno `LEGACY_PASSWORD_MANAGED_EXTERNALLY`. El reset vuelve a comprobar la identidad dentro de la transacción antes de generar/guardar la nueva credencial. La UI muestra un mensaje claro. Las cuentas sin identidad legacy conservan su cambio/reset de Calendar.
- Las credenciales Calendar históricas no se borraron ni migraron. No se conoce cuántas existen ni si sus hashes ya divergen de PHP.

### Estado activo

- La activación ya exigía `is_active`.
- Se añadió una consulta parametrizada de solo lectura por ID legacy para cada intento de login enlazado. Solo selecciona `id` e `is_active`; un ID mal formado no llega al driver. Si la tabla/conexión falla, la autenticación vinculada falla cerrada y registra únicamente el tipo de error técnico ([`reader.ts`](../../../src/lib/legacy-control-horario/reader.ts:453), [`auth.ts`](../../../src/lib/auth.ts:84)).
- Esta comprobación se ejecuta al autenticar. La sesión JWT ya existente revalida el estado Calendar; no se añadió una lectura Laravel por cada petición.

## Compatibilidad Laravel: evidencia y bloqueo

### Hechos confirmados

- El código Calendar espera `users.id`, `users.password` e `users.is_active` en el origen legacy; la consulta es parametrizada y la capa legacy limita sus sentencias a `SELECT`.
- El adaptador actual de activación solo sabe validar bcrypt compatible con bcryptjs y convertir el prefijo `$2y$`.
- El repositorio no incluye archivos Laravel PHP, `composer.lock` ni `config/hashing.php` (búsqueda de rutas del checkout sin `node_modules`/`.git`).
- Los tests actuales usan hashes ficticios/mocks y prueban la conversión del prefijo; no demuestran interoperabilidad con `Hash::check` de la instalación real.

### No confirmado

- Driver y opciones reales de `Hash::make` (`bcrypt`, coste, Argon2id u otro), versiones de Laravel/PHP y reglas de rehash.
- Formatos de hash presentes en cuentas existentes, semántica de recuperación/cambio en PHP y si `is_active` cubre todos los estados que bloquean acceso.
- Tipo/unsignedness real de `users.id`, índices/colaciones/casing de email, y existencia/constraints vigentes de las tablas esperadas.
- La base que usaría el próximo entorno de desarrollo y si `DATABASE_URL`/`CONTROL_HORARIO_DATABASE_URL` apuntan al mismo schema. No se inspeccionaron valores ni se intentó conexión.

**Decisión:** detener únicamente la autenticación directa contra `users.password` y las escrituras de cambio/reset para cuentas históricas hasta tener código/configuración Laravel verificable y un fixture sintético de esa configuración. No se asumió compatibilidad por el prefijo `$2y$` ni se incorporó un fallback inseguro.

## Arquitectura objetivo

### Fuentes de identidad y credenciales

| Tipo de cuenta | Identidad | Verificador objetivo | Credencial Calendar |
|---|---|---|---|
| Histórica enlazada | `calendar_legacy_identities.source + legacyUserId` | Adaptador server-only que verifica en cada login el hash vigente de `users.password` y valida estado activo | No se consulta como fallback; hashes previos quedan inertes durante la transición hasta una limpieza revisada |
| Histórica todavía no enlazada | Resolver por email normalizado solo para primera vinculación, exigiendo exactamente una cuenta legacy y una prueba válida del password legacy | El mismo adaptador | No crear una segunda contraseña; si hay una cuenta Calendar nativa con el mismo email, conflicto a revisión, no vinculación automática |
| Nativa Calendar | `calendar_users.id`, sin `legacyIdentity` | `calendar_user_credentials` | Sigue siendo su única credencial |
| Ambigua/inactiva/inconsistente | Ninguna resolución arbitraria | Rechazo fail-closed y registro técnico mínimo | No fallback |

La primera vinculación puede ser automática **a demanda** si la búsqueda legacy por email da una única coincidencia y no existe conflicto con una cuenta Calendar preexistente. No se debe hacer aprovisionamiento masivo ni enlazar una cuenta nativa existente solo porque comparte email. Identidades ya vinculadas se resuelven por `legacyUserId`, incluso si cambia el correo.

### Permisos

La autenticación solo establece la identidad y la sesión. Rol, alcance y permisos siguen saliendo del RBAC Calendar. No mapear `roles.name=admin` a `ADMIN`, no crear asignaciones implícitas y mantener la autorización por permisos efectivos/scope en las acciones servidoras.

### Cambio/reset

- **Durante convivencia:** una operación de cambio/reset para cuenta histórica debe escribir una sola vez en la fuente compartida `users.password` usando exactamente el hasher de Laravel, con la semántica de reset/rehash confirmada. Si no se puede demostrar que el hash generado se acepta tanto en Laravel como en Calendar, la operación sigue bloqueada.
- **Después de retirar PHP:** Calendar puede mantener `users` como almacén de identidad/credenciales bajo el mismo contrato, sin depender de un servidor PHP para el login. El nombre histórico de la tabla no obliga a renombrarla.
- `calendar_user_credentials.passwordHash` de cuentas enlazadas no participa en la autenticación final. No borrarlo hasta inventariar su uso y aprobar una limpieza reversible/auditable.
- Credenciales temporales y secretos no deben persistir en outbox/logs; mantener la entrega efímera actual solo para cuentas nativas. Un reset histórico futuro tendrá que aplicar el mismo mecanismo seguro del canal de reset confirmado.

### Responsabilidad de persistencia

El esquema declarado por Prisma es MySQL. El runtime usa Prisma con adapter MariaDB y `DATABASE_URL`; las tablas Calendar están bajo `calendar_*`. El código del adapter Control Horario usa `CONTROL_HORARIO_DATABASE_URL`, `LEGACY_DATABASE_URL` o fallback a `DATABASE_URL`. Esto describe el contrato de código/configuración, no prueba el host/schema activo ([`schema.prisma`](../../../prisma/schema.prisma:4), [`prisma.ts`](../../../src/lib/prisma.ts:1), [`connection.ts`](../../../src/lib/control-horario/connection.ts:18)).

| Tabla | Responsabilidad prevista en el código |
|---|---|
| `users` | Identidad histórica, email, `password` de Laravel y estado `is_active`; read-only desde Calendar salvo un futuro contrato de cambio/reset verificado |
| `calendar_users` | Perfil, estado de acceso y relaciones operativas de Calendar |
| `calendar_legacy_identities` | Enlace estable entre cuenta Calendar y `(source, legacyUserId)`; metadata, no contraseña |
| `calendar_user_credentials` | Password de cuentas nativas; fila transitoria antigua para cuentas históricas activadas, sin fallback objetivo |
| `work_logs`, `work_log_attachments` | Registros y metadata de adjuntos compartidos; no se modificaron en esta fase |
| `calendar_activities` | Planificación/actividades Calendar |
| `calendar_control_horario_work_log_links` | Vínculo Calendar Activity ↔ ID shared work log |

La existencia, tipos e índices vivos de estas tablas no se comprobaron en base alguna durante esta tarea.

## Consultas preparadas para el entorno aislado

Las siguientes consultas son solo una plantilla para el entorno de desarrollo aislado. **No se ejecutaron**, tampoco contra producción. No leen emails, contraseñas, hashes ni registros de actividad.

```sql
-- Tablas visibles en el schema seleccionado
SELECT TABLE_NAME, TABLE_TYPE
FROM INFORMATION_SCHEMA.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN (
    'users', 'roles', 'model_has_roles', 'calendar_users',
    'calendar_user_credentials', 'calendar_legacy_identities',
    'work_logs', 'work_log_attachments', 'calendar_activities',
    'calendar_control_horario_work_log_links', 'migrations'
  )
ORDER BY TABLE_NAME;

-- Columnas y tipos, sin leer filas
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE,
       COLUMN_DEFAULT, EXTRA, CHARACTER_SET_NAME, COLLATION_NAME
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN (
    'users', 'roles', 'model_has_roles', 'work_logs',
    'work_log_attachments', 'calendar_legacy_identities',
    'calendar_user_credentials'
  )
ORDER BY TABLE_NAME, ORDINAL_POSITION;

-- Índices y orden de columnas
SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX,
       COLUMN_NAME, SUB_PART, NULLABLE, INDEX_TYPE
FROM INFORMATION_SCHEMA.STATISTICS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('users', 'work_logs', 'work_log_attachments')
ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX;

-- Relaciones declaradas en el schema
SELECT TABLE_NAME, COLUMN_NAME, CONSTRAINT_NAME,
       REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN (
    'users', 'roles', 'model_has_roles', 'work_logs',
    'work_log_attachments'
  )
ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION;

-- Restricciones nombradas en tablas del contrato Laravel
SELECT TABLE_NAME, CONSTRAINT_NAME, CONSTRAINT_TYPE
FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('users', 'work_logs', 'work_log_attachments')
ORDER BY TABLE_NAME, CONSTRAINT_NAME;
```

Después de confirmar la tabla `migrations` y su forma en `INFORMATION_SCHEMA`, revisar su historial solo en el entorno aislado. Para datos de fixtures, usar únicamente IDs/emails sintéticos y hashes generados por el Laravel de prueba. Nunca copiar datos de usuarios ni hashes de producción.

## Requisitos para la base de desarrollo aislada

1. Instancia/schema desechable sin acceso de red ni credenciales de producción, con el DDL de Laravel real y las migraciones pertinentes.
2. Código Laravel o `composer.lock`, versión de PHP/Laravel y `config/hashing.php` exactos; registrar algoritmo/opciones sin mostrar secretos.
3. Fixture sintético creado con `Hash::make` del entorno aislado: usuario activo, inactivo, usuario sin rol, cuenta admin externa, cuenta con email ambiguo si el schema lo permite, más cuenta nativa Calendar. Usar passwords efímeros generados en runtime y no guardarlos en logs/documentación.
4. Registrar el tipo real de `users.id`, reglas de unicidad/collation de email, columna/semántica activa, flujo PHP de reset, tipos/índices/constraints de work logs y attachments, y unicidad/nullability/limpieza de `active_key`.
5. Probar ambos sentidos del contrato: Laravel `Hash::make` → verificador Calendar, y hash emitido por el reset Calendar → Laravel `Hash::check`. Incluir cada formato presente en fixtures sintéticos; algoritmo no soportado siempre falla cerrado.
6. Probar primer enlace, enlace existente, cambio de email, conflicto de cuenta nativa, duplicados, cuenta inactiva, login fallido/lockout, reset PHP observado desde Calendar, reset Calendar observado desde PHP y rechazo de la contraseña Calendar anterior sin fallback.
7. Para RBAC, comprobar explícitamente que ninguna prueba de autenticación crea roles/scopes y que el usuario sin asignación no obtiene permisos de operación.

## Cambios locales de esta fase

- `src/lib/legacy-control-horario/reader.ts`: añadió el SELECT parametrizado mínimo `isLegacyUserActiveById` con rechazo de ID no decimal/positivo.
- `src/lib/auth.ts`: para una identidad `control_horario`, vuelve a comprobar `is_active` por ID antes de verificar la credencial Calendar; origen distinto, cuenta inactiva o error de lectura rechaza el login. El error de lectura se registra por tipo, no con SQL ni parámetros.
- `src/app/actions/authentication.ts`: cambio de contraseña bloqueado para identidades enlazadas.
- `src/app/actions/authorization.ts`: reset administrativo vuelve a consultar `legacyIdentity` en la transacción y bloquea el reset para identidades enlazadas; los usuarios nativos conservan el reset actual.
- `src/features/authentication/change-password-form.tsx`, `src/features/team/team-workspace.tsx`, `src/messages/common.ts`: mensaje explícito y no técnico para el bloqueo temporal.
- Tests nuevos/actualizados: login ligado activo/inactivo/error, SELECT de active status, bloqueo de change/reset enlazado, cuenta nativa, y copy UI.

No se modificó `prisma/schema.prisma`, migración, tabla Laravel ni archivo de configuración. El worktree ya contenía numerosos cambios ajenos a esta fase; todos se conservaron.

## Verificación de esta ejecución

- Tests focalizados: 30 passed; usan mocks y SELECT con queryable simulado.
- Vitest completo: 419 passed, 3 skipped (100 archivos pasaron, 3 saltados). Las integraciones se mantuvieron desactivadas y sus URLs fueron vacías o fijadas a `127.0.0.1:1`; no accedieron a una base remota.
- TypeScript `pnpm exec tsc --noEmit`: PASS.
- ESLint `pnpm lint`: PASS.
- Build `pnpm build`: PASS. Prisma Client generado y Next compiló/prerenderizó; el proceso recibió URLs locales no enrutables para evitar cualquier host remoto.
- `git diff --check`: PASS en la verificación final, después del build y de esta actualización documental.
- Node activo: v24.18.0. `package.json` declara `22.x`; `node22`, `nvm`, `fnm` y `volta` no están disponibles en PATH. Node 22 validation = BLOCKED BY ENVIRONMENT; no se instaló ni cambió configuración.
- En la salida de Vitest aparece el aviso JSDOM `Not implemented: navigation to another Document`; los 419 tests concluyeron PASS, sin suite fallida.
- Base de datos real, tablas Laravel, hashes, usuarios y producción: no consultados.

## Riesgos y pendientes

### CRÍTICO — las contraseñas de cuentas históricas aún pueden divergir

Aunque change/reset Calendar quedaron bloqueados, NextAuth continúa comparando `calendar_user_credentials.passwordHash` para una identidad enlazada. Un cambio realizado en PHP no actualiza esa credencial Calendar: la password anterior puede seguir autenticando en Calendar. Este cambio es deliberado y visible; no se presenta como cierre de la unificación. Remediarlo exige verificar el hasher Laravel y activar el verificador directo con una prueba de integración aislada.

### Otros pendientes

- Confirmar DDL Laravel real, `is_active`, algoritmo/opciones/hash formats y flujo de reset/cambio.
- Definir el camino para cuentas históricas que ya tienen una cuenta Calendar nativa sin bridge; no unirlas solo por email.
- Resolver divergencias ya existentes sin consultar ni migrar automáticamente usuarios reales; requerirá reconciliación individual controlada.
- Confirmar la semántica de sesión activa sin role assignment para `LegacyIdentity`; autorización de permisos sigue separada.
- El recheck de `is_active` ocurre al login, no invalida por sí mismo una sesión ya emitida al cambiar el estado en Laravel.
- Sin DDL real, no se puede completar el test de integración del password verifier ni validar escritura compartida de contraseñas.

## Siguiente tarea concreta

Proporcionar un entorno Laravel aislado con DDL real, `config/hashing.php`/versión exacta y fixture sintético generado por `Hash::make`. Primero verificar lectura en ambos sentidos del hasher y la semántica de activo/reset. Si todos los formatos están cubiertos, implementar un `LegacyCredentialVerifier` server-only y cambiar NextAuth para que una `LegacyIdentity` use exclusivamente `(source, legacyUserId, users.password)`; conservar `calendar_user_credentials` solo para usuarios nativos y sin fallback para enlazados. Después implementar cambio/reset compartido contra `users.password` solo con el contrato compatible probado y AuditLog, y ejecutar integración únicamente en esa base aislada.
