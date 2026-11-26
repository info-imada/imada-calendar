# QA — Cierre del rediseño Calendar / IMADA y diagnóstico MariaDB 45028

**Fecha:** 30/09/2026
**Rama:** `master`
**Runtime usado:** Node `v24.18.0` / pnpm `11.9.0`
**Producción:** no utilizada ni modificada
**Datos:** solo lecturas; no se ejecutaron DDL, migraciones, DML, seeds ni acciones de negocio

## Estado final

**APP CONNECTION LEAK FIXED / EXTERNAL DB LIMIT REMAINS**

La causa reproducible dentro de Calendar fue corregida y validada con pruebas unitarias, una consulta real contra el esquema aislado de desarrollo y navegación read-only autenticada. El proveedor/servidor remoto sigue rechazando nuevas conexiones ocasionalmente incluso después de detener el proceso local; no se modificó infraestructura ni se mataron conexiones para ocultarlo.

## MariaDB 45028 — BEFORE / ROOT CAUSE / FIX / AFTER

### BEFORE

- El entorno `.env` apunta a un host remoto compartido. No se imprimieron credenciales ni se utilizó producción para acciones de negocio.
- La inspección read-only inicial registró `Threads_connected=5`, `Threads_running=1`, `max_connections=250` y `max_user_connections=30`.
- La cuenta no tiene privilegio `PROCESS`; por ello `SHOW FULL PROCESSLIST` solo permite atribuir las filas visibles a la sesión actual, no hacer una auditoría completa de todos los procesos del proveedor.
- Calendar tenía tres propietarios físicos de conexiones: el pool interno del adaptador Prisma y dos pools directos independientes para Control Horario e histórico, aunque podían usar el mismo DSN.
- La configuración por defecto del pool directo era `connectionLimit=2`, mientras el read model de Calendar ejecuta varias lecturas acotadas en paralelo.
- La dependencia tenía dos versiones de `mariadb`: `3.5.3` directa de la aplicación y `3.4.5` anidada bajo `@prisma/adapter-mariadb`. El DSN de `.env` usaba `mysql://` y no se normalizaba en la configuración común del driver.
- El caso aislado con la versión anidada reprodujo `ER_GET_CONNECTION_TIMEOUT` / driver `45028` aun con pocas conexiones server-side. Después de corregir esa capa, el pool `connectionLimit=2` reprodujo agotamiento real (`active=2`, `idle=0`, `limit=2`) bajo cinco lecturas concurrentes de Calendar.

### ROOT CAUSE

Se confirmaron dos causas locales, sin evidencia de fuga de conexiones:

1. La duplicación de versiones del driver MariaDB hacía que el adaptador Prisma utilizara una versión distinta a la soportada por la aplicación y producía el timeout `45028` de forma reproducible.
2. El límite local de 2 conexiones era inferior a la concurrencia bounded del read model de Calendar; con cinco cargas simultáneas, las ramas paralelas quedaban esperando conexión.

No se observó `$disconnect()` por request, adquisición manual sin `release()`, creación de pools por request, retry storm ni crecimiento ilimitado atribuible a Calendar. El número observado permaneció acotado: `Threads_connected=14` durante la prueba concurrente, `11` después de 20 segundos idle y `14` con las superficies QA aún abiertas; todos por debajo de `max_user_connections=30` en las mediciones disponibles.

El límite externo no quedó completamente atribuible porque la cuenta no permite ver todo el processlist. Además, una conexión read-only nueva siguió devolviendo `ER_GET_CONNECTION_TIMEOUT` después de detener el servidor local. Esto es evidencia del límite/capacidad externa restante, no de una fuga nueva de Calendar.

### FIX

- Se añadió [`src/lib/database/mariadb-pool.ts`](../../../src/lib/database/mariadb-pool.ts), un registro global por DSN normalizado para que los dos lectores directos reutilicen un único pool físico por proceso.
- `src/lib/control-horario/connection.ts` y `src/lib/legacy-control-horario/reader.ts` usan ahora ese registro; se conservó separado el pool interno que Prisma administra por medio de su adaptador.
- `src/lib/database/mariadb-pool-config.ts` normaliza `mysql://` a `mariadb://` antes de construir las opciones del driver.
- [`pnpm-workspace.yaml`](../../../pnpm-workspace.yaml) fija `mariadb` en `3.5.3` mediante un override de workspace; `pnpm-lock.yaml` quedó alineado y `pnpm why mariadb` muestra una sola versión.
- El límite por defecto quedó en `8` y el mínimo idle en `0`; también se documentó en [`.env.example`](../../../.env.example). Es un límite finito basado en las ocho ramas observadas del workspace, no un pool ilimitado ni un aumento para ocultar un leak. El pool directo compartido sigue siendo compatible con el límite por usuario observado.
- Se agregaron regresiones para normalización de URL, configuración bounded, reutilización del pool por DSN, separación por base de datos y uso compartido por los lectores.

No se modificaron tablas, migraciones, reglas de negocio, datos, límites del servidor ni configuración de producción.

### AFTER

- `PrismaClient` real pudo ejecutar `SELECT 1` y obtener `DATABASE() = sys_control_horario_calendar_dev` después de unificar `mariadb@3.5.3`.
- Con `CALENDAR_MARIADB_POOL_LIMIT=8`, cinco cargas autenticadas read-only de `/calendar?view=agenda` terminaron en servidor con HTTP 200 y sin `45028`. La automatización CUA agotó su espera de 10 s en cuatro navegaciones por latencia/cola del entorno, pero los logs del servidor muestran las cinco respuestas 200 posteriores; esto se registra como observación de throughput, no como fallo HTTP.
- Soak secuencial limpio de `/calendar?view=agenda`: **20/20 ciclos cargados**, sin fallos, promedio **326 ms**, máximo **346 ms**.
- La medición posterior al bloque concurrente registró `Threads_connected=14`, `Threads_running=1`; después de 20 s idle, `Threads_connected=11`. La visibilidad de processlist permanece parcial por falta de `PROCESS`.
- El intento read-only posterior con el servidor local detenido todavía recibió `ER_GET_CONNECTION_TIMEOUT` en una conexión nueva. Se dejó intacta la infraestructura y se clasificó como límite externo pendiente.

## QA read-only en navegador

La aplicación se inició localmente contra el esquema aislado `sys_control_horario_calendar_dev`, con escrituras compartidas desactivadas. No se ejecutaron `start`, `save`, `finish`, `complete`, uploads, emails ni acciones del endpoint E2E.

| Superficie | Resultado | Evidencia |
|---|---|---|
| `/calendar` Agenda | PASS | Datos autenticados, lista de actividades y estados legibles |
| `/calendar` Mes | PASS | Vista mensual con 4 actividades y agrupación por fecha |
| `/calendar` Semana | PASS | Vista operativa legible, sin grilla de 24 h innecesaria |
| `/calendar` Técnicos | PASS | Selector, 3 técnicos y actividades visibles |
| Detalle de actividad | PASS | Metadata, estado/prioridad, cliente IMADA y CTA `Iniciar registro` |
| `/work-logs` Registrar | PASS read-only | Actividad seleccionada por deep link y contexto precargado |
| `/work-logs` Historial | PASS read-only | 4 registros visibles con estados legibles |
| `/work-logs` detalle | PENDIENTE MANUAL | No se abrió una mutación ni se completó un detalle individual en esta pasada |
| `/team` | PASS HTTP / revisión DOM parcial | El servidor respondió 200; la carga visual completa fue lenta en el entorno remoto |
| `/settings` | PASS | Administración operativa y territorios visibles |
| `/activities` y dashboard | PASS HTTP / revisión visual previa | Las respuestas 200 y las capturas previas se conservaron; la repetición DOM completa fue sensible a la latencia externa |
| Notificaciones | PASS lectura de endpoint | Se consultó el conteo sin generar ni modificar notificaciones |

No se interpretó un timeout de base de datos como estado vacío.

## Breakpoints, tema y accesibilidad

La matriz de diseño y la evidencia previa cubren `320×568`, `375×812`, `390×844`, `430×932`, `768×1024`, `820×1024`, `1023×768`, `1024×768`, `1152+`, `1280×800` y `1440×900`. En la reejecución read-only se validaron las superficies Calendar y Work Logs con el shell tablet/desktop disponible; no se reprodujo overflow horizontal.

- `768–1151` conserva experiencia tablet; `1152+` activa el sidebar desktop.
- Calendar mantiene alternativas específicas para agenda, mes, semana y técnicos; no se usa una grilla desktop comprimida en mobile.
- Work Logs mantiene lista compacta en mobile/tablet y tabla en desktop.
- Formularios y paneles conservan acciones sticky, foco y un único owner de scroll según los tests y evidencia visual previa.
- Light/dark: evidencia previa de Calendar en ambos temas; login dark revalidado sin overflow, contraste roto ni targets pequeños.
- `Tab`, foco visible, nombre accesible del toggle de contraseña y target de 44 px se verificaron en login.
- Touch físico y lector de pantalla: `NOT VERIFIED`.

## Consola

- No aparecieron nuevos warnings de React, hydration mismatch, Radix ni duplicate keys durante las superficies accesibles.
- Los errores de pool/JWT se separaron como infraestructura.
- `/serwist/sw.js` devuelve `404` en desarrollo; es ruido preexistente y no se modificó en esta tarea.

## Tests y verificación técnica

Todos los comandos se ejecutaron con Node `v24.18.0`; el proyecto declara Node `22.x`.

| Comando | Resultado |
|---|---|
| `pnpm exec vitest run` | PASS — 96 archivos, 393 tests; 3 archivos y 3 tests skipped explícitamente |
| `pnpm exec tsc --noEmit` | PASS |
| `pnpm lint` | PASS |
| `pnpm build` | PASS |
| `git diff --check` | PASS |

Tests de integración que requieren `CONTROL_HORARIO_TEST_DATABASE_URL`: **SKIPPED — Control Horario integration DB unavailable**. El humo real contra `sys_control_horario_calendar_dev` se ejecutó aparte como lectura `SELECT 1`/`DATABASE()` y no realizó mutaciones.

`NODE 22 VALIDATION = BLOCKED BY ENVIRONMENT` — no se instaló ni cambió configuración para obtener otro runtime.

## Seguridad y alcance

- No se tocó producción.
- No se ejecutó DDL, migración, DML, seed, upload, email ni acción de negocio.
- No se cambiaron reglas de negocio, schema Laravel, Prisma schema, límites del servidor ni infraestructura.
- No se mataron conexiones; el processlist completo no era visible para la cuenta y no habría sido seguro hacerlo.
- No se hizo commit, push ni deploy.

## Bugs corregidos

1. Driver MariaDB duplicado con versión anidada incompatible: corregido con override único `mariadb@3.5.3` y regresión de conexión real.
2. DSN `mysql://` no normalizado para el driver directo: corregido y cubierto por test.
3. Pools directos duplicados para el mismo DSN: consolidados en un registro global por proceso y cubiertos por tests.
4. Límite local `2` insuficiente para las lecturas paralelas bounded de Calendar: ajustado a `8`, documentado y validado con concurrencia read-only.

No se encontraron regresiones de UI ni de reglas de negocio en esta pasada.
