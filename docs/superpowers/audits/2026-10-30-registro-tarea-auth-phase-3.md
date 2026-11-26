# Registro de Tarea — Fase 3: contrato Laravel y autenticación unificada

**Fecha:** 2026-10-30
**Estado:** PARCIAL — contrato Laravel y prueba de interoperabilidad bloqueados por falta de fuente y entorno aislado.
**Alcance:** inspección del checkout actual, de la implementación de Fase 2 y de los puntos de sesión, estado y credenciales. No se consultaron bases de datos, archivos `.env`, usuarios, hashes reales ni rutas externas al workspace.

## Resumen ejecutivo

No hay código de Control Horario Laravel en el repositorio Calendar: el checkout no contiene archivos PHP, `composer.json`, `composer.lock`, `artisan`, `config/hashing.php` ni configuración del modelo/proveedor de usuarios. Tampoco hay una instancia Laravel/MariaDB aislada disponible en el workspace. Por tanto, **no se puede afirmar qué algoritmo o parámetros usa Laravel ni demostrar que `bcryptjs` verifique sus hashes reales**.

El código de Calendar confirma un flujo transitorio, no una autenticación unificada:

1. La activación busca una cuenta Laravel por email, comprueba `is_active` y verifica `users.password` usando `bcryptjs` después de convertir el prefijo `$2y$` a `$2b$`.
2. Tras la activación, Calendar genera y almacena un segundo hash en `calendar_user_credentials`.
3. Los logins posteriores validan ese hash Calendar. Aunque consultan que la cuenta Laravel siga activa, **no comparan la contraseña con el hash Laravel vigente**.
4. Los cambios/reset de contraseña Calendar para identidades enlazadas están bloqueados desde Fase 2. Esto evita divergir aún más, pero no elimina la copia ya creada ni el riesgo de que una contraseña anterior siga autenticando.

La decisión segura para esta fase es **no implementar `LegacyCredentialVerifier` contra un contrato supuesto**, no tocar el esquema y no cambiar la autenticación. Se revalidaron 24 pruebas locales con mocks; no son evidencia de interoperabilidad Laravel.

## Límites y fuentes revisadas

- Se leyeron los informes de auditoría y el plan de unificación indicados en el encargo, las guías `.ai/` pertinentes y los archivos vigentes de autenticación, activación, reader, password, acciones administrativas y proxy.
- La búsqueda de PHP/Composer se limitó a `/Users/anyelobg/Documents/apps/IMADA/calendar`, excluyendo dependencias y artefactos de build. No se exploraron carpetas privadas externas ni otros proyectos no proporcionados.
- La existencia de `users`, la forma de su DDL, la configuración Laravel desplegada y los valores de hashes de cualquier usuario **no se verificaron**.
- No se leyó `.env`, ni se ejecutaron SQL, migraciones, seeds, DDL, DML o comandos PHP. No hubo conexión a producción ni a ninguna base compartida.

## Contrato observado y contrato pendiente

| Elemento | Evidencia del checkout | Conclusión |
|---|---|---|
| Versión Laravel/PHP | No hay `composer.lock`, `composer.json`, archivos PHP o `artisan`. | No confirmada. |
| Algoritmo/configuración de hash | Calendar cambia `$2y$` por `$2b$`; `src/lib/password.ts` verifica con `bcryptjs` y genera hashes Calendar con coste 12. No hay evidencia del `config/hashing.php` Laravel. | La sustitución de prefijo no demuestra algoritmo, coste, opciones, compatibilidad ni ausencia de otros formatos. |
| Modelo/proveedor/guard Laravel | No están `User.php`, `config/auth.php` ni el flujo PHP de login. | No confirmados. |
| Columna de password y estado | El reader Calendar asume `users.password` y `users.is_active`; son supuestos del adapter, no DDL comprobado en esta fase. | Requiere schema real. |
| Identidad | La activación resuelve por email; la identidad persistida conserva `source` y `legacyUserId`. La lectura de activación limita a dos resultados y rechaza emails ambiguos. | El ID estable es el vínculo preferido después de activar; email no es un contrato de identidad confirmado. |
| Cambio/reset Laravel | No hay código de cambio, Password Broker ni flujo de reset Laravel disponible. | No confirmados. |
| Rehash | No se encontró evidencia Laravel sobre `Hash::needsRehash`, actualización al login o formatos históricos. | No confirmado. |

### Por qué los tests actuales no confirman el contrato

`reader.test.ts` prueba la transformación del prefijo como texto; `legacy-activation.test.ts` reemplaza el verificador/hash por mocks y utiliza valores sintéticos ficticios. `auth-login.test.ts` prueba el control de estado activo con mocks. No se ejecuta `Hash::make`, `Hash::check` ni `needsRehash` desde Laravel, y no se consulta ningún hash real. Estos tests son válidos para las ramas locales y el fail-closed, pero no prueban interoperabilidad.

## Flujo de credenciales vigente

### Activación histórica

En `src/app/actions/legacy-activation.ts:28-48`, Calendar obtiene la fila histórica mediante `findLegacyUserByEmail`, exige que esté activa y verifica `legacy.passwordHash`. El reader (`src/lib/legacy-control-horario/reader.ts:426-450`) selecciona `users.password`, `users.is_active` y datos de perfil/roles, y limita a dos coincidencias para detectar email ambiguo.

Una vez aprobada la activación, `src/app/actions/legacy-activation.ts:50-108` guarda `LegacyIdentity` con `source` y `legacyUserId`, y crea `UserCredential` mediante `hashPassword(password)`. Esa llamada crea un hash independiente usando `bcryptjs` coste 12 (`src/lib/password.ts:1-16`). No se copia el hash Laravel, pero sí se crea una **segunda credencial derivada de la misma contraseña**.

### Login posterior

`src/lib/auth.ts:76-121` consulta la cuenta Calendar, y para una identidad enlazada consulta `users.is_active` por ID estable mediante un `SELECT` parametrizado (`reader.ts:453-466`). Después llama a `verifyPassword(user.credential.passwordHash, password)`: la contraseña se compara con Calendar, no con `users.password`.

Consecuencia confirmada por el código: si la contraseña cambia en Laravel después de activar la cuenta, el login Calendar todavía puede aceptar la contraseña vieja guardada en Calendar y rechazar la nueva. Una contraseña revocada en Laravel no queda revocada automáticamente en Calendar.

### Autoridad de credenciales recomendada

Durante la convivencia, la autoridad para identidades vinculadas debe ser el hash vigente de Laravel. Calendar debe verificarlo en cada autenticación y no tener fallback al hash Calendar antiguo. Las cuentas nativas deben seguir usando `calendar_user_credentials`. No se debe borrar ni reescribir la credencial Calendar histórica hasta tener un rollout/rollback probado; una vez activo el verificador único, la credencial antigua no debe ser ruta alternativa.

## Sesiones, suspensión y revocación

`src/lib/auth.ts:62-68` configura `session.strategy = "jwt"` y no declara un `maxAge` propio. NextAuth local es 4.24.14 y su configuración por defecto establece `maxAge = 30 * 24 * 60 * 60` segundos (`node_modules/.../next-auth/core/init.js:45-68`). El `Session` de Prisma existe en el schema, pero el provider actual no configura un adapter de base de datos; por tanto, ese modelo no convierte esta estrategia JWT en sesiones revocables por fila.

| Evento | Comportamiento actual | Efecto práctico |
|---|---|---|
| Usuario Laravel desactivado después del login | El `jwt` callback reconsulta Calendar (`auth.ts:125-138`), pero no Laravel. `getCurrentUser()` consulta el usuario Calendar y su estado (`auth.ts:152-158`), no `users.is_active`. | La sesión ya emitida no queda revocada al desactivar la cuenta Laravel. El login nuevo sí se rechaza por el chequeo de `is_active`; la sesión existente puede seguir usando las rutas que aceptan la identidad Calendar activa. |
| Contraseña cambiada/reset en Laravel | No hay comprobación del hash Laravel durante una sesión ni al login posterior contra ese hash. | La sesión y la credencial Calendar no se invalidan por el cambio Laravel. |
| Usuario Calendar suspendido | `getCurrentUser()` vuelve a consultar Calendar y exige `accessStatus === ACTIVE`; el layout protegido redirige cuando no hay acceso (`src/app/(app)/layout.tsx:10-16`). Las acciones/APIs observadas también resuelven `getCurrentUser()`. | El token JWT no se borra, pero una solicitud server-side protegida deja de obtener el usuario operativo. `src/proxy.ts:4-14` solo exige que haya token y no hace la autorización final. |
| Reset de cuenta nativa Calendar | Actualiza el hash y `mustChangePassword`; el callback JWT vuelve a consultar ese estado y el proxy redirige a `/change-password`. No hay `session.delete`, `authVersion` ni revocación de JWT. | La sesión existente sigue siendo válida y se conduce al cambio obligatorio; no se fuerza un login nuevo. |
| Cambio de contraseña nativa | Actualiza el hash local y `changedAt`; no se invalidan otras sesiones o el JWT actual. | Las sesiones existentes continúan. |
| Revocación de un rol/scope | El JWT no transporta la matriz de permisos; el servidor resuelve permisos efectivos en las acciones protegidas. | El permiso revocado deja de autorizar la siguiente acción que vuelva a calcularlo; no se revoca físicamente el JWT. `hasActiveAccess` todavía considera activa a una cuenta enlazada aunque no conserve una asignación, porque acepta `legacyIdentity` (`auth.ts:24-29`). |
| Se elimina solo el bridge de identidad | No se encontró una acción de unlink dedicada. Inferencia del código: si permanecen `UserCredential` y una asignación, el usuario deja de entrar en la rama “linked” y puede autenticarse como cuenta Calendar. | No usar la eliminación del bridge como mecanismo de revocación. Si se implementa unlink, debe revocar explícitamente credenciales/sesiones/acceso de forma transaccional y auditable. |

### Estrategia de sesión proporcional propuesta

No se añade infraestructura de sesiones en esta fase. Para una revocación efectiva hay dos fuentes que deben comprobarse:

1. **Control Calendar:** mantener la lectura fresca de estado y permisos en el servidor. Para revocar también JWT existentes ante reset, suspensión o unlink, introducir una versión monotónica de autenticación (`authVersion`/`sessionVersion`) en Calendar, incluir la versión emitida en el token y comparar contra la versión actual en el guard server-side. La versión se incrementaría en la misma transacción que la mutación sensible. La cookie puede seguir existiendo, pero una versión antigua no autorizaría acciones. Esto implica un cambio de persistencia exclusivo Calendar y debe justificarse/probarse antes de migrar.
2. **Control Horario vinculado:** consultar por `legacyUserId` estable el estado y una huella de versión del hash Laravel vigente en el límite de autenticación/autorización. Para detectar inmediatamente un cambio de password de PHP en una sesión existente, el servidor tendría que consultar de nuevo el origen (o recibir un evento fiable de invalidación). Una huella HMAC del hash en el JWT permitiría comparar versiones sin incluir el hash crudo, pero requiere leer el hash vigente; no elimina el coste de esa consulta.

La opción más sencilla que cumple revocación inmediata es una lectura puntual por PK en `getCurrentUser()`/guard centralizado, compartida dentro del render/request cuando sea posible. Debe medirse bajo carga contra la base compartida y fallar cerrado ante error. Si ese coste no se acepta, hay que acordar explícitamente un TTL/lease de revocación y el tiempo máximo durante el que una contraseña o cuenta desactivada en Laravel podría conservar una sesión. No afirmar revocación inmediata usando únicamente el JWT o `calendar_user_credentials`.

`src/proxy.ts` debe seguir siendo un filtro temprano de cookie; no es el límite de autorización. Las comprobaciones autoritativas pertenecen a las páginas/layouts, APIs y Server Actions server-side que acceden a datos.

## Cambio y recuperación de contraseña

- **Mientras PHP siga activo:** conservar el bloqueo ya implementado para cambio y reset de cuentas vinculadas. Los cambios se hacen en el sistema que hoy administra el hash Laravel. Calendar no debe escribir `users.password` sin el contrato probado.
- **Después de retirar PHP:** el verificador y el writer de Calendar deben usar la misma configuración/hash comprobada y persistir una única credencial en `users.password`, o ejecutar una transición formal a una nueva autoridad con migración de hashes compatible. La decisión depende de si se requiere que otros consumidores Laravel sigan verificando las cuentas durante el periodo de retirada.
- Recuperación: usar tokens de un solo uso, expiración, limitación de intentos y entrega segura; persistir solo referencias/hash del token, nunca contraseñas temporales en logs, outbox o auditoría. Si el Password Broker Laravel es la autoridad vigente, conservar su contrato hasta una retirada coordinada.
- Todo cambio/reset debe registrar auditoría sin contraseña/hash, incrementar la versión de sesión y producir revocación server-side según la política acordada.
- Las cuentas nativas Calendar conservan `UserCredential` y sus flujos actuales hasta que exista una decisión de unificación separada.

## Diseño del verificador, pendiente de contrato

Una vez recibido el contrato y pasada la integración aislada, la frontera sugerida es un servicio server-only, por ejemplo `LegacyCredentialVerifier`, con resultado mínimo (`valid/invalid/unavailable`) y sin retornar el hash.

- Identifica por `(source, legacyUserId)` del bridge; no resuelve la cuenta durante el login por email.
- Ejecuta un `SELECT` parametrizado mínimo por PK que obtenga la existencia, `is_active` y el hash actual.
- Verifica exclusivamente los formatos emitidos/aceptados por la versión Laravel observada; no transforma prefijos como sustituto de una prueba.
- No usa `calendar_user_credentials` como fallback para una identidad enlazada.
- Cualquier ID/identidad ausente, duplicada, origen inesperado, usuario inactivo, formato no soportado o fallo SQL deniega la autenticación sin revelar cuál condición ocurrió.
- Conserva `assertLoginAllowed`/`recordLoginAttempt`, evita registrar contraseña/hash y mantiene autenticación separada de RBAC.
- Cuenta nativa: conserva el verificador Calendar. Cuenta sin bridge que pretende activarse: solo pasa por un flujo explícito de activación Laravel que rechace identidad ambigua y no asigne privilegios por el nombre del rol externo.

No se implementó esta clase porque el algoritmo, sus opciones y los hashes válidos del origen no están confirmados.

## Fixture de integración requerido

Para poder ejecutar la fase sin datos reales se necesita:

1. Código de Control Horario Laravel accesible dentro del workspace aprobado, o un paquete fuente revisable que incluya `composer.json`, `composer.lock`, `config/hashing.php`, `config/auth.php`, modelo User, migraciones y handlers de login/cambio/reset. La configuración debe excluir secretos.
2. PHP y extensiones según la versión fijada por Composer, Composer instalado y una base MySQL/MariaDB desechable con DDL real. El DDL debe provenir de las migraciones/fuente Laravel, no de recreación manual ni de una base productiva.
3. Aislamiento reproducible: servicio Laravel, base y runner de Calendar en una red privada de prueba; sin credenciales productivas, sin puertos públicos y sin fallback a `DATABASE_URL` del entorno. Si el runner corre en el host, publicar la base únicamente en loopback. Configuración explícita `CONTROL_HORARIO_TEST_DATABASE_URL` con verificación previa de host/schema sintéticos; cualquier host no permitido aborta antes de abrir conexión.
4. Generar en runtime una contraseña aleatoria y un hash con `Hash::make` del Laravel exacto. Insertar solo el fixture sintético en la base desechable; pasar el material entre procesos sin imprimir password/hash. El fixture debe cubrir usuario activo, inactivo, sin rol Calendar, cuenta con identidad ambigua si el DDL lo permite y cuenta nativa Calendar.
5. Registrar sin secretos: versión PHP/Laravel, driver, `driver`/opciones de hashing, esquema/columna e índices relevantes y comportamiento de `needsRehash`. No documentar el hash generado.

### Matriz de integración antes de habilitar el verificador

- `Hash::make` Laravel → verificador Calendar: contraseña válida/incorrecta, cada formato soportado y formato incompatible.
- Desactivación: `is_active = false`, usuario borrado y error de conexión; todos fallan cerrados.
- Cambio/reset en PHP: el login nuevo acepta solo la contraseña vigente; la anterior falla; error/hash corrupto falla cerrado.
- Identidad: vínculo estable, fuente incorrecta, ID inexistente, email duplicado durante activación, bridge ausente y Calendar user nativo.
- Fallback: un hash Calendar antiguo válido nunca autentica a una identidad enlazada si el hash Laravel actual no coincide.
- RBAC: autenticación no crea roles/scopes; ausencia de asignación/permisos no autoriza operaciones.
- Reset Calendar futuro → `Hash::check` Laravel del hash producido, solamente cuando el writer compatible esté implementado y esa escritura esté autorizada.
- Sesión: desactivar/cambiar hash/incrementar versión después del login y confirmar rechazo en el siguiente request protegido según la política elegida.

## Cambios y verificaciones de esta fase

- **Código:** no modificado. Se conservan los cambios preexistentes del worktree.
- **Documento nuevo:** este informe Fase 3.
- **Tests focalizados:** 5 archivos, 24 passed. Cubren ramas locales con mocks; no son pruebas de Laravel real.
- **TypeScript/lint/build y suite completa:** no ejecutados en esta fase porque no se modificó código; el informe de Fase 2 conserva sus resultados de esa ejecución.
- **Node:** v24.18.0. No se encontró `node22`, `nvm`, `fnm` ni `volta`; Node 22 no disponible.
- **Base de datos / DDL / PHP / usuarios / hashes reales:** no consultados ni ejecutados.
- **Producción:** sin acceso ni cambios.
- **Commit/push/deploy:** ninguno.

## Riesgos que permanecen

### CRÍTICO — la autoridad real del password no está unificada

Los logins vinculados dependen de una copia hash Calendar creada al activar. Cambios Laravel posteriores no actualizan esa copia; una contraseña revocada podría seguir autenticando en Calendar. No activar una migración de autenticación ni declarar la integración terminada hasta cambiar el login a verificación del hash vigente sin fallback y probarlo con Laravel real aislado.

### CRÍTICO — desactivar una identidad Laravel no revoca sesiones Calendar ya emitidas

`isLegacyUserActiveById` se ejecuta en `authorize()` durante el login, pero no en `getCurrentUser()` ni en la revalidación JWT. Para una cuenta que sigue `ACTIVE` en Calendar, la sesión puede continuar aunque Laravel la desactive. Resolverlo exige una política de revalidación/revocación de identidades vinculadas, con impacto de rendimiento evaluado.

### Pendientes adicionales

- Falta el contrato de PHP/Laravel y el esquema real necesario para verificar algoritmo, opciones, estado, resets y formatos.
- JWT de 30 días por defecto no se revoca mediante borrado de una fila de sesión; no hay versión de sesión ni invalidación común por password reset.
- Un reset nativo fuerza el cambio mediante `mustChangePassword`, pero conserva la sesión existente; un cambio nativo no cierra las demás sesiones.
- La ausencia de asignación Calendar y la identidad legacy se combinan de forma especial en `hasActiveAccess`; confirmar la política de acceso de una identidad enlazada sin roles antes del rollout. La autenticación por sí sola no debe producir permisos efectivos.
- No usar el borrado aislado de `LegacyIdentity` como mecanismo de desactivación; definir su ciclo de vida con credencial, acceso y sesiones.

## Próxima acción concreta

Incorporar al workspace aprobado el source Laravel revisable y proporcionar una instancia desechable con el DDL real, sin datos reales ni conexión compartida. Con esos artefactos, ejecutar primero la matriz sintética de hashes y resets, registrar el contrato confirmado y entonces implementar el verificador por ID estable. Hasta ese momento, mantener el bloqueo de cambio/reset Calendar para cuentas enlazadas y no activar fallback ni escritura en `users.password`.
