# Registro de Tarea — Fase 4: integración con el repositorio original de Control Horario

**Fecha:** 2026-10-30
**Estado:** BLOQUEADO — acceso autenticado al repositorio remoto respondió HTTP 404.
**Repositorio solicitado:** `https://github.com/IMADAMAQ/controlhorario-imada`

## Resultado del acceso

Se consultó el repositorio con la conexión GitHub autenticada disponible en el entorno, mediante la operación de lectura de metadata. GitHub respondió exactamente:

```text
GitHub API error 404: {"message":"Not Found", ... ,"status":404}
```

No se obtuvo metadata del repositorio. Por ello no se puede determinar desde esta respuesta si el slug es incorrecto, el repositorio fue movido/eliminado o la cuenta conectada no tiene acceso. No se intentó eludir el resultado: no se hizo `git clone`, fetch por otra vía, navegación pública, búsqueda con otra cuenta ni uso de credenciales alternativas.

**Rama remota y commit:** no disponibles; no se pudo leer el repositorio.
**Código PHP inspeccionado en Fase 4:** ninguno.
**Cambios en el repositorio PHP o producción:** ninguno.

## A. Contrato Laravel

No puede confirmarse en esta fase. La revisión local previa también estableció que el checkout Calendar no contiene `composer.json`, `composer.lock`, `artisan`, `config/hashing.php`, `config/auth.php` ni modelos PHP. En consecuencia quedan sin evidencia:

- versiones de PHP/Laravel;
- driver y parámetros efectivos/versionados de hashing;
- formatos históricos de password y política de `needsRehash`;
- proveedor/guard, columnas y migraciones reales de `users`;
- significado y ciclo de vida de `is_active`;
- login, logout, cambio, reset y recuperación de contraseña;
- relaciones de roles/permisos Laravel;
- DDL y constraints de `work_logs`, `work_log_attachments`, `contacts` y `client_locations`.

No se infiere el contrato a partir de la conversión local `$2y$` → `$2b$`, ni de tests con hashes falsos o verificador mockeado.

## B. Comparación técnica disponible

| Área | Registro de Tarea / Calendar (código local) | Control Horario Laravel | Conclusión |
|---|---|---|---|
| Login | NextAuth Credentials, `calendar_users` y `calendar_user_credentials`; sesión JWT. | No accesible en el repositorio solicitado. | No se puede comparar el flujo de login real. |
| Activación histórica | Verifica una vez el password leído de `users`, con `bcryptjs` y normalización de prefijo, y genera un segundo hash Calendar. | Algoritmo/configuración no confirmados. | No es autenticación unificada; las contraseñas pueden divergir. |
| Login de identidad enlazada | Vuelve a comprobar `users.is_active` por ID, pero compara el password contra el hash Calendar local. No hay fallback al hash Laravel porque todavía no se verifica Laravel en logins posteriores. | No accesible. | La credencial vigente Laravel no gobierna el login Calendar; corregirlo requiere el contrato y fixture real aislado. |
| Identidad | `calendar_legacy_identities` conserva el origen y el `legacyUserId`; activación por email falla cerrada si encuentra más de una coincidencia. | Modelo, ID y restricciones no verificables. | Mantener el bridge; validar unicidad/tipo de ID contra las migraciones reales. |
| RBAC | Los permisos/scopes de Calendar son autoridad separada; no se asigna `ADMIN` automáticamente por el rol legacy. | Roles Laravel no inspeccionados. | No importar roles automáticamente sin mapeo y decisión explícitos. |
| Cambio/reset | Para identidades enlazadas, el cambio y reset Calendar están bloqueados desde Fase 2. Cuentas nativas mantienen el flujo propio. | Flujo PHP no accesible. | Mantener el bloqueo para cuentas enlazadas hasta probar el contrato compartido. |
| Estado y sesiones | Calendar consulta su propio estado en guards server-side; el estado Laravel se comprueba en login, no en toda solicitud protegida. | Reglas de middleware Laravel desconocidas. | La desactivación/cambio de password en Laravel no revoca por sí solo las sesiones Calendar existentes. |
| Work logs/adjuntos | Existen adapters SQL y modelos neutrales en Calendar para la fuente compartida. | Migraciones/DDL no accesibles. | No se confirma compatibilidad de columnas, tipos, índices, estados, `active_key` o relaciones en esta fase. |

Los detalles observados en Calendar y el análisis de sesiones están en [Fase 2](/Users/anyelobg/Documents/apps/IMADA/calendar/docs/superpowers/audits/2026-10-30-registro-tarea-auth-phase-2.md) y [Fase 3](/Users/anyelobg/Documents/apps/IMADA/calendar/docs/superpowers/audits/2026-10-30-registro-tarea-auth-phase-3.md). No se repitió la auditoría general.

## C. Arquitectura objetivo, condicionada a validar el contrato

La propuesta del encargo sigue siendo coherente, pero todavía no puede activarse:

- **Identidad de Calendar y RBAC:** `calendar_users`, relaciones de permisos/scopes y `calendar_legacy_identities` permanecen bajo el contrato Calendar.
- **Cuenta nativa:** `calendar_user_credentials` continúa siendo autoridad de credenciales para usuarios creados nativamente en Calendar.
- **Cuenta histórica enlazada:** usar `source + legacyUserId` para localizar `users`; verificar contra el hash Laravel vigente y denegar si está inactiva, ausente, ambigua, ilegible o usa un formato no soportado. Nunca aceptar el hash Calendar antiguo como fallback.
- **Jornadas y adjuntos compartidos:** `work_logs` y `work_log_attachments` siguen siendo el destino elegido para datos compartidos, pero columnas, FKs e índices deben cotejarse con migraciones Laravel antes de afirmar compatibilidad completa.
- **Clientes y ubicaciones:** mantener mappings Calendar explícitos a los IDs legacy; no tratar IDs Calendar y Laravel como intercambiables.
- **Retirada de PHP:** solo después de verificar credenciales, resets, sesiones y acceso de lectura/escritura de jornadas en un entorno aislado. No borrar filas ni hashes existentes como parte de esta fase.

Esto es una arquitectura objetivo, no una afirmación de que las migraciones Laravel o su configuración productiva ya fueron revisadas.

## D. Implementación de esta fase

No se modificó código de aplicación. El único archivo añadido es este informe. No hay cambios en Prisma, tablas Laravel, migraciones, usuarios, hashes, configuración productiva, email, producción o datos.

Se mantienen las salvaguardas locales ya introducidas en Fase 2:

- comprobación de `is_active` por ID estable durante el login;
- bloqueo de cambio/reset local para cuentas enlazadas;
- cuentas nativas conservan autenticación Calendar;
- roles Laravel no conceden permisos Calendar automáticamente;
- activación ambigua falla cerrada.

Estas salvaguardas no sustituyen el verificador Laravel de cada login ni revocan sesiones tras cambios externos.

## E. Riesgos

### CRÍTICO — contrato e interoperabilidad sin verificar

Las cuentas históricas enlazadas todavía dependen del hash copiado a Calendar en la activación. Cambios de password Laravel no actualizan ese hash local; una contraseña antigua podría seguir autenticando. No habilitar autenticación unificada ni retirar PHP con este estado.

### CRÍTICO — estado Laravel no revoca una sesión Calendar ya emitida

La lectura de `users.is_active` se realiza en la autenticación, no en el guard de cada solicitud protegida. Una desactivación en Laravel no basta para invalidar la sesión Calendar vigente.

### Bloqueo de acceso

Sin acceso al repositorio no es posible confirmar el contrato de hashing, resets, middleware, roles o DDL. Los cambios dependientes de esos datos se dejan pendientes; no se sustituyen por suposiciones.

## F. Plan para continuar la sustitución

1. Resolver el HTTP 404 desde la administración del repositorio: confirmar el slug correcto y otorgar acceso de lectura a la conexión GitHub autorizada para esta tarea.
2. Reintentar únicamente por esa conexión autorizada. Registrar rama por defecto, rama analizada y SHA del commit antes de leer archivos.
3. Revisar `composer.json`/`composer.lock`, `config/hashing.php`, `config/auth.php`, modelo User, middleware, controladores de login/password, resets y migraciones de usuarios/datos laborales.
4. Crear una base desechable aislada, derivada de esas migraciones; no apuntar a URLs compartidas. Generar hashes y usuarios sintéticos con el Laravel exacto.
5. Probar Laravel `Hash::make` → verificador Next.js, rechazos, estados, formatos, cambios de password, ambigüedad y ausencia de fallback a `calendar_user_credentials`.
6. Contrastar el DDL real de work logs, adjuntos, clientes y ubicaciones con los adapters Calendar. Ejecutar pruebas únicamente en el esquema sintético.
7. Solo con evidencia verde, implementar el verificador server-only por ID estable y acordar una estrategia de revocación de sesión que detecte desactivación o cambio de password Laravel.
8. Ejecutar rollout y retirada de PHP como fases independientes con autorización y plan de reversión; no migrar ni eliminar usuarios/datos automáticamente.

## Validación y límites

- GitHub: lectura de metadata mediante conexión autenticada; resultado HTTP 404 Not Found.
- Repositorio PHP: no leído ni modificado.
- Checkout Calendar: se usaron los informes locales de Fases 2/3 y el estado vigente ya inspeccionado; no se hizo una nueva batería de tests porque no hubo cambio de código.
- Base de datos/producción: sin conexión, consultas ni modificaciones.
- Rama/commit remoto: no disponibles.
- Commit/push/deploy: ninguno.

### Próxima acción concreta

Corregir el acceso autorizado al repositorio (o confirmar su URL correcta) y volver a habilitar la lectura a la cuenta GitHub conectada. El HTTP 404 es el bloqueo actual; hasta resolverlo no hay base de evidencia para implementar autenticación Laravel directa ni validar DDL.
